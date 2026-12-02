<?php
/**
 * {prefix}aworacle_readings: readings a member saved to their account ("my readings", card P10), and the paid
 * deep reports of ORACLE-WP-SPEC §8 Z3 in the same table (tier "deep", purchase record inside the sealed data).
 *
 * Columns in the clear: id, user_id, tier, digest (keyed hash of the content, Reading::digest), timestamps.
 * Everything else (tool, language, chart id, text, purchase) is one Vault blob bound to "readings:<user id>".
 *
 * Same invariants as Members\Store, which drives this table's install, drop, orphan purge and member erasure:
 *  - ownership: every read and delete has "AND user_id = <the member>" in the same statement;
 *  - one copy: (user_id, digest) is unique; saving the same reading again returns the row already there;
 *  - limits per member and tier (LIMITS), counted and inserted under one per-member lock.
 *
 * @package AwareWave\Oracle\Members
 */

namespace AwareWave\Oracle\Members;

use AwareWave\Oracle\Crypto\Vault;

final class Readings {

	const TABLE = 'aworacle_readings';
	/**
	 * Rows a member may keep per tier. Free readings: 100 (a member who saves a reading of every tool every day
	 * fills it in about a week, then chooses what to delete; nothing is ever deleted for them). Paid reports
	 * have their own count, so free readings can never block keeping a report that was paid for.
	 */
	const LIMITS = array(
		Reading::TIER_BRIEF => 100,
		Reading::TIER_DEEP  => 500,
	);

	const CREATED  = 'created';
	const EXISTING = 'existing';
	const AT_LIMIT = 'limit';
	const FAILED   = 'failed';

	public static function table(): string {
		global $wpdb;
		return $wpdb->prefix . self::TABLE;
	}

	public static function context( int $userId ): string {
		return 'readings:' . $userId;
	}

