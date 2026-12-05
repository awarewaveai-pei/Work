<?php
/**
 * The paid report page shows the member's own report inside the operator's Kadence page (WP-free parts):
 * Pick (one piece of a slot), Chart (the engine's chart data) and Own (the chart / radar / decade bar redrawn).
 *
 * Fixtures: chart-a.json / chart-b.json = engine reportChart() of two births (A = the sample person of the live page
 * 110, B = another chart); page-*.html = the live page's three drawings, made from chart A by the page generator.
 * Redrawing chart A from its data must give the page's drawing back; chart B must leave nothing of A.
 */

namespace AwareWave\Oracle\Tests;

use AwareWave\Oracle\Report\Chart;
use AwareWave\Oracle\Report\Own;
use AwareWave\Oracle\Report\Pick;
use AwareWave\Oracle\Report\Slots;
use PHPUnit\Framework\TestCase;

final class ReportPageUnitTest extends TestCase {

	private static function fixture( string $name ): string {
		return (string) file_get_contents( __DIR__ . '/fixtures/' . $name );
	}

	private static function chart( string $name ): array {
		$c = Chart::clean( json_decode( self::fixture( $name ), true ) );
		self::assertIsArray( $c );
		return $c;
	}

	/** The page's read texts and decade names, back as report slots (what the demo report will hold). */
	private static function slotsFromPage( array $chart ): array {
		$keys  = array_flip( Slots::palaces() );
		$slots = array();
		preg_match_all( '#<div class="awr-info" data-info="([^"]+)".*?</details></div>#su', self::fixture( 'page-chart.html' ), $m, PREG_SET_ORDER );
		foreach ( $m as $x ) {
			preg_match_all( '#awr-read-(\w+)" data-read="\w+">.*?<p>(.*?)</p>#su', $x[0], $r, PREG_SET_ORDER );
			foreach ( $r as $y ) {
				$t = (string) preg_replace( '#<strong>(.*?)</strong>#u', '**$1**', $y[2] );
				$slots[ 'palace.' . $keys[ $x[1] ] . '.read.' . $y[1] ] = html_entity_decode( str_replace( array( '<br><br>', '<br>' ), array( "\n\n", "\n" ), $t ), ENT_QUOTES, 'UTF-8' );
			}
		}
		preg_match_all( '#<b>([^<]*)</b><span>([^<]*)</span>#u', self::fixture( 'page-dbar.html' ), $dn, PREG_SET_ORDER );
		$tl = array();
		foreach ( $chart['decades'] as $i => $d ) {
			$tl[] = '- ' . $d['age'] . '｜' . $d['years'] . '｜' . $d['palace'] . '｜' . ( $dn[ $i ][2] ?? '' ) . '：內容';
		}
		$slots['decade.timeline'] = implode( "\n", $tl );
		return $slots;
	}

	private static function render( string $part, string $file, array $chart, array $slots ): string {
		return Own::render( $part, self::fixture( $file ), array( 'chart' => $chart, 'slots' => $slots ), array_flip( Slots::palaces() ) );
	}

	// ------------------------------------------------------------------ Own

	public function testSampleChartRedrawnFromItsDataIsThePagesDrawing(): void {
		$a     = self::chart( 'chart-a.json' );
		$slots = self::slotsFromPage( $a );
		$this->assertCount( 40, array_filter( array_keys( $slots ), function ( $k ) {
			return strpos( $k, '.read.' ) !== false;
		} ) );
		$this->assertSame( self::fixture( 'page-chart.html' ), self::render( 'chart', 'page-chart.html', $a, $slots ) );
		$this->assertSame( self::fixture( 'page-dbar.html' ), self::render( 'dbar', 'page-dbar.html', $a, $slots ) );
		// radar: the same numbers (PHP and the generator's JavaScript may differ in the last binary digit)
		$num  = function ( string $s ): array {
			preg_match_all( '/-?\d+(?:\.\d+)?/', $s, $m );
			return array_map( 'floatval', $m[0] );
		};
		$want = $num( self::fixture( 'page-radar.html' ) );
		$got  = $num( self::render( 'radar', 'page-radar.html', $a, $slots ) );
		$this->assertCount( count( $want ), $got );
		foreach ( $want as $i => $w ) {
			$this->assertEqualsWithDelta( $w, $got[ $i ], 1e-9 );
		}
	}

