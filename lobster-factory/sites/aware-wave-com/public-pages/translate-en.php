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
 *   wp eval-file translate-en.php pull --user=<admin>      prints, as JSON, en.json strings a person changed in
 *                                                           TranslatePress' editor; copy them into en.json
 *
 * A Chinese string that changed is a new string: `pending` lists it, its old English stays unused. Only en.json's
 * strings are touched, and `apply` never overwrites one a person edited on the site (it keeps it and says so).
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

// The English last written by `apply`, per Chinese string. A site row that differs from it was edited by a person in
// TranslatePress' editor: `apply` keeps it (never overwrites), `pending` lists it, `pull` prints it for en.json.
const AW_EN_APPLIED = 'aw_en_applied';
$applied = get_option( AW_EN_APPLIED, array() );
$applied = is_array( $applied ) ? $applied : array();
$rows    = array();
foreach ( $wpdb->get_results( "SELECT id, original, translated, status FROM `$table`" ) as $r ) { // phpcs:ignore WordPress.DB.PreparedSQL
	$rows[ $r->original ] = $r;
}
// 'same' | 'unapplied' (en.json not on the site yet) | 'edited' (a person changed it on the site)
$aw_state = static function ( string $zh, string $text ) use ( $rows, $applied ): string {
	$r = $rows[ $zh ] ?? null;
	if ( ! $r || '' === trim( (string) $r->translated ) || (int) $r->status !== TRP_Query::HUMAN_REVIEWED ) {
		return 'unapplied';
	}
	if ( $r->translated === $text ) {
		return 'same';
	}
	return ( isset( $applied[ $zh ] ) && $applied[ $zh ] === $r->translated ) ? 'unapplied' : 'edited';
};

if ( in_array( 'pending', $aw_args, true ) ) {
	$missing = array();
	$state   = array( 'unapplied' => array(), 'edited' => array() );
	foreach ( $rows as $original => $r ) {
		$original = (string) $original;
		if ( ! array_key_exists( $original, $en ) && preg_match( '/\p{Han}/u', $original ) ) { // no Chinese = nothing to translate
			$missing[] = $original;
		}
	}
	foreach ( $en as $zh => $text ) {
		$st = $aw_state( (string) $zh, (string) $text );
		if ( 'same' !== $st ) {
			$state[ $st ][] = (string) $zh;
		}
	}
	echo wp_json_encode( array_values( array_unique( array_merge( $missing, $state['unapplied'], $state['edited'] ) ) ), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT ), "\n";
	// stdout stays pure JSON; what to do about each kind goes to stderr
	fwrite( STDERR, count( $missing ) . " string(s) without English (add to en.json); " . count( $state['unapplied'] ) . " in en.json but not on the site (run apply); " . count( $state['edited'] ) . " edited on the site (run pull, copy into en.json).\n" );
	return;
}

if ( in_array( 'pull', $aw_args, true ) ) {
	$out = array();
	foreach ( $en as $zh => $text ) {
		if ( 'edited' === $aw_state( (string) $zh, (string) $text ) ) {
			$out[ $zh ] = $rows[ $zh ]->translated;
		}
	}
	echo wp_json_encode( (object) $out, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT ), "\n";
	fwrite( STDERR, count( $out ) . " string(s) edited on the site; copy them into en.json, then run apply.\n" );
	return;
}

if ( in_array( 'apply', $aw_args, true ) ) {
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
	$updates = array();
	$kept    = array();
	foreach ( $wpdb->get_results( "SELECT id, original, translated, status FROM `$table`" ) as $r ) { // phpcs:ignore WordPress.DB.PreparedSQL
		if ( ! isset( $en[ $r->original ] ) ) {
			continue;
		}
		$rows[ $r->original ] = $r;
		$st                   = $aw_state( (string) $r->original, $en[ $r->original ] );
		if ( 'edited' === $st ) {
			$kept[] = $r->original;
			continue;
		}
		if ( 'unapplied' === $st ) {
			$updates[] = array( 'id' => (int) $r->id, 'original' => $r->original, 'translated' => $en[ $r->original ], 'status' => TRP_Query::HUMAN_REVIEWED );
		}
		$applied[ $r->original ] = $en[ $r->original ];
	}
	foreach ( array_chunk( $updates, 200 ) as $chunk ) {
		$query->update_strings( $chunk, 'en_US', array( 'id', 'original', 'translated', 'status' ) );
	}
	update_option( AW_EN_APPLIED, array_intersect_key( $applied, $en ), false );
	if ( $kept ) {
		WP_CLI::warning( count( $kept ) . ' string(s) edited on the site were kept, not overwritten; run pull and copy them into en.json: ' . implode( ' | ', $kept ) );
	}
	WP_CLI::success( count( $updates ) . ' English string(s) written (' . count( $missing ) . ' newly registered); en.json holds ' . count( $en ) . '.' );
	return;
}

WP_CLI::error( 'Usage: wp eval-file translate-en.php pending|apply|pull --user=<admin>' );
