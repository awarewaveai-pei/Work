<?php
/**
 * Plugin Name: AwareWave translated tab title
 * Description: Browser-tab title (and Rank Math head text, if installed) in the page's TranslatePress language.
 *
 * Free TranslatePress translates the body, never <title>. The logic is the oracle plugin's, not a copy:
 * lobster-factory/packages/oracle-wp-plugin/includes/Seo/TranslatedTitles.php is placed beside this file as
 * aw-trp-document-title/TranslatedTitles.php (deploy: copy BOTH files). Without it, or without TranslatePress,
 * nothing is hooked and titles stay as they are.
 */

$aw_trp_titles = __DIR__ . '/aw-trp-document-title/TranslatedTitles.php';
if ( ! class_exists( '\\AwareWave\\Oracle\\Seo\\TranslatedTitles' ) && is_readable( $aw_trp_titles ) ) {
	require_once $aw_trp_titles;
}
unset( $aw_trp_titles );
if ( class_exists( '\\AwareWave\\Oracle\\Seo\\TranslatedTitles' ) ) {
	// plugins_loaded: TranslatePress (a normal plugin) has defined trp_translate() by then; mu-plugins load earlier.
	add_action( 'plugins_loaded', array( '\\AwareWave\\Oracle\\Seo\\TranslatedTitles', 'register' ), 20 );
}
