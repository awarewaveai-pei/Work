<?php
/**
 * EventView — what GET /events shows a key. Invariant: an event's values are readable only by a key that could write
 * (and revert) that object NOW: a write key, and only for objects the bridge may still write ($writable; e.g. an option
 * taken off the allowlist since the event shows no values even to a write key). A read key gets who / when / route / object / state, never before or after: those can hold
 * an option's value (one later taken off the allowlist included) that no read route would show it.
 *
 * @package AwareWave\WpBridge\Events
 */

namespace AwareWave\WpBridge\Events;

use AwareWave\WpBridge\Auth\KeyRecord;

final class EventView {

	/**
	 * @param array<int,array<string,mixed>>  $events
	 * @param callable(array):bool|null       $writable whether the bridge may write this event's object today.
	 * @return array<int,array<string,mixed>>
	 */
	public static function forScope( array $events, string $scope, ?callable $writable = null ): array {
		return array_map(
			static function ( array $e ) use ( $scope, $writable ): array {
				if ( $scope === KeyRecord::SCOPE_WRITE && ( $writable === null || $writable( $e ) ) ) {
					return $e;
				}
				unset( $e['before'], $e['after'] );
				$e['values_hidden'] = true;
				return $e;
			},
			$events
		);
	}
}
