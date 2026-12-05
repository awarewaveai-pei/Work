<?php
/**
 * IdempotentWrite — runs a write route at most once per (key, request_id). Every write route wraps its work in run().
 *
 * The caller puts request_id in the signed JSON body (so it cannot be swapped in transit) and reuses it on every retry
 * of the same write. Outcomes for a request_id already seen:
 *   - first call committed (2xx)       -> its stored response again, with idempotent_replay:true; nothing is redone;
 *   - first call still running/crashed -> 409 request_in_progress (never a second write; the row ages out after
 *                                         RETENTION_SECONDS, or the caller checks the site and uses a new id);
 *   - same id, other route or body     -> 409 request_id_reused.
 * A first call that did not commit (non-2xx, or threw) releases its claim, so the retry runs the write again.
 * No request_id = the route behaves as before 0.26.0 (no idempotency). A bad request_id = 400. Ledger down = 503.
 *
 * @package AwareWave\WpBridge\Idempotency
 */

namespace AwareWave\WpBridge\Idempotency;

final class IdempotentWrite {

	public const RETENTION_SECONDS = 604800; // 7 days: covers any retry; the permanent record is B2's write log.

	/** 16-64 of [A-Za-z0-9_-]: a UUID (36) fits; short guessable ids do not. */
	public const REQUEST_ID_PATTERN = '/^[A-Za-z0-9_\-]{16,64}$/';

	/** @var RequestLedger */
	private $ledger;

	public function __construct( RequestLedger $ledger ) {
		$this->ledger = $ledger;
	}

	/**
	 * @param mixed                                  $payload decoded JSON body; its request_id (if any) is used.
	 * @param callable():array{status:int,body:array} $work    the route's write.
	 * @return array{status:int,body:array}
	 */
	public function run( $payload, string $keyId, string $route, string $rawBody, callable $work, int $now ): array {
		if ( ! is_array( $payload ) || ! array_key_exists( 'request_id', $payload ) ) {
			return $work();
		}
		$requestId = $payload['request_id'];
		if ( ! is_string( $requestId ) || ! preg_match( self::REQUEST_ID_PATTERN, $requestId ) ) {
			return self::refuse( 400, 'invalid_request_id' );
		}

		$bodySha = hash( 'sha256', $rawBody );
		try {
			$this->ledger->pruneCreatedBefore( $now - self::RETENTION_SECONDS );
			$seen = $this->ledger->claim( $keyId, $requestId, $route, $bodySha, $now );
		} catch ( RequestLedgerUnavailable $e ) {
			return self::refuse( 503, 'idempotency_store_unavailable' );
		}

		if ( $seen !== null ) {
			if ( (string) $seen['route'] !== $route || ! hash_equals( (string) $seen['body_sha256'], $bodySha ) ) {
				return self::refuse( 409, 'request_id_reused' );
			}
			if ( $seen['state'] !== RequestLedger::STATE_DONE ) {
				return self::refuse( 409, 'request_in_progress' );
			}
			$body = json_decode( (string) $seen['response'], true );
			$body = is_array( $body ) ? $body : array();
			$body['idempotent_replay'] = true;
			return array( 'status' => (int) $seen['http_status'], 'body' => $body );
		}

		try {
			$result = $work();
		} catch ( \Throwable $e ) {
			$this->ledger->release( $keyId, $requestId );
			throw $e;
		}

		$status = (int) $result['status'];
		if ( $status >= 200 && $status < 300 ) {
			try {
				$this->ledger->complete( $keyId, $requestId, $status, (string) json_encode( $result['body'] ) );
			} catch ( RequestLedgerUnavailable $e ) {
				// The write committed; the row stays pending, so a retry is refused, never redone. Answer the result.
			}
		} else {
			$this->ledger->release( $keyId, $requestId );
		}
		return $result;
	}

	/** @return array{status:int,body:array} */
	private static function refuse( int $status, string $error ): array {
		return array( 'status' => $status, 'body' => array( 'ok' => false, 'error' => $error, 'reason' => $error ) );
	}
}