	public static function tableExists(): bool {
		global $wpdb;
		$table = self::table();
		return $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $table ) ) ) === $table;
	}

	/** Called by Store::install (dbDelta format: two spaces after PRIMARY KEY, one column per line). */
	public static function install( string $charset ): bool {
		$table = self::table();
		dbDelta(
			"CREATE TABLE {$table} (
  id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  user_id bigint(20) unsigned NOT NULL,
  tier varchar(10) NOT NULL,
  digest char(64) NOT NULL,
  data mediumtext NOT NULL,
  created_at datetime NOT NULL,
  updated_at datetime NOT NULL,
  PRIMARY KEY  (id),
  UNIQUE KEY user_digest (user_id,digest),
  KEY user_tier (user_id,tier)
) {$charset};"
		);
		return self::tableExists();
	}

	public static function drop(): void {
		global $wpdb;
		$wpdb->query( 'DROP TABLE IF EXISTS ' . self::table() ); // phpcs:ignore WordPress.DB.PreparedSQL -- table name constant
	}

	/** Rows whose member no longer exists (or, on multisite, no longer belongs to this site). */
	public static function purgeOrphans(): int {
		global $wpdb;
		if ( ! self::tableExists() ) {
			return 0;
		}
		$table   = self::table();
		$removed = (int) $wpdb->query( "DELETE t FROM {$table} t LEFT JOIN {$wpdb->users} u ON u.ID = t.user_id WHERE u.ID IS NULL" ); // phpcs:ignore WordPress.DB.PreparedSQL -- table names only
		if ( is_multisite() ) {
			$removed += (int) $wpdb->query(
				$wpdb->prepare(
					"DELETE t FROM {$table} t WHERE NOT EXISTS (SELECT 1 FROM {$wpdb->usermeta} m WHERE m.user_id = t.user_id AND m.meta_key = %s)", // phpcs:ignore WordPress.DB.PreparedSQL
					$wpdb->get_blog_prefix() . 'capabilities'
				)
			);
		}
		return $removed;
	}

	/** How many rows the member has (all tiers). */
	public static function countFor( int $userId ): int {
		global $wpdb;
		return (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM ' . self::table() . ' WHERE user_id = %d', $userId ) ); // phpcs:ignore WordPress.DB.PreparedSQL
	}

	/** Every row of the member (privacy erasure, user deletion). Needs no key. */
	public static function deleteAllFor( int $userId ): int {
		global $wpdb;
		if ( $userId <= 0 || ! self::tableExists() ) {
			return 0;
		}
		return (int) $wpdb->query( $wpdb->prepare( 'DELETE FROM ' . self::table() . ' WHERE user_id = %d', $userId ) ); // phpcs:ignore WordPress.DB.PreparedSQL
	}

	/**
	 * The member's rows, newest first; data null = the current key cannot open it.
	 * $all: every row (privacy export); otherwise at most the sum of LIMITS.
	 *
	 * @return array<int,array{id:int,tier:string,data:array<string,mixed>|null,created_at:string}>
	 */
	public static function listFor( int $userId, string $key, bool $all = false ): array {
		global $wpdb;
		$sql  = 'SELECT id, tier, data, created_at FROM ' . self::table() . ' WHERE user_id = %d ORDER BY id DESC'; // phpcs:ignore WordPress.DB.PreparedSQL
		$rows = $all
			? $wpdb->get_results( $wpdb->prepare( $sql, $userId ), ARRAY_A ) // phpcs:ignore WordPress.DB.PreparedSQL
			: $wpdb->get_results( $wpdb->prepare( $sql . ' LIMIT %d', $userId, array_sum( self::LIMITS ) ), ARRAY_A ); // phpcs:ignore WordPress.DB.PreparedSQL
		$out = array();
		foreach ( (array) $rows as $row ) {
			$out[] = self::shape( $userId, $row, $key );
		}
		return $out;
	}

	/** @return array{id:int,tier:string,data:array<string,mixed>|null,created_at:string}|null */
	public static function get( int $userId, int $id, string $key ): ?array {
		global $wpdb;
		$row = $wpdb->get_row(
			$wpdb->prepare( 'SELECT id, tier, data, created_at FROM ' . self::table() . ' WHERE id = %d AND user_id = %d', $id, $userId ), // phpcs:ignore WordPress.DB.PreparedSQL
			ARRAY_A
		);
		return is_array( $row ) ? self::shape( $userId, $row, $key ) : null;
	}

	/**
	 * Saves one reading of the member. Same content again → the row already there (EXISTING), not a second copy.
	 *
	 * @param array<string,mixed> $data a Reading::clean() result (deep: through Reading::withPurchase)
	 * @return array{status:string,id:int} status CREATED | EXISTING | AT_LIMIT | FAILED (no table, lock timeout,
	 *                                     insert error); id 0 unless CREATED or EXISTING
	 */
	public static function create( int $userId, array $data, string $key, string $tier = Reading::TIER_BRIEF ): array {
		global $wpdb;
		if ( ! isset( self::LIMITS[ $tier ] ) || $userId <= 0 ) {
			return array( 'status' => self::FAILED, 'id' => 0 );
		}
		$digest = Reading::digest( $tier, $data, $key );
		// Fixed length: MySQL lock names are at most 64 characters, table prefixes can be long.
		$lock   = 'aworacle:r:' . md5( $wpdb->prefix ) . ':' . $userId;
		if ( (int) $wpdb->get_var( $wpdb->prepare( 'SELECT GET_LOCK(%s, 5)', $lock ) ) !== 1 ) {
			return array( 'status' => self::FAILED, 'id' => 0 );
		}
		try {
			$have = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT id FROM ' . self::table() . ' WHERE user_id = %d AND digest = %s', $userId, $digest ) ); // phpcs:ignore WordPress.DB.PreparedSQL
			if ( $have > 0 ) {
				return array( 'status' => self::EXISTING, 'id' => $have );
			}
			$count = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM ' . self::table() . ' WHERE user_id = %d AND tier = %s', $userId, $tier ) ); // phpcs:ignore WordPress.DB.PreparedSQL
			if ( $count >= self::LIMITS[ $tier ] ) {
				return array( 'status' => self::AT_LIMIT, 'id' => 0 );
			}
			$now = current_time( 'mysql', true );
			$ok  = $wpdb->insert(
				self::table(),
				array(
					'user_id'    => $userId,
					'tier'       => $tier,
					'digest'     => $digest,
					'data'       => Vault::seal( $data, $key, self::context( $userId ) ),
					'created_at' => $now,
					'updated_at' => $now,
				),
				array( '%d', '%s', '%s', '%s', '%s', '%s' )
			);
			return $ok ? array( 'status' => self::CREATED, 'id' => (int) $wpdb->insert_id ) : array( 'status' => self::FAILED, 'id' => 0 );
		} finally {
			$wpdb->query( $wpdb->prepare( 'SELECT RELEASE_LOCK(%s)', $lock ) );
		}
	}

	/** False = no such row of this member. Needs no key. */
	public static function delete( int $userId, int $id ): bool {
		global $wpdb;
		$deleted = $wpdb->query( $wpdb->prepare( 'DELETE FROM ' . self::table() . ' WHERE id = %d AND user_id = %d', $id, $userId ) ); // phpcs:ignore WordPress.DB.PreparedSQL
		return is_int( $deleted ) && $deleted > 0;
	}

	/**
	 * @param array<string,mixed> $row
	 * @return array{id:int,tier:string,data:array<string,mixed>|null,created_at:string}
	 */
	private static function shape( int $userId, array $row, string $key ): array {
		return array(
			'id'         => (int) $row['id'],
			'tier'       => (string) $row['tier'],
			'data'       => $key === '' ? null : Vault::open( (string) $row['data'], $key, self::context( $userId ) ),
			'created_at' => (string) $row['created_at'],
		);
	}
}
