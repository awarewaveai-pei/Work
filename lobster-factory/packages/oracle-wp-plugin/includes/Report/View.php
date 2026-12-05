<?php
/**
 * Which deep report a page of report slots shows (WP-free). The member's own report when the address names one
 * (?report=<id>) and it is theirs; no such report of theirs → the demo; their own report that cannot be shown →
 * UNAVAILABLE. Ownership is the store's: $fetch is
 * Members\Readings::get, whose query carries "AND user_id = <the member>", and only the current member's id is
 * ever passed to it. A stored report is checked again on the way out (DeepReport::clean).
 *
 * @package AwareWave\Oracle\Report
 */

namespace AwareWave\Oracle\Report;

use AwareWave\Oracle\Members\Reading;

final class View {

	/** The demo report: a DeepReport JSON string, not autoloaded. Empty or invalid → Slots::placeholder(). */
	const DEMO_OPTION = 'aworacle_report_demo';
	const PARAM       = 'report';

	const OWN         = 'own';
	const DEMO        = 'demo';
	/** The member's own deep report exists but cannot be shown (key cannot open it, or it no longer passes clean). */
	const UNAVAILABLE = 'unavailable';

	/**
	 * Own row that cannot be shown → UNAVAILABLE, never the demo: a paying member must not read a stranger's
	 * sample as their own report. No row for this member (none, or another member's id) → DEMO.
	 *
	 * @param int                               $userId current member (0 = visitor)
	 * @param mixed                             $param  the raw ?report= value
	 * @param callable(int,int):(array|null)    $fetch  ($userId, $id) → a Readings::get row or null
	 * @param mixed                             $demoRaw the DEMO_OPTION value
	 * @return array{status:string,report:array<string,mixed>|null,id:int,reason:string}
	 */
	public static function pick( int $userId, $param, callable $fetch, $demoRaw ): array {
		$id = self::id( $param );
		if ( $userId > 0 && $id > 0 ) {
			$row = $fetch( $userId, $id );
			if ( is_array( $row ) && ( $row['tier'] ?? null ) === Reading::TIER_DEEP ) {
				if ( ! is_array( $row['data'] ?? null ) ) {
					return self::unavailable( $id, 'locked' );
				}
				$errors = array();
				$report = DeepReport::clean( $row['data']['report'] ?? null, $errors );
				if ( $report === null ) {
					return self::unavailable( $id, 'invalid:' . implode( ',', array_slice( $errors, 0, 5 ) ) );
				}
				return array(
					'status' => self::OWN,
					'report' => $report,
					'id'     => $id,
					'reason' => '',
				);
			}
		}
		return array(
			'status' => self::DEMO,
			'report' => self::demo( $demoRaw ),
			'id'     => 0,
			'reason' => '',
		);
	}

	/** A positive row id from the address, else 0. */
	public static function id( $param ): int {
		if ( ! is_string( $param ) || ! preg_match( '/^[1-9][0-9]{0,17}$/', $param ) ) {
			return 0;
		}
		return (int) $param;
	}

	/** @return array{status:string,report:null,id:int,reason:string} */
	private static function unavailable( int $id, string $reason ): array {
		return array(
			'status' => self::UNAVAILABLE,
			'report' => null,
			'id'     => $id,
			'reason' => $reason,
		);
	}

	/** @param mixed $raw */
	public static function demo( $raw ): array {
		$decoded = is_string( $raw ) && $raw !== '' ? json_decode( $raw, true ) : ( is_array( $raw ) ? $raw : null );
		return DeepReport::clean( $decoded ) ?? Slots::placeholder();
	}
}
