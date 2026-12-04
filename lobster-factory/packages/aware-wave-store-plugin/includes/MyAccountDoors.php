<?php
/**
 * My Account 「進入」 buttons (ADR 017 4b-4, WordPress side). aware-wave.com members: the page draws what next-admin says
 * (Summary: POST <target>/api/auth/wp-summary -- unit, wallet, every product with its label and whether the member can
 * enter; blueprint §2A.4, ADR 021 G13), not WooCommerce orders. When the app cannot be read the page says so and keeps
 * only the workspace button; it never falls back to orders. A reseller site (key_id) has no summary yet and keeps the
 * order list (heldProducts). A press asks next-admin, server to server, POST <target>/api/auth/wp-handoff with
 * {wp_user_id, product_key, ts, nonce, bind?} signed by X-AwareWave-Handoff-Signature (its own secret,
 * aware_wave_handoff_secret; a reseller site adds key_id to the body and signs Ed25519 with aware_wave_handoff_keypair), and on {ok:true,url} sends the browser to that one-time door link. Whether the
 * member still holds the product is the server's call (403 product_not_held; the workspace, key "portal", needs no
 * product); the form's key is checked here against the summary, never trusted, and only for a member whose current
 * email is the verified one (EmailVerification).
 * Contract: next-admin lib/auth/sources/awarewave-wp.ts.
 *
 * @package AwareWave\Store
 */

namespace AwareWave\Store;

final class MyAccountDoors {

	const ACTION = 'awbridge_door';
	/** next-admin WORKSPACE_KEY: the member's workspace (portal launcher: every product, held or not). */
	const WORKSPACE = 'portal';
	const PATH   = '/api/auth/wp-handoff';
	const KEY    = '/^[a-z0-9][a-z0-9_.-]{0,99}$/';

	/** @return array{wp_user_id:int,product_key:string,ts:int,nonce:string,key_id?:string,bind?:string} key_id only on a
	 *  reseller site; bind = sha256 of the press cookie (DoorBind), only when this site can set it. */
	public static function body( int $userId, string $productKey, int $ts, string $nonce, string $keyId = '', string $bind = '' ): array {
		$body = array( 'wp_user_id' => $userId, 'product_key' => $productKey, 'ts' => $ts, 'nonce' => $nonce );
		if ( $keyId !== '' ) {
			$body['key_id'] = $keyId;
		}
		if ( $bind !== '' ) {
			$body['bind'] = $bind;
		}
		return $body;
	}

	/**
	 * The 「進入」 buttons, in order: the workspace first (aware-wave.com only: a seller's members have none here, the
	 * server refuses them), then each held product. render() and handle() read this one list. A product whose key was
	 * set to the reserved "portal" is never a door (next-admin reads that key as the workspace).
	 *
	 * @param array<string,string> $held product_key => name
	 * @return array<string,string>
	 */
	public static function doors( array $held, bool $reseller ): array {
		unset( $held[ self::WORKSPACE ] );
		return $reseller ? $held : array( self::WORKSPACE => '我的工作區' ) + $held;
	}

	/** Why a press is refused before any request is sent, or null. The member's CURRENT email must be the verified one
	 *  (EmailVerification): next-admin only knows the email it verified, so a member who changed it here and skipped the
	 *  confirmation mail would otherwise still enter (Codex 2026-10-30). */
	public static function refusal( bool $emailVerified, array $doors, string $key ): ?string {
		if ( ! $emailVerified ) {
			return 'email_unverified';
		}
		return isset( $doors[ $key ] ) ? null : 'not_offered';
	}

	/** Why a press by a member whose summary was read is refused before any request is sent, or null (aware-wave.com). The
	 *  workspace needs no product, so it never waits on the summary; a product key must be one the summary lists as enterable. */
	public static function pressRefusal( bool $emailVerified, ?array $summary, string $key ): ?string {
		if ( ! $emailVerified ) {
			return 'email_unverified';
		}
		if ( $key === self::WORKSPACE ) {
			return null;
		}
		if ( $summary === null || ( $summary['ok'] ?? false ) !== true ) {
			return 'unavailable';
		}
		return isset( Summary::held( $summary )[ $key ] ) ? null : 'not_offered';
	}

