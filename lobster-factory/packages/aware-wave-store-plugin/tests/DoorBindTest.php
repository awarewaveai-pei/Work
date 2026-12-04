<?php

namespace AwareWave\Store\Tests;

use AwareWave\Store\DoorBind;
use AwareWave\Store\MyAccountDoors;
use PHPUnit\Framework\TestCase;

/** Direct entry: the press cookie and the signed bind (next-admin lib/auth/door-bind.ts reads the same cookie). */
final class DoorBindTest extends TestCase {

	public function test_nonce_matches_the_door_pages_shape_and_bind_is_its_sha256_hex(): void {
		$n = DoorBind::nonce();
		$this->assertMatchesRegularExpression( '/^[A-Za-z0-9_-]{32,100}$/', $n );
		$this->assertNotSame( $n, DoorBind::nonce() );
		$this->assertSame( hash( 'sha256', $n ), DoorBind::hash( $n ) );
		$this->assertMatchesRegularExpression( '/^[0-9a-f]{64}$/', DoorBind::hash( $n ) );
	}

	public function test_cookie_domain_only_when_this_site_lives_in_the_doors_domain(): void {
		$this->assertSame( 'aware-wave.com', DoorBind::domain( 'https://aware-wave.com/', 'https://app.aware-wave.com' ) );
		$this->assertSame( 'aware-wave.com', DoorBind::domain( 'https://www.aware-wave.com/', 'https://app.aware-wave.com' ) );
		$this->assertSame( '', DoorBind::domain( 'https://shop.example/', 'https://app.aware-wave.com' ) );   // a reseller: no bind
		$this->assertSame( '', DoorBind::domain( 'https://evilaware-wave.com/', 'https://app.aware-wave.com' ) );
	}

	public function test_cookie_name_is_the_door_pages_secure_prefixed_name(): void {
		$this->assertSame( '__Secure-aw_door_bind', DoorBind::COOKIE );   // next-admin lib/auth/door-bind.ts DOOR_BIND_COOKIE
	}

	public function test_cookie_is_httponly_secure_lax_on_login_wp_for_120_seconds(): void {
		$this->assertSame(
			array( 'expires' => 1120, 'path' => '/login/wp', 'domain' => 'aware-wave.com', 'secure' => true, 'httponly' => true, 'samesite' => 'Lax' ),
			DoorBind::options( 'aware-wave.com', 1000 )
		);
	}

	public function test_body_carries_bind_only_when_given(): void {
		$this->assertArrayNotHasKey( 'bind', MyAccountDoors::body( 9, 'tarot', 1, 'n' ) );
		$this->assertSame( str_repeat( 'a', 64 ), MyAccountDoors::body( 9, 'tarot', 1, 'n', '', str_repeat( 'a', 64 ) )['bind'] );
	}
}
