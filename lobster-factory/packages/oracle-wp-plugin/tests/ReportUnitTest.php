<?php
/**
 * Zi Wei deep report slots, WP-free: the slot list copy (and its equality with the engine's SSOT when present),
 * DeepReport::clean (whole report or nothing), View::pick (own report only, else the demo).
 */

namespace AwareWave\Oracle\Tests;

use AwareWave\Oracle\Members\Reading;
use AwareWave\Oracle\Report\DeepReport;
use AwareWave\Oracle\Report\Slots;
use AwareWave\Oracle\Report\View;
use PHPUnit\Framework\TestCase;

final class ReportUnitTest extends TestCase {

	const PALACES = array( 'ming', 'fude', 'fuqi', 'guanlu', 'caibo', 'tianzhai', 'qianyi', 'puyi', 'xiongdi', 'fumu', 'zinv', 'jie' );

	private function report( array $over = array(), array $slotOver = array() ): array {
		$slots = array();
		foreach ( Slots::keys() as $key ) {
			if ( $key !== 'month.leap' ) {
				$slots[ $key ] = '內容 ' . $key;
			}
		}
		return array_merge(
			array(
				'schema'       => 'ziwei-deep/1',
				'engine'       => '1859d1461',
				'model'        => 'gpt-6.2-sol',
				'generated_at' => '2026-12-05T08:30:00Z',
				'lunar_year'   => 2026,
				'slots'        => array_merge( $slots, $slotOver ),
				'checks'       => array(
					'passed' => true,
					'failed' => array(),
				),
			),
			$over
		);
	}

	// --- slot list -------------------------------------------------------------------------------------------

	public function testSlotListFollowsTheContract(): void {
		$keys = Slots::keys();
		$this->assertCount( 120, $keys ); // 72 + 12 palaces × 4 「這一宮怎麼讀」(三方四正／六合／夾宮／四化飛出)
		$this->assertSame( array( 'overview.one_line', 'overview.why', 'overview.strengths', 'overview.struggles', 'overview.sha_ji' ), array_slice( $keys, 0, 5 ) );
		$palaces = array();
		foreach ( $keys as $k ) {
			if ( preg_match( '/^palace\.([a-z]+)\.conclusion$/', $k, $m ) ) {
				$palaces[] = $m[1];
			}
		}
		$this->assertSame( self::PALACES, $palaces );
		$this->assertSame( array( 'palace.ming.conclusion', 'palace.ming.why', 'palace.ming.struggle', 'palace.ming.read.sfsz', 'palace.ming.read.liuhe', 'palace.ming.read.jia', 'palace.ming.read.flying' ), array_slice( $keys, 5, 7 ) );
		$this->assertSame( array( 'lists.must', 'lists.adjust', 'lists.not_worth', 'lists.leverage', 'letter', 'appendix.minor', 'glossary' ), array_slice( $keys, -7 ) );
		$optional = array_keys( array_filter( Slots::all(), function ( $s ) { return ! $s['required']; } ) );
		// 「這一宮怎麼讀」: reports from before 0.5.9 have none (read.jia: only a flanked palace has one)
		$reads = array();
		foreach ( self::PALACES as $p ) {
			foreach ( array( 'sfsz', 'liuhe', 'jia', 'flying' ) as $r ) {
				$reads[] = 'palace.' . $p . '.read.' . $r;
			}
		}
		$this->assertSame( array( 'month.leap' ), array_values( array_diff( $optional, $reads ) ) );
		$this->assertCount( 48, array_intersect( $optional, $reads ) );
	}

	/**
	 * The engine file at its repo-relative place; AWORACLE_ENGINE_SLOTS (a path) overrides it, to compare against an
	 * engine branch that is not on main yet.
	 */
	public function testSlotListIsAByteCopyOfTheEngineFileWhenPresent(): void {
		$engine = getenv( 'AWORACLE_ENGINE_SLOTS' ) ?: dirname( __DIR__, 4 ) . '/Projects/internal/ziwei-doushu/lib/ziwei/report-slots.json';
		if ( ! is_file( $engine ) ) {
			$this->markTestSkipped( 'engine SSOT not in this checkout yet: ' . $engine );
		}
		$this->assertSame(
			hash_file( 'sha256', $engine ),
			hash_file( 'sha256', Slots::file() ),
			'data/ziwei-report-slots.json must be a byte copy of ' . $engine
		);
	}

	public function testPalaceSlotsAreLabelledWithThePalace(): void {
		$all = Slots::all();
		$this->assertSame( '先說結論', $all['palace.ming.conclusion']['title'] );
		$this->assertSame( '命宮｜先說結論', $all['palace.ming.conclusion']['label'] );
		$this->assertSame( '給你的一封信', $all['letter']['label'] );
	}

