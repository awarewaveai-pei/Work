<?php
/**
 * Direct entry (operator 2026-12-04: 「按進入就直達」): a press on My Account leaves a short-lived cookie with a random nonce
 * on the base domain and sends sha256(nonce) in the signed hand-off body; the door's /login/wp skips its two questions
 * only for the browser that holds the cookie. A link copied elsewhere still asks (login fixation, critic 2026-10-25 M).
 * Same cookie as next-admin lib/auth/door-bind.ts (name, path, lifetime): keep the two in step.
 * Only a site inside the door's domain can set it (aware-wave.com for app.aware-wave.com); elsewhere: no bind, questions.
 *
 * @package AwareWave\Store
 */

namespace AwareWave\Store;

final class DoorBind {

	const COOKIE  = '__Secure-aw_door_bind';   // __Secure-: never accepted from plain http (critic M1)
	const PATH    = '/login/wp';
	const SECONDS = 120;

	public static function nonce(): string {
		return rtrim( strtr( base64_encode( random_bytes( 32 ) ), '+/', '-_' ), '=' );
	}

	public static function hash( string $nonce ): string {
		return hash( 'sha256', $nonce );
	}

	/** The cookie domain: the target's parent (app.aware-wave.com -> aware-wave.com, as allowedRedirect), only when this
	 *  site's host is that domain or under it; '' otherwise (the browser would refuse the cookie). */
	public static function domain( string $siteUrl, string $target ): string {
		$site = strtolower( (string) parse_url( $siteUrl, PHP_URL_HOST ) );
		$host = strtolower( (string) parse_url( $target, PHP_URL_HOST ) );
		if ( $site === '' || $host === '' ) {
			return '';
		}
		$labels = explode( '.', $host );
		$parent = count( $labels ) >= 3 ? implode( '.', array_slice( $labels, 1 ) ) : $host;
		return ( $site === $parent || substr( $site, -strlen( '.' . $parent ) ) === '.' . $parent ) ? $parent : '';
	}

	/** @return array{expires:int,path:string,domain:string,secure:bool,httponly:bool,samesite:string} */
	public static function options( string $domain, int $now ): array {
		return array( 'expires' => $now + self::SECONDS, 'path' => self::PATH, 'domain' => $domain, 'secure' => true, 'httponly' => true, 'samesite' => 'Lax' );
	}
}