	public static function message( string $code ): string {
		if ( $code === 'email_unverified' ) {
			return '請先到信箱確認你的 email（我的帳號頁可重寄確認信）';
		}
		if ( $code === 'product_not_held' ) {
			return '尚未開通這個產品';
		}
		if ( $code === 'not_a_member' ) {
			return '你的工作區還在開通中：剛完成 email 確認請過幾分鐘再試；一直無法進入請聯絡我們';
		}
		return '暫時無法進入，請稍後再試';
	}

	/**
	 * The door link must be https on the target's own domain (app.aware-wave.com → *.aware-wave.com), so a
	 * misconfigured or hostile answer cannot send members elsewhere.
	 */
	public static function allowedRedirect( string $url, string $target ): bool {
		$u = parse_url( $url );
		$t = parse_url( $target );
		if ( ! is_array( $u ) || ! is_array( $t ) || empty( $u['host'] ) || empty( $t['host'] ) || ! empty( $u['user'] ) ) {
			return false;
		}
		if ( strtolower( $u['scheme'] ?? '' ) !== 'https' ) {
			return false;
		}
		$host   = strtolower( $u['host'] );
		$labels = explode( '.', strtolower( $t['host'] ) );
		$parent = count( $labels ) >= 3 ? implode( '.', array_slice( $labels, 1 ) ) : implode( '.', $labels );
		return $host === $parent || substr( $host, -strlen( '.' . $parent ) ) === '.' . $parent;
	}

