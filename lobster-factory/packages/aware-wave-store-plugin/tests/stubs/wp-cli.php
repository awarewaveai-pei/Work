<?php
/** WP_CLI just enough for ResendDeletedCommand: error() throws like the real one exits non-zero. */

if ( ! class_exists( 'WP_CLI' ) ) {
	final class WP_CLI {
		/** @var list<string> */
		public static $out = array();

		public static function success( $m ) {
			self::$out[] = 'success: ' . $m;
		}

		public static function error( $m ) {
			throw new \RuntimeException( (string) $m );
		}
	}
}
