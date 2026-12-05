<?php
/**
 * Block "aw-oracle/report-slot" (attribute slot = a key of data/ziwei-report-slots.json) and the same thing as
 * [aw_oracle_report_slot slot="..."] (a shortcode name cannot contain "/"). One template page holds one block per
 * slot inside Kadence blocks; each block outputs only its slot's text, with no styling of its own — the page's
 * Kadence settings decide every look.
 *
 * Which report: View::pick (the member's own deep report named by ?report=<id>, else the demo; their own report
 * that cannot be opened shows a fixed notice in every slot, never the demo). Resolved once per request. The text leaves PHP as JSON data and is drawn as text by assets/report-slot.js (reading-text.js, the
 * same renderer as "my readings"); <noscript> carries the escaped plain text.
 *
 * @package AwareWave\Oracle\Report
 */

namespace AwareWave\Oracle\Report;

use AwareWave\Oracle\Members\Readings;
use AwareWave\Oracle\Settings\Options;

final class SlotBlock {

	const NAME      = 'aw-oracle/report-slot';
	const SHORTCODE = 'aw_oracle_report_slot';
	const EDITOR    = 'aworacle-report-slot-editor';
	const FRONT     = 'aworacle-report-slot';
	const FIELD     = 'aw_oracle_report_field';
	/**
	 * An empty piece: the page hides the element holding only this (CSS). A piece next to fixed text in the same
	 * element (in=1: "走到[palace]", "命宮　[ganzhi]") gives '' instead — :only-child does not see text nodes, so the
	 * marker there would hide the fixed text with it.
	 */
	const EMPTY     = '<span class="aw-rs-empty" hidden></span>';
	const OWN       = 'aw_oracle_report_own';
	/** Hides a Kadence block / report item whose shortcode piece is empty (this report does not have it). */
	const CSS = '.aw-rs-empty{display:none}.wp-block-kadence-advancedheading:has(> .aw-rs-empty:only-child),p:has(> .aw-rs-empty:only-child),li:has(> .aw-rs-empty:only-child),.aw-report-item:has(:is(h3,h4).wp-block-kadence-advancedheading > .aw-rs-empty:only-child),:is(.kt-title-item,.kt-tabs-accordion-title):has(.kt-title-text > .aw-rs-empty:only-child){display:none}';
	/** Marks the current decade's row (the page styles .awk-time-row.is-now / .awk-time-h.is-now-h). */
	const JS = 'document.addEventListener("DOMContentLoaded",function(){document.querySelectorAll(".aw-rs-now").forEach(function(e){var r=e.closest(".awk-time-row"),h=e.closest(".awk-time-h");if(r)r.classList.add("is-now");if(h)h.classList.add("is-now-h");});});';

	/** @var array{status:string,report:array<string,mixed>|null,id:int,reason:string}|null */
	private static $current = null;

	public function register(): void {
		add_action( 'init', array( $this, 'registerBlock' ) );
		add_shortcode( self::SHORTCODE, array( $this, 'shortcode' ) );
		add_shortcode( self::FIELD, array( $this, 'fieldShortcode' ) );
		add_shortcode( self::OWN, array( $this, 'ownShortcode' ) );
		add_action( 'wp_head', array( $this, 'css' ) );
		add_action( 'enqueue_block_editor_assets', array( $this, 'editorData' ) );
		// A page showing a member's own report must never be stored by a page cache.
		add_action( 'template_redirect', array( $this, 'noCacheForOwnReport' ) );
	}

	public function registerBlock(): void {
		wp_register_script(
			self::EDITOR,
			AWORACLE_URL . 'assets/report-slot-block.js',
			array( 'wp-blocks', 'wp-element', 'wp-components', 'wp-block-editor' ),
			AWORACLE_VERSION,
			true
		);
		register_block_type(
			self::NAME,
			array(
				'api_version'     => 3,
				'title'           => __( 'Zi Wei report slot', 'aware-wave-oracle' ),
				'category'        => 'text',
				'icon'            => 'text-page',
				'editor_script'   => self::EDITOR,
				'supports'        => array( 'html' => false ),
				'attributes'      => array(
					'slot' => array(
						'type'    => 'string',
						'default' => '',
					),
				),
				'render_callback' => function ( $attrs ) {
					return self::render( is_array( $attrs ) ? (string) ( $attrs['slot'] ?? '' ) : '' );
				},
			)
		);
	}

