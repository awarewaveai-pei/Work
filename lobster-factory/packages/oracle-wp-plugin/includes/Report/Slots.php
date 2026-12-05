<?php
/**
 * The slot list of the Zi Wei deep report (WP-free): data/ziwei-report-slots.json, a copy of the engine's SSOT
 * Projects/internal/ziwei-doushu/lib/ziwei/report-slots.json (contract agency-os/handoffs/2026-12-05-ziwei-fixed-slots
 * §1). tests/ReportUnitTest.php fails when the engine file exists and the two differ: change both together.
 *
 * @package AwareWave\Oracle\Report
 */

namespace AwareWave\Oracle\Report;

final class Slots {

	const SCHEMA = 'ziwei-report-slots/1';

	/** @var array<string,array{key:string,title:string,format:string,required:bool,source:string}>|null */
	private static $byKey = null;

	public static function file(): string {
		return dirname( __DIR__, 2 ) . '/data/ziwei-report-slots.json';
	}

	/**
	 * In contract order. The file ships with the plugin; a missing or malformed file is a broken install.
	 *
	 * @return array<string,array{key:string,title:string,format:string,required:bool,source:string}>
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
		$out = array();
		foreach ( $doc['slots'] as $slot ) {
			$key = is_array( $slot ) ? ( $slot['key'] ?? null ) : null;
			if ( ! is_string( $key ) || ! preg_match( '/^[a-z0-9_]+(?:\.[a-z0-9_]+)*$/', $key ) || isset( $out[ $key ] ) || ! is_string( $slot['title'] ?? null ) ) {
				throw new \LogicException( 'data/ziwei-report-slots.json: bad or repeated slot' );
			}
			$out[ $key ] = array(
				'key'      => $key,
				'title'    => (string) $slot['title'],
				'format'   => (string) ( $slot['format'] ?? '' ),
				'required' => ( $slot['required'] ?? true ) !== false,
				'source'   => (string) ( $slot['source'] ?? 'model' ),
			);
		}
		return self::$byKey = $out;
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
			$slots[ $key ] = '（示範內容待補）' . $slot['title'];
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