	// Outside .awbridge (invite page) a button only gets a usable size, :where() = zero specificity so the theme's .button
	// wins (W5: a bare <button> is 13px). Inside .awbridge (My Account, 點數紀錄) the block draws itself from the theme
	// palette (Kadence --global-paletteN; another theme falls back to currentColor / transparent), at (0,2,0) so a theme's
	// `.button` rule does not repaint it. color-mix() lines repeat the plain value first for browsers without it.
	const CSS = '.awbridge-btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;min-width:44px;box-sizing:border-box}:where(.awbridge-btn){font:inherit;font-weight:600;line-height:1.2;padding:.5em 1.2em;border:1px solid currentColor;border-radius:4px;background:transparent;color:inherit;text-decoration:none;cursor:pointer}.awbridge-actions{display:flex;flex-wrap:wrap;gap:12px}'
		. '.awbridge{--aw-accent:var(--global-palette1,currentColor);--aw-accent-hi:var(--global-palette2,var(--aw-accent));--aw-strong:var(--global-palette3,currentColor);--aw-muted:var(--global-palette5,currentColor);--aw-line:var(--global-palette7,rgba(128,128,128,.3));--aw-card:var(--global-palette8,transparent);--aw-on-accent:var(--global-palette9,#fff);display:grid;gap:48px;margin:8px 0 32px}.awbridge *{box-sizing:border-box}.awbridge p{margin:0}.awbridge form{margin:0}'
		. '.awbridge-hero{position:relative;display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:28px 40px;padding:36px;border:1px solid var(--aw-line);border-radius:20px;background:var(--aw-card);background:radial-gradient(120% 150% at 0 0,color-mix(in srgb,var(--aw-accent) 13%,transparent),transparent 60%),var(--aw-card);overflow:hidden}.awbridge-hero:before{content:"";position:absolute;top:0;left:36px;right:36px;height:1px;background:linear-gradient(90deg,transparent,var(--aw-accent),transparent);opacity:.8}'
		. '.awbridge .awbridge-eyebrow{margin:0 0 16px;font-size:13px;letter-spacing:.08em;color:var(--aw-muted)}.awbridge-balance{display:flex;align-items:baseline;gap:12px}.awbridge-balance strong{font-size:clamp(52px,6vw,76px);line-height:.9;font-weight:700;letter-spacing:-.035em;font-variant-numeric:tabular-nums;color:var(--aw-strong)}.awbridge-balance span{font-size:15px;color:var(--aw-muted)}'
		. '.awbridge-cta{display:grid;justify-items:end;gap:14px}.awbridge-note,.awbridge-muted{font-size:13px;line-height:1.6;color:var(--aw-muted)}.awbridge-status{margin:0 0 24px}.awbridge-hello{margin:0 0 20px;font-size:14px;opacity:.72}'
		. '.awbridge .awbridge-btn{gap:8px;min-height:48px;padding:0 26px;border:1px solid var(--aw-accent);border-radius:999px;background:var(--aw-accent);color:var(--aw-on-accent);font:inherit;font-size:15px;font-weight:600;letter-spacing:.03em;line-height:1;text-decoration:none;cursor:pointer;box-shadow:none}.awbridge .awbridge-btn:hover{background:var(--aw-accent-hi);border-color:var(--aw-accent-hi);color:var(--aw-on-accent);transform:translateY(-1px);box-shadow:0 10px 28px -14px var(--aw-accent)}.awbridge .awbridge-btn:focus-visible{outline:2px solid var(--aw-accent);outline-offset:3px}'
		. '.awbridge .awbridge-btn-ghost{background:transparent;color:var(--aw-accent);border-color:var(--aw-accent);border-color:color-mix(in srgb,var(--aw-accent) 55%,transparent)}.awbridge .awbridge-btn-ghost:hover{background:var(--aw-accent);border-color:var(--aw-accent);color:var(--aw-on-accent)}'
		. '.awbridge-title{margin:0 0 20px;font-size:20px;font-weight:700;letter-spacing:.02em;color:var(--aw-strong)}.awbridge .awbridge-doors{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:16px}'
		. '.awbridge-card{display:flex;flex-direction:column;justify-content:space-between;gap:28px;min-height:160px;margin:0;padding:24px;border:1px solid var(--aw-line);border-radius:16px;background:var(--aw-card)}.awbridge-card.is-open:hover{border-color:var(--aw-accent);border-color:color-mix(in srgb,var(--aw-accent) 55%,var(--aw-line));transform:translateY(-2px)}.awbridge-card-text{display:grid;gap:10px}'
		. '.awbridge-name{font-size:17px;font-weight:600;line-height:1.4;color:var(--aw-strong)}.awbridge-label{display:flex;align-items:center;gap:8px;font-size:13px;line-height:1.5;color:var(--aw-muted)}.awbridge-label:before{content:"";flex:none;width:6px;height:6px;border-radius:50%;background:var(--aw-accent)}.awbridge-card.is-locked{background:transparent;border-style:dashed}.awbridge-card.is-locked .awbridge-name{color:var(--aw-muted)}.awbridge-card.is-locked .awbridge-label:before{background:var(--aw-muted);opacity:.5}'
		. '.awbridge-card .awbridge-btn{min-height:40px;padding:0 18px;font-size:14px}.awbridge-card.is-open .awbridge-btn:after{content:"\2192"}.awbridge-card.is-open .awbridge-btn:hover:after{transform:translateX(3px)}'
		. '.awbridge-ledger{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}.awbridge-ledger th{padding:0 12px 12px;border-bottom:1px solid var(--aw-line);font-size:12px;font-weight:600;letter-spacing:.08em;text-align:left;color:var(--aw-muted)}.awbridge-ledger td{padding:14px 12px;border-bottom:1px solid var(--aw-line);text-align:left;color:var(--aw-strong)}.awbridge-ledger td:first-child{color:var(--aw-muted);white-space:nowrap}.awbridge-ledger th:last-child,.awbridge-ledger td:last-child{white-space:nowrap;text-align:right}.awbridge-ledger .is-credit{color:var(--aw-accent)}'
		. '@media (prefers-reduced-motion:no-preference){.awbridge .awbridge-btn{transition:background-color .2s,border-color .2s,color .2s,transform .2s,box-shadow .2s}.awbridge-card{transition:border-color .2s,transform .2s}.awbridge-card.is-open .awbridge-btn:after{transition:transform .2s}}@media (max-width:640px){.awbridge{gap:36px}.awbridge-hero{padding:28px 22px;align-items:flex-start}.awbridge-hero:before{left:22px;right:22px}.awbridge-cta{justify-items:start}.awbridge-doors{grid-template-columns:1fr}.awbridge-card{min-height:0}}';

