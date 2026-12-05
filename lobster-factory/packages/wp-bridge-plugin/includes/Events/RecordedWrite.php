<?php
/**
 * RecordedWrite — every bridge write route runs its work through record(), so each committed write leaves one
 * awbridge_events row: key, route, object, before, after, request_id.
 *
 * Recording failure = the write does not happen (the brief's "write returns an error" choice; WordPress writes are not
 * in one DB transaction with our table, so "same transaction" is not available): the pending row with the before state
 * is stored FIRST, and if that fails the route answers 503 event_log_unavailable without writing. The one gap left:
 * complete() failing AFTER the write committed. The answer then keeps the write's own 2xx (a non-2xx would release the
 * request_id and a retry would write twice) and says event_complete:false; the row stays pending with its before state,
 * and /revert refuses a pending row (409 event_incomplete) because "changed since" cannot be decided without the after.
 *
 * Objects the ObjectStore does not support (product, newsletter, shipping profile, CRM contact) are recorded with
 * revertible:false and no before/after: who wrote what and when, nothing restorable is claimed.
 *
 * @package AwareWave\WpBridge\Events
 */

namespace AwareWave\WpBridge\Events;

final class RecordedWrite {

	/** @var EventLog */
	private $log;
	/** @var ObjectStore */
	private $store;

	public function __construct( EventLog $log, ObjectStore $store ) {
		$this->log   = $log;
		$this->store = $store;
	}

	/**
	 * @param string|null                             $objectId     known before the write (option name, post id); null for a create.
	 * @param callable():array{status:int,body:array} $work
	 * @param callable(array):?string|null           $idFromResult object id from a committed create's body.
	 * @return array{status:int,body:array}
	 */
	public function record( string $keyId, string $route, ?string $requestId, string $objectType, ?string $objectId, callable $work, ?callable $idFromResult, int $now, ?int $reverts = null ): array {
		$revertible = $this->store->supports( $objectType );
		try {
			$before = ( $revertible && $objectId !== null ) ? $this->store->read( $objectType, $objectId ) : null;
			$id     = $this->log->begin(
				array(
					'key_id'      => $keyId,
					'route'       => $route,
					'object_type' => $objectType,
					'object_id'   => (string) $objectId,
					'revertible'  => $revertible && EventState::roundTrips( $before ),
					'reverts'     => $reverts,
					'request_id'  => $requestId,
					'before'      => $before,
					'created_at'  => $now,
				)
			);
		} catch ( \Throwable $e ) {
			return array( 'status' => 503, 'body' => array( 'ok' => false, 'error' => 'event_log_unavailable', 'reason' => 'event_log_unavailable' ) );
		}

		try {
			$result = $work();
		} catch ( \Throwable $e ) {
			$this->log->abort( $id );
			throw $e;
		}
		$status = (int) $result['status'];
		if ( $status < 200 || $status >= 300 ) {
			$this->log->abort( $id );
			return $result;
		}

		$finalId = $objectId ?? ( $idFromResult ? $idFromResult( $result['body'] ) : null );
		try {
			$after = ( $revertible && $finalId !== null ) ? $this->store->read( $objectType, $finalId ) : null;
			$ok    = $revertible && $finalId !== null && EventState::roundTrips( $before ) && EventState::roundTrips( $after );
			$this->log->complete( $id, (string) $finalId, $after, $ok );
			$result['body']['event_id'] = $id;
		} catch ( \Throwable $e ) {
			$result['body']['event_id']       = $id;
			$result['body']['event_complete'] = false;
		}
		return $result;
	}

	/** Valid request_id from a decoded body (same rule as IdempotentWrite), else null. */
	public static function requestId( $payload ): ?string {
		if ( ! is_array( $payload ) || ! isset( $payload['request_id'] ) || ! is_string( $payload['request_id'] ) ) {
			return null;
		}
		return preg_match( \AwareWave\WpBridge\Idempotency\IdempotentWrite::REQUEST_ID_PATTERN, $payload['request_id'] ) ? $payload['request_id'] : null;
	}
}
