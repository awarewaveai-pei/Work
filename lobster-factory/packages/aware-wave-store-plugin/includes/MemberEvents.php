<?php
/**
 * WordPress deleted a user or changed a user's email -> the app knows (ADR 021 G10, card M10). Every user, not only
 * members who linked to the app: the plugin cannot tell who did, the app decides (no member link = recorded, nothing to
 * undo). One signed event per change, POST <target>/api/webhooks/awarewave-wp-member:
 *   {kind:"member_deleted", wp_user_id, event_id, occurred_at}
 *   {kind:"member_email_changed", wp_user_id, old_email, new_email, event_id, occurred_at}
 *   {kind:"member_logged_out", wp_user_id, event_id, occurred_at}   (W8 single logout)
 * same signature and site header as the payment events (Settings::paymentHeaders). Sent through Action Scheduler like
 * the payment events (its own hook, so PaymentSender keeps its order notes), retried on PaymentSender::classify's rule
 * with PaymentSender::delay's backoff; a retry carries the same job, so the same event_id. The app answers the same
 * event_id with its first result and refuses an event older than the member's latest change (next-admin migration 0184).
 *
 * @package AwareWave\Store
 */

namespace AwareWave\Store;

final class MemberEvents {

	const ACTION       = 'awstore_send_member_event';
	const GROUP        = 'aware-wave-member-events';
	const PATH         = '/api/webhooks/awarewave-wp-member';
	const MAX_ATTEMPTS = PaymentSender::MAX_ATTEMPTS;
	/** seconds the logout page waits for the app (same host, ~0.1 s); longer = the queue retries it */
	const LOGOUT_TIMEOUT = 3;

	/** @var Settings */
	private $settings;
	/** @var HttpClient */
	private $http;
	/** @var callable(int,array):mixed at (0 = as soon as possible), job; false = not scheduled */
	private $schedule;
	/** @var callable():int */
	private $clock;
	/** @var callable():float seconds with a fraction: the logout stamp (an injected $clock drives it in tests) */
	private $preciseNow;
	/** @var callable(string):void */
	private $log;
	/** @var HeldDelivery */
	private $held;

	public function __construct( Settings $settings, HttpClient $http, ?callable $schedule = null, ?callable $clock = null, ?callable $log = null, ?HeldDelivery $held = null ) {
		$this->held     = $held ?? new HeldDelivery();
		$this->settings = $settings;
		$this->http     = $http;
		$this->clock      = $clock ?? 'time';
		$this->preciseNow = $clock !== null
			? function () use ( $clock ): float {
				return (float) call_user_func( $clock );
			}
			: function (): float {
				return microtime( true );
			};
		$this->log     = $log ?? function ( string $line ): void {
			error_log( $line ); // phpcs:ignore WordPress.PHP.DevelopmentFunctions -- the only trace of a dropped event
		};
		$this->schedule = $schedule ?? function ( int $at, array $job ): bool {
			$id = 0;
			if ( $at <= 0 && function_exists( 'as_enqueue_async_action' ) ) {
				$id = as_enqueue_async_action( self::ACTION, array( $job ), self::GROUP );
			} elseif ( $at > 0 && function_exists( 'as_schedule_single_action' ) ) {
				$id = as_schedule_single_action( $at, self::ACTION, array( $job ), self::GROUP );
			}
			if ( ! $id ) {
				call_user_func( $this->log, 'AwareWave: Action Scheduler unavailable or refused, member event ' . $job['event_id'] . ' not queued.' );
			}
			return (bool) $id;
		};
	}

	/** next-admin woo-billing.ts EVENT_ID shape. */
	public static function eventId( string $kind, int $userId ): string {
		return $kind . ':' . $userId . ':' . bin2hex( random_bytes( 12 ) );
	}

	private function stamp( string $kind, int $userId ): array {
		return array(
			'kind'        => $kind,
			'wp_user_id'  => $userId,
			'event_id'    => self::eventId( $kind, $userId ),
			'occurred_at' => gmdate( 'Y-m-d\TH:i:s\Z', (int) call_user_func( $this->clock ) ),
		);
	}

	/** @return array{event_id:string,body:string,attempt:int} */
	private static function job( array $body ): array {
		return array( 'event_id' => $body['event_id'], 'body' => (string) json_encode( $body, JSON_UNESCAPED_SLASHES ), 'attempt' => 0 );
	}

	/** @return bool false = the scheduler refused (a void test callable counts as scheduled) */
	private function queue( array $body ): bool {
		return false !== call_user_func( $this->schedule, 0, self::job( $body ) );
	}

	/**
	 * One-off for a user WordPress deleted while this plugin was not active (no event was ever made): the same event, the
	 * same signed route, the same app-side delete. Refused while the WP user still exists.
	 * @param callable(int):bool|null $exists
	 * @return string queued | user_exists | bad_id | schedule_failed
	 */
	public function resendDeleted( int $userId, ?callable $exists = null ): string {
		if ( $userId < 1 ) {
			return 'bad_id';
		}
		$exists = $exists ?? function ( int $id ): bool {
			return function_exists( 'get_userdata' ) && get_userdata( $id ) !== false;
		};
		if ( call_user_func( $exists, $userId ) ) {
			return 'user_exists';
		}
		return $this->queue( $this->stamp( 'member_deleted', $userId ) ) ? 'queued' : 'schedule_failed';
	}