	private static function e( string $text ): string {
		return htmlspecialchars( $text, ENT_QUOTES, 'UTF-8' );
	}

	private static function pressForm( string $formUrl, string $nonceHtml, string $key, string $button, string $look = '' ): string {
		return '<form method="post" action="' . self::e( $formUrl ) . '">' . $nonceHtml
			. '<input type="hidden" name="action" value="' . self::e( self::ACTION ) . '">'
			. '<input type="hidden" name="product_key" value="' . self::e( $key ) . '">'
			. '<button type="submit" class="button awbridge-btn' . ( $look !== '' ? ' ' . self::e( $look ) : '' ) . '">' . self::e( $button ) . '</button></form>';
	}

	private static function link( string $href, string $text, string $look = 'awbridge-btn-ghost' ): string {
		return '<a class="button awbridge-btn ' . $look . '" href="' . self::e( $href ) . '">' . self::e( $text ) . '</a>';
	}

	/**
	 * The whole My Account block for one Summary::fetch() answer. Every word of a product row comes from the app's answer;
	 * the fixed words are the page's own frame and the table of refusals in the route header. Everything is escaped here.
	 *
	 * @param array{ok:bool,data?:array,view?:string,code?:string} $outcome
	 * @param array{form:string,nonce:string,back:string,workspace:bool} $ctx nonce = the nonce field's html
	 */
	public static function html( array $outcome, array $ctx ): string {
		$style = '<style>' . self::CSS . '</style>';
		if ( ( $outcome['ok'] ?? false ) !== true ) {
			$view = (string) ( $outcome['view'] ?? Summary::FALLBACK );
			if ( $view === Summary::HIDDEN ) {
				return '';
			}
			if ( $view === Summary::UNVERIFIED ) {
				// WordPress still unverified: the page already shows EmailVerification::unverifiedNoticeHtml() -- one notice per page.
				// WordPress verified but the app not yet synced: nothing else speaks, so say so (no resend link).
				return ( $ctx['wp_verified'] ?? false ) ? '<p class="awbridge-status">信箱確認處理中，請稍後重新整理。</p>' : '';
			}
			if ( $view === Summary::UNLINKED ) {
				return '<p class="awbridge-status">尚未連結，請聯絡我們</p>';
			}
			// the app could not be read: say so, keep the workspace, offer a refresh -- never a list built from orders
			return $style . '<section class="awbridge"><div class="awbridge-hero"><div><h3 class="awbridge-title">我的 AwareWave 產品</h3>'
				. '<p class="awbridge-note">暫時讀不到你的產品清單。</p></div><div class="awbridge-actions">'
				. ( $ctx['workspace'] ? self::pressForm( $ctx['form'], $ctx['nonce'], self::WORKSPACE, '進入我的工作台' ) : '' )
				. self::link( $ctx['back'], '重新整理' ) . '</div></div></section>';
		}
		$data = $outcome['data'];
		if ( $data['products'] === array() && ! $ctx['workspace'] ) {
			return '';
		}
		if ( $data['products'] === array() ) {
			return '<p class="awbridge-status">尚未連結，請聯絡我們</p>';
		}
		$role = $data['role'] ?? '';
		$buy  = $role === 'manager' && ! empty( $data['buy_url'] ) ? (string) $data['buy_url'] : '';
		// the wallet and the two main buttons; a seller's site has neither (no unit, no workspace) and starts at the list
		$wallet = $data['unit'] === '' ? '' : '<div><p class="awbridge-eyebrow">單位：' . self::e( $data['unit'] ) . '</p><p class="awbridge-balance"><strong>'
			. self::e( number_format( (float) $data['balance'] ) ) . '</strong><span>點數' . ( $data['frozen'] ? '（凍結中）' : '' ) . '</span></p></div>';
		$actions = ( $ctx['workspace'] ? self::pressForm( $ctx['form'], $ctx['nonce'], self::WORKSPACE, '進入我的工作台' ) : '' ) . ( $buy !== '' ? self::link( $buy, '購買點數' ) : '' );
		$notes   = ( $ctx['workspace'] ? '<p class="awbridge-note">所有產品、作品和點數都在這裡</p>' : '' ) . ( $role === 'member' ? '<p class="awbridge-note">點數不夠時，請通知單位管理者購買</p>' : '' );
		$out     = $style . '<section class="awbridge">';
		if ( $wallet . $actions . $notes !== '' ) {
			$out .= '<div class="awbridge-hero">' . $wallet . '<div class="awbridge-cta">' . ( $actions !== '' ? '<div class="awbridge-actions">' . $actions . '</div>' : '' ) . $notes . '</div></div>';
		}
		$out .= '<div><h3 class="awbridge-title">我的 AwareWave 產品</h3><ul class="awbridge-doors">';
		// what the member can open first, then the rest, each in the app's own order
		$rows = array_merge( array_filter( $data['products'], function ( $p ) { return $p['can_enter']; } ), array_filter( $data['products'], function ( $p ) { return ! $p['can_enter']; } ) );
		foreach ( $rows as $p ) {
			$action = $p['can_enter'] ? self::pressForm( $ctx['form'], $ctx['nonce'], $p['key'], '進入', 'awbridge-btn-ghost' )
				: ( $buy !== '' && ! empty( $p['opens_by_credits'] ) ? self::link( $buy, '購買點數開通' ) : ( empty( $p['opens_by_credits'] ) ? '<span class="awbridge-muted">尚未開放購買</span>' : '' ) );
			$out .= '<li class="awbridge-card ' . ( $p['can_enter'] ? 'is-open' : 'is-locked' ) . '"><div class="awbridge-card-text"><span class="awbridge-name">' . self::e( $p['name'] ) . '</span>'
				. ( $p['label'] !== '' ? '<span class="awbridge-label">' . self::e( $p['label'] ) . '</span>' : '' ) . '</div>'
				. ( $action !== '' ? '<div>' . $action . '</div>' : '' ) . '</li>';
		}
		return $out . '</ul></div></section>';
	}

