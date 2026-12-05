<?php
/**
 * B1: POST /option/{name} is default-deny; the allowlist option itself can never be written through the bridge.
 */

namespace AwareWave\WpBridge\Tests\Http;

use AwareWave\WpBridge\Http\OptionAllowlist;
use PHPUnit\Framework\TestCase;

final class OptionAllowlistTest extends TestCase {

	public function test_option_outside_the_list_is_refused(): void {
		$list = OptionAllowlist::fromStored( array( 'my_plugin_setting' ) );
		foreach ( array( 'siteurl', 'home', 'active_plugins', 'default_role', 'users_can_register' ) as $name ) {
			$this->assertFalse( $list->allows( $name ), $name . ' must be refused' );
		}
		$this->assertTrue( $list->allows( 'blogname' ) );
		$this->assertTrue( $list->allows( 'my_plugin_setting' ) );
	}

	public function test_allowlist_option_itself_is_never_writable(): void {
		// Even when an admin (or a stored value) names it, in any letter case.
		$list = new OptionAllowlist( array( OptionAllowlist::ADMIN_OPTION, 'AWBRIDGE_OPTION_ALLOWLIST', 'awbridge_schema_version' ) );
		$this->assertFalse( $list->allows( OptionAllowlist::ADMIN_OPTION ) );
		$this->assertFalse( $list->allows( 'AWBRIDGE_OPTION_ALLOWLIST' ) );
		$this->assertFalse( $list->allows( 'awbridge_schema_version' ) );
		$this->assertSame( array(), OptionAllowlist::parse( "awbridge_option_allowlist\nAwBridge_x" ) );
	}
}
