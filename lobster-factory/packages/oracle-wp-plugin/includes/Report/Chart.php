<?php
/**
 * The chart part of a Zi Wei deep report (engine lib/ziwei/reportChart.ts, schema "ziwei-chart/1"; WP-free):
 * computed by the engine from the member's own chart, never by a model. The paid report page shows the hero, the
 * stats, each palace's stars, the decade line and the interactive chart from it, so a member never sees the
 * sample person's chart next to their own text.
 *
 * clean(): shape check only (strings capped, lists capped, no other keys); every output path escapes.
 * field(): the plain-text values the page puts inside its own Kadence blocks ([aw_oracle_report_field]).
 *
 * @package AwareWave\Oracle\Report
 */

namespace AwareWave\Oracle\Report;

final class Chart {

	const SCHEMA = 'ziwei-chart/1';
	const SEP    = '　·　';

	/**
	 * @param mixed $in
	 * @return array<string,mixed>|null null = not a chart (the report is still shown; chart fields stay empty)
	 */
	public static function clean( $in ): ?array {
		if ( ! is_array( $in ) || ( $in['schema'] ?? null ) !== self::SCHEMA || ! is_array( $in['palaces'] ?? null ) || count( $in['palaces'] ) !== 12 ) {
			return null;
		}
		$out = self::walk( $in, 0 );
		return is_array( $out ) ? $out : null;
	}

	/** @param mixed $v */
	private static function walk( $v, int $depth ) {
		if ( is_string( $v ) ) {
			return mb_substr( $v, 0, 400, 'UTF-8' );
		}
		if ( is_int( $v ) ) {
			return $v;
		}
		if ( ! is_array( $v ) || $depth > 5 || count( $v ) > 80 ) {
			return null;
		}
		$out = array();
		foreach ( $v as $k => $x ) {
			if ( ! is_int( $k ) && ! preg_match( '/^[a-zA-Z_]{1,20}$/', (string) $k ) ) {
				continue;
			}
			$c = self::walk( $x, $depth + 1 );
			if ( $c !== null ) {
				$out[ $k ] = $c;
			}
		}
		return $out;
	}

	/**
	 * Fields (palace keys = the slot list's palace keys: ming, fude, …):
	 *   hero.title            天府坐命 (命無主星 when the life palace has no major star)
	 *   ming.stars            天府
	 *   body.palace           福德宮
	 *   now.decade / now.age / now.year / now.label   夫妻宮 / 26–35 / 僕役宮 / 26–35歲・夫妻宮
	 *   palace.<key>.name|ganzhi|chips|age|now_tag (now_tag = 這十年走到這裡 on the current decade's palace)
	 *   decade.<n>.age|years|palace   (n from 1, as the engine's decade list)
	 *   decade.<n>.now        "　（現在）" for the decade the member is in, else ''
	 *   pattern.<n>.name|text
	 *
	 * @param array<string,mixed>   $chart  Chart::clean output
	 * @param array<string,string>  $palaceNames slot-list palace key → name (命宮, 福德, …)
	 */
	public static function field( array $chart, string $field, array $palaceNames ): string {
		$p = explode( '.', $field );
		switch ( $p[0] ) {
			case 'hero':
				$stars = self::strings( $chart['ming']['stars'] ?? array() );
				return $stars ? implode( '、', $stars ) . '坐命' : '命無主星';
			case 'ming':
				return implode( '、', self::strings( $chart['ming']['stars'] ?? array() ) );
			case 'body':
				return self::str( $chart['body']['palace'] ?? '' );
			case 'now':
				$now = (array) ( $chart['now'] ?? array() );
				if ( ( $p[1] ?? '' ) === 'label' ) {
					return self::str( $now['age'] ?? '' ) . '歲・' . self::str( $now['decade'] ?? '' );
				}
				return self::str( $now[ $p[1] ?? '' ] ?? '' );
			case 'palace':
				$name = $palaceNames[ $p[1] ?? '' ] ?? '';
				$pal  = $name === '' ? null : self::palace( $chart, $name );
				return $pal === null ? '' : self::palaceField( $chart, $pal, $p[2] ?? '' );
			case 'decade':
				$d = self::nth( $chart['decades'] ?? array(), $p[1] ?? '' );
				if ( $d !== null && ( $p[2] ?? '' ) === 'now' ) {
					return ( $d['palace'] ?? '-' ) === ( $chart['now']['decade'] ?? '' ) ? '　（現在）' : '';
				}
				return $d === null ? '' : self::str( $d[ $p[2] ?? '' ] ?? '' );
			case 'pattern':
				$d = self::nth( $chart['patterns'] ?? array(), $p[1] ?? '' );
				return $d === null ? '' : self::str( $d[ $p[2] ?? '' ] ?? '' );
		}
		return '';
	}

	/** 1-based place of the current decade in the decade list; 0 = none. */
	public static function nowDecade( array $chart ): int {
		foreach ( (array) ( $chart['decades'] ?? array() ) as $i => $d ) {
			if ( is_array( $d ) && ( $d['palace'] ?? '-' ) === ( $chart['now']['decade'] ?? '' ) ) {
				return (int) $i + 1;
			}
		}
		return 0;
	}

	/** @return array<string,mixed>|null */
	public static function palace( array $chart, string $name ): ?array {
		$full = substr( $name, -3 ) === '宮' ? $name : $name . '宮';
		foreach ( (array) ( $chart['palaces'] ?? array() ) as $pal ) {
			if ( is_array( $pal ) && ( $pal['name'] ?? '' ) === $full ) {
				return $pal;
			}
		}
		return null;
	}

	private static function palaceField( array $chart, array $pal, string $what ): string {
		switch ( $what ) {
			case 'name':
				return self::str( $pal['name'] ?? '' );
			case 'ganzhi':
				return self::str( $pal['stem'] ?? '' ) . self::str( $pal['branch'] ?? '' );
			case 'age':
				return self::str( $pal['age'] ?? '' );
			case 'chips':
				$chips = array();
				foreach ( (array) ( $pal['main'] ?? array() ) as $s ) {
					if ( is_array( $s ) ) {
						$b       = self::str( $s['bright'] ?? '' );
						$chips[] = self::str( $s['name'] ?? '' ) . ( $b !== '' ? '（' . $b . '）' : '' ) . self::str( $s['hua'] ?? '' );
					}
				}
				if ( ! $chips ) {
					$chips[] = '無主星，借對宮';
				}
				foreach ( self::strings( $pal['aux'] ?? array() ) as $a ) {
					$chips[] = $a;
				}
				return implode( self::SEP, $chips );
			case 'now_tag':
				// the page tags the palace of the current decade only
				return ( $chart['now']['decade'] ?? '' ) === ( $pal['name'] ?? '-' ) ? '這十年走到這裡' : '';
		}
		return '';
	}

	/** @return array<string,mixed>|null */
	private static function nth( $list, string $n ): ?array {
		if ( ! is_array( $list ) || ! preg_match( '/^[1-9][0-9]?$/', $n ) ) {
			return null;
		}
		$x = $list[ (int) $n - 1 ] ?? null;
		return is_array( $x ) ? $x : null;
	}

	/** @param mixed $v */
	private static function str( $v ): string {
		return is_string( $v ) ? $v : ( is_int( $v ) ? (string) $v : '' );
	}

	/** @return array<int,string> */
	private static function strings( $v ): array {
		return is_array( $v ) ? array_values( array_filter( array_map( array( self::class, 'str' ), $v ), 'strlen' ) ) : array();
	}
}