	public function testAnotherChartLeavesNothingOfTheSample(): void {
		$b    = self::chart( 'chart-b.json' );
		$html = self::render( 'chart', 'page-chart.html', $b, array( 'palace.ming.read.sfsz' => '破軍坐命的三方四正<script>x</script>' ) );
		$this->assertStringContainsString( '<div class="awr-mid-title">破軍坐命</div>', $html );
		$this->assertStringNotContainsString( '天府坐命', $html );
		$this->assertStringNotContainsString( '丑宮　天府', $html );
		$this->assertSame( 12, substr_count( $html, '<button type="button" class="awr-cell' ) );
		$this->assertSame( 12, substr_count( $html, '<div class="awr-info" data-info=' ) );
		// the sample's read texts are gone; only the member's own (escaped) is there
		$this->assertSame( 1, substr_count( $html, '<section class="awr-read ' ) );
		$this->assertStringContainsString( '破軍坐命的三方四正&lt;script&gt;x&lt;/script&gt;', $html );
		// an empty palace says so; the current decade is chart B's
		$this->assertMatchesRegularExpression( '#data-cell="子女宮"[^>]*><span class="awr-cell-main"><span class="awr-star awr-none">無主星</span>#u', $html );
		$this->assertMatchesRegularExpression( '#class="awr-cell is-now"[^>]*data-cell="子女宮"#u', $html );
		// the tool bar and legend (not chart data) stay the operator's
		$tools = function ( string $h ): string {
			return preg_match( '#<div class="awr-chart-tools">.*?</div></div>#su', $h, $m ) ? $m[0] : '';
		};
		$this->assertNotSame( '', $tools( self::fixture( 'page-chart.html' ) ) );
		$this->assertSame( $tools( self::fixture( 'page-chart.html' ) ), $tools( $html ) );

		$radar = self::render( 'radar', 'page-radar.html', $b, array() );
		$this->assertSame( 1, substr_count( $radar, 'class="awr-r-area"' ) );
		$this->assertSame( 2, substr_count( $radar, 'is-borrow' ) ); // 子女宮, 兄弟宮 have no major star
	}

	public function testOwnReportWithoutAChartGetsNoDrawingNeverTheSamples(): void {
		foreach ( array( 'chart' => 'page-chart.html', 'radar' => 'page-radar.html', 'dbar' => 'page-dbar.html' ) as $part => $file ) {
			$this->assertSame( '', Own::render( $part, self::fixture( $file ), array( 'slots' => array() ), array() ) );
		}
	}

	// ------------------------------------------------------------------ Chart

	public function testChartCleanKeepsTheEnginesShapeAndRefusesOthers(): void {
		$a = self::chart( 'chart-a.json' );
		$this->assertSame( array( '命宮', '福德宮' ), Chart::palace( $a, '父母宮' )['jiaPals'] );
		$this->assertNull( Chart::clean( array( 'schema' => 'ziwei-chart/1', 'palaces' => array_fill( 0, 11, array() ) ) ) );
		$this->assertNull( Chart::clean( array( 'schema' => 'other', 'palaces' => array_fill( 0, 12, array() ) ) ) );
		$long = Chart::clean( array( 'schema' => 'ziwei-chart/1', 'palaces' => array_fill( 0, 12, array( 'name' => str_repeat( '長', 500 ), 'Bad-Key' => 'x' ) ) ) );
		$this->assertSame( 400, mb_strlen( $long['palaces'][0]['name'], 'UTF-8' ) );
		$this->assertArrayNotHasKey( 'Bad-Key', $long['palaces'][0] );
	}