	/** @param array<string,string>|string $atts */
	public function shortcode( $atts ): string {
		$atts = shortcode_atts(
			array(
				'slot' => '',
				'item' => '',
				'part' => '',
				'p'    => '',
				'li'   => '',
				'in'   => '',
			),
			is_array( $atts ) ? $atts : array(),
			self::SHORTCODE
		);
		$sel = array();
		if ( preg_match( '/^[1-9][0-9]?$/', (string) $atts['item'] ) ) {
			$sel['item'] = (int) $atts['item'];
		}
		if ( in_array( $atts['part'], Pick::PARTS, true ) ) {
			$sel['part'] = $atts['part'];
		}
		if ( preg_match( '/^[1-9][0-9]?\+?$/', (string) $atts['p'] ) ) {
			$sel['p'] = (string) $atts['p'];
		}
		if ( preg_match( '/^[1-9][0-9]?$/', (string) $atts['li'] ) ) {
			$sel['li'] = (int) $atts['li'];
		}
		if ( ! $sel ) {
			return self::render( (string) $atts['slot'] );
		}
		$out = self::inline( (string) $atts['slot'], $sel );
		return $out === self::EMPTY && $atts['in'] === '1' ? '' : $out;
	}

	/**
	 * A piece of a slot as inline text, for a shortcode inside a Kadence block's own text (the block keeps its
	 * element and classes). Empty piece → a marker span; the page hides a container holding one
	 * (".aw-report-item:has(.aw-rs-empty)", SlotBlock::CSS). Server-rendered: no script needed.
	 *
	 * @param array{item?:int,part?:string,p?:string,li?:int} $sel
	 */
	public static function inline( string $slot, array $sel ): string {
		$all = Slots::all();
		if ( ! isset( $all[ $slot ] ) ) {
			return '';
		}
		$view = self::current();
		if ( $view['status'] === View::UNAVAILABLE ) {
			$text = ( $sel['item'] ?? 0 ) > 1 || ( isset( $sel['p'] ) && $sel['p'] !== '1' && $sel['p'] !== '1+' ) || ( $sel['li'] ?? 1 ) > 1 || in_array( $sel['part'] ?? 'all', array( 'tag', 'body', 'age', 'years', 'palace' ), true )
				? ''
				: __( 'This report cannot be opened right now. Please contact us.', 'aware-wave-oracle' );
		} else {
			$text = Pick::text( DeepReport::slotText( (array) $view['report'], $slot ), $all[ $slot ]['format'], $sel );
		}
		if ( $text === '' ) {
			return self::EMPTY;
		}
		return str_replace( '[', '&#91;', Pick::inlineHtml( $text ) );
	}

	/**
	 * [aw_oracle_report_field field="hero.title" in=1]: one value of the report's chart (Report\Chart::field); a report
	 * without one (older reports, the placeholder demo) → empty (self::EMPTY).
	 *
	 * @param array<string,string>|string $atts
	 */
	public function fieldShortcode( $atts, $content = '' ): string {
		$field = is_array( $atts ) ? (string) ( $atts['field'] ?? '' ) : '';
		$in    = is_array( $atts ) && ( $atts['in'] ?? '' ) === '1';
		$value = self::fieldValue( $field );
		if ( $value === '' ) {
			return $in ? '' : self::EMPTY;
		}
		// the current decade's row gets the page's "is-now" look (script in css())
		$now = substr( $field, -4 ) === '.now' ? '<span class="aw-rs-now" hidden></span>' : '';
		return $value . $now;
	}

	/** Inline HTML of one field ('' = this report has no such value). */
	private static function fieldValue( string $field ): string {
		$view = self::current();
		if ( ! preg_match( '/^[a-z_]+(?:\.[a-z0-9_]+){0,2}$/', $field ) || $view['status'] === View::UNAVAILABLE ) {
			return '';
		}
		$chart = $view['report']['chart'] ?? null;
		if ( ! is_array( $chart ) ) {
			return ''; // older reports and the placeholder demo have no chart
		}
		if ( $field === 'now.what' ) {
			// what the member's current decade is about = its item in the report's decade line
			$n     = Chart::nowDecade( $chart );
			$value = $n ? Pick::text( DeepReport::slotText( (array) $view['report'], 'decade.timeline' ), 'timeline', array( 'item' => $n, 'part' => 'body' ) ) : '';
			return $value === '' ? '' : str_replace( '[', '&#91;', Pick::inlineHtml( $value ) );
		}
		$value = Chart::field( $chart, $field, Slots::palaces() );
		return $value === '' ? '' : str_replace( '[', '&#91;', esc_html( $value ) );
	}

	/**
	 * [aw_oracle_report_own part="chart|radar|dbar|sample"]…[/aw_oracle_report_own] (Report\Own). The demo keeps the
	 * enclosed drawing; a member's own report gets it redrawn from their chart; an unavailable one shows nothing.
	 *
	 * @param array<string,string>|string $atts
	 */
	public function ownShortcode( $atts, $content = '' ): string {
		$part = is_array( $atts ) ? (string) ( $atts['part'] ?? '' ) : '';
		$in   = is_array( $atts ) && ( $atts['in'] ?? '' ) === '1';
		$view = self::current();
		if ( $view['status'] === View::DEMO ) {
			return (string) $content;
		}
		if ( $view['status'] === View::OWN && in_array( $part, Own::PARTS, true ) ) {
			$out = Own::render( $part, (string) $content, (array) $view['report'], array_flip( Slots::palaces() ) );
			if ( $out !== '' ) {
				return str_replace( '[', '&#91;', $out );
			}
		}
		// own report without a chart, an unavailable report, part="sample" (text only the sample page has)
		return $in ? '' : self::EMPTY;
	}

