<?php
/**
 * Reverter — /revert/{event}: put the event's object back to its before state.
 *
 * Invariant: a revert only overwrites the exact state the event wrote. The object's current state must equal the
 * event's after state, else 409 changed_since_event and nothing is written -- a later edit (by anyone, including a
 * second revert of the same event) is never overwritten. The revert is itself a write: it is recorded through
 * RecordedWrite (reverts = the event id), and read back; a restore that did not land is undone and answered 500.
 * Objects the event created (event['created'], e.g. sideloaded images) go too: trashed, unless a live post other than
 * the event's own still uses one -- that one is kept and named in the answer. One that cannot be trashed makes the
 * answer 500 revert_partial (the main object is restored; the event keeps the record).
 * Residual: the compare and the write are two steps (WordPress has no conditional post/option write); an edit landing
 * between them inside the same instant is not excluded -- the same window DraftPostEditor documents.
 *
 * @package AwareWave\WpBridge\Events
 */

namespace AwareWave\WpBridge\Events;

final class Reverter {

	/** @var EventLog */
	private $log;
	/** @var ObjectStore */
	private $store;

	public function __construct( EventLog $log, ObjectStore $store ) {
		$this->log   = $log;
		$this->store = $store;
	}

	/**
	 * @param callable(array):?array{status:int,body:array}|null $refuse route policy on the event (e.g. option allowlist).
	 * @return array{status:int,body:array}
	 */
	public function revert( int $eventId, string $keyId, string $route, ?string $requestId, int $now, ?callable $refuse = null ): array {
		try {
			$event = $this->log->get( $eventId );
		} catch ( EventLogUnavailable $e ) {
			return self::fail( 503, 'event_log_unavailable', $eventId );
		}
		if ( $event === null ) {
			return self::fail( 404, 'event_not_found', $eventId );
		}
		if ( $event['state'] !== EventLog::STATE_DONE && $event['state'] !== EventLog::STATE_FAILED ) {
			return self::fail( 409, 'event_incomplete', $eventId );
		}
		if ( ! $event['revertible'] || ! $this->store->supports( (string) $event['object_type'] ) ) {
			return self::fail( 422, 'event_not_revertible', $eventId );
		}
		if ( $refuse !== null ) {
			$refusal = $refuse( $event );
			if ( $refusal !== null ) {
				return $refusal;
			}
		}

		$type = (string) $event['object_type'];
		$id   = (string) $event['object_id'];
		return ( new RecordedWrite( $this->log, $this->store ) )->record(
			$keyId,
			$route,
			$requestId,
			$type,
			$id,
			function () use ( $event, $type, $id, $eventId ) {
				$current = $this->store->read( $type, $id );
				if ( ! EventState::same( $current, $event['after'] ) ) {
					$body = self::fail( 409, 'changed_since_event', $eventId );
					$body['body']['object'] = $type . ':' . $id;
					$body['body']['detail'] = 'the object was changed after this event; reverting would overwrite that change';
					return $body;
				}
				try {
					$this->store->write( $type, $id, $event['before'] );
					$landed = EventState::same( $this->store->read( $type, $id ), $event['before'] );
				} catch ( \Throwable $e ) {
					$landed = false;
				}
				if ( ! $landed ) {
					try {
						$this->store->write( $type, $id, $current );
					} catch ( \Throwable $e ) {
						return self::fail( 500, 'revert_failed_restore_failed', $eventId );
					}
					return self::fail( 500, 'revert_failed', $eventId );
				}
				$created = $this->removeCreated( (array) ( $event['created'] ?? array() ) );
				if ( $created['failed'] !== array() ) {
					$out                     = self::fail( 500, 'revert_partial', $eventId );
					$out['body']['object']   = $type . ':' . $id;
					$out['body']['created']  = $created;
					return $out;
				}
				return array(
					'status' => 200,
					'body'   => array( 'ok' => true, 'status' => 'reverted', 'reverted_event' => $eventId, 'object' => $type . ':' . $id, 'created' => $created ),
				);
			},
			null,
			$now,
			$eventId
		);
	}

	/**
	 * Trash what the event created, except what a live post still uses.
	 *
	 * @param string[] $refs "type:id"
	 * @return array{removed:string[],kept:array<int,array{object:string,used_by:?array}>,failed:string[]}
	 */
	private function removeCreated( array $refs ): array {
		$out = array( 'removed' => array(), 'kept' => array(), 'failed' => array() );
		foreach ( $refs as $ref ) {
			$parts = explode( ':', (string) $ref, 2 );
			if ( count( $parts ) !== 2 || ! $this->store->supports( $parts[0] ) ) {
				$out['failed'][] = (string) $ref;
				continue;
			}
			$users = $this->store->usedBy( $parts[0], $parts[1] );
			if ( $users === null || $users !== array() ) {
				$out['kept'][] = array( 'object' => (string) $ref, 'used_by' => $users );
				continue;
			}
			try {
				$this->store->write( $parts[0], $parts[1], null );
				$out['removed'][] = (string) $ref;
			} catch ( \Throwable $e ) {
				$out['failed'][] = (string) $ref;
			}
		}
		return $out;
	}

	/** @return array{status:int,body:array} */
	private static function fail( int $status, string $error, int $eventId ): array {
		return array( 'status' => $status, 'body' => array( 'ok' => false, 'error' => $error, 'reason' => $error, 'target_event' => $eventId ) );
	}
}