	// ---- WordPress wiring ----

	/** @var Settings */
	private $settings;
	/** @var Shop */
	private $shop;
	/** @var HttpClient */
	private $http;
	/** @var Summary */
	private $summary;

	public function __construct( Settings $settings, Shop $shop, HttpClient $http, Summary $summary ) {
		$this->settings = $settings;
		$this->shop     = $shop;
		$this->http     = $http;
		$this->summary  = $summary;
	}

	public function register(): void {
		add_action( 'woocommerce_account_dashboard', array( $this, 'render' ) );
		add_action( 'admin_post_' . self::ACTION, array( $this, 'handle' ) );
	}

	/** Reseller sites only (their summary is not specified yet).
	 *  @return array<string,string> product_key => product name, from the member's paid orders. */
	private function heldProducts( int $userId ): array {
		$found  = array();
		$orders = wc_get_orders( array( 'customer_id' => $userId, 'status' => array( 'wc-processing', 'wc-completed' ), 'limit' => 200 ) );
		foreach ( $orders as $order ) {
			foreach ( $order->get_items( 'line_item' ) as $item ) {
				$key = $this->shop->productMeta( (int) $item->get_product_id() )['product_key'];
				if ( preg_match( self::KEY, $key ) && ! isset( $found[ $key ] ) ) {
					$found[ $key ] = (string) $item->get_name();
				}
			}
		}
		return $found;
	}

