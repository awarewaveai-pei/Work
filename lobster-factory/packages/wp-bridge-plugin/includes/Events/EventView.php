<?php
/**
 * EventView — what GET /events shows a key. Invariant: an event's values are readable only by a key that could write
 * (and revert) that object. A read key gets who / when / route / object / state, never before or after: those can hold
 * an option's value (one later taken off the allowlist included) that no read route would show it.
 *
 * @package AwareWave\WpBridge\Events
 */

namespace AwareWave\WpBridge\Events;

use AwareWave\WpBridge\Auth\KeyRecord;

final class EventView {

	/**
	 * @param array<int,array<string,mixed>> $events
	 * @return array<int,array<string,mixed>>
	 */
	public static function forScope( array $events, string $scope ): array {
		if ( $scope === KeyRecord::SCOPE_WRITE ) {
			return $events;
		}
		return array_map(
			static function ( array $e ): array {
				unset( $e['before'], $e['after'] );
				$e['values_hidden'] = true;
				return $e;
			},
			$events
		);
	}
}
