<?php
/**
 * Round trip of convert.mjs, WP-free (the plugin's Report classes, a stand-in for do_shortcode with the same rules as
 * Report\SlotBlock):
 *   1. the converted page + demo.json, as a visitor sees it  ==  the old page's text, bold and line breaks
 *   2. the converted page + another member's chart (chart-b)  →  no shortcode left, no sample-only text, their chart
 *
 *   php roundtrip.php <plugin-dir> <old-page.html> <out-dir from convert.mjs> <chart-b.json>
 * Exit 0 = both pass.
 */

$plugin = $argv[1];
spl_autoload_register(
	function ( $c ) use ( $plugin ) {
		$p = $plugin . '/includes/' . str_replace( array( 'AwareWave\\Oracle\\', '\\' ), array( '', '/' ), $c ) . '.php';
		if ( is_file( $p ) ) {
			require $p;
		}
	}
);
use AwareWave\Oracle\Report\Chart;
use AwareWave\Oracle\Report\DeepReport;
use AwareWave\Oracle\Report\Own;
use AwareWave\Oracle\Report\Pick;
use AwareWave\Oracle\Report\Slots;

$old  = file_get_contents( $argv[2] );
$new  = file_get_contents( $argv[3] . '/content.html' );
$errors = array();
$demo   = DeepReport::clean( json_decode( file_get_contents( $argv[3] . '/demo.json' ), true ), $errors );
if ( ! $demo ) {
	fwrite( STDERR, 'demo.json refused: ' . implode( ', ', $errors ) . "\n" );
	exit( 1 );
}
const EMPTY_MARK = '<span class="aw-rs-empty" hidden></span>';

function expand( string $html, array $report, string $status ): string {
	$atts = function ( string $s ): array {
		preg_match_all( '/(\w+)=([^\s\]]+)/', $s, $m, PREG_SET_ORDER );
		$a = array();
		foreach ( $m as $x ) {
			$a[ $x[1] ] = $x[2];
		}
		return $a;
	};
	$all  = Slots::all();
	$html = (string) preg_replace_callback(
		'#\[aw_oracle_report_own ([^\]]*)\](.*?)\[/aw_oracle_report_own\]#s',
		function ( $m ) use ( $atts, $report, $status ) {
			$a    = $atts( $m[1] );
			$part = $a['part'] ?? '';
			if ( $status !== 'own' ) {
				return $m[2];
			}
			$out = $part === 'sample' ? '' : Own::render( $part, $m[2], $report, array_flip( Slots::palaces() ) );
			return $out !== '' ? $out : ( ( $a['in'] ?? '' ) === '1' ? '' : EMPTY_MARK );
		},
		$html
	);
	$html = (string) preg_replace_callback(
		'#\[aw_oracle_report_slot ([^\]]*)\]#',
		function ( $m ) use ( $atts, $report, $all ) {
			$a   = $atts( $m[1] );
			$sel = array();
			foreach ( array( 'item', 'li' ) as $k ) {
				if ( isset( $a[ $k ] ) ) {
					$sel[ $k ] = (int) $a[ $k ];
				}
			}
			foreach ( array( 'part', 'p' ) as $k ) {
				if ( isset( $a[ $k ] ) ) {
					$sel[ $k ] = $a[ $k ];
				}
			}
			$text = Pick::text( DeepReport::slotText( $report, $a['slot'] ), $all[ $a['slot'] ]['format'], $sel );
			if ( $text === '' && ( $a['in'] ?? '' ) === '1' ) {
				return '';
			}
			return $text === '' ? EMPTY_MARK : str_replace( '[', '&#91;', Pick::inlineHtml( $text ) );
		},
		$html
	);
	return (string) preg_replace_callback(
		'#\[aw_oracle_report_field ([^\]]*)\]#',
		function ( $m ) use ( $atts, $report ) {
			$fa    = $atts( $m[1] );
			$f     = $fa['field'];
			$empty = ( $fa['in'] ?? '' ) === '1' ? '' : EMPTY_MARK;
			$chart = $report['chart'];
			if ( $f === 'now.what' ) {
				$n = Chart::nowDecade( $chart );
				$v = $n ? Pick::text( DeepReport::slotText( $report, 'decade.timeline' ), 'timeline', array( 'item' => $n, 'part' => 'body' ) ) : '';
				return $v === '' ? $empty : Pick::inlineHtml( $v );
			}
			$v = Chart::field( $chart, $f, Slots::palaces() );
			return $v === '' ? $empty : htmlspecialchars( $v, ENT_QUOTES, 'UTF-8' ) . ( substr( $f, -4 ) === '.now' ? '<span class="aw-rs-now" hidden></span>' : '' );
		},
		$html
	);
}

