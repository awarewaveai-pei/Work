<?php
/**
 * One Zi Wei deep report (contract §2, schema "ziwei-deep/1"), WP-free. clean() is the only gate: a report is taken
 * whole or not at all — a missing required slot, an unknown slot, a wrong type or a report whose checks did not pass
 * is refused (contract: one slot short = not delivered). Unknown top-level fields are dropped.
 *
 * Slot text = the engine's light markdown, kept as data under the same rule as a saved reading (Members\Reading::text):
 * never escaped, filtered or rendered as HTML here; the page shows it as text (assets/report-slot.js → reading-text.js).
 *
 * @package AwareWave\Oracle\Report
 */

namespace AwareWave\Oracle\Report;

use AwareWave\Oracle\Members\Reading;

final class DeepReport {

	const SCHEMA = 'ziwei-deep/1';
	/** Characters over all slots (the 109/110 samples are ~25,000). */
	const TOTAL_MAX = 300000;

	/**
	 * @param mixed             $in     decoded JSON
	 * @param array<int,string> $errors fields that failed ("slots.<key>" per slot)
	 * @return array{schema:string,engine:string,model:string,generated_at:string,lunar_year:int,slots:array<string,string>,checks:array{passed:bool,failed:array<int,string>}}|null
	 */
	public static function clean( $in, array &$errors = array() ): ?array {
		$errors = array();
		if ( ! is_array( $in ) ) {
			$errors[] = 'report';
			return null;
		}
		if ( ( $in['schema'] ?? null ) !== self::SCHEMA ) {
			$errors[] = 'schema';
		}
		$engine = $in['engine'] ?? null;
		if ( ! is_string( $engine ) || ! preg_match( '/^[A-Za-z0-9._-]{1,64}$/', $engine ) ) {
			$errors[] = 'engine';
		}
		$model = $in['model'] ?? null;
		if ( ! is_string( $model ) || ! preg_match( '#^[A-Za-z0-9._:/@-]{1,100}$#', $model ) ) {
			$errors[] = 'model';
		}
		$at = $in['generated_at'] ?? null;
		if ( ! is_string( $at ) || ! preg_match( '/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:?\d{2})$/', $at ) ) {
			$errors[] = 'generated_at';
		}
		$year = $in['lunar_year'] ?? null;
		if ( ! is_int( $year ) || $year < 1900 || $year > 2199 ) {
			$errors[] = 'lunar_year';
		}
		$checks = $in['checks'] ?? null;
		if ( ! is_array( $checks ) || ( $checks['passed'] ?? null ) !== true || ( $checks['failed'] ?? array() ) !== array() ) {
			$errors[] = 'checks';
		}

		$slots = self::slots( $in['slots'] ?? null, $errors );
		if ( $errors ) {
			return null;
		}
		$out = array(
			'schema'       => self::SCHEMA,
			'engine'       => $engine,
			'model'        => $model,
			'generated_at' => $at,
			'lunar_year'   => $year,
			'slots'        => $slots,
			'checks'       => array(
				'passed' => true,
				'failed' => array(),
			),
		);
		// The engine's computed chart (Report\Chart); a report without one is still a report — its chart fields stay empty.
		$chart = Chart::clean( $in['chart'] ?? null );
		if ( $chart !== null ) {
			$out['chart'] = $chart;
		}
		return $out;
	}

	/** The slot's text; '' = an optional slot this report does not have (a year without a leap month). */
	public static function slotText( array $report, string $key ): string {
		$text = $report['slots'][ $key ] ?? '';
		return is_string( $text ) ? $text : '';
	}

	/**
	 * @param mixed             $in
	 * @param array<int,string> $errors
	 * @return array<string,string> in contract order
	 */
	private static function slots( $in, array &$errors ): array {
		// A JSON object decodes to an associative array; a list (or a scalar) is the wrong shape.
		if ( ! is_array( $in ) || ( $in !== array() && array_keys( $in ) === range( 0, count( $in ) - 1 ) ) ) {
			$errors[] = 'slots';
			return array();
		}
		$clean = array();
		foreach ( $in as $key => $text ) {
			$key = (string) $key;
			if ( ! Slots::has( $key ) ) {
				$errors[] = 'slots.' . $key; // unknown slot
				continue;
			}
			$t = Reading::text( $text );
			if ( $t === null ) {
				$errors[] = 'slots.' . $key;
				continue;
			}
			$clean[ $key ] = $t;
		}
		$out   = array();
		$total = 0;
		foreach ( Slots::all() as $key => $slot ) {
			if ( isset( $clean[ $key ] ) ) {
				$out[ $key ] = $clean[ $key ];
				$total      += mb_strlen( $clean[ $key ], 'UTF-8' );
			} elseif ( $slot['required'] && ! in_array( 'slots.' . $key, $errors, true ) ) {
				$errors[] = 'slots.' . $key; // missing
			}
		}
		if ( $total > self::TOTAL_MAX ) {
			$errors[] = 'slots';
		}
		return $out;
	}
}
