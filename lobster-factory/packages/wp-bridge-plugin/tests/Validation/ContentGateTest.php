<?php
/**
 * B1: /draft/update runs the same Kadence check as /post -- broken Kadence markup gets the 422 body, before any save.
 */

namespace AwareWave\WpBridge\Tests\Validation;

use AwareWave\WpBridge\Validation\ContentGate;
use PHPUnit\Framework\TestCase;

final class ContentGateTest extends TestCase {

	public function test_draft_with_broken_kadence_block_is_refused_422_body(): void {
		$content = '<!-- wp:kadence/rowlayout {"uniqueID":"r1"} --><div></div><!-- /wp:kadence/rowlayout -->';
		$parsed  = array( array( 'blockName' => 'kadence/rowlayout', 'attrs' => array( 'uniqueID' => 'r1' ), 'innerBlocks' => array() ) );
		$gate    = new ContentGate(
			function ( string $c ) use ( $content, $parsed ) {
				$this->assertSame( $content, $c );
				return $parsed;
			}
		);
		$body = $gate->refusal( $content );
		$this->assertNotNull( $body );
		$this->assertFalse( $body['ok'] );
		$this->assertSame( 'invalid_kadence_blocks', $body['error'] );
		$this->assertSame( 'missing_kb_version', $body['violations'][0]['code'] );

		$good = array( array( 'blockName' => 'kadence/rowlayout', 'attrs' => array( 'uniqueID' => 'r1', 'kbVersion' => 2 ), 'innerBlocks' => array() ) );
		$this->assertNull( ( new ContentGate( static function () use ( $good ) { return $good; } ) )->refusal( $content ) );
	}
}
