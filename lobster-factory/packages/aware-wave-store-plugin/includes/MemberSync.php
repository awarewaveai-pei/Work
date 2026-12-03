<?php
/**
 * Member sync (M4, ADR 021 D3): next-admin lib/entitlements/member-crm-sync.ts tells this site which members belong to a
 * TEST unit. One way, app -> WordPress: POST /wp-json/aware-wave-store/v1/member-sync {members:[{wp_user_id, test}]}.
 * A TEST member gets the secondary role ROLE (its other roles stay); a member that is not TEST loses ROLE and nothing
 * else. Only a plain member is touched: roles include customer or subscriber and are all within {customer, subscriber,
 * ROLE}; anyone else (an administrator, an editor who is also a subscriber) is reported in `skipped`, never written and its email
 * never answered. A signature is accepted once (replay within the time window = 401), so an old request cannot put a
 * role back. Idempotent: a member already right is not written. The answer names each member's email, which the app uses
 * as the FluentCRM contact key (customer_identities keeps only the WordPress user id). Signed with the payment secret
 * under its own label, as Reconcile: a member-sync signature is never a payment-event or reconcile signature.
 * Rollback: remove_role( MemberSync::ROLE ).
 *
 * @package AwareWave\Store
 */

namespace AwareWave\Store;

final class MemberSync {

	const ROUTE_NS     = 'aware-wave-store/v1';
	const ROUTE        = '/member-sync';
	const TS_HEADER    = 'X-AwareWave-Member-Sync-Timestamp';
	const SIG_HEADER   = 'X-AwareWave-Member-Sync-Signature';
	const MAX_SKEW_SEC = 300;
	const MAX_MEMBERS  = 500;
	const ROLE         = 'aw_test';
	const ROLE_NAME    = 'TEST';
	/** The member roles: WooCommerce's customer (M7, checkout sign-up) and WordPress's default subscriber (an account made
	 *  before WooCommerce, e.g. aware-wave.com user 7). Neither holds a capability beyond read. */
	const MEMBER_ROLES = array( 'customer', 'subscriber' );

	public static function signature( string $secret, int $ts, string $body ): string {
		return base64_encode( hash_hmac( 'sha256', "awarewave-member-sync-v1\n{$ts}\n" . hash( 'sha256', $body ), $secret, true ) );
	}

	/** A member and nothing more (no capability beyond read): at least one MEMBER_ROLES role, every role within
	 *  MEMBER_ROLES + ROLE. An editor, shop manager or administrator who is also a member is not one. */
	public static function isPlainMember( array $roles ): bool {
		return array_intersect( self::MEMBER_ROLES, $roles ) !== array()
			&& array_diff( $roles, array_merge( self::MEMBER_ROLES, array( self::ROLE ) ) ) === array();
	}

	/**
	 * Accept a verified signature once: true the first time, false when it was already used within MAX_SKEW_SEC (after
	 * that the timestamp check refuses it anyway). Called only after verify, so unsigned noise writes nothing.
	 *
	 * @param callable(string):mixed|null            $get  get_transient
	 * @param callable(string,mixed,int):mixed|null  $set  set_transient
	 */
	public static function claim( string $signature, ?callable $get = null, ?callable $set = null ): bool {
		$key = 'awstore_msync_' . substr( hash( 'sha256', $signature ), 0, 32 );
		$get = $get ?? 'get_transient';
		$set = $set ?? 'set_transient';
		if ( $get( $key ) !== false ) {
			return false;
		}
		$set( $key, 1, 2 * self::MAX_SKEW_SEC );
		return true;
	}

	public static function verify( string $secret, int $ts, string $body, string $signature, int $now ): bool {
		if ( $secret === '' || $signature === '' || abs( $now - $ts ) > self::MAX_SKEW_SEC ) {
			return false;
		}
		return hash_equals( self::signature( $secret, $ts, $body ), $signature );
	}

