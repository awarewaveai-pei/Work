<?php
/**
 * WpdbEventLog — EventLog on the {prefix}awbridge_events table. Kept forever (the write history of the site); one row
 * per committed bridge write. Created by Activation (also on upgrade, see Activation::maybeUpgrade).
 *
 * @package AwareWave\WpBridge\Events
 */

namespace AwareWave\WpBridge\Events;

use AwareWave\WpBridge\Auth\WpdbKeyStore;
use AwareWave\WpBridge\Idempotency\WpdbRequestLedger;

final class WpdbEventLog implements EventLog {

	public const MAX_LIST = 100;

	/** @var \wpdb */
	private $wpdb;
	/** @var string */
	private $table;

	/** @param \wpdb $wpdb */
	public function __construct( $wpdb ) {
		$this->wpdb  = $wpdb;
		$this->table = $wpdb->prefix . 'awbridge_events';
	}

	public function begin( array $event ): int {
		$ok = $this->wpdb->insert(
			$this->table,
			array(
				'created_at'   => (int) $event['created_at'],
				'key_id'       => (string) $event['key_id'],
				'route'        => substr( (string) $event['route'], 0, 191 ),
				'object_type'  => (string) $event['object_type'],
				'object_id'    => (string) $event['object_id'],
				'state'        => self::STATE_PENDING,
				'revertible'   => $event['revertible'] ? 1 : 0,
				'reverts'      => $event['reverts'],
				'request_id'   => $event['request_id'],
				'before_state' => $event['revertible'] ? EventState::encode( $event['before'] ) : null,
			),
			array( '%d', '%s', '%s', '%s', '%s', '%s', '%d', '%d', '%s', '%s' )
		);
		$id = (int) $this->wpdb->insert_id;
		if ( $ok === false || $id <= 0 ) {
			throw new EventLogUnavailable( 'event log INSERT failed: ' . (string) $this->wpdb->last_error );
		}
		return $id;
	}

	public function complete( int $id, string $objectId, $after, bool $revertible, string $state = self::STATE_DONE, array $created = array() ): void {
		$data = array(
			'state'       => $state,
			'created_objects' => $created === array() ? null : EventState::encode( array_values( $created ) ),
			'object_id'   => $objectId,
			'revertible'  => $revertible ? 1 : 0,
			'after_state' => $revertible ? EventState::encode( $after ) : null,
		);
		if ( ! $revertible ) {
			$data['before_state'] = null;
		}
		$updated = $this->wpdb->update( $this->table, $data, array( 'id' => $id ), null, array( '%d' ) );
		if ( $updated === false ) {
			throw new EventLogUnavailable( 'event log UPDATE failed: ' . (string) $this->wpdb->last_error );
		}
	}

	public function abort( int $id ): void {
		$this->wpdb->delete( $this->table, array( 'id' => $id, 'state' => self::STATE_PENDING ), array( '%d', '%s' ) );
	}

	public function get( int $id ): ?array {
		$row = $this->wpdb->get_row( $this->wpdb->prepare( "SELECT * FROM `{$this->table}` WHERE id = %d", $id ), 'ARRAY_A' );
		if ( $row === null && (string) $this->wpdb->last_error !== '' ) {
			throw new EventLogUnavailable( 'event log SELECT failed: ' . (string) $this->wpdb->last_error );
		}
		return is_array( $row ) ? self::out( $row ) : null;
	}

	public function forObject( string $objectType, string $objectId, int $limit ): array {
		$limit = max( 1, min( self::MAX_LIST, $limit ) );
		$rows  = $this->wpdb->get_results(
			$this->wpdb->prepare(
				"SELECT * FROM `{$this->table}` WHERE object_type = %s AND object_id = %s ORDER BY id DESC LIMIT %d",
				$objectType,
				$objectId,
				$limit
			),
			'ARRAY_A'
		);
		if ( ! is_array( $rows ) ) {
			throw new EventLogUnavailable( 'event log SELECT failed: ' . (string) $this->wpdb->last_error );
		}
		return array_map( array( self::class, 'out' ), $rows );
	}

	/** Without the primary key the table is not the one Activation creates. /health and Activation check it. */
	public function hasPrimaryKey(): bool {
		$rows = $this->wpdb->get_results(
			$this->wpdb->prepare( "SHOW INDEX FROM `{$this->table}` WHERE Key_name = %s", 'PRIMARY' )
		);
		return is_array( $rows ) && count( $rows ) === 1;
	}

	/** @param array<string,mixed> $row */
	private static function out( array $row ): array {
		return array(
			'id'          => (int) $row['id'],
			'created_at'  => (int) $row['created_at'],
			'key_id'      => (string) $row['key_id'],
			'route'       => (string) $row['route'],
			'object_type' => (string) $row['object_type'],
			'object_id'   => (string) $row['object_id'],
			'state'       => (string) $row['state'],
			'revertible'  => (bool) (int) $row['revertible'],
			'reverts'     => $row['reverts'] === null ? null : (int) $row['reverts'],
			'request_id'  => $row['request_id'] === null ? null : (string) $row['request_id'],
			'before'      => $row['before_state'] === null ? null : EventState::decode( (string) $row['before_state'] ),
			'after'       => $row['after_state'] === null ? null : EventState::decode( (string) $row['after_state'] ),
			'created'     => empty( $row['created_objects'] ) ? array() : (array) EventState::decode( (string) $row['created_objects'] ),
		);
	}

	/** Canonical DDL (dbDelta-compatible). before/after are JSON (EventState); NULL = not recorded (not revertible). */
	public static function tableSchema( string $prefix, string $collate ): string {
		$table = $prefix . 'awbridge_events';
		return "CREATE TABLE `{$table}` (\n"
			. "  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,\n"
			. "  created_at BIGINT UNSIGNED NOT NULL,\n"
			. '  key_id VARBINARY(' . WpdbKeyStore::KEY_ID_BYTES . ") NOT NULL,\n"
			. "  route VARCHAR(191) NOT NULL,\n"
			. "  object_type VARCHAR(32) NOT NULL,\n"
			. "  object_id VARCHAR(191) NOT NULL DEFAULT '',\n"
			. "  state VARCHAR(16) NOT NULL,\n"
			. "  revertible TINYINT(1) NOT NULL DEFAULT 0,\n"
			. "  reverts BIGINT UNSIGNED NULL,\n"
			. '  request_id VARBINARY(' . WpdbRequestLedger::REQUEST_ID_BYTES . ") NULL,\n"
			. "  before_state LONGTEXT NULL,\n"
			. "  after_state LONGTEXT NULL,\n"
			. "  created_objects LONGTEXT NULL,\n"
			. "  PRIMARY KEY  (id),\n"
			. "  KEY object (object_type,object_id),\n"
			. "  KEY created_at (created_at)\n"
			. ") {$collate};";
	}
}
