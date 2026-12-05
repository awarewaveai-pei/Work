<?php
/**
 * EventState — the one JSON form of an ObjectStore state, used to store it and to compare two states.
 *
 * A state that does not come back identical from JSON (a PHP object inside an option, a float like 0.1+0.2) cannot be
 * restored byte for byte, so RecordedWrite records it as not revertible instead of reverting to something else.
 *
 * @package AwareWave\WpBridge\Events
 */

namespace AwareWave\WpBridge\Events;

final class EventState {

	private const FLAGS = JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION;

	/** @param mixed $state */
	public static function encode( $state ): string {
		$json = json_encode( $state, self::FLAGS );
		if ( ! is_string( $json ) ) {
			throw new \InvalidArgumentException( 'state is not JSON-encodable' );
		}
		return $json;
	}

	/** @return mixed */
	public static function decode( string $json ) {
		return json_decode( $json, true );
	}

	/** @param mixed $state */
	public static function roundTrips( $state ): bool {
		$json = json_encode( $state, self::FLAGS );
		return is_string( $json ) && json_decode( $json, true ) === $state;
	}

	/**
	 * @param mixed $a
	 * @param mixed $b
	 */
	public static function same( $a, $b ): bool {
		return self::roundTrips( $a ) && self::roundTrips( $b ) && self::encode( $a ) === self::encode( $b );
	}
}