	// --- clean -----------------------------------------------------------------------------------------------

	public function testCompleteReportIsTakenInContractOrder(): void {
		$in              = $this->report();
		$in['slots']     = array_reverse( $in['slots'], true );
		$in['extra']     = 'dropped';
		$out             = DeepReport::clean( $in );
		$this->assertNotNull( $out );
		$this->assertSame( array_values( array_diff( Slots::keys(), array( 'month.leap' ) ) ), array_keys( $out['slots'] ) );
		$this->assertArrayNotHasKey( 'extra', $out );
		$this->assertSame( '', DeepReport::slotText( $out, 'month.leap' ) );
	}

	public function testLeapMonthIsOptionalAndKeptWhenPresent(): void {
		$out = DeepReport::clean( $this->report( array(), array( 'month.leap' => '閏月' ) ) );
		$this->assertSame( '閏月', DeepReport::slotText( $out, 'month.leap' ) );
	}

	public function testReportFromBeforeTheReadSlotsAndChartStillOpens(): void {
		$in = $this->report();
		foreach ( array_keys( $in['slots'] ) as $k ) {
			if ( strpos( $k, '.read.' ) !== false ) {
				unset( $in['slots'][ $k ] );
			}
		}
		$errors = array();
		$out    = DeepReport::clean( $in, $errors );
		$this->assertSame( array(), $errors );
		$this->assertArrayNotHasKey( 'chart', $out );
		$this->assertSame( '', DeepReport::slotText( $out, 'palace.ming.read.sfsz' ) );
	}

	public function testOneMissingSlotRefusesTheWholeReport(): void {
		$in = $this->report();
		unset( $in['slots']['overview.why'] );
		$errors = array();
		$this->assertNull( DeepReport::clean( $in, $errors ) );
		$this->assertSame( array( 'slots.overview.why' ), $errors );
	}

	public function testEmptySlotIsMissing(): void {
		$errors = array();
		$this->assertNull( DeepReport::clean( $this->report( array(), array( 'letter' => " \n\t" ) ), $errors ) );
		$this->assertSame( array( 'slots.letter' ), $errors );
	}

	public function testUnknownSlotIsRefused(): void {
		$errors = array();
		$this->assertNull( DeepReport::clean( $this->report( array(), array( 'palace.sun.why' => 'x' ) ), $errors ) );
		$this->assertSame( array( 'slots.palace.sun.why' ), $errors );
	}

	public function testWrongTypesAreRefused(): void {
		$errors = array();
		$bad    = $this->report(
			array(
				'schema'       => 'ziwei-deep/2',
				'engine'       => 123,
				'model'        => '',
				'generated_at' => '2026-12-05',
				'lunar_year'   => '2026',
				'checks'       => array( 'passed' => 'true' ),
			),
			array( 'letter' => 42 )
		);
		$this->assertNull( DeepReport::clean( $bad, $errors ) );
		$this->assertSame( array( 'schema', 'engine', 'model', 'generated_at', 'lunar_year', 'checks', 'slots.letter' ), $errors );

		$this->assertNull( DeepReport::clean( $this->report( array( 'slots' => array( 'a', 'b' ) ) ), $errors ) );
		$this->assertSame( array( 'slots' ), $errors );
		$this->assertNull( DeepReport::clean( 'not a report', $errors ) );
		$this->assertSame( array( 'report' ), $errors );
	}

	public function testReportThatFailedItsChecksIsRefused(): void {
		$errors = array();
		$this->assertNull(
			DeepReport::clean(
				$this->report(
					array(
						'checks' => array(
							'passed' => false,
							'failed' => array( 'palace.ming.why' ),
						),
					)
				),
				$errors
			)
		);
		$this->assertSame( array( 'checks' ), $errors );
	}

	public function testSlotTextFollowsTheReadingTextRule(): void {
		$this->assertNull( DeepReport::clean( $this->report( array(), array( 'letter' => str_repeat( '字', Reading::TEXT_MAX + 1 ) ) ) ) );
		$script = "<script>alert(1)</script>\r\n**粗體**\x07";
		$out    = DeepReport::clean( $this->report( array(), array( 'letter' => $script ) ) );
		$this->assertSame( "<script>alert(1)</script>\n**粗體**", $out['slots']['letter'] );
	}

	// --- which report a page shows ------------------------------------------------------------------------------

