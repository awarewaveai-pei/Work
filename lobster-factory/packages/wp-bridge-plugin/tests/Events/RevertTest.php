<?php
/**
 * B2: a recorded write can be reverted to the exact bytes it replaced, never over a later change, the revert leaves its
 * own event, and /revert's work cannot run without a valid signature.
 */

namespace AwareWave\WpBridge\Tests\Events;

use AwareWave\WpBridge\Auth\ArrayKeyStore;
use AwareWave\WpBridge\Auth\ArrayNonceStore;
use AwareWave\WpBridge\Auth\KeyRecord;
use AwareWave\WpBridge\Auth\NonceCache;
use AwareWave\WpBridge\Auth\SignatureVerifier;
use AwareWave\WpBridge\Events\ArrayEventLog;
use AwareWave\WpBridge\Events\ObjectStore;
use AwareWave\WpBridge\Events\RecordedWrite;
use AwareWave\WpBridge\Events\Reverter;
use AwareWave\WpBridge\Http\RequestAuthenticator;
use AwareWave\WpBridge\Http\SignedRequest;
use AwareWave\WpBridge\Http\SignedRoute;
use PHPUnit\Framework\TestCase;

/** Posts in memory, stored as given (no filters), like WpObjectStore with kses off. */
final class MemoryObjectStore implements ObjectStore {
	/** @var array<string,array<string,mixed>> */
	public $objects = array();

	public function supports( string $objectType ): bool {
		return $objectType === 'post';
	}

	public function read( string $objectType, string $objectId ): ?array {
		return $this->objects[ $objectType . ':' . $objectId ] ?? null;
	}

	public function write( string $objectType, string $objectId, ?array $state ): void {
		if ( $state === null ) {
			unset( $this->objects[ $objectType . ':' . $objectId ] );
		} else {
			$this->objects[ $objectType . ':' . $objectId ] = $state;
		}
	}
}

final class RevertTest extends TestCase {

	/** Bytes a filter or a slash round trip would change: block-comment dashes, quotes, backslashes, CJK, CRLF, trailing space. */
	private const ORIGINAL = "<!-- wp:kadence/rowlayout {\"uniqueID\":\"a--b\"} -->\r\n<p>身心 \"引號\" \\backslash\\ &amp; </p>\n<!-- /wp:kadence/rowlayout --> ";

	/** @var ArrayEventLog */
	private $log;
	/** @var MemoryObjectStore */
	private $store;

	protected function setUp(): void {
		$this->log   = new ArrayEventLog();
		$this->store = new MemoryObjectStore();
		$this->store->objects['post:7'] = $this->post( self::ORIGINAL );
	}

	private function post( string $content ): array {
		return array( 'post_type' => 'post', 'post_status' => 'draft', 'post_title' => 'T', 'post_excerpt' => '', 'post_content' => $content );
	}

	/** A recorded /draft/update that sets the content; returns its event id. */
	private function updateDraft( string $content ): int {
		$out = ( new RecordedWrite( $this->log, $this->store ) )->record(
			'k-write',
			'/aware-wave-bridge/v1/draft/update',
			'req-0123456789abcdef',
			'post',
			'7',
			function () use ( $content ) {
				$this->store->write( 'post', '7', $this->post( $content ) );
				return array( 'status' => 200, 'body' => array( 'ok' => true ) );
			},
			null,
			1000
		);
		$this->assertSame( 200, $out['status'] );
		return (int) $out['body']['event_id'];
	}

	private function revert( int $eventId ): array {
		return ( new Reverter( $this->log, $this->store ) )->revert( $eventId, 'k-write', '/aware-wave-bridge/v1/revert/' . $eventId, null, 2000 );
	}

	public function test_revert_restores_the_content_byte_for_byte(): void {
		$event = $this->updateDraft( '<p>new</p>' );
		$this->assertSame( '<p>new</p>', $this->store->objects['post:7']['post_content'] );

		$out = $this->revert( $event );

		$this->assertSame( 200, $out['status'] );
		$this->assertSame( self::ORIGINAL, $this->store->objects['post:7']['post_content'] );
		$this->assertSame( $this->post( self::ORIGINAL ), $this->store->objects['post:7'] );
	}

	public function test_revert_is_refused_when_the_object_changed_after_the_event(): void {
		$event = $this->updateDraft( '<p>new</p>' );
		$this->store->objects['post:7']['post_content'] = '<p>edited later by someone</p>';
		$eventsBefore                                   = count( $this->log->rows );

		$out = $this->revert( $event );

		$this->assertSame( 409, $out['status'] );
		$this->assertSame( 'changed_since_event', $out['body']['error'] );
		$this->assertSame( '<p>edited later by someone</p>', $this->store->objects['post:7']['post_content'] );
		$this->assertCount( $eventsBefore, $this->log->rows, 'a refused revert leaves no event' );
	}

