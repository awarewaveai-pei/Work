<?php
/**
 * ObjectStore — reads and writes the whole revertible state of one object, for the event log (before/after) and
 * /revert. The state is what a revert restores and what decides "changed since the event", so it must hold every field
 * a bridge write can change on that object type (B4 adds fields when /post/update can change them).
 *
 * null = the object does not exist (an option that is not set, a post that is gone or in the trash).
 *
 * @package AwareWave\WpBridge\Events
 */

namespace AwareWave\WpBridge\Events;

interface ObjectStore {

	/** Whether objects of this type can be read and written back (revertible). */
	public function supports( string $objectType ): bool;

	/** @return array<string,mixed>|null */
	public function read( string $objectType, string $objectId ): ?array;

	/**
	 * Make the object hold $state exactly (null = make it not exist). Throws when the write fails.
	 *
	 * @param array<string,mixed>|null $state
	 */
	public function write( string $objectType, string $objectId, ?array $state ): void;

	/**
	 * Ids of live posts that still use this object (an image in their content or as their thumbnail), so a revert does not
	 * remove what another post shows. null = could not tell (the caller keeps the object).
	 *
	 * @return string[]|null
	 */
	public function usedBy( string $objectType, string $objectId ): ?array;
}
