<?php
/**
 * Setting links_new_tab: off by default, only an explicit tick (or stored true) turns it on.
 */

namespace AwareWave\Oracle\Tests;

use AwareWave\Oracle\Settings\Normalize;
use PHPUnit\Framework\TestCase;

final class NewTabUnitTest extends TestCase {
	public function test_off_unless_ticked(): void {
		$this->assertFalse( Normalize::settings( array() )['links_new_tab'] );
		$this->assertFalse( Normalize::settings( array( 'links_new_tab' => 'yes' ) )['links_new_tab'] );
		$this->assertTrue( Normalize::settings( array( 'links_new_tab' => '1' ) )['links_new_tab'] );
		$this->assertTrue( Normalize::settings( array( 'links_new_tab' => true ) )['links_new_tab'] );
	}
}