	public function test_revert_records_its_own_event(): void {
		$event = $this->updateDraft( '<p>new</p>' );

		$out = $this->revert( $event );

		$own = $this->log->get( (int) $out['body']['event_id'] );
		$this->assertNotNull( $own );
		$this->assertSame( $event, $own['reverts'] );
		$this->assertSame( 'done', $own['state'] );
		$this->assertSame( '<p>new</p>', $own['before']['post_content'] );
		$this->assertSame( self::ORIGINAL, $own['after']['post_content'] );
		$this->assertSame( 409, $this->revert( $event )['status'], 'reverting the same event twice would overwrite the first revert' );
	}

	/** A write that answers an error after changing the object (e.g. its rollback failed) keeps its event, revertible. */
	public function test_failed_write_that_changed_the_object_keeps_a_revertible_event(): void {
		$out = ( new RecordedWrite( $this->log, $this->store ) )->record(
			'k-write',
			'/aware-wave-bridge/v1/draft/update',
			null,
			'post',
			'7',
			function () {
				$this->store->write( 'post', '7', $this->post( '<p>half written</p>' ) );
				return array( 'status' => 500, 'body' => array( 'ok' => false, 'error' => 'rollback_failed' ) );
			},
			null,
			1000
		);

		$this->assertSame( 500, $out['status'] );
		$event = $this->log->get( (int) $out['body']['event_id'] );
		$this->assertSame( 'failed', $event['state'] );
		$this->assertTrue( $event['revertible'] );
		$this->assertSame( '<p>half written</p>', $event['after']['post_content'] );

		$this->assertSame( 200, $this->revert( $event['id'] )['status'] );
		$this->assertSame( self::ORIGINAL, $this->store->objects['post:7']['post_content'] );
	}

	/** A refused write that left the object as it was leaves no event. */
	public function test_failed_write_that_changed_nothing_leaves_no_event(): void {
		$out = ( new RecordedWrite( $this->log, $this->store ) )->record(
			'k-write',
			'/aware-wave-bridge/v1/draft/update',
			null,
			'post',
			'7',
			function () {
				return array( 'status' => 409, 'body' => array( 'ok' => false, 'error' => 'content_changed' ) );
			},
			null,
			1000
		);

		$this->assertSame( 409, $out['status'] );
		$this->assertArrayNotHasKey( 'event_id', $out['body'] );
		$this->assertSame( array(), $this->log->rows );
	}

	public function test_unsigned_revert_is_refused_and_nothing_changes(): void {
		if ( ! extension_loaded( 'sodium' ) ) {
			$this->markTestSkipped( 'ext-sodium not loaded' );
		}
		$event   = $this->updateDraft( '<p>new</p>' );
		$kp      = sodium_crypto_sign_keypair();
		$key     = new KeyRecord( 'k-write', base64_encode( sodium_crypto_sign_publickey( $kp ) ), KeyRecord::SCOPE_WRITE, KeyRecord::STATUS_ACTIVE );
		$auth    = new RequestAuthenticator( new ArrayKeyStore( array( $key ) ), new SignatureVerifier(), new NonceCache( new ArrayNonceStore() ) );
		$path    = '/aware-wave-bridge/v1/revert/' . $event;
		$ran     = false;
		$work    = function ( string $keyId ) use ( $event, &$ran ) {
			$ran = true;
			return $this->revert( $event );
		};
		$unsigned = new SignedRequest( 'k-write', 'POST', $path, 1000, 'nonce-1', '', '', '198.51.100.1' );

		$out = SignedRoute::run( $auth, $unsigned, KeyRecord::SCOPE_WRITE, 1000, $work );

		$this->assertSame( 401, $out['status'] );
		$this->assertFalse( $ran );
		$this->assertSame( '<p>new</p>', $this->store->objects['post:7']['post_content'] );

		// Control: the same request signed by the key goes through.
		$sig    = base64_encode( sodium_crypto_sign_detached( ( new SignatureVerifier() )->canonicalString( 'POST', $path, 1000, 'nonce-2', '' ), sodium_crypto_sign_secretkey( $kp ) ) );
		$signed = new SignedRequest( 'k-write', 'POST', $path, 1000, 'nonce-2', '', $sig, '198.51.100.1' );
		$this->assertSame( 200, SignedRoute::run( $auth, $signed, KeyRecord::SCOPE_WRITE, 1000, $work )['status'] );
		$this->assertSame( self::ORIGINAL, $this->store->objects['post:7']['post_content'] );
	}
}
