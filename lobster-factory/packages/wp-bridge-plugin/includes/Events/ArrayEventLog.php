<?php
/**
 * In-memory EventLog (tests). Stores before/after as JSON like the table does, so a state that does not survive JSON
 * shows up in tests too.
 *
 * @package AwareWave\WpBridge\Events
 */

namespace AwareWave\WpBridge\Events;

final class ArrayEventLog implements EventLog {

	/** @var array<int,array<string,mixed>> */
	public $rows = array();
	/** @var int */
	private $next = 1;

	public function begin( array $event ): int {
		$id                = $this->next++;
		$this->rows[ $id ] = array(
			'id'          => $id,
			'created_at'  => (int) $event['created_at'],
			'key_id'      => (string) $event['key_id'],
			'route'       => (string) $event['route'],
			'object_type' => (string) $event['object_type'],
			'object_id'   => (string) $event['object_id'],
			'state'       => self::STATE_PENDING,
			'revertible'  => (bool) $event['revertible'],
			'reverts'     => $event['reverts'],
			'request_id'  => $event['request_id'],
			'before_json' => $event['revertible'] ? EventState::encode( $event['before'] ) : null,
			'after_json'  => null,
			'created'     => array(),
		);
		return $id;
	}

	public function complete( int $id, string $objectId, $after, bool $revertible, string $state = self::STATE_DONE, array $created = array() ): void {
		$this->rows[ $id ]['created']    = array_values( $created );
		$this->rows[ $id ]['state']      = $state;
		$this->rows[ $id ]['object_id']  = $objectId;
		$this->rows[ $id ]['revertible'] = $revertible;
		$this->rows[ $id ]['after_json'] = $revertible ? EventState::encode( $after ) : null;
	}

	public function abort( int $id ): void {
		unset( $this->rows[ $id ] );
	}

	public function get( int $id ): ?array {
		return isset( $this->rows[ $id ] ) ? self::out( $this->rows[ $id ] ) : null;
	}

	public function forObject( string $objectType, string $objectId, int $limit ): array {
		$out = array();
		foreach ( array_reverse( $this->rows ) as $row ) {
			if ( $row['object_type'] === $objectType && $row['object_id'] === $objectId ) {
				$out[] = self::out( $row );
			}
		}
		return array_slice( $out, 0, $limit );
	}

	/** @param array<string,mixed> $row */
	private static function out( array $row ): array {
		$row['before'] = $row['before_json'] === null ? null : EventState::decode( $row['before_json'] );
		$row['after']  = $row['after_json'] === null ? null : EventState::decode( $row['after_json'] );
		unset( $row['before_json'], $row['after_json'] );
		return $row;
	}
}
