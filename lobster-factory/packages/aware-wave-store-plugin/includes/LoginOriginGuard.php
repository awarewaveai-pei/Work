<?php
/**
 * A password login must start on this site (W8, login CSRF). Without this, any page could POST a username and password
 * to wp-login.php or the WooCommerce login form and sign the visitor's browser in as the attacker's account; what the
 * visitor then buys or uploads lands in that account, and 進入 carries it to the product doors.
 * Every password login goes through wp_signon -> the `authenticate` filter, so one check covers wp-login.php and
 * /my-account/. Runs last (PHP_INT_MAX): core's username/password check at 20 overwrites an earlier WP_Error.
 * Only browser POSTs are judged: Google sign-in returns by GET (Nextend) and is untouched; API clients and XML-RPC send
 * neither header and pass. Sibling hosts (*.aware-wave.com, our own doors) are the same site.
 *
 * @package AwareWave\Store
 */

namespace AwareWave\Store;

final class LoginOriginGuard {

	/** true = a browser sent this POST from another site. @param array<string,mixed> $server $_SERVER */
	public static function crossSite( array $server, string $siteHost ): bool {
		if ( strtoupper( (string) ( $server['REQUEST_METHOD'] ?? '' ) ) !== 'POST' ) {
			return false;
		}
		$fetch = strtolower( trim( (string) ( $server['HTTP_SEC_FETCH_SITE'] ?? '' ) ) );
		if ( $fetch !== '' ) {
			return $fetch === 'cross-site';
		}
		// Browsers without Fetch Metadata: the Origin header. "null" = an opaque origin (sandboxed frame, data: page).
		$origin = trim( (string) ( $server['HTTP_ORIGIN'] ?? '' ) );
		if ( $origin === '' ) {
			return false;
		}
		$host = self::host( $origin );
		$site = strtolower( $siteHost );
		return $host === '' || ( $host !== $site && substr( $host, -strlen( '.' . $site ) ) !== '.' . $site );
	}

	public static function register(): void {
		add_filter(
			'authenticate',
			function ( $user ) {
				$site = self::host( home_url() );
				if ( $site !== '' && self::crossSite( $_SERVER, $site ) ) {
					return new \WP_Error( 'awstore_cross_site_login', '請在本站的登入頁登入。' );
				}
				return $user;
			},
			PHP_INT_MAX,
			1
		);
	}

	private static function host( string $url ): string {
		$host = parse_url( $url, PHP_URL_HOST ); // phpcs:ignore WordPress.WP.AlternativeFunctions -- no protocol-relative input
		return is_string( $host ) ? strtolower( $host ) : '';
	}
}
