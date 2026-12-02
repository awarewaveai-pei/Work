<?php
/**
 * P10 acceptance on a real WordPress (saved readings). Run with WP-CLI, plugin active and AWORACLE_DATA_KEY set:
 *   wp eval-file tests/wp/readings-check.php
 * Checks: anonymous 401; another member cannot read, list or delete (404 / empty); the same reading saved twice is
 * one row; the free limit refuses the next one (409); "<script>" comes back as the same characters; the stored blob
 * is ciphertext; privacy export has the group; privacy erase and user deletion leave 0 rows; an existing chart and
 * "me" mark of a member who saves readings are untouched until erase. Prints PASS/FAIL; exits 1 on any FAIL.
 * Creates and deletes its own users (aworacle-ra / rb / rc).
 *
 * @package AwareWave\Oracle\Tests
 */

defined( 'WP_CLI' ) || exit;

use AwareWave\Oracle\Members\Me;
use AwareWave\Oracle\Members\Reading;
use AwareWave\Oracle\Members\Readings;
use AwareWave\Oracle\Members\Store;

$failed = 0;
$check  = function ( string $name, bool $ok, string $detail = '' ) use ( &$failed ) {
	WP_CLI::log( ( $ok ? 'PASS ' : 'FAIL ' ) . $name . ( $ok || $detail === '' ? '' : ' — ' . $detail ) );
	if ( ! $ok ) {
		++$failed;
	}
};
$user = function ( string $login ): int {
	$u = get_user_by( 'login', $login );
	if ( $u ) {
		return (int) $u->ID;
	}
	return (int) wp_insert_user(
		array(
			'user_login' => $login,
			'user_email' => $login . '@example.test',
			'user_pass'  => wp_generate_password( 24 ),
			'role'       => 'subscriber',
		)
	);
};
$call = function ( string $method, string $path, int $userId, ?array $body = null ): array {
	wp_set_current_user( $userId );
	$req = new WP_REST_Request( $method, '/aworacle/v1/' . $path );
	if ( $userId > 0 ) {
		$req->set_header( 'X-WP-Nonce', wp_create_nonce( 'wp_rest' ) );
	}
	if ( $body !== null ) {
		$req->set_header( 'Content-Type', 'application/json' );
		$req->set_body( wp_json_encode( $body ) );
	}
	$res = rest_do_request( $req );
	return array( $res->get_status(), $res->get_data() );
};
$count = function ( int $userId ): int {
	global $wpdb;
	return (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM ' . Readings::table() . ' WHERE user_id = %d', $userId ) ); // phpcs:ignore
};
$birth = array(
	'calendar' => 'solar', 'year' => 1990, 'month' => 5, 'day' => 6, 'hour' => 7, 'minute' => 8, 'gender' => '女',
	'place'    => array( 'label' => 'Taipei', 'lat' => 25.03, 'lon' => 121.56, 'zone' => 'Asia/Taipei' ),
);

$a = $user( 'aworacle-ra' );
$b = $user( 'aworacle-rb' );
Store::deleteAllFor( $a );
Store::deleteAllFor( $b );
$check( 'schema 3 installed, readings table exists', get_option( Store::SCHEMA_OPTION ) === Store::SCHEMA_VERSION && Readings::tableExists() );

// Old data: A already has a chart marked as "me" before saving any reading.
[ , $chart ] = $call( 'POST', 'charts', $a, array( 'name' => 'Me', 'birth' => $birth ) );
$cid = (int) ( $chart['id'] ?? 0 );
$call( 'PUT', 'me', $a, array( 'id' => $cid ) );

$text = "## 命格\n<script>alert('Rd-Canary')</script> **重點**";
$body = array( 'tool' => 'ziwei', 'locale' => 'zh-TW', 'text' => $text );

[ $s ] = $call( 'POST', 'readings', 0, $body );
$check( 'anonymous POST → 401', $s === 401, (string) $s );
[ $s ] = $call( 'GET', 'readings', 0 );
$check( 'anonymous GET → 401', $s === 401, (string) $s );

[ $s, $made ] = $call( 'POST', 'readings', $a, $body );
$rid = (int) ( $made['id'] ?? 0 );
$check( 'A saves → 201', $s === 201 && $rid > 0, (string) $s );
[ $s, $again ] = $call( 'POST', 'readings', $a, $body );
$check( 'same reading again → 200 existing, still one row', $s === 200 && ( $again['id'] ?? 0 ) === $rid && ! empty( $again['existing'] ) && $count( $a ) === 1, (string) $s );
[ $s, $bad ] = $call( 'POST', 'readings', $a, array( 'chartId' => 999999999 ) + $body );
$check( 'someone else\'s / missing chart id → 400', $s === 400 && in_array( 'chartId', $bad['data']['fields'] ?? array(), true ), (string) $s );
[ $s ] = $call( 'POST', 'readings', $a, array( 'text' => str_repeat( '字', Reading::TEXT_MAX + 1 ) ) + $body );
$check( 'text over the size limit → 400', $s === 400, (string) $s );

[ $s, $one ] = $call( 'GET', 'readings/' . $rid, $a );
$check( 'A reads it back: <script> is the same text', $s === 200 && ( $one['text'] ?? '' ) === $text, wp_json_encode( $one ) );
[ $s ] = $call( 'GET', 'readings/' . $rid, $b );
$check( 'B reads A\'s reading → 404', $s === 404, (string) $s );
[ $s ] = $call( 'DELETE', 'readings/' . $rid, $b );
$check( 'B deletes A\'s reading → 404', $s === 404, (string) $s );
[ $s, $list ] = $call( 'GET', 'readings', $b );
$check( 'B\'s list is empty', $s === 200 && $list['items'] === array(), (string) $s );
$check( 'A\'s reading still there', $count( $a ) === 1 );

global $wpdb;
$raw = (string) $wpdb->get_var( $wpdb->prepare( 'SELECT data FROM ' . Readings::table() . ' WHERE id = %d', $rid ) ); // phpcs:ignore
$check( 'stored blob is ciphertext', strpos( $raw, 'v1.' ) === 0 && strpos( $raw, 'Rd-Canary' ) === false && strpos( $raw, 'ziwei' ) === false );

// Limit: fill up to the free limit, the next one is refused.
for ( $i = $count( $a ); $i < Readings::LIMITS[ Reading::TIER_BRIEF ]; $i++ ) {
	Readings::create( $a, array( 'text' => 'fill ' . $i ) + Reading::clean( $body ), \AwareWave\Oracle\Settings\Options::dataKey() );
}
[ $s ] = $call( 'POST', 'readings', $a, array( 'text' => 'one more' ) + $body );
$check( 'over the limit → 409', $s === 409 && $count( $a ) === Readings::LIMITS[ Reading::TIER_BRIEF ], $s . ' / ' . $count( $a ) );
$deep = Readings::create( $a, Reading::withPurchase( Reading::clean( $body ), 1, 2, 3 ), \AwareWave\Oracle\Settings\Options::dataKey(), Reading::TIER_DEEP );
$check( 'a paid report is not blocked by the free limit', $deep['status'] === Readings::CREATED, $deep['status'] );

[ $s, $mine ] = $call( 'GET', 'charts/' . $cid, $a );
$check( 'old data: A\'s chart and "me" mark unchanged', $s === 200 && ( $mine['birth']['year'] ?? 0 ) === 1990 && Me::id( $a ) === $cid );

$exporters = apply_filters( 'wp_privacy_personal_data_exporters', array() );
$export    = call_user_func( $exporters['aware-wave-oracle']['callback'], 'aworacle-ra@example.test', 1 );
$groups    = array_values( array_unique( array_column( $export['data'], 'group_id' ) ) );
$check( 'privacy export has the readings group, decrypted', in_array( 'aworacle-readings', $groups, true ) && strpos( wp_json_encode( $export['data'], JSON_UNESCAPED_UNICODE ), 'Rd-Canary' ) !== false, wp_json_encode( $groups ) );

$erasers = apply_filters( 'wp_privacy_personal_data_erasers', array() );
call_user_func( $erasers['aware-wave-oracle']['callback'], 'aworacle-ra@example.test', 1 );
$check( 'after privacy erase: 0 readings', $count( $a ) === 0, (string) $count( $a ) );

$c = $user( 'aworacle-rc' );
$call( 'POST', 'readings', $c, $body );
$check( 'C has a reading before deletion', $count( $c ) === 1 );
require_once ABSPATH . 'wp-admin/includes/user.php';
wp_delete_user( $c );
$check( 'after user deletion: 0 readings', $count( $c ) === 0, (string) $count( $c ) );

wp_delete_user( $a );
wp_delete_user( $b );
if ( $failed > 0 ) {
	WP_CLI::halt( 1 );
}
