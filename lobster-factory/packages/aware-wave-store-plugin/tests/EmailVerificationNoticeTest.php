<?php
/**
 * The unverified-email prompts on My Account (1.5.2): the confirmed message, one notice per page, one escape of the
 * resend link.
 */

namespace AwareWave\Store\Tests;

use AwareWave\Store\EmailVerification;
use AwareWave\Store\MemberInvite;
use AwareWave\Store\MyAccountDoors;
use AwareWave\Store\Summary;
use PHPUnit\Framework\TestCase;

final class EmailVerificationNoticeTest extends TestCase {

	public function test_the_confirmed_message_does_not_promise_a_purchase(): void {
		$this->assertSame( '信箱已確認。', EmailVerification::VERIFIED_NOTICE );
	}

	public function test_an_unverified_page_carries_one_notice_and_the_doors_block_adds_none(): void {
		$notice = EmailVerification::unverifiedNoticeHtml( 'https://aware-wave.com/?awbridge_resend_verify=1&_wpnonce=n' );
		$doors  = MyAccountDoors::html(
			array( 'ok' => false, 'view' => Summary::UNVERIFIED, 'code' => 'email_unverified' ),
			array( 'form' => '/f', 'nonce' => '', 'back' => '/b', 'workspace' => true )
		);
		$this->assertSame( 1, substr_count( $notice . $doors, '重寄確認信' ) );
	}

	/**
	 * @runInSeparateProcess
	 * @preserveGlobalState disabled
	 */
	public function test_the_resend_href_is_escaped_once_and_keeps_its_nonce_parameter(): void {
		require_once __DIR__ . '/stubs/wp-resend-url.php';
		$html = EmailVerification::unverifiedNoticeHtml( EmailVerification::resendUrl() );
		$this->assertStringNotContainsString( '&amp;amp;', $html );
		$this->assertSame( 1, preg_match( '/href="([^"]*)"/', $html, $m ) );
		parse_str( (string) parse_url( html_entity_decode( $m[1] ), PHP_URL_QUERY ), $query );
		$this->assertArrayHasKey( '_wpnonce', $query );
		$this->assertSame( '1', $query['awbridge_resend_verify'] ?? null );
	}

	public function test_wordpress_verified_but_app_unverified_says_processing_without_a_link(): void {
		$out  = array( 'ok' => false, 'view' => Summary::UNVERIFIED, 'code' => 'email_unverified' );
		$ctx  = array( 'form' => '/f', 'nonce' => '', 'back' => '/b', 'workspace' => true );
		$html = MyAccountDoors::html( $out, $ctx + array( 'wp_verified' => true ) );
		$this->assertStringContainsString( '信箱確認處理中，請稍後重新整理。', $html );
		$this->assertStringNotContainsString( '重寄確認信', $html );
		$this->assertSame( '', MyAccountDoors::html( $out, $ctx + array( 'wp_verified' => false ) ), 'WordPress unverified: the page notice speaks' );
	}

	public function test_a_pending_invite_adds_a_resend_link_only_on_a_page_without_the_notice(): void {
		$state  = array( 'view' => MemberInvite::PENDING, 'code' => '', 'unit' => '' );
		$ctx    = array( 'account' => '/a', 'resend' => 'https://aware-wave.com/?r=1&_wpnonce=n', 'form' => '/f', 'nonce' => '' );
		$notice = EmailVerification::unverifiedNoticeHtml( $ctx['resend'] );
		$this->assertSame( 1, substr_count( $notice . MemberInvite::html( $state, $ctx + array( 'notice_shown' => true ) ), '重寄確認信' ), 'My Account page' );
		$this->assertSame( 1, substr_count( MemberInvite::html( $state, $ctx ), '重寄確認信' ), 'invite landing page' );
	}
}
