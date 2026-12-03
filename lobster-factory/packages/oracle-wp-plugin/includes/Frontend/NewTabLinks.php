<?php
/**
 * Setting links_new_tab: front-end pages load assets/new-tab.js, which opens every link to another page in a new tab.
 * Done in the browser at click time so it covers menus, Kadence buttons, widgets and content added later alike,
 * without rewriting stored post content.
 *
 * @package AwareWave\Oracle
 */

namespace AwareWave\Oracle\Frontend;

use AwareWave\Oracle\Settings\Options;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class NewTabLinks {
	const SCRIPT = 'aworacle-new-tab';

	public function register(): void {
		add_action( 'wp_enqueue_scripts', array( $this, 'enqueue' ) );
	}

	public function enqueue(): void {
		if ( empty( Options::get()['links_new_tab'] ) ) {
			return;
		}
		wp_enqueue_script( self::SCRIPT, AWORACLE_URL . 'assets/new-tab.js', array(), AWORACLE_VERSION, true );
	}
}
