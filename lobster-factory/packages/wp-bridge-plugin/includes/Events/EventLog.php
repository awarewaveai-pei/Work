<?php
/**
 * EventLog — one row per bridge write (awbridge_events): who (key), which route, which object, the object's state before
 * and after, the request_id. The permanent record behind /revert/{event} and GET /events (IdempotentWrite's ledger keeps
 * request ids for 7 days only).
 *
 * Write-ahead: begin() stores a pending row with the before state BEFORE the write runs, complete() adds the after state,
 * complete(..., STATE_FAILED) keeps the row of a write that answered an error but left the object changed (after = the
 * state it left), abort() drops the row only when the object is provably unchanged. done and failed rows can be reverted.
 *
 * Event array shape (get / forObject):
 *   id:int, created_at:int, key_id:string, route:string, object_type:string, object_id:string, state:string,
 *   revertible:bool, reverts:?int, request_id:?string, before:mixed, after:mixed,
 *   created:string[] (other objects the write created, e.g. "attachment:12" for a sideloaded image; a revert removes them)
 * before/after are the ObjectStore state (null = the object did not exist); meaningful only when revertible.
 *
 * @package AwareWave\WpBridge\Events
 */

namespace AwareWave\WpBridge\Events;

interface EventLog {

	public const STATE_PENDING = 'pending';
	public const STATE_DONE    = 'done';
	public const STATE_FAILED  = 'failed';

	/**
	 * Store a pending event; returns its id.
	 *
	 * @param array{key_id:string,route:string,object_type:string,object_id:string,revertible:bool,reverts:?int,request_id:?string,before:mixed,created_at:int} $event
	 * @throws EventLogUnavailable
	 */
	public function begin( array $event ): int;

	/**
	 * Mark a pending event done (or failed) with the object id (known only now for a create) and the after state.
	 *
	 * @param mixed    $after
	 * @param string[] $created
	 * @throws EventLogUnavailable
	 */
	public function complete( int $id, string $objectId, $after, bool $revertible, string $state = self::STATE_DONE, array $created = array() ): void;

	/** Drop the pending row of a write that did not commit. */
	public function abort( int $id ): void;

	/**
	 * @return array<string,mixed>|null
	 * @throws EventLogUnavailable
	 */
	public function get( int $id ): ?array;

	/**
	 * Newest first.
	 *
	 * @return array<int,array<string,mixed>>
	 * @throws EventLogUnavailable
	 */
	public function forObject( string $objectType, string $objectId, int $limit ): array;
}
