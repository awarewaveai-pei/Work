<?php
/**
 * The slot list of the Zi Wei deep report (WP-free): data/ziwei-report-slots.json, a copy of the engine's SSOT
 * Projects/internal/ziwei-doushu/lib/ziwei/report-slots.json (contract agency-os/handoffs/2026-12-05-ziwei-fixed-slots
 * §1), byte for byte: tests/ReportUnitTest.php fails when the engine file exists and the bytes differ. Never edit
 * this copy; copy the engine file over it.
 *
 * Format (engine's): { schema: "ziwei-deep/1", palaces: [{key, name}], slots: [{key, title, format, optional?, ...}] }.
 * Required = not "optional": true. label = title, prefixed with the palace name for palace.<P>.* slots (the
 * engine's titles repeat per palace) — for the editor and the placeholder only.
 *
 * @package AwareWave\Oracle\Report
 */

namespace AwareWave\Oracle\Report;

final class Slots {

	/** The engine writes the report schema at the top of the slot list too. */
	const SCHEMA = DeepReport::SCHEMA;

	/** @var array<string,array{key:string,title:string,label:string,format:string,required:bool}>|null */
	private static $byKey = null;
	/** @var array<string,string> palace key → full palace name (命宮, 福德宮, …) */
	private static $palaces = array();

	public static function file(): string {
		return dirname( __DIR__, 2 ) . '/data/ziwei-report-slots.json';
	}

	/**
	 * In contract order. The file ships with the plugin; a missing or malformed file is a broken install.
	 *
	 * @return array<string,array{key:string,title:string,label:string,format:string,required:bool}>
	 */
	public static function all(): array {
		if ( self::$byKey !== null ) {
			return self::$byKey;
		}
		$raw = is_file( self::file() ) ? file_get_contents( self::file() ) : false;
		$doc = is_string( $raw ) ? json_decode( $raw, true ) : null;
		if ( ! is_array( $doc ) || ( $doc['schema'] ?? null ) !== self::SCHEMA || ! is_array( $doc['slots'] ?? null ) ) {
			throw new \LogicException( 'data/ziwei-report-slots.json is missing or not ' . self::SCHEMA );
		}
		$palaces = array();
		foreach ( (array) ( $doc['palaces'] ?? array() ) as $p ) {
			if ( is_array( $p ) && is_string( $p['key'] ?? null ) && is_string( $p['name'] ?? null ) ) {
				$palaces[ $p['key'] ] = $p['name'];
			}
		}
		foreach ( $palaces as $k => $n ) {
			self::$palaces[ $k ] = substr( $n, -3 ) === '宮' ? $n : $n . '宮';
		}
		$out = array();
		foreach ( $doc['slots'] as $slot ) {
			$key = is_array( $slot ) ? ( $slot['key'] ?? null ) : null;
			if ( ! is_string( $key ) || ! preg_match( '/^[a-z0-9_]+(?:\.[a-z0-9_]+)*$/', $key ) || isset( $out[ $key ] ) || ! is_string( $slot['title'] ?? null ) ) {
				throw new \LogicException( 'data/ziwei-report-slots.json: bad or repeated slot' );
			}
			$label = (string) $slot['title'];
			if ( preg_match( '/^palace\.([a-z]+)\./', $key, $m ) && isset( $palaces[ $m[1] ] ) ) {
				$label = $palaces[ $m[1] ] . '｜' . $label;
			}
			$out[ $key ] = array(
				'key'      => $key,
				'title'    => (string) $slot['title'],
				'label'    => $label,
				'format'   => (string) ( $slot['format'] ?? '' ),
				'required' => ( $slot['optional'] ?? false ) !== true,
			);
		}
		return self::$byKey = $out;
	}

	/** @return array<string,string> palace key (ming, fude, …) → full palace name (命宮, 福德宮, …) */
	public static function palaces(): array {
		self::all();
		return self::$palaces;
	}

	public static function has( string $key ): bool {
		return isset( self::all()[ $key ] );
	}

	/** @return array<int,string> */
	public static function keys(): array {
		return array_keys( self::all() );
	}

	/**
	 * A complete report whose every slot says it is a placeholder: the demo until the operator stores a real
	 * sample (View::DEMO_OPTION). Passes DeepReport::clean.
	 *
	 * @return array<string,mixed>
	 */
	public static function placeholder(): array {
		$slots = array();
		foreach ( self::all() as $key => $slot ) {
			$slots[ $key ] = '（示範內容待補）' . $slot['label'];
		}
		return array(
			'schema'       => DeepReport::SCHEMA,
			'engine'       => 'placeholder',
			'model'        => 'none',
			'generated_at' => '2026-12-05T00:00:00Z',
			'lunar_year'   => 2026,
			'slots'        => $slots,
			'checks'       => array(
				'passed' => true,
				'failed' => array(),
			),
		);
	}
}
