<?php
/**
 * WpdbRequestLedger — RequestLedger on the {prefix}awbridge_requests table.
 *
 * Atomic claim = PRIMARY KEY (key_id, request_id) + INSERT IGNORE, the same primitive as WpdbNonceStore: of two
 * concurrent twins exactly one inserts. Both id columns are VARBINARY so 'Ab' and 'ab' never fold into one row.
 * Retention: IdempotentWrite::RETENTION_SECONDS (7 days), pruned on every claim (indexed delete, bounded batch), so no
 * cron is needed. Created by Activation (also on upgrade, see Activation::maybeUpgrade).
 *
 * @package AwareWave\WpBridge\Idempotency
 */

namespace AwareWave\WpBridge\Idempotency;

use AwareWave\WpBridge\Auth\WpdbKeyStore;

final class WpdbRequestLedger implements RequestLedger {

	public const REQUEST_ID_BYTES = 64;
	private const PRUNE_BATCH     = 500;

	/** @var \wpdb */
	private $wpdb;
	/** @var string */
	private $table;

	/** @param \wpdb $wpdb */
	public function __construct( $wpdb ) {
		$this->wpdb  = $wpdb;
		$this->table = $wpdb->prefix . 'awbridge_requests';
	}

	public function claim( string $keyId, string $requestId, string $route, string $bodySha256, int $now ): ?array {
		$sql = $this->wpdb->prepare(
			"INSERT IGNORE INTO `{$this->table}` ( key_id, request_id, route, body_sha256, state, created_at ) VALUES ( %s, %s, %s, %s, %s, %d )",
			$keyId,
			$requestId,
			$route,
			$bodySha256,
			self::STATE_PENDING,
			$now
		);
		if ( ! is_string( $sql ) || $sql === '' ) {
			throw new RequestLedgerUnavailable( 'request ledger prepare() failed' );
		}
		$this->wpdb->last_error = '';
		$inserted = $this->wpdb->query( $sql );
		if ( $inserted === false ) {
			throw new RequestLedgerUnavailable( 'request ledger INSERT failed: ' . (string) $this->wpdb->last_error );
		}
		if ( (int) $inserted === 1 ) {
			return null;
		}
		if ( (string) $this->wpdb->last_error !== '' ) {
			throw new RequestLedgerUnavailable( 'request ledger INSERT ambiguous: ' . (string) $this->wpdb->last_error );
		}
		$row = $this->wpdb->get_row(
			$this->wpdb->prepare(
				"SELECT route, body_sha256, state, http_status, response, created_at FROM `{$this->table}` WHERE key_id = %s AND request_id = %s",
				$keyId,
				$requestId
			),
			ARRAY_A
		);
		if ( ! is_array( $row ) ) {
			// Duplicate on insert, gone on read: released or pruned in between. Refuse; the caller retries.
			throw new RequestLedgerUnavailable( 'request ledger row vanished between insert and read' );
		}
		$row['http_status'] = $row['http_status'] === null ? null : (int) $row['http_status'];
		$row['created_at']  = (int) $row['created_at'];
		return $row;
	}

	public function complete( string $keyId, string $requestId, int $httpStatus, string $responseJson ): void {
		$updated = $this->wpdb->update(
			$this->table,
			array( 'state' => self::STATE_DONE, 'http_status' => $httpStatus, 'response' => $responseJson ),
			array( 'key_id' => $keyId, 'request_id' => $requestId ),
			array( '%s', '%d', '%s' ),
			array( '%s', '%s' )
		);
		if ( $updated === false ) {
			// The row stays pending: a retry gets request_in_progress, never a second write.
			throw new RequestLedgerUnavailable( 'request ledger UPDATE failed: ' . (string) $this->wpdb->last_error );
		}
	}

	public function release( string $keyId, string $requestId ): void {
		// A failed delete leaves the row pending (retry refused until pruned) -- safe side, so not raised.
		$this->wpdb->delete( $this->table, array( 'key_id' => $keyId, 'request_id' => $requestId ), array( '%s', '%s' ) );
	}

	public function pruneCreatedBefore( int $cutoff ): void {
		$this->wpdb->query(
			$this->wpdb->prepare( "DELETE FROM `{$this->table}` WHERE created_at < %d LIMIT %d", $cutoff, self::PRUNE_BATCH )
		);
	}

	/** Without the primary key INSERT IGNORE never sees a twin: idempotency would silently fail open. /health reports it. */
	public function hasPrimaryKey(): bool {
		$rows = $this->wpdb->get_results(
			$this->wpdb->prepare( "SHOW INDEX FROM `{$this->table}` WHERE Key_name = %s", 'PRIMARY' )
		);
		return is_array( $rows ) && count( $rows ) === 2;
	}

	/** Canonical DDL (dbDelta-compatible). */
	public static function tableSchema( string $prefix, string $collate ): string {
		$table = $prefix . 'awbridge_requests';
		return "CREATE TABLE `{$table}` (\n"
			. '  key_id VARBINARY(' . WpdbKeyStore::KEY_ID_BYTES . ") NOT NULL,\n"
			. '  request_id VARBINARY(' . self::REQUEST_ID_BYTES . ") NOT NULL,\n"
			. "  route VARCHAR(191) NOT NULL,\n"
			. "  body_sha256 CHAR(64) CHARACTER SET ascii NOT NULL,\n"
			. "  state VARCHAR(16) NOT NULL,\n"
			. "  http_status SMALLINT UNSIGNED NULL,\n"
			. "  response LONGTEXT NULL,\n"
			. "  created_at BIGINT UNSIGNED NOT NULL,\n"
			. "  PRIMARY KEY  (key_id,request_id),\n"
			. "  KEY created_at (created_at)\n"
			. ") {$collate};";
	}
}