/** the text a reader sees, block by block: comments, hidden marks and tags out; bold and breaks kept as marks */
function seen( string $html ): string {
	$html = (string) preg_replace( '#<!--.*?-->#s', '', $html );
	$html = str_replace( array( EMPTY_MARK, '<span class="aw-rs-now" hidden></span>' ), '', $html );
	$html = (string) preg_replace( array( '#<strong>#', '#</strong>#', '#<br\s*/?>#' ), array( '{b}', '{/b}', '{br}' ), $html );
	$text = html_entity_decode( (string) preg_replace( '#<[^>]+>#', "\n", $html ), ENT_QUOTES, 'UTF-8' );
	return implode( "\n", array_values( array_filter( array_map( 'trim', explode( "\n", $text ) ), 'strlen' ) ) );
}

/** the CSS hides an element whose only child element is the marker: that element must have no fixed text of its own */
function hiddenWithText( string $html ): array {
	$bad = array();
	preg_match_all( '#<(h[1-6]|p|li)\b[^>]*>(.*?)</\1>#su', $html, $m1, PREG_SET_ORDER );
	preg_match_all( '#<span class="kt-title-text">(.*?)</span></a>#su', $html, $m2 );
	foreach ( array_merge( array_column( $m1, 2 ), $m2[1] ) as $inner ) {
		if ( strpos( $inner, EMPTY_MARK ) === false ) {
			continue;
		}
		$rest = str_replace( array( EMPTY_MARK, '<span class="aw-rs-now" hidden></span>' ), '', $inner );
		if ( ! preg_match( '#<[a-z]#', $rest ) && trim( strip_tags( $rest ) ) !== '' ) {
			$bad[] = mb_substr( strip_tags( $rest ), 0, 40 );
		}
	}
	return $bad;
}

$fail = 0;
// 1. visitor
$a = seen( $old );
$b = seen( expand( $new, $demo, 'demo' ) );
if ( $a !== $b ) {
	$la = explode( "\n", $a );
	$lb = explode( "\n", $b );
	foreach ( $la as $i => $l ) {
		if ( ( $lb[ $i ] ?? null ) !== $l ) {
			fwrite( STDERR, "visitor differs at line $i:\n old: " . mb_substr( $l, 0, 160 ) . "\n new: " . mb_substr( $lb[ $i ] ?? '(none)', 0, 160 ) . "\n" );
			break;
		}
	}
	$fail = 1;
} else {
	echo 'visitor: same text (' . count( explode( "\n", $a ) ) . " lines)\n";
}

// 2. another member (chart B, the sample's slot texts: what matters here is what is not text)
$own                = $demo;
$own['chart']       = Chart::clean( json_decode( file_get_contents( $argv[4] ), true ) );
$out                = expand( $new, $own, 'own' );
$visitor            = expand( $new, $demo, 'demo' );
$checks             = array(
	'visitor: no fixed text hidden' => ! hiddenWithText( $visitor ),
	'member: no fixed text hidden'  => ! ( $hb = hiddenWithText( $out ) ),
	'no shortcode left'          => ! preg_match( '/\[aw_oracle_report_/', $out ),
	'hero is their chart'        => strpos( $out, '>破軍坐命<' ) !== false,
	'no sample chart title'      => strpos( $out, '天府坐命' ) === false,
	'no sample-only tab stars'   => strpos( $out, '｜擎羊・火星' ) === false,
	'their now tag in 子女宮'      => (bool) preg_match( '#子女宮　癸未.*?這十年走到這裡#su', seen( $out ) ),
);
if ( ! empty( $hb ) ) {
	fwrite( STDERR, 'hidden with text: ' . implode( ' / ', array_slice( $hb, 0, 5 ) ) . "
" );
}
foreach ( $checks as $what => $ok ) {
	echo ( $ok ? 'ok   ' : 'FAIL ' ) . $what . "\n";
	$fail = $fail || ! $ok;
}
exit( $fail );
