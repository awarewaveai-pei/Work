<?php
/**
 * B1: a /post retry with the same request_id answers the first result and creates nothing new.
 */

namespace AwareWave\WpBridge\Tests\Idempotency;

use AwareWave\WpBridge\Idempotency\ArrayRequestLedger;
use AwareWave\WpBridge\Idempotency\IdempotentWrite;
use PHPUnit\Framework\TestCase;

final class IdempotentWriteTest extends TestCase {

	public function test_same_request_id_returns_same_post_and_creates_one(): void {
		$posts  = array(); // stands in for wp_posts
		$create = function () use ( &$posts ): array {
			$id           = 7000 + count( $posts ) + 1;
			$posts[ $id ] = 'draft';
			return array( 'status' => 201, 'body' => array( 'ok' => true, 'status' => 'committed', 'post_id' => $id ) );
		};
		$write   = new IdempotentWrite( new ArrayRequestLedger() );
		$route   = '/aware-wave-bridge/v1/post';
		$payload = array( 'title' => 'T', 'request_id' => '0b6f3c2e-6a8e-4a51-9d1e-3f2a7c9b1d40' );
		$raw     = json_encode( $payload );

		$first  = $write->run( $payload, 'SE-01', $route, $raw, $create, 1000 );
		$second = $write->run( $payload, 'SE-01', $route, $raw, $create, 1010 );

		$this->assertSame( 201, $first['status'] );
		$this->assertSame( 201, $second['status'] );
		$this->assertSame( $first['body']['post_id'], $second['body']['post_id'] );
		$this->assertTrue( $second['body']['idempotent_replay'] );
		$this->assertCount( 1, $posts, 'the retry must not create a second post' );

		// Same id, different body: refused, still one post.
		$other = $write->run( array( 'title' => 'U', 'request_id' => $payload['request_id'] ), 'SE-01', $route, '{"title":"U"}', $create, 1020 );
		$this->assertSame( 409, $other['status'] );
		$this->assertSame( 'request_id_reused', $other['body']['error'] );
		$this->assertCount( 1, $posts );
	}
}