	/** delete_user (single site) / wpmu_delete_user (multisite): only the id is sent. */
	public function onDeleteUser( $userId ): void {
		$uid = (int) $userId;
		if ( $uid > 0 ) {
			$this->queue( $this->stamp( 'member_deleted', $uid ) );
		}
	}

	/** profile_update: only a real change of address (case and spaces ignored) is an event. */
	public function onEmailChange( int $userId, string $oldEmail, string $newEmail ): void {
		$old = strtolower( trim( $oldEmail ) );
		$new = strtolower( trim( $newEmail ) );
		if ( $userId < 1 || $old === '' || $new === '' || $old === $new ) {
			return;
		}
		$this->queue( $this->stamp( 'member_email_changed', $userId ) + array( 'old_email' => $old, 'new_email' => $new ) );
	}

	/** wp_logout (WordPress 5.5+ passes the id): the member's app logins on every door and device end too (W8 single
	 *  logout; next-admin 0189). The app ends exactly the logins made before occurred_at, so the stamp carries
	 *  microseconds, the precision of auth.sessions.created_at: anything coarser keeps a login made just before the
	 *  logout or ends one made just after it (Codex 2026-12-04, rounds 1, 2 and 4).
	 *  Sent at once, inside the logout request (LOGOUT_TIMEOUT): queued, it waited for the next WP-Cron tick, which on
	 *  aware-wave.com runs only on a visitor's page view (2 min in the live test, 2026-12-04). deliver() keeps the queue's
	 *  rules for anything but done: a retryable answer is rescheduled, the switch off holds it (off = rollback, nothing
	 *  is sent; meanwhile a door login still in daily use lives up to the GoTrue timebox, 30 days -- accepted residual). */
	public function onLogout( $userId ): void {
		$uid = (int) $userId;
		if ( $uid < 1 ) {
			return;
		}
		$now  = (float) call_user_func( $this->preciseNow );
		$sec  = (int) floor( $now );
		$body = $this->stamp( 'member_logged_out', $uid );
		$body['occurred_at'] = gmdate( 'Y-m-d\TH:i:s', $sec ) . sprintf( '.%06dZ', min( 999999, (int) floor( ( $now - $sec ) * 1000000 ) ) );
		$this->deliver( self::job( $body ), self::LOGOUT_TIMEOUT );
	}

	/**
	 * One send. @param array{event_id:string,body:string,attempt:int} $job  $timeout = seconds the request may wait
	 * @return string done | retry | final | gave_up | disabled
	 */
	public function deliver( array $job, int $timeout = 15 ): string {
		$eventId = (string) ( $job['event_id'] ?? '' );
		$attempt = (int) ( $job['attempt'] ?? 0 );
		if ( ! $this->settings->enabled || ! $this->settings->paymentsReady() ) {
			// Kept, not dropped (also queued while off): sent once the switch is on / the key is set.
			if ( ! HeldDelivery::isHeld( $job ) ) {
				call_user_func( $this->log, 'AwareWave: switch off or key unset, member event ' . $eventId . ' held, sent once it is on.' );
			}
			[ $at, $held ] = HeldDelivery::hold( $job, (int) call_user_func( $this->clock ) );
			call_user_func( $this->schedule, $at, $held );
			return 'disabled';
		}
		$body = (string) ( $job['body'] ?? '' );
		$res  = $this->http->post( $this->settings->target . self::PATH, $this->settings->paymentHeaders( $body ), $body, $timeout );
		$out  = PaymentSender::classify( $res['status'] );
		if ( $out === 'done' ) {
			return 'done';
		}
		$why = $res['status'] === null ? 'network ' . substr( (string) $res['error'], 0, 120 ) : 'HTTP ' . (int) $res['status'];
		if ( $out === 'final' ) {
			call_user_func( $this->log, 'AwareWave: member event ' . $eventId . ' refused (' . $why . '), not retried.' );
			return 'final';
		}
		if ( $attempt + 1 >= self::MAX_ATTEMPTS ) {
			if ( empty( $job['tailed'] ) ) {
				call_user_func( $this->log, 'AwareWave: member event ' . $eventId . ' failed ' . self::MAX_ATTEMPTS . ' times (' . $why . '), retried every 6 h from now.' );
			}
			[ $at, $tail ] = $this->held->tail( $job, (int) call_user_func( $this->clock ), '會員事件', $why );
			call_user_func( $this->schedule, $at, $tail );
			return 'gave_up';
		}
		$job['attempt'] = $attempt + 1;
		call_user_func( $this->schedule, (int) call_user_func( $this->clock ) + PaymentSender::delay( $attempt ), $job );
		return 'retry';
	}

	public function register(): void {
		// Multisite: delete_user only removes the user from one site; the user is gone at wpmu_delete_user.
		add_action( function_exists( 'is_multisite' ) && is_multisite() ? 'wpmu_delete_user' : 'delete_user', array( $this, 'onDeleteUser' ), 10, 1 );
		add_action( 'wp_logout', array( $this, 'onLogout' ), 10, 1 );
		add_action(
			'profile_update',
			function ( $userId, $oldUser, $userdata = array() ) {
				$new = is_array( $userdata ) && isset( $userdata['user_email'] ) ? (string) $userdata['user_email'] : '';
				if ( $new === '' && function_exists( 'get_userdata' ) ) {
					$u   = get_userdata( (int) $userId );
					$new = $u ? (string) $u->user_email : '';
				}
				$old = is_object( $oldUser ) && isset( $oldUser->user_email ) ? (string) $oldUser->user_email : '';
				$this->onEmailChange( (int) $userId, $old, $new );
			},
			10,
			3
		);
	}
}
