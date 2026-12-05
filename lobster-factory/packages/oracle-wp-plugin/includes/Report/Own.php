<?php
/**
 * [aw_oracle_report_own part="chart|radar|dbar"]…the page's own drawing…[/aw_oracle_report_own] (WP-free renderer).
 * A visitor gets the enclosed HTML untouched (the sample drawing the operator approved; SlotBlock::ownShortcode).
 * A member viewing their own report gets the same drawing redrawn from their report's
 * chart (Report\Chart) and slot text: the cells, the centre box, every palace's info panel, the radar polygon and
 * the decade bar. Everything that is not chart data (tool bar, legend, hints, labels) is taken from the enclosed
 * HTML, so wording the operator edits on the page stays hers. Every value is escaped.
 *
 * Markup = the page generator's (D:\tmp\oracle-report-layout\report-kadence.mjs cell/chartOf/infoBlock/radar),
 * which the page's own script (first core/html block of the page) drives.
 *
 * @package AwareWave\Oracle\Report
 */

namespace AwareWave\Oracle\Report;

final class Own {

	const PARTS = array( 'chart', 'radar', 'dbar' );
	/** Grid position of each earthly branch on the 4×4 chart. */
	const POS = array(
		'巳' => array( 1, 1 ),
		'午' => array( 1, 2 ),
		'未' => array( 1, 3 ),
		'申' => array( 1, 4 ),
		'辰' => array( 2, 1 ),
		'酉' => array( 2, 4 ),
		'卯' => array( 3, 1 ),
		'戌' => array( 3, 4 ),
		'寅' => array( 4, 1 ),
		'丑' => array( 4, 2 ),
		'子' => array( 4, 3 ),
		'亥' => array( 4, 4 ),
	);
	const HUA   = array(
		'祿' => 'lu',
		'權' => 'quan',
		'科' => 'ke',
		'忌' => 'ji',
	);
	const ORDER = array( '命宮', '兄弟宮', '夫妻宮', '子女宮', '財帛宮', '疾厄宮', '遷移宮', '僕役宮', '官祿宮', '田宅宮', '福德宮', '父母宮' );
	const SCORE = array(
		'廟' => 5,
		'旺' => 4.5,
		'得' => 4,
		'利' => 3.5,
		'平' => 3,
		'不' => 2,
		'陷' => 1.5,
	);

	/**
	 * @param array<string,mixed>  $report      DeepReport::clean output (with 'chart')
	 * @param array<string,string> $palaceKeys  palace name (命宮…) → slot-list key (ming…)
	 */
	public static function render( string $part, string $demoHtml, array $report, array $palaceKeys ): string {
		$chart = $report['chart'] ?? null;
		if ( ! is_array( $chart ) ) {
			return ''; // a report without a chart (older reports) gets no drawing — never the sample's
		}
		switch ( $part ) {
			case 'chart':
				return self::chart( $demoHtml, $chart, (array) ( $report['slots'] ?? array() ), $palaceKeys );
			case 'radar':
				return self::radar( $demoHtml, $chart );
			case 'dbar':
				return self::dbar( $demoHtml, $chart, (string) ( $report['slots']['decade.timeline'] ?? '' ) );
		}
		return $demoHtml;
	}

