<?php
/**
 * The WordPress URL helpers EmailVerification::resendUrl() calls, behaving like the real ones: add_query_arg() does not
 * escape, wp_nonce_url() returns an already-escaped URL (esc_html over the result). Loaded only inside a separate process.
 */

function home_url( $path = '' ) {
	return 'https://aware-wave.com' . $path;
}

function wp_create_nonce( $action = -1 ) {
	return 'abc123def4';
}

function add_query_arg( ...$params ): string {
	// both real forms: ( array, url ) and ( key, value, url )
	$args = is_array( $params[0] ) ? $params[0] : array( $params[0] => $params[1] );
	$url  = (string) end( $params );
	return $url . ( strpos( $url, '?' ) === false ? '?' : '&' ) . http_build_query( $args );
}

function wp_nonce_url( string $url, $action = -1, string $name = '_wpnonce' ): string {
	return htmlspecialchars( add_query_arg( array( $name => wp_create_nonce( $action ) ), $url ), ENT_QUOTES, 'UTF-8' );
}
