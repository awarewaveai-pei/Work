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

	/** @var array{status:string,report:array<string,mixed>|null,id:int,reason:string}|null */
	private static $current = null;

	public function register(): void {
		add_action( 'init', array( $this, 'registerBlock' ) );
		add_shortcode( self::SHORTCODE, array( $this, 'shortcode' ) );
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
		$atts = shortcode_atts( array( 'slot' => '' ), is_array( $atts ) ? $atts : array(), self::SHORTCODE );
		return self::render( (string) $atts['slot'] );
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