	/**
	 * The request's members, or null when the body is not the documented shape.
	 *
	 * @return array<int,bool>|null wp_user_id => test
	 */
	public static function parse( string $body ): ?array {
		$data = json_decode( $body, true );
		if ( ! is_array( $data ) || ! isset( $data['members'] ) || ! is_array( $data['members'] ) || count( $data['members'] ) > self::MAX_MEMBERS ) {
			return null;
		}
		$out = array();
		foreach ( $data['members'] as $m ) {
			if ( ! is_array( $m ) || ! isset( $m['wp_user_id'], $m['test'] ) || ! is_bool( $m['test'] ) ) {
				return null;
			}
			$id = filter_var( $m['wp_user_id'], FILTER_VALIDATE_INT, array( 'options' => array( 'min_range' => 1 ) ) );
			if ( $id === false ) {
				return null;
			}
			$out[ (int) $id ] = $m['test'];
		}
		return $out;
	}

	/** The role exists while the store runs; add_role writes the roles option only the first time. */
	public static function ensureRole(): void {
		if ( function_exists( 'get_role' ) && function_exists( 'add_role' ) && ! get_role( self::ROLE ) ) {
			add_role( self::ROLE, self::ROLE_NAME, array( 'read' => true ) );
		}
	}

	/**
	 * Only a plain member (isPlainMember) is touched: any other user the request names (an administrator, also one who is
	 * a customer too, a shop manager) is neither given nor stripped of ROLE, only reported in `skipped`.
	 *
	 * @param array<int,bool>                $members
	 * @param callable(int):(object|false)|null $lookup  WordPress user by id (get_userdata); tests pass a fake
	 * @return array{users:list<array<string,mixed>>,missing:list<int>,skipped:list<int>}
	 */
	public static function apply( array $members, ?callable $lookup = null ): array {
		self::ensureRole();
		$lookup  = $lookup ?? 'get_userdata';
		$users   = array();
		$missing = array();
		$skipped = array();
		foreach ( $members as $id => $test ) {
			$user = $lookup( $id );
			if ( ! $user ) {
				$missing[] = $id;
				continue;
			}
			$roles = (array) $user->roles;
			if ( ! self::isPlainMember( $roles ) ) {
				$skipped[] = $id;
				continue;
			}
			$has     = in_array( self::ROLE, $roles, true );
			$changed = $has !== $test;
			if ( $test && ! $has ) {
				$user->add_role( self::ROLE );
			} elseif ( ! $test && $has ) {
				$user->remove_role( self::ROLE );
			}
			$users[] = array( 'wp_user_id' => $id, 'email' => strtolower( (string) $user->user_email ), 'test' => $test, 'changed' => $changed );
		}
		return array( 'users' => $users, 'missing' => $missing, 'skipped' => $skipped );
	}

	// ---- WordPress wiring ----

	public static function register( Settings $settings ): void {
		add_action( 'init', array( self::class, 'ensureRole' ) );
		add_action(
			'rest_api_init',
			function () use ( $settings ) {
				register_rest_route(
					self::ROUTE_NS,
					self::ROUTE,
					array(
						'methods'             => 'POST',
						// The signature is the authentication; WordPress users have nothing to do with it.
						'permission_callback' => '__return_true',
						'callback'            => function ( \WP_REST_Request $req ) use ( $settings ) {
							$body = (string) $req->get_body();
							$ts   = (int) $req->get_header( str_replace( '-', '_', strtolower( self::TS_HEADER ) ) );
							$sig  = (string) $req->get_header( str_replace( '-', '_', strtolower( self::SIG_HEADER ) ) );
							if ( ! self::verify( $settings->paymentsSecret, $ts, $body, $sig, time() ) ) {
								return new \WP_REST_Response( array( 'ok' => false, 'error' => 'unauthorized' ), 401 );
							}
							if ( ! self::claim( $sig ) ) {
								return new \WP_REST_Response( array( 'ok' => false, 'error' => 'replayed' ), 401 );
							}
							$members = self::parse( $body );
							if ( $members === null ) {
								return new \WP_REST_Response( array( 'ok' => false, 'error' => 'invalid_payload' ), 400 );
							}
							return new \WP_REST_Response( array( 'ok' => true ) + self::apply( $members ), 200 );
						},
					)
				);
			}
		);
	}
}
