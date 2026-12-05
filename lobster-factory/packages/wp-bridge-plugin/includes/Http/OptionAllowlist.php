<?php
/**
 * OptionAllowlist — which options POST /option/{name} may write. Default deny.
 *
 * Allowed = DEFAULTS (here, in code) + names the site admin adds in wp-admin (stored in the ADMIN_OPTION option, which
 * only a manage_options user can change). Never allowed, whatever the lists say: any option named awbridge_* -- the
 * bridge's own settings, the admin list itself included -- so a write key can never widen its own reach.
 * Before 0.26.0 any write key could set siteurl / active_plugins / default_role through this route.
 *
 * @package AwareWave\WpBridge\Http
 */

namespace AwareWave\WpBridge\Http;

final class OptionAllowlist {

	/** The wp-admin list: an array of option names (see AdminPage). */
	public const ADMIN_OPTION = 'awbridge_option_allowlist';

	/** Site text only. No repo caller writes /option today (grep 2026-12-05); the admin self-test signs blogname
	 * but never writes it. */
	public const DEFAULTS = array( 'blogname', 'blogdescription' );

	/** Prefix of the bridge's own options: never writable through the bridge. */
	public const RESERVED_PREFIX = 'awbridge_';

	/** Same shape the REST route accepts. */
	private const NAME_PATTERN = '/^[A-Za-z0-9_\-]{1,191}$/';

	/** @var array<string,true> */
	private $allowed = array();

	/** @param string[] $adminAdded names from ADMIN_OPTION (already parsed by fromStored()). */
	public function __construct( array $adminAdded ) {
		foreach ( array_merge( self::DEFAULTS, $adminAdded ) as $name ) {
			if ( is_string( $name ) && preg_match( self::NAME_PATTERN, $name ) ) {
				$this->allowed[ $name ] = true;
			}
		}
	}

	/** @param mixed $stored get_option( ADMIN_OPTION ) -- an array of names, or text with one name per line / comma. */
	public static function fromStored( $stored ): self {
		return new self( self::parse( $stored ) );
	}

	/**
	 * @param mixed $stored
	 * @return string[] valid, unique names; anything else is dropped.
	 */
	public static function parse( $stored ): array {
		if ( is_string( $stored ) ) {
			$stored = preg_split( '/[\s,]+/', $stored );
		}
		if ( ! is_array( $stored ) ) {
			return array();
		}
		$out = array();
		foreach ( $stored as $name ) {
			$name = is_string( $name ) ? trim( $name ) : '';
			if ( $name !== '' && preg_match( self::NAME_PATTERN, $name ) && ! self::isReserved( $name ) ) {
				$out[ $name ] = true;
			}
		}
		return array_keys( $out );
	}

	public function allows( string $name ): bool {
		if ( self::isReserved( $name ) ) {
			return false;
		}
		return isset( $this->allowed[ $name ] );
	}

	/** @return string[] */
	public function names(): array {
		return array_values( array_filter( array_keys( $this->allowed ), static function ( $n ) {
			return ! self::isReserved( $n );
		} ) );
	}

	private static function isReserved( string $name ): bool {
		// Case-folded: MySQL option_name compares case-insensitively, so AWBRIDGE_x is the same row as awbridge_x.
		return strpos( strtolower( $name ), self::RESERVED_PREFIX ) === 0;
	}
}