	private static function e( $s ): string {
		return htmlspecialchars( (string) $s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8' );
	}

	/** First capture of $re in $html, else $default. */
	private static function label( string $html, string $re, string $default ): string {
		return preg_match( $re, $html, $m ) ? html_entity_decode( $m[1], ENT_QUOTES, 'UTF-8' ) : $default;
	}

	// ------------------------------------------------------------------ chart

	private static function chart( string $html, array $c, array $slots, array $keys ): string {
		$pals = array();
		foreach ( (array) $c['palaces'] as $p ) {
			if ( is_array( $p ) && isset( $p['name'] ) ) {
				$pals[ $p['name'] ] = $p;
			}
		}
		// same order as the enclosed drawing (positions are explicit; the order only keeps the markup stable)
		if ( preg_match_all( '#data-cell="([^"]+)"#u', $html, $om ) ) {
			$ordered = array();
			foreach ( $om[1] as $n ) {
				if ( isset( $pals[ $n ] ) && ! isset( $ordered[ $n ] ) ) {
					$ordered[ $n ] = $pals[ $n ];
				}
			}
			$pals = $ordered + $pals;
		}
		// cells: from the chart grid's first cell to the connecting-lines drawing
		$a = strpos( $html, '<button type="button" class="awr-cell' );
		$b = strpos( $html, '<svg class="awr-lines"' );
		if ( $a !== false && $b !== false && $b > $a ) {
			$cells = '';
			foreach ( $pals as $p ) {
				$cells .= self::cell( $p, $c );
			}
			$html = substr( $html, 0, $a ) . $cells . substr( $html, $b );
		}
		// centre box
		$html = (string) preg_replace_callback(
			'#<div class="awr-chart-mid">.*?</dl>#s',
			function ( $m ) use ( $c, $pals ) {
				return self::mid( $m[0], $c, $pals );
			},
			$html,
			1
		);
		// info panels: from the first to the end of the last
		$a = strpos( $html, '<div class="awr-info" data-info=' );
		$b = strrpos( $html, '</details></div>' );
		if ( $a !== false && $b !== false && $b > $a ) {
			$tpl   = substr( $html, $a, $b + strlen( '</details></div>' ) - $a );
			$infos = '';
			foreach ( $pals as $name => $p ) {
				$infos .= self::info( $p, $tpl, $slots, $keys[ $name ] ?? '' );
			}
			$html = substr( $html, 0, $a ) . $infos . substr( $html, $b + strlen( '</details></div>' ) );
		}
		return $html;
	}

	private static function star( array $s, string $cls ): string {
		$hua = (string) ( $s['hua'] ?? '' );
		$h   = mb_substr( $hua, 1, 1, 'UTF-8' );
		return '<span class="' . $cls . '">' . self::e( $s['name'] ?? '' ) . '<i>' . self::e( $s['bright'] ?? '' ) . '</i>'
			. ( $hua !== '' && isset( self::HUA[ $h ] ) ? '<em class="awr-hua awr-' . self::HUA[ $h ] . '">' . self::e( $h ) . '</em>' : '' ) . '</span>';
	}

	private static function cell( array $p, array $c ): string {
		$name = (string) $p['name'];
		$rc   = self::POS[ $p['branch'] ?? '' ] ?? array( 1, 1 );
		$now  = (array) ( $c['now'] ?? array() );
		$main = '';
		foreach ( (array) ( $p['main'] ?? array() ) as $s ) {
			$main .= is_array( $s ) ? self::star( $s, 'awr-star' ) : '';
		}
		if ( $main === '' ) {
			$main = '<span class="awr-star awr-none">無主星</span>';
		}
		$marks = ( $name === '命宮' ? '<b class="awr-m awr-m-ming">命</b>' : '' )
			. ( $name === ( $c['body']['palace'] ?? '' ) ? '<b class="awr-m">身</b>' : '' )
			. ( $name === ( $now['decade'] ?? '' ) ? '<b class="awr-m awr-m-now">這十年</b>' : '' )
			. ( $name === ( $now['year'] ?? '' ) ? '<b class="awr-m awr-m-now">今年</b>' : '' );
		$short = function ( $x ) {
			return str_replace( '宮', '', (string) $x );
		};
		$roles = '<span class="awr-role" data-layer="decade">' . self::e( '大限' . $short( $p['dec'] ?? '' ) ) . '</span><span class="awr-role" data-layer="year">' . self::e( '流年' . $short( $p['yr'] ?? '' ) ) . '</span>';
		$lhs   = '';
		foreach ( array( 'decade', 'year' ) as $layer ) {
			foreach ( (array) ( $c['hua'][ $layer ] ?? array() ) as $h ) {
				if ( is_array( $h ) && ( $h['to'] ?? '' ) === $name && isset( self::HUA[ $h['hua'] ?? '' ] ) ) {
					$lhs .= '<em class="awr-hua awr-' . self::HUA[ $h['hua'] ] . ' awr-lh" data-layer="' . $layer . '" title="' . self::e( $h['star'] . '化' . $h['hua'] ) . '">' . self::e( mb_substr( (string) $h['star'], 0, 1, 'UTF-8' ) . $h['hua'] ) . '</em>';
				}
			}
		}
		$fly = array();
		foreach ( (array) ( $p['fly'] ?? array() ) as $f ) {
			if ( ! is_array( $f ) || ! isset( self::HUA[ $f['hua'] ?? '' ] ) ) {
				continue;
			}
			if ( ( $f['to'] ?? '' ) === $name ) {
				$lhs .= '<em class="awr-hua awr-' . self::HUA[ $f['hua'] ] . ' awr-self" title="' . self::e( $f['star'] . '化' . $f['hua'] . '（自化）' ) . '">' . self::e( '自' . $f['hua'] ) . '</em>';
			} else {
				$fly[] = $f['to'] . ':' . self::HUA[ $f['hua'] ];
			}
		}
		// the age span shown = this palace's decade in the report's decade line (the page's timeline), else none
		$age = '';
		foreach ( (array) ( $c['decades'] ?? array() ) as $d ) {
			if ( is_array( $d ) && ( $d['palace'] ?? '' ) === $name ) {
				$age = str_replace( '歲', '', (string) ( $d['age'] ?? '' ) );
				break;
			}
		}
		$aux = array_slice( array_values( array_filter( (array) ( $p['aux'] ?? array() ), 'is_string' ) ), 0, 5 );
		return '<button type="button" class="awr-cell' . ( $name === '命宮' ? ' is-ming' : '' ) . ( $name === ( $now['decade'] ?? '' ) ? ' is-now' : '' ) . '" style="grid-row:' . (int) $rc[0] . ';grid-column:' . (int) $rc[1] . '"'
			. ' data-cell="' . self::e( $name ) . '" data-opp="' . self::e( $p['opp'] ?? '' ) . '" data-tri="' . self::e( implode( ',', (array) ( $p['tri'] ?? array() ) ) ) . '" data-lh="' . self::e( $p['lh'] ?? '' ) . '"'
			. ' data-jia="' . self::e( implode( ',', (array) ( $p['jiaPals'] ?? array() ) ) ) . '" data-fly="' . self::e( implode( ',', $fly ) ) . '"'
			. ' data-dming="' . ( ( $p['dec'] ?? '' ) === '命宮' ? '1' : '' ) . '" data-yming="' . ( ( $p['yr'] ?? '' ) === '命宮' ? '1' : '' ) . '">'
			. '<span class="awr-cell-main">' . $main . '</span><span class="awr-cell-aux">' . self::e( implode( ' ', $aux ) ) . '</span><span class="awr-cell-lhs">' . $lhs . '</span>'
			. '<span class="awr-cell-foot"><span class="awr-cell-name">' . self::e( $name ) . $marks . $roles . '</span><span class="awr-cell-meta">' . self::e( ( $age !== '' ? $age . '歲' : '' ) . '　' . ( $p['stem'] ?? '' ) . ( $p['branch'] ?? '' ) ) . '</span></span><span class="awr-cell-tag"></span></button>';
	}

	private static function huaLine( array $list ): string {
		$out = array();
		foreach ( $list as $h ) {
			if ( is_array( $h ) && isset( self::HUA[ $h['hua'] ?? '' ] ) ) {
				$out[] = '<em class="awr-hua awr-' . self::HUA[ $h['hua'] ] . '">' . self::e( $h['hua'] ) . '</em>' . self::e( $h['star'] ?? '' );
			}
		}
		return implode( '　', $out );
	}

	/** Birth-year transformations in the order of the palaces holding them (as the chart lists its cells). */
	private static function byPalace( array $list, array $order ): array {
		$pos = array_flip( $order );
		usort(
			$list,
			function ( $a, $b ) use ( $pos ) {
				return ( $pos[ $a['to'] ?? '' ] ?? 99 ) <=> ( $pos[ $b['to'] ?? '' ] ?? 99 );
			}
		);
		return $list;
	}

	private static function mid( string $tpl, array $c, array $pals ): string {
		$ming  = $pals['命宮'] ?? array();
		$body  = (string) ( $c['body']['palace'] ?? '' );
		$stars = array_values( array_filter( (array) ( $c['ming']['stars'] ?? array() ), 'is_string' ) );
		$mains = '';
		foreach ( (array) ( $ming['main'] ?? array() ) as $s ) {
			$mains .= is_array( $s ) ? $s['name'] . '（' . $s['bright'] . '）' : '';
		}
		$bodyStars = array();
		foreach ( (array) ( $pals[ $body ]['main'] ?? array() ) as $s ) {
			$bodyStars[] = is_array( $s ) ? (string) $s['name'] : '';
		}
		$lab = function ( string $layer, string $def ) use ( $tpl ): string {
			$re = $layer === '' ? '#<dt>(現在)</dt>#u' : '#<dt data-layer="' . $layer . '">([^<]*)</dt>#u';
			return self::label( $tpl, $re, $def );
		};
		$head = preg_match( '#^(.*?)<div class="awr-mid-title">#s', $tpl, $m ) ? $m[1] : '<div class="awr-chart-mid">';
		// the drawing's eyebrow names the sample person's chart; this one is the member's own
		$head = (string) preg_replace( '#(<div class="awr-eyebrow">)[^<]*(</div>)#u', '$1你的命盤$2', $head, 1 );
		$now  = (array) ( $c['now'] ?? array() );
		return $head . '<div class="awr-mid-title">' . self::e( $stars ? implode( '、', $stars ) . '坐命' : '命無主星' ) . '</div><dl>'
			. '<dt>' . self::e( self::label( $tpl, '#<dl><dt>([^<]*)</dt>#u', '命宮' ) ) . '</dt><dd>' . self::e( ( $ming['branch'] ?? '' ) . '宮　' . ( $mains !== '' ? $mains : '無主星' ) ) . '</dd>'
			. '<dt>身宮</dt><dd>' . self::e( $body . '　' . implode( '、', array_filter( $bodyStars ) ) ) . '</dd>'
			. '<dt data-layer="natal">' . self::e( $lab( 'natal', '生年四化' ) ) . '</dt><dd data-layer="natal">' . self::huaLine( self::byPalace( (array) ( $c['hua']['natal'] ?? array() ), array_keys( $pals ) ) ) . '</dd>'
			. '<dt data-layer="decade">' . self::e( $lab( 'decade', '大限四化' ) ) . '</dt><dd data-layer="decade">' . self::huaLine( (array) ( $c['hua']['decade'] ?? array() ) ) . '</dd>'
			. '<dt data-layer="year">' . self::e( $lab( 'year', '流年四化' ) ) . '</dt><dd data-layer="year">' . self::huaLine( (array) ( $c['hua']['year'] ?? array() ) ) . '</dd>'
			. '<dt>' . self::e( $lab( '', '現在' ) ) . '</dt><dd>' . self::e( ( $now['age'] ?? '' ) . '歲大限在' . ( $now['decade'] ?? '' ) ) . '</dd></dl>';
	}

	private static function info( array $p, string $tpl, array $slots, string $key ): string {
		$name = (string) $p['name'];
		$L    = function ( string $re, string $def ) use ( $tpl ): string {
			return self::label( $tpl, $re, $def );
		};
		$reads = '';
		foreach ( array( 'sfsz' => '三方四正', 'liuhe' => '六合宮', 'jia' => '夾宮', 'flying' => '宮干四化飛出' ) as $k => $def ) {
			$text = (string) ( $slots[ 'palace.' . $key . '.read.' . $k ] ?? '' );
			if ( $text === '' ) {
				continue;
			}
			$b      = $L( '#awr-read-' . $k . '".*?<b>([^<]*)</b>#su', $def );
			$small  = $L( '#awr-read-' . $k . '".*?<small>([^<]*)</small>#su', '' );
			$reads .= '<section class="awr-read awr-read-' . $k . '" data-read="' . $k . '"><button type="button" class="awr-read-h" data-show="' . $k . '" aria-pressed="false"><i></i><b>' . self::e( $b ) . '</b><small>' . self::e( $small ) . '</small></button><p>' . Pick::inlineHtml( $text ) . '</p></section>';
		}
		$rel  = function ( string $label, string $go, string $txt ): string {
			return '<div class="awr-rel"><dt>' . self::e( $label ) . '</dt><dd>' . ( $go !== '' ? '<button type="button" class="awr-rel-go" data-sel="' . self::e( $go ) . '">' . self::e( $go ) . '</button>' : '' ) . self::e( $txt ) . '</dd></div>';
		};
		$dts  = preg_match_all( '#<div class="awr-rel"><dt>([^<]*)</dt>#u', $tpl, $m ) ? array_values( array_unique( $m[1] ) ) : array();
		$dt   = function ( int $i, string $def ) use ( $dts ): string {
			return $dts[ $i ] ?? $def;
		};
		$jiaL = self::label( $tpl, '#<dt>([^<]*夾[^<]*)</dt>#u', '兩側夾宮' );
		$noJ  = array_values( array_filter( $dts, function ( $x ) use ( $jiaL ) {
			return $x !== $jiaL;
		} ) );
		$sur  = (array) ( $p['surround'] ?? array() );
		$fly  = array();
		foreach ( (array) ( $p['fly'] ?? array() ) as $f ) {
			if ( is_array( $f ) ) {
				$fly[] = $f['star'] . '化' . $f['hua'] . ( ( $f['to'] ?? '' ) === $name ? '留本宮' : '入' . $f['to'] );
			}
		}
		$opp   = (string) ( $p['opp'] ?? '' );
		$rels  = $rel( $noJ[0] ?? '本宮星曜', '', (string) ( ( $sur['self'] ?? '' ) !== '' ? $sur['self'] : '無主星' ) )
			. $rel( $noJ[1] ?? '對宮星曜', $opp, '　' . str_replace( $opp, '', (string) ( $sur['opp'] ?? '' ) ) )
			. $rel( $noJ[2] ?? '兩個三合宮星曜', '', (string) ( $sur['trine'] ?? '' ) )
			. $rel( $noJ[3] ?? '六合宮', (string) ( $p['lh'] ?? '' ), '' )
			. ( ( $p['jia'] ?? '' ) !== '' ? $rel( $jiaL, '', (string) preg_replace( '/^.+?被/u', '被', (string) $p['jia'] ) . '。' ) : '' )
			. $rel( $noJ[4] ?? '宮干四化去向', '', implode( '、', $fly ) )
			. $rel( $noJ[5] ?? '大限與流年宮位', '', '這十年是大限' . ( $p['dec'] ?? '' ) . '，今年是流年' . ( $p['yr'] ?? '' ) );
		$stat  = function ( string $label, int $n, string $cls ): string {
			return '<div class="awr-stat ' . $cls . '"><span>' . self::e( $label ) . '</span><b>' . $n . '</b><i style="--n:' . min( $n, 6 ) . '"></i></div>';
		};
		$sl    = preg_match_all( '#<div class="awr-stat [^"]*"><span>([^<]*)</span>#u', $tpl, $mm ) ? $mm[1] : array();
		$stats = '<div class="awr-stats-box"><div class="awr-stats-title">' . self::e( $L( '#<div class="awr-stats-title">([^<]*)<#u', '結構統計' ) ) . '</div>'
			. $stat( $sl[0] ?? '吉星', count( (array) ( $sur['good'] ?? array() ) ), 'is-good' )
			. $stat( $sl[1] ?? '煞星', count( (array) ( $sur['bad'] ?? array() ) ), 'is-bad' )
			. $stat( $sl[2] ?? '祿權科', (int) ( $sur['lqk'] ?? 0 ), 'is-good' )
			. $stat( $sl[3] ?? '化忌', (int) ( $sur['ji'] ?? 0 ), 'is-bad' )
			. '<p>' . self::e( $L( '#<div class="awr-stats-box">.*?</div><p>([^<]*)</p>#su', '' ) ) . '</p></div>';
		return '<div class="awr-info" data-info="' . self::e( $name ) . '" hidden><div class="awr-info-head"><div><div class="awr-eyebrow">' . self::e( ( $p['stem'] ?? '' ) . ( $p['branch'] ?? '' ) ) . '</div><h3>' . self::e( $name ) . '</h3></div>'
			. '<a class="awr-btn awr-btn-ghost" href="#p-' . self::e( $key ) . '">' . self::e( $L( '#awr-btn-ghost" href="[^"]*">([^<]*)<#u', '看這一宮解讀' ) ) . '</a></div>'
			. '<div class="awr-read-title">' . self::e( $L( '#<div class="awr-read-title">([^<]*)<#u', '看懂這一宮' ) ) . '</div><div class="awr-reads">' . $reads . '</div>'
			. '<details class="awr-basis"><summary>' . self::e( $L( '#<summary>([^<]*)</summary>#u', '判讀依據' ) ) . '</summary><div class="awr-info-grid"><dl class="awr-rels">' . $rels . '</dl>' . $stats . '</div></details></div>';
	}

	// ------------------------------------------------------------------ radar

	private static function radar( string $html, array $c ): string {
		$pals = array();
		foreach ( (array) $c['palaces'] as $p ) {
			if ( is_array( $p ) ) {
				$pals[ $p['name'] ?? '' ] = $p;
			}
		}
		$score = function ( $p ) {
			$m = (array) ( $p['main'] ?? array() );
			if ( ! $m ) {
				return null;
			}
			$sum = 0;
			foreach ( $m as $s ) {
				$sum += self::SCORE[ $s['bright'] ?? '' ] ?? 3;
			}
			return $sum / count( $m );
		};
		$n    = count( self::ORDER );
		$r    = 150;
		$pt   = function ( int $i, float $rad ) use ( $n ) {
			$a = -M_PI / 2 + ( $i * 2 * M_PI ) / $n;
			return array( 200 + $rad * cos( $a ), 200 + $rad * sin( $a ) );
		};
		$vals = array();
		$bor  = array();
		foreach ( self::ORDER as $i => $name ) {
			$own        = $score( $pals[ $name ] ?? array() );
			$bor[ $i ]  = $own === null;
			$vals[ $i ] = $own ?? ( (float) ( $score( $pals[ self::ORDER[ ( $i + 6 ) % $n ] ] ?? array() ) ?? 3 ) * 0.8 );
		}
		$poly = function ( callable $radius ) use ( $pt ) {
			$pts = array();
			foreach ( self::ORDER as $i => $_ ) {
				$pts[] = implode( ',', array_map( array( self::class, 'num' ), $pt( $i, $radius( $i ) ) ) );
			}
			return implode( ' ', $pts );
		};
		$svg = '';
		for ( $k = 1; $k <= 5; $k++ ) {
			$svg .= '<polygon points="' . $poly( function () use ( $r, $k ) {
				return $r * $k / 5;
			} ) . '" class="awr-r-ring"/>';
		}
		foreach ( self::ORDER as $i => $_ ) {
			$e    = $pt( $i, $r );
			$svg .= '<line x1="200" y1="200" x2="' . self::num( $e[0] ) . '" y2="' . self::num( $e[1] ) . '" class="awr-r-spoke"/>';
		}
		$svg .= '<polygon points="' . $poly( function ( $i ) use ( $r, $vals ) {
			return $r * $vals[ $i ] / 5;
		} ) . '" class="awr-r-area"/>';
		foreach ( self::ORDER as $i => $name ) {
			$d    = $pt( $i, $r * $vals[ $i ] / 5 );
			$svg .= '<circle cx="' . self::fix1( $d[0] ) . '" cy="' . self::fix1( $d[1] ) . '" r="' . ( $bor[ $i ] ? 4 : 5 ) . '" class="awr-r-dot' . ( $bor[ $i ] ? ' is-borrow' : '' ) . '"/>';
		}
		foreach ( self::ORDER as $i => $name ) {
			$l    = $pt( $i, $r + 26 );
			$svg .= '<text x="' . self::fix1( $l[0] ) . '" y="' . self::fix1( $l[1] + 5 ) . '" text-anchor="middle" class="awr-r-label' . ( $name === '命宮' ? ' is-ming' : '' ) . '">' . self::e( str_replace( '宮', '', $name ) ) . '</text>';
		}
		return (string) preg_replace_callback(
			'#(<svg viewBox="0 0 400 400"[^>]*>).*?(</svg>)#s',
			function ( $m ) use ( $svg ) {
				return $m[1] . $svg . $m[2];
			},
			$html,
			1
		);
	}

	/** A number as the page generator (JavaScript) printed it: shortest round-trip form, no ".0". */
	private static function num( float $f ): string {
		if ( $f == floor( $f ) && abs( $f ) < 1e15 ) {
			return (string) (int) $f;
		}
		return (string) json_encode( $f );
	}

	/** JavaScript toFixed(1). */
	private static function fix1( float $f ): string {
		return sprintf( '%.1f', $f );
	}

	// ------------------------------------------------------------------ decade bar

	private static function dbar( string $html, array $c, string $timeline ): string {
		$segs = '';
		$now  = (string) ( $c['now']['decade'] ?? '' );
		foreach ( (array) ( $c['decades'] ?? array() ) as $i => $d ) {
			if ( ! is_array( $d ) ) {
				continue;
			}
			$name  = Pick::text( $timeline, 'timeline', array( 'item' => $i + 1, 'part' => 'title' ) );
			$segs .= '<div role="listitem" class="awr-dbar-seg' . ( ( $d['palace'] ?? '' ) === $now ? ' is-now' : '' ) . '"><b>' . self::e( str_replace( '歲', '', (string) ( $d['age'] ?? '' ) ) ) . '</b><span>' . self::e( $name ) . '</span></div>';
		}
		return (string) preg_replace_callback(
			'#(<div class="awr-dbar" role="list">).*?(</div></div>\s*)$#s',
			function ( $m ) use ( $segs ) {
				return $m[1] . $segs . $m[2];
			},
			$html,
			1
		);
	}
}
