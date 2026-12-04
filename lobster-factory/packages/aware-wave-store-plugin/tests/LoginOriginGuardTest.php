<?php
/**
 * W8 login CSRF: a browser POST from another site is refused; this site, its sibling doors, GET (Google's return) and
 * clients without browser headers pass.
 */

namespace AwareWave\Store\Tests;

use AwareWave\Store\LoginOriginGuard;
use PHPUnit\Framework\TestCase;

final class LoginOriginGuardTest extends TestCase {

	private function cross( array $server ): bool {
		return LoginOriginGuard::crossSite( $server, 'aware-wave.com' );
	}

	public function test_fetch_metadata_decides_when_present(): void {
		$this->assertTrue( $this->cross( array( 'REQUEST_METHOD' => 'POST', 'HTTP_SEC_FETCH_SITE' => 'cross-site', 'HTTP_ORIGIN' => 'https://aware-wave.com' ) ) );
		foreach ( array( 'same-origin', 'same-site', 'none' ) as $v ) {
			$this->assertFalse( $this->cross( array( 'REQUEST_METHOD' => 'POST', 'HTTP_SEC_FETCH_SITE' => $v, 'HTTP_ORIGIN' => 'https://evil.example' ) ), $v );
		}
	}

	public function test_without_fetch_metadata_the_origin_decides(): void {
		foreach ( array( 'https://evil.example', 'https://aware-wave.com.evil.example', 'https://evilaware-wave.com', 'null' ) as $o ) {
			$this->assertTrue( $this->cross( array( 'REQUEST_METHOD' => 'POST', 'HTTP_ORIGIN' => $o ) ), $o );
		}
		foreach ( array( 'https://aware-wave.com', 'https://AWARE-WAVE.com', 'https://social.aware-wave.com', 'https://www.aware-wave.com:443' ) as $o ) {
			$this->assertFalse( $this->cross( array( 'REQUEST_METHOD' => 'POST', 'HTTP_ORIGIN' => $o ) ), $o );
		}
	}

	public function test_get_and_headerless_clients_pass(): void {
		$this->assertFalse( $this->cross( array( 'REQUEST_METHOD' => 'GET', 'HTTP_SEC_FETCH_SITE' => 'cross-site' ) ), 'Google sign-in returns by GET' );
		$this->assertFalse( $this->cross( array( 'REQUEST_METHOD' => 'POST' ) ), 'XML-RPC / API client' );
		$this->assertFalse( $this->cross( array() ) );
	}
}
