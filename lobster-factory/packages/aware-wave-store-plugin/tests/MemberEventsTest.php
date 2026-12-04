<?php
/**
 * WordPress deleted a user / changed an email (card M10): one signed event each, the right fields, queued through the
 * scheduler; a retry carries the same event_id.
 */

namespace AwareWave\Store\Tests;

use AwareWave\Store\HeldDelivery;
use AwareWave\Store\MemberEvents;
use AwareWave\Store\Settings;
use AwareWave\Store\Signature;
use PHPUnit\Framework\TestCase;

require_once __DIR__ . '/BillingFakes.php';

final class MemberEventsTest extends TestCase {

	const SECRET = 'awarewave-test-vector-secret-0123456789abcdef';

	/** @var list<array{0:int,1:array}> */
	private $queued = array();
	/** @var list<string> */
	private $logged = array();
	/** @var int */
	private $now = 1764064800;   // 2025-11-25T10:00:00Z

	/** @var list<array{0:string,1:string,2:string}> */
	private $mails = array();
	/** @var list<string> */
	private $seen = array();
	/** @var bool */
	private $mailFails = false;

	private function events( FakeHttp $http, bool $enabled = true ): MemberEvents {
		return new MemberEvents(
			new Settings( $enabled, 'https://app.aware-wave.com', self::SECRET, self::SECRET ),
			$http,
			function ( int $at, array $job ): void {
				$this->queued[] = array( $at, $job );
			},
			function () {
				return $this->now;   // int, or a float to drive the logout stamp's milliseconds
			},
			function ( string $line ): void {
				$this->logged[] = $line;
			},
			new HeldDelivery(
				function ( string $to, string $subject, string $body ) {
					$this->mails[] = array( $to, $subject, $body );
					return ! $this->mailFails;
				},
				function (): array {
					return $this->seen;
				},
				function ( array $ids ): void {
					$this->seen = $ids;
				}
			)
		);
	}

	/** Queue the event, then send every queued job once (the scheduler running them). @return list<array> bodies sent */
	private function drain( MemberEvents $ev, FakeHttp $http ): array {
		while ( $this->queued !== array() ) {
			$job = array_shift( $this->queued )[1];
			$ev->deliver( $job );
			if ( count( $http->requests ) > 5 ) {
				break;
			}
		}
		return array_map( function ( $r ) { return json_decode( $r['body'], true ); }, $http->requests );
	}

	public function test_a_deleted_user_is_one_signed_member_deleted_event(): void {
		$http = new FakeHttp( 200, '{"ok":true,"result":"deleted"}' );
		$ev   = $this->events( $http );
		$ev->onDeleteUser( 42 );
		$this->assertCount( 1, $this->queued );
		$this->assertSame( 0, $this->queued[0][0], 'as soon as possible' );
		$sent = $this->drain( $ev, $http );
		$this->assertCount( 1, $sent );
		$this->assertMatchesRegularExpression( '/^member_deleted:42:[0-9a-f]{24}$/', $sent[0]['event_id'] );
		$this->assertSame( array( 'kind' => 'member_deleted', 'wp_user_id' => 42, 'occurred_at' => '2025-11-25T10:00:00Z' ),
			array_diff_key( $sent[0], array( 'event_id' => 1 ) ) );
		$req = $http->requests[0];
		$this->assertSame( 'https://app.aware-wave.com/api/webhooks/awarewave-wp-member', $req['url'] );
		$this->assertSame( Signature::sign( $req['body'], self::SECRET ), $req['headers'][ Signature::PAYMENT_HEADER ] );
	}

	public function test_a_logout_is_one_signed_member_logged_out_event_sent_at_once_and_no_user_is_none(): void {
		$http = new FakeHttp( 200, '{"ok":true,"result":"logged_out","sessions_ended":2}' );
		$ev   = $this->events( $http );
		$ev->onLogout( 0 );
		$this->assertSame( array(), $http->requests, 'wp_logout without a user id sends nothing' );
		$ev->onLogout( 42 );
		$this->assertSame( array(), $this->queued, 'sent inside the logout request, not left for WP-Cron' );
		$this->assertSame( MemberEvents::LOGOUT_TIMEOUT, $http->requests[0]['timeout'] );
		$sent = array_map( function ( $r ) { return json_decode( $r['body'], true ); }, $http->requests );
		$this->assertCount( 1, $sent );
		$this->assertMatchesRegularExpression( '/^member_logged_out:42:[0-9a-f]{24}$/', $sent[0]['event_id'] );
		$this->assertSame( array( 'kind' => 'member_logged_out', 'wp_user_id' => 42, 'occurred_at' => '2025-11-25T10:00:00.000000Z' ),
			array_diff_key( $sent[0], array( 'event_id' => 1 ) ) );
		$this->assertSame( 'https://app.aware-wave.com/api/webhooks/awarewave-wp-member', $http->requests[0]['url'] );
	}

