<?php
/**
 * In-memory RequestLedger (tests).
 *
 * @package AwareWave\WpBridge\Idempotency
 */

namespace AwareWave\WpBridge\Idempotency;

final class ArrayRequestLedger implements RequestLedger {

	/** @var array<string,array<string,mixed>> */
	public $rows = array();

	public function claim( string $keyId, string $requestId, string $route, string $bodySha256, int $now ): ?array {
		$k = $keyId . "\0" . $requestId;
		if ( isset( $this->rows[ $k ] ) ) {
			return $this->rows[ $k ];
		}
		$this->rows[ $k ] = array(
			'route'       => $route,
			'body_sha256' => $bodySha256,
			'state'       => self::STATE_PENDING,
			'http_status' => null,
			'response'    => null,
			'created_at'  => $now,
		);
		return null;
	}

	public function complete( string $keyId, string $requestId, int $httpStatus, string $responseJson ): void {
		$k = $keyId . "\0" . $requestId;
		$this->rows[ $k ]['state']       = self::STATE_DONE;
		$this->rows[ $k ]['http_status'] = $httpStatus;
		$this->rows[ $k ]['response']    = $responseJson;
	}

	public function release( string $keyId, string $requestId ): void {
		unset( $this->rows[ $keyId . "\0" . $requestId ] );
	}

	public function pruneCreatedBefore( int $cutoff ): void {
		foreach ( $this->rows as $k => $row ) {
			if ( (int) $row['created_at'] < $cutoff ) {
				unset( $this->rows[ $k ] );
			}
		}
	}
}
