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
 * A write that answers an error (non-2xx) or throws may still have changed the object (a rollback that failed, a status
 * that moved mid-write). Its row is dropped only when the object provably equals its before state; otherwise it is kept
 * as failed with after = the state left behind (revertible when that state is known), and the answer carries event_id.
 *
 * The work may return 'created' => ["attachment:12", ...] next to status/body: other objects this write made (images it
 * sideloaded). They are stored on the event (never in the answer) so a revert removes them too.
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
			$this->settleFailed( $id, $revertible, $objectType, $objectId, $before );
			throw $e;
		}
		$created = isset( $result['created'] ) && is_array( $result['created'] ) ? array_values( $result['created'] ) : array();
		unset( $result['created'] );
		$status = (int) $result['status'];
		if ( $status < 200 || $status >= 300 ) {
			$failedId = $objectId ?? ( $idFromResult ? $idFromResult( $result['body'] ) : null );
			if ( $this->settleFailed( $id, $revertible, $objectType, $failedId, $before, $created ) ) {
				$result['body']['event_id']    = $id;
				$result['body']['event_state'] = EventLog::STATE_FAILED;
			}
			return $result;
		}

		$finalId = $objectId ?? ( $idFromResult ? $idFromResult( $result['body'] ) : null );
		try {
			$after = ( $revertible && $finalId !== null ) ? $this->store->read( $objectType, $finalId ) : null;
			$ok    = $revertible && $finalId !== null && EventState::roundTrips( $before ) && EventState::roundTrips( $after );
			$this->log->complete( $id, (string) $finalId, $after, $ok, EventLog::STATE_DONE, $created );
			$result['body']['event_id'] = $id;
		} catch ( \Throwable $e ) {
			$result['body']['event_id']       = $id;
			$result['body']['event_complete'] = false;
		}
		return $result;
	}

	/**
	 * Settle the pending row of a write that did not succeed. Dropped only when the object is known and equals $before;
	 * else kept as failed (a row left pending when even that fails). Returns whether the row was kept.
	 *
	 * @param mixed    $before
	 * @param string[] $created
	 */
	private function settleFailed( int $id, bool $revertible, string $objectType, ?string $objectId, $before, array $created = array() ): bool {
		try {
			if ( $revertible && $objectId !== null ) {
				$current = $this->store->read( $objectType, $objectId );
				if ( $created === array() && EventState::same( $current, $before ) ) {
					$this->log->abort( $id );
					return false;
				}
				$this->log->complete( $id, $objectId, $current, EventState::roundTrips( $before ) && EventState::roundTrips( $current ), EventLog::STATE_FAILED, $created );
				return true;
			}
			$this->log->complete( $id, (string) $objectId, null, false, EventLog::STATE_FAILED, $created );
		} catch ( \Throwable $e ) {
			// The row stays pending: still a record that this write was attempted.
		}
		return true;
	}

	/** Valid request_id from a decoded body (same rule as IdempotentWrite), else null. */
	public static function requestId( $payload ): ?string {
		if ( ! is_array( $payload ) || ! isset( $payload['request_id'] ) || ! is_string( $payload['request_id'] ) ) {
			return null;
		}
		return preg_match( \AwareWave\WpBridge\Idempotency\IdempotentWrite::REQUEST_ID_PATTERN, $payload['request_id'] ) ? $payload['request_id'] : null;
	}
}
