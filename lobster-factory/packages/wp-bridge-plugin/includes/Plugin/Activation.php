<?php
/**
 * Activation — creates the bridge's tables (keys, nonces, requests, events).
 *
 * Uses dbDelta (idempotent: safe to run on every activation/upgrade). The DDL is sourced from the
 * store classes' tableSchema() methods so there is ONE source of truth for each schema.
 * Rollout replaces the plugin files without re-activating it (wp plugin install --force), so the activation hook alone
 * would never create a new table on a live site: maybeUpgrade() re-runs run() once per SCHEMA_VERSION bump.
 *
 * @package AwareWave\WpBridge\Plugin
 */

namespace AwareWave\WpBridge\Plugin;

use AwareWave\WpBridge\Auth\WpdbKeyStore;
use AwareWave\WpBridge\Auth\WpdbNonceStore;
use AwareWave\WpBridge\Events\WpdbEventLog;
use AwareWave\WpBridge\Idempotency\WpdbRequestLedger;

final class Activation {

	/** Bump when a table is added or changed. */
	public const SCHEMA_VERSION = 3;
	public const SCHEMA_OPTION  = 'awbridge_schema_version';

	/** Cheap per-request check (one autoloaded option); runs the DDL only when the stored version is behind. */
	public static function maybeUpgrade(): void {
		if ( (int) get_option( self::SCHEMA_OPTION, 0 ) < self::SCHEMA_VERSION ) {
			self::run();
		}
	}

	public static function run(): void {
		global $wpdb;
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';

		$collate = $wpdb->get_charset_collate();

		dbDelta( WpdbKeyStore::tableSchema( $wpdb->prefix, $collate ) );
		dbDelta( WpdbNonceStore::tableSchema( $wpdb->prefix, $collate ) );
		dbDelta( WpdbRequestLedger::tableSchema( $wpdb->prefix, $collate ) );
		dbDelta( WpdbEventLog::tableSchema( $wpdb->prefix, $collate ) );

		// dbDelta reports no failure: record the version only when the new tables really have their keys, so a failed
		// CREATE (no privilege, lost connection) is retried on the next request instead of leaving writes at 503 forever.
		if ( ( new WpdbRequestLedger( $wpdb ) )->hasPrimaryKey() && ( new WpdbEventLog( $wpdb ) )->hasPrimaryKey() ) {
			update_option( self::SCHEMA_OPTION, self::SCHEMA_VERSION, true );
		}
	}
}