	public function test_the_logout_stamp_carries_microseconds_so_the_app_can_tell_a_login_just_before_from_one_just_after(): void {
		$http      = new FakeHttp( 200, '{"ok":true}' );
		$ev        = $this->events( $http );
		$this->now = 1764064800.25;
		$ev->onLogout( 42 );
		$this->assertSame( '2025-11-25T10:00:00.250000Z', json_decode( $http->requests[0]['body'], true )['occurred_at'] );
		$this->now = 1764064800.9999995;   // float rounding never carries into the next second
		$ev->onLogout( 42 );
		$this->assertMatchesRegularExpression( '/^2025-11-25T10:00:0[01]\.\d{6}Z$/', json_decode( $http->requests[1]['body'], true )['occurred_at'] );
	}

	public function test_a_logout_the_app_does_not_take_now_is_queued_as_the_same_event_and_held_while_off(): void {
		$http = new FakeHttp( null, '' );   // timeout
		$ev   = $this->events( $http );
		$ev->onLogout( 42 );
		$this->assertCount( 1, $this->queued, 'retried by the queue' );
		$this->assertSame( 1, $this->queued[0][1]['attempt'] );
		$this->assertSame( $http->requests[0]['body'], $this->queued[0][1]['body'], 'the same event, the same stamp' );
		$this->queued = array();
		$off          = $this->events( new FakeHttp( 200, '{}' ), false );
		$off->onLogout( 42 );
		$this->assertCount( 1, $this->queued, 'switch off: held, not dropped' );
		$this->assertTrue( \AwareWave\Store\HeldDelivery::isHeld( $this->queued[0][1] ) );
	}

	public function test_an_email_change_is_one_event_with_both_addresses_and_no_change_is_none(): void {
		$http = new FakeHttp( 200, '{"ok":true,"result":"audited"}' );
		$ev   = $this->events( $http );
		$ev->onEmailChange( 42, 'Owner@Soulful.tw', ' owner@soulful.tw ' );   // same address: nothing
		$ev->onEmailChange( 42, 'Owner@Soulful.tw', 'Boss@New.example' );
		$sent = $this->drain( $ev, $http );
		$this->assertCount( 1, $sent );
		$this->assertMatchesRegularExpression( '/^member_email_changed:42:[0-9a-f]{24}$/', $sent[0]['event_id'] );
		$this->assertSame(
			array( 'kind' => 'member_email_changed', 'wp_user_id' => 42, 'occurred_at' => '2025-11-25T10:00:00Z', 'old_email' => 'owner@soulful.tw', 'new_email' => 'boss@new.example' ),
			array_diff_key( $sent[0], array( 'event_id' => 1 ) )
		);
	}

	public function test_a_retryable_answer_resends_the_same_event_later_and_a_final_one_stops(): void {
		$http = new FakeHttp( 503, '{"ok":false,"error":"member_event_not_recorded"}' );
		$ev   = $this->events( $http );
		$ev->onDeleteUser( 42 );
		$first = array_shift( $this->queued )[1];
		$this->assertSame( 'retry', $ev->deliver( $first ) );
		$this->assertCount( 1, $this->queued );
		[ $at, $again ] = $this->queued[0];
		$this->assertGreaterThan( $this->now, $at, 'scheduled later, with backoff' );
		$this->assertSame( $first['body'], $again['body'], 'the same bytes, so the same event_id' );
		$this->assertSame( 1, $again['attempt'] );
		$http->status = 409;
		$http->body   = '{"ok":false,"error":"event_stale"}';
		$this->assertSame( 'final', $ev->deliver( array_shift( $this->queued )[1] ) );
		$this->assertSame( array(), $this->queued );
		$this->assertStringContainsString( 'refused', end( $this->logged ) );
	}