	public function render(): void {
		$uid = get_current_user_id();
		if ( $uid < 1 || ! $this->settings->handoffReady() ) {
			return;
		}
		$reseller   = $this->settings->isReseller();
		$wpVerified = EmailVerification::isUserVerified( $uid );
		if ( ! $wpVerified ) {
			$outcome = array( 'ok' => false, 'view' => Summary::UNVERIFIED, 'code' => 'email_unverified' );
		} elseif ( $reseller ) {
			$rows = array();
			foreach ( self::doors( $this->heldProducts( $uid ), true ) as $key => $name ) {
				$rows[] = array( 'key' => $key, 'name' => $name, 'label' => '', 'can_enter' => true );
			}
			$outcome = array( 'ok' => true, 'data' => array( 'unit' => '', 'balance' => 0, 'frozen' => false, 'products' => $rows ) );
		} else {
			$outcome = $this->summary->fetch( $uid );
		}
		echo self::html(
			$outcome,
			array(
				'form'      => admin_url( 'admin-post.php' ),
				'nonce'     => wp_nonce_field( self::ACTION, '_wpnonce', true, false ),
				'back'      => function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'myaccount' ) : home_url( '/' ),
				'workspace' => ! $reseller,
				'wp_verified' => $wpVerified,
			)
		); // phpcs:ignore WordPress.Security.EscapeOutput -- html() escapes every value
	}

	public function handle(): void {
		$back = function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'myaccount' ) : home_url( '/' );
		$uid  = get_current_user_id();
		if ( $uid < 1 || ! check_admin_referer( self::ACTION ) ) {
			wp_safe_redirect( $back );
			exit;
		}
		$key      = sanitize_text_field( wp_unslash( $_POST['product_key'] ?? '' ) );
		$verified = EmailVerification::isUserVerified( $uid );
		if ( ! $this->settings->handoffReady() ) {
			$why = 'not_offered';
		} elseif ( $this->settings->isReseller() ) {
			// the key is checked against the member's orders on a seller's site (no summary there yet)
			$why = self::refusal( $verified, self::doors( $this->heldProducts( $uid ), true ), $key );
		} else {
			// the form's key is only ever checked against the app's summary (the workspace needs none)
			$why = self::pressRefusal( $verified, $verified && $key !== self::WORKSPACE ? $this->summary->fetch( $uid ) : null, $key );
		}
		if ( $why !== null ) {
			$this->fail( $why, $back );
		}
		$bindNonce  = DoorBind::nonce();
		$bindDomain = DoorBind::domain( home_url( '/' ), $this->settings->target );
		$bind       = $bindDomain !== '' ? DoorBind::hash( $bindNonce ) : '';
		$res  = $this->settings->handoffPost( $this->http, self::PATH, self::body( $uid, $key, time(), bin2hex( random_bytes( 16 ) ), $this->settings->keyId, $bind ) );
		$json = json_decode( $res['body'], true );
		$url  = is_array( $json ) && ( $json['ok'] ?? false ) === true && is_string( $json['url'] ?? null ) ? $json['url'] : '';
		if ( $res['status'] === 200 && $url !== '' && self::allowedRedirect( $url, $this->settings->target ) ) {
			$host = strtolower( (string) parse_url( $url, PHP_URL_HOST ) );
			add_filter(
				'allowed_redirect_hosts',
				function ( $hosts ) use ( $host ) {
					$hosts[] = $host;
					return $hosts;
				}
			);
			if ( $bind !== '' && ! headers_sent() ) {
				// this browser pressed: the door lets it straight in (DoorBind); the link alone still asks
				setcookie( DoorBind::COOKIE, $bindNonce, DoorBind::options( $bindDomain, time() ) );
			}
			wp_safe_redirect( $url, 302 );
			exit;
		}
		$this->fail( is_array( $json ) && is_string( $json['error'] ?? null ) ? $json['error'] : 'unavailable', $back );
	}

	private function fail( string $code, string $back ): void {
		if ( function_exists( 'wc_add_notice' ) ) {
			wc_add_notice( self::message( $code ), 'error' );
		}
		wp_safe_redirect( $back );
		exit;
	}
}