	public function testChartFields(): void {
		$a = self::chart( 'chart-a.json' );
		$p = Slots::palaces();
		$this->assertSame( '天府坐命', Chart::field( $a, 'hero.title', $p ) );
		$this->assertSame( '福德宮', Chart::field( $a, 'body.palace', $p ) );
		$this->assertSame( '26–35歲・夫妻宮', Chart::field( $a, 'now.label', $p ) );
		$this->assertSame( '己丑', Chart::field( $a, 'palace.ming.ganzhi', $p ) );
		$this->assertSame( '這十年走到這裡', Chart::field( $a, 'palace.fuqi.now_tag', $p ) );
		$this->assertSame( '', Chart::field( $a, 'palace.puyi.now_tag', $p ) ); // this year's palace: not tagged
		$this->assertSame( '　（現在）', Chart::field( $a, 'decade.3.now', $p ) );
		$this->assertSame( '', Chart::field( $a, 'decade.2.now', $p ) );
		$this->assertSame( 3, Chart::nowDecade( $a ) );
		$this->assertSame( '無主星，借對宮　·　祿存　·　龍池　·　旬空　·　天使', Chart::field( $a, 'palace.jie.chips', $p ) );
		$this->assertSame( '', Chart::field( $a, 'palace.ming.now_tag', $p ) );
		$this->assertSame( '2005–2014', Chart::field( $a, 'decade.1.years', $p ) );
		$this->assertSame( '', Chart::field( $a, 'decade.40.age', $p ) );
		$this->assertSame( '', Chart::field( $a, 'palace.nope.name', $p ) );
		$this->assertSame( '命無主星', Chart::field( array( 'ming' => array( 'stars' => array() ) ), 'hero.title', $p ) );
	}

	// ------------------------------------------------------------------ Pick

	public function testPickCardsTimelineAndParagraphs(): void {
		$cards = "1. **命宮｜穩的底子**\n   第一段。\n\n   第二段。\n\n2. **財帛宮｜錢的節奏**\n   錢。";
		$this->assertSame( '命宮', Pick::text( $cards, 'cards', array( 'item' => 1, 'part' => 'tag' ) ) );
		$this->assertSame( '錢的節奏', Pick::text( $cards, 'cards', array( 'item' => 2, 'part' => 'title' ) ) );
		$this->assertSame( '第二段。', Pick::text( $cards, 'cards', array( 'item' => 1, 'part' => 'body', 'p' => '2' ) ) );
		$this->assertSame( '', Pick::text( $cards, 'cards', array( 'item' => 3 ) ) );
		// bold that does not cover the whole head line; a list item's indented continuation stays with its item
		$odd = "1. **財帛宮｜標題**：補一句
   第一段。

   - 做法一
     接續

   最後一段。";
		$this->assertSame( '財帛宮', Pick::text( $odd, 'cards', array( 'item' => 1, 'part' => 'tag' ) ) );
		$this->assertSame( '標題：補一句', Pick::text( $odd, 'cards', array( 'item' => 1, 'part' => 'title' ) ) );
		$this->assertSame( "- 做法一
接續", Pick::text( $odd, 'cards', array( 'item' => 1, 'part' => 'body', 'p' => '2' ) ) );
		$this->assertSame( '最後一段。', Pick::text( $odd, 'cards', array( 'item' => 1, 'part' => 'body', 'p' => '3' ) ) );

		$tl = "- 6–15｜2005–2014｜命宮｜安穩養成期：先站穩。\n- 16–25｜2015–2024｜兄弟宮｜同伴探索期：找人。";
		$this->assertSame( '兄弟宮', Pick::text( $tl, 'timeline', array( 'item' => 2, 'part' => 'palace' ) ) );
		$this->assertSame( '安穩養成期', Pick::text( $tl, 'timeline', array( 'item' => 1, 'part' => 'title' ) ) );
		$this->assertSame( '先站穩。', Pick::text( $tl, 'timeline', array( 'item' => 1, 'part' => 'body' ) ) );

		$para = "一。\n\n- 甲\n- 乙\n\n二。\n\n三。";
		$this->assertSame( '二。', Pick::text( $para, 'paragraph', array( 'p' => '3' ) ) );
		$this->assertSame( "二。\n\n三。", Pick::text( $para, 'paragraph', array( 'p' => '3+' ) ) );
		$this->assertSame( '乙', Pick::text( $para, 'paragraph', array( 'li' => 2 ) ) );
		$this->assertSame( '', Pick::text( $para, 'paragraph', array( 'p' => '9' ) ) );
	}

	public function testInlineHtmlEscapesAndKeepsOnlyBoldAndBreaks(): void {
		$this->assertSame( '<strong>重點</strong>&lt;b&gt;x&lt;/b&gt;<br><br>下一段<br>下一行', Pick::inlineHtml( "**重點**<b>x</b>\n\n下一段\n下一行" ) );
	}
}
