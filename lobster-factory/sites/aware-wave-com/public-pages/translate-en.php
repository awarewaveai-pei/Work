<?php
/**
 * aware-wave.com English (TranslatePress, set up by apply-theme.php). en.json beside this file is the one record of
 * the English: { "<Chinese string exactly as TranslatePress stored it>": "<English>" }.
 *
 *   wp eval-file translate-en.php pending --user=<admin>   prints, as JSON, every string TranslatePress has collected
 *                                                           (by someone opening an /en/ page) that en.json lacks
 *   wp eval-file translate-en.php apply --user=<admin>     writes en.json into TranslatePress (status: reviewed by a
 *                                                           person); a string TranslatePress has not collected yet is
 *                                                           added, so the page shows English on its first visit
 *
 * A Chinese string that changed is a new string: `pending` lists it, its old English stays unused. Only en.json's
 * strings are touched; a translation typed in TranslatePress' editor for any other string is left alone.
 * Undo: TranslatePress > Translate, or deactivate TranslatePress (the Chinese site does not depend on it).
 */

if ( ! defined( 'WP_CLI' ) || ! WP_CLI ) {
	return;
}
$aw_args = isset( $args ) && is_array( $args ) ? $args : array();
if ( ! class_exists( 'TRP_Translate_Press' ) ) {
	WP_CLI::error( 'TranslatePress is not active: run apply-theme.php after installing it.' );
}
global $wpdb;
$query = TRP_Translate_Press::get_trp_instance()->get_component( 'query' );
$table = $query->get_table_name( 'en_US' );
if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $table ) ) !== $table ) {
	WP_CLI::error( "TranslatePress table $table missing: run apply-theme.php first." );
}
$file = __DIR__ . '/en.json';
$en   = is_readable( $file ) ? json_decode( (string) file_get_contents( $file ), true ) : array();
if ( ! is_array( $en ) ) {
	WP_CLI::error( 'en.json is not valid JSON.' );
}

if ( in_array( 'pending', $aw_args, true ) ) {
	$out = array();
	foreach ( $wpdb->get_col( "SELECT original FROM `$table` ORDER BY id" ) as $original ) { // phpcs:ignore WordPress.DB.PreparedSQL
		if ( ! array_key_exists( $original, $en ) && preg_match( '/\p{Han}/u', $original ) ) { // no Chinese = nothing to translate
			$out[] = $original;
		}
	}
	echo wp_json_encode( array_values( array_unique( $out ) ), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT ), "\n";
	fwrite( STDERR, count( $out ) . " string(s) without English.\n" ); // stdout stays pure JSON
	return;
}

if ( in_array( 'apply', $aw_args, true ) ) {
	$rows = array();
	foreach ( $wpdb->get_results( "SELECT id, original, translated, status FROM `$table`" ) as $r ) { // phpcs:ignore WordPress.DB.PreparedSQL
		$rows[ $r->original ] = $r;
	}
	$missing = array();
	foreach ( $en as $zh => $text ) {
		if ( ! is_string( $zh ) || ! is_string( $text ) || '' === trim( $text ) ) {
			WP_CLI::error( 'en.json: every entry must map a string to a non-empty string.' );
		}
		if ( ! isset( $rows[ $zh ] ) ) {
			$missing[] = $zh;
		}
	}
	$query->insert_strings( $missing, 'en_US' ); // registers them (untranslated) so the update below can fill them
	$ids     = $wpdb->get_results( "SELECT id, original, translated, status FROM `$table`" ); // phpcs:ignore WordPress.DB.PreparedSQL
	$updates = array();
	foreach ( $ids as $r ) {
		if ( isset( $en[ $r->original ] ) && ( $r->translated !== $en[ $r->original ] || (int) $r->status !== TRP_Query::HUMAN_REVIEWED ) ) {
			$updates[] = array( 'id' => (int) $r->id, 'original' => $r->original, 'translated' => $en[ $r->original ], 'status' => TRP_Query::HUMAN_REVIEWED );
		}
	}
	foreach ( array_chunk( $updates, 200 ) as $chunk ) {
		$query->update_strings( $chunk, 'en_US', array( 'id', 'original', 'translated', 'status' ) );
	}
	WP_CLI::success( count( $updates ) . ' English string(s) written (' . count( $missing ) . ' newly registered); en.json holds ' . count( $en ) . '.' );
	return;
}

WP_CLI::error( 'Usage: wp eval-file translate-en.php pending|apply --user=<admin>' );
