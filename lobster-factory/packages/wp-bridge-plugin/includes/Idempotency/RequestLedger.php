<?php
/**
 * RequestLedger — storage for request_id idempotency: one row per (key_id, request_id).
 *
 * The row is the lock: claim() inserts it atomically (the first caller wins, a concurrent twin sees the row), the
 * winner completes it with the response, or releases it when the write failed so a retry runs again. B2's write log
 * (awbridge_events) keys on the same (key_id, request_id) pair.
 *
 * Any storage failure throws RequestLedgerUnavailable: a caller that asked for idempotency is refused (503), never
 * run without it.
 *
 * @package AwareWave\WpBridge\Idempotency
 */

namespace AwareWave\WpBridge\Idempotency;

interface RequestLedger {

	public const STATE_PENDING = 'pending';
	public const STATE_DONE    = 'done';

	/**
	 * Insert a pending row. Null = this caller owns the request id now; otherwise the row already there:
	 * array{route:string, body_sha256:string, state:string, http_status:?int, response:?string, created_at:int}.
	 *
	 * @throws RequestLedgerUnavailable
	 */
	public function claim( string $keyId, string $requestId, string $route, string $bodySha256, int $now ): ?array;

	/** @throws RequestLedgerUnavailable */
	public function complete( string $keyId, string $requestId, int $httpStatus, string $responseJson ): void;

	/** Forget a claim whose write did not commit, so the same request id can be retried. */
	public function release( string $keyId, string $requestId ): void;

	/** Delete rows created before $cutoff (retention). */
	public function pruneCreatedBefore( int $cutoff ): void;
}