	public function test_switched_off_the_event_is_queued_and_held_not_sent_and_not_dropped(): void {
		$http = new FakeHttp( 200 );
		$ev   = $this->events( $http, false );
		$ev->onDeleteUser( 42 );
		$this->assertCount( 1, $this->queued, 'queued even while off' );
		$job = array_shift( $this->queued )[1];
		$this->assertSame( 'disabled', $ev->deliver( $job ) );
		$this->assertSame( array(), $http->requests );
		$this->assertCount( 1, $this->queued, 'tried again later, not dropped' );
		[ $at, $again ] = $this->queued[0];
		$this->assertSame( $this->now + HeldDelivery::HOLD_DELAY, $at );
		$this->assertSame( $job['body'], $again['body'] );
		// The same job comes back while still off: held again, logged only once.
		$this->assertSame( 'disabled', $ev->deliver( array_shift( $this->queued )[1] ) );
		$this->assertCount( 1, $this->queued );
		$this->assertCount( 1, $this->logged );
	}

	public function test_after_the_last_attempt_the_event_keeps_retrying_every_six_hours_with_one_alert(): void {
		$http = new FakeHttp( 503 );
		$ev   = $this->events( $http );
		$ev->onDeleteUser( 42 );
		$job            = array_shift( $this->queued )[1];
		$job['attempt'] = MemberEvents::MAX_ATTEMPTS - 1;
		$this->assertSame( 'gave_up', $ev->deliver( $job ) );
		$this->assertCount( 1, $this->mails );
		$this->assertCount( 1, $this->queued );
		[ $at, $tail ] = $this->queued[0];
		$this->assertSame( $this->now + HeldDelivery::TAIL_DELAY, $at );
		$this->assertSame( $job['body'], $tail['body'] );
		array_shift( $this->queued );
		$this->assertSame( 'gave_up', $ev->deliver( $tail ) );
		$this->assertCount( 1, $this->mails, 'one alert per event' );
		$this->assertCount( 1, $this->queued, 'still not dropped' );
	}

	public function test_resend_deleted_refuses_an_existing_user_and_queues_for_a_missing_one(): void {
		$ev = $this->events( new FakeHttp( 200 ) );
		$this->assertSame( 'user_exists', $ev->resendDeleted( 2, function ( int $id ): bool { return true; } ) );
		$this->assertSame( array(), $this->queued );
		$this->assertSame( 'queued', $ev->resendDeleted( 2, function ( int $id ): bool { return false; } ) );
		$this->assertCount( 1, $this->queued );
		$body = json_decode( $this->queued[0][1]['body'], true );
		$this->assertSame( array( 'member_deleted', 2 ), array( $body['kind'], $body['wp_user_id'] ) );
	}

	public function test_two_jobs_with_the_same_event_id_send_one_alert(): void {
		$ev   = $this->events( new FakeHttp( 503 ) );
		$base = array( 'event_id' => 'member_deleted:42:same', 'body' => '{}', 'attempt' => MemberEvents::MAX_ATTEMPTS - 1 );
		$ev->deliver( $base );
		$ev->deliver( $base );
		$this->assertCount( 1, $this->mails );
	}

	public function test_a_failed_mail_is_sent_again_on_the_next_tail_retry(): void {
		$ev   = $this->events( new FakeHttp( 503 ) );
		$base = array( 'event_id' => 'member_deleted:42:mail', 'body' => '{}', 'attempt' => MemberEvents::MAX_ATTEMPTS - 1 );
		$this->mailFails = true;
		$ev->deliver( $base );
		$this->assertCount( 1, $this->mails );
		$this->mailFails = false;
		$ev->deliver( array_shift( $this->queued )[1] );
		$this->assertCount( 2, $this->mails, 'not marked sent after a failed wp_mail' );
		$ev->deliver( array_shift( $this->queued )[1] );
		$this->assertCount( 2, $this->mails, 'marked once it went out' );
	}

	public function test_resend_deleted_fails_when_scheduling_fails_and_the_command_exits_with_an_error(): void {
		require_once __DIR__ . '/stubs/wp-cli.php';
		$ev = new MemberEvents(
			new Settings( true, 'https://app.aware-wave.com', self::SECRET, self::SECRET ),
			new FakeHttp( 200 ),
			function ( int $at, array $job ): bool {
				return false;
			},
			function (): int {
				return $this->now;
			},
			function ( string $line ): void {}
		);
		$this->assertSame( 'schedule_failed', $ev->resendDeleted( 2, function ( int $id ): bool { return false; } ) );
		$this->expectException( \RuntimeException::class );
		( new \AwareWave\Store\ResendDeletedCommand( $ev ) )( array( '2' ) );
	}
}
