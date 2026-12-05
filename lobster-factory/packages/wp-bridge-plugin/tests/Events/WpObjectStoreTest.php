<?php
/**
 * WpObjectStore reads every write back: an option write that silently did not land throws, so a revert answers 5xx
 * instead of success. WordPress's option functions are stubbed in WpObjectStore's own namespace (PHP resolves an
 * unqualified call there before the global one).
 */

namespace AwareWave\WpBridge\Events {

	use AwareWave\WpBridge\Tests\Events\FakeOptions;

	function get_option( $name, $default = false ) {
		return array_key_exists( $name, FakeOptions::$values ) ? FakeOptions::$values[ $name ] : $default;
	}

	function update_option( $name, $value ) {
		if ( FakeOptions::$failWrites || ( array_key_exists( $name, FakeOptions::$values ) && FakeOptions::$values[ $name ] === $value ) ) {
			return false; // WordPress: false both for a failed write and for an unchanged value.
		}
		FakeOptions::$values[ $name ] = $value;
		return true;
	}

	function delete_option( $name ) {
		if ( FakeOptions::$failWrites || ! array_key_exists( $name, FakeOptions::$values ) ) {
			return false;
		}
		unset( FakeOptions::$values[ $name ] );
		return true;
	}
}

namespace AwareWave\WpBridge\Tests\Events {

	use AwareWave\WpBridge\Events\ArrayEventLog;
	use AwareWave\WpBridge\Events\RecordedWrite;
	use AwareWave\WpBridge\Events\Reverter;
	use AwareWave\WpBridge\Events\WpObjectStore;
	use PHPUnit\Framework\TestCase;

	final class FakeOptions {
		/** @var array<string,mixed> */
		public static $values = array();
		/** @var bool */
		public static $failWrites = false;
	}

	final class WpObjectStoreTest extends TestCase {

		protected function setUp(): void {
			FakeOptions::$values     = array( 'blogname' => 'Old name' );
			FakeOptions::$failWrites = false;
		}

		public function test_rewriting_an_unchanged_option_is_not_a_failure(): void {
			( new WpObjectStore() )->write( 'option', 'blogname', array( 'value' => 'Old name' ) );
			$this->assertSame( 'Old name', FakeOptions::$values['blogname'] );
		}

		public function test_option_write_that_did_not_land_throws(): void {
			FakeOptions::$failWrites = true;
			$this->expectException( \RuntimeException::class );
			( new WpObjectStore() )->write( 'option', 'blogname', array( 'value' => 'New name' ) );
		}

		public function test_revert_whose_option_write_did_not_land_answers_5xx(): void {
			$log   = new ArrayEventLog();
			$store = new WpObjectStore();
			$out   = ( new RecordedWrite( $log, $store ) )->record(
				'k-write',
				'/aware-wave-bridge/v1/option/blogname',
				null,
				'option',
				'blogname',
				static function () {
					\AwareWave\WpBridge\Events\update_option( 'blogname', 'New name' );
					return array( 'status' => 200, 'body' => array( 'ok' => true ) );
				},
				null,
				1000
			);
			FakeOptions::$failWrites = true;

			$revert = ( new Reverter( $log, $store ) )->revert( (int) $out['body']['event_id'], 'k-write', '/aware-wave-bridge/v1/revert/1', null, 2000 );

			$this->assertGreaterThanOrEqual( 500, $revert['status'] );
			$this->assertFalse( $revert['body']['ok'] );
			$this->assertSame( 'New name', FakeOptions::$values['blogname'] );
		}
	}
}