	public function css(): void {
		if ( ! is_singular() ) {
			return;
		}
		$post = get_post();
		if ( $post && strpos( (string) $post->post_content, 'aw_oracle_report_' ) !== false ) {
			echo '<style id="aworacle-report-empty">' . self::CSS . '</style><script>' . self::JS . '</script>' . PHP_EOL; // phpcs:ignore WordPress.Security.EscapeOutput -- constants
		}
	}

	public static function render( string $slot ): string {
		if ( ! Slots::has( $slot ) ) {
			return '';
		}
		$view = self::current();
		$text = $view['status'] === View::UNAVAILABLE
			? __( 'This report cannot be opened right now. Please contact us.', 'aware-wave-oracle' )
			: DeepReport::slotText( (array) $view['report'], $slot );
		if ( $text === '' ) {
			return ''; // an optional slot this report does not have
		}
		wp_enqueue_script( 'aworacle-reading-text', AWORACLE_URL . 'assets/reading-text.js', array(), AWORACLE_VERSION, true );
		wp_enqueue_script( self::FRONT, AWORACLE_URL . 'assets/report-slot.js', array( 'aworacle-reading-text' ), AWORACLE_VERSION, true );
		// "[" escaped too: the block output passes do_shortcode (the_content priority 11), which would expand a
		// shortcode name inside the report text and break the JSON.
		$json  = str_replace( '[', '\u005B', (string) wp_json_encode( $text, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE ) );
		$plain = str_replace( '[', '&#91;', esc_html( $text ) );
		return '<div class="aw-oracle-report-slot" data-aw-report-slot="' . esc_attr( $slot ) . '" data-aw-report-status="' . esc_attr( $view['status'] ) . '">'
			. '<script type="application/json">' . $json . '</script>'
			. '<noscript>' . nl2br( $plain ) . '</noscript>'
			. '</div>';
	}

	/** @return array{status:string,report:array<string,mixed>|null,id:int,reason:string} */
	private static function current(): array {
		if ( self::$current !== null ) {
			return self::$current;
		}
		$key = Options::dataKey();
		// Readings::get with an empty key returns the member's row with data null → UNAVAILABLE, not the demo.
		$fetch = function ( int $userId, int $id ) use ( $key ): ?array {
			return Readings::get( $userId, $id, $key );
		};
		// phpcs:ignore WordPress.Security.NonceVerification -- read-only choice of what to show; ownership is checked by Readings::get
		$param = isset( $_GET[ View::PARAM ] ) ? wp_unslash( $_GET[ View::PARAM ] ) : null;
		self::$current = View::pick( get_current_user_id(), $param, $fetch, get_option( View::DEMO_OPTION, '' ) );
		if ( self::$current['status'] === View::UNAVAILABLE ) {
			error_log( 'aworacle report ' . self::$current['id'] . ' of user ' . get_current_user_id() . ' unavailable: ' . self::$current['reason'] ); // phpcs:ignore WordPress.PHP.DevelopmentFunctions
		}
		return self::$current;
	}

	public function noCacheForOwnReport(): void {
		// phpcs:ignore WordPress.Security.NonceVerification
		if ( is_user_logged_in() && isset( $_GET[ View::PARAM ] ) ) {
			nocache_headers();
		}
	}

	public function editorData(): void {
		if ( ! current_user_can( 'edit_posts' ) ) {
			return;
		}
		$slots = array();
		foreach ( Slots::all() as $slot ) {
			$slots[] = array(
				'key'   => $slot['key'],
				'title' => $slot['label'],
			);
		}
		$data = array(
			'slots'  => $slots,
			'labels' => array(
				'title'   => __( 'Zi Wei report slot', 'aware-wave-oracle' ),
				'pick'    => __( 'Choose the slot this block shows:', 'aware-wave-oracle' ),
				'filter'  => __( 'Find a slot (title or key)', 'aware-wave-oracle' ),
				'chosen'  => __( 'Slot:', 'aware-wave-oracle' ),
				'unknown' => __( 'This slot is not in the slot list; the block shows nothing.', 'aware-wave-oracle' ),
				'preview' => __( 'On the published page: the text of this slot in the report of the signed-in member, or in the demo report.', 'aware-wave-oracle' ),
			),
		);
		wp_add_inline_script( self::EDITOR, 'window.AWORACLE_REPORT_SLOTS=' . wp_json_encode( $data ) . ';', 'before' );
	}
}