	/** A store like Readings::get: a row is returned only to the member it belongs to. */
	private function store( array &$calls ): callable {
		$rows = array(
			10 => array(
				'user' => 5,
				'row'  => array( 'id' => 10, 'tier' => 'deep', 'data' => array( 'report' => $this->report( array(), array( 'letter' => '五號的信' ) ) ) ),
			),
			11 => array(
				'user' => 6,
				'row'  => array( 'id' => 11, 'tier' => 'deep', 'data' => array( 'report' => $this->report( array(), array( 'letter' => '六號的信' ) ) ) ),
			),
			12 => array(
				'user' => 5,
				'row'  => array( 'id' => 12, 'tier' => 'brief', 'data' => array( 'report' => $this->report() ) ),
			),
			13 => array(
				'user' => 5,
				'row'  => array( 'id' => 13, 'tier' => 'deep', 'data' => null ),
			),
			14 => array(
				'user' => 5,
				'row'  => array( 'id' => 14, 'tier' => 'deep', 'data' => array( 'report' => array( 'schema' => 'ziwei-deep/1' ) ) ),
			),
		);
		return function ( int $userId, int $id ) use ( $rows, &$calls ) {
			$calls[] = array( $userId, $id );
			return isset( $rows[ $id ] ) && $rows[ $id ]['user'] === $userId ? $rows[ $id ]['row'] : null;
		};
	}

	public function testMemberSeesTheirOwnReport(): void {
		$calls = array();
		$view  = View::pick( 5, '10', $this->store( $calls ), '' );
		$this->assertSame( View::OWN, $view['status'] );
		$this->assertSame( 10, $view['id'] );
		$this->assertSame( '五號的信', DeepReport::slotText( $view['report'], 'letter' ) );
		$this->assertSame( array( array( 5, 10 ) ), $calls );
	}

	public function testAnotherMembersIdShowsTheDemo(): void {
		$calls = array();
		$view  = View::pick( 5, '11', $this->store( $calls ), '' );
		$this->assertSame( View::DEMO, $view['status'] );
		$this->assertSame( 0, $view['id'] );
		$this->assertStringNotContainsString( '六號', DeepReport::slotText( $view['report'], 'letter' ) );
		// Only the current member's id ever reaches the store.
		$this->assertSame( array( array( 5, 11 ) ), $calls );
	}

	public function testVisitorAndBadIdsShowTheDemoWithoutAStoreRead(): void {
		$calls = array();
		$store = $this->store( $calls );
		foreach ( array( array( 0, '10' ), array( 5, null ), array( 5, '' ), array( 5, '0' ), array( 5, '010' ), array( 5, '10abc' ), array( 5, array( '10' ) ), array( 5, '-10' ) ) as $case ) {
			$this->assertSame( View::DEMO, View::pick( $case[0], $case[1], $store, '' )['status'] );
		}
		$this->assertSame( array(), $calls );
	}

	public function testFreeReadingAndMissingRowShowTheDemo(): void {
		$calls = array();
		$store = $this->store( $calls );
		foreach ( array( '12', '99' ) as $id ) {
			$this->assertSame( View::DEMO, View::pick( 5, $id, $store, '' )['status'], 'row ' . $id );
		}
	}

	public function testOwnReportThatCannotBeOpenedIsNeverTheDemo(): void {
		$calls = array();
		$store = $this->store( $calls );
		$sample = json_encode( $this->report() );
		$locked = View::pick( 5, '13', $store, $sample );
		$this->assertSame( array( View::UNAVAILABLE, null, 13, 'locked' ), array( $locked['status'], $locked['report'], $locked['id'], $locked['reason'] ) );
		$broken = View::pick( 5, '14', $store, $sample );
		$this->assertSame( View::UNAVAILABLE, $broken['status'] );
		$this->assertNull( $broken['report'] );
		$this->assertStringStartsWith( 'invalid:', $broken['reason'] );
	}

	public function testDemoIsTheStoredSampleElseThePlaceholder(): void {
		$calls  = array();
		$sample = $this->report( array(), array( 'letter' => '樣本 109 的信' ) );
		$view   = View::pick( 0, null, $this->store( $calls ), json_encode( $sample ) );
		$this->assertSame( View::DEMO, $view['status'] );
		$this->assertSame( '樣本 109 的信', DeepReport::slotText( $view['report'], 'letter' ) );

		$placeholder = DeepReport::clean( Slots::placeholder() );
		$this->assertNotNull( $placeholder, 'the placeholder must itself be a valid report' );
		foreach ( array( '', 'not json', '{"schema":"ziwei-deep/1"}', json_encode( $this->report( array( 'lunar_year' => 1 ) ) ), 42 ) as $raw ) {
			$this->assertSame( $placeholder, View::pick( 0, null, $this->store( $calls ), $raw )['report'] );
		}
		$this->assertStringContainsString( '示範', DeepReport::slotText( $placeholder, 'palace.jie.struggle' ) );
	}
}
