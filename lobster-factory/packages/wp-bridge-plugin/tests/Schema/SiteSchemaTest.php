<?php
/**
 * B3 /schema: inactive plugins give empty sections without errors, ACF groups list their fields and location,
 * schema_version follows the fields only, and the route's work does not run unsigned.
 */

namespace AwareWave\WpBridge\Tests\Schema;

use AwareWave\WpBridge\Auth\ArrayKeyStore;
use AwareWave\WpBridge\Auth\ArrayNonceStore;
use AwareWave\WpBridge\Auth\KeyRecord;
use AwareWave\WpBridge\Auth\NonceCache;
use AwareWave\WpBridge\Auth\SignatureVerifier;
use AwareWave\WpBridge\Http\RequestAuthenticator;
use AwareWave\WpBridge\Http\SignedRequest;
use AwareWave\WpBridge\Http\SignedRoute;
use AwareWave\WpBridge\Schema\SchemaSource;
use AwareWave\WpBridge\Schema\SiteSchema;
use PHPUnit\Framework\TestCase;

final class FakeSchemaSource implements SchemaSource {
	/** @var array<int,array<string,mixed>>|null */
	public $acf;
	/** @var array<int,array<string,mixed>>|null */
	public $acpt;
	/** @var int */
	public $termCount = 3;

	public function postTypes(): array {
		return array(
			array( 'name' => 'post', 'label' => 'Posts', 'hierarchical' => false, 'taxonomies' => array( 'category', 'post_tag' ) ),
			array( 'name' => 'course', 'label' => 'Courses', 'hierarchical' => false, 'taxonomies' => array() ),
		);
	}

	public function taxonomies(): array {
		return array( array( 'name' => 'category', 'label' => 'Categories', 'hierarchical' => true, 'object_types' => array( 'post' ), 'term_count' => $this->termCount ) );
	}

	public function acfGroups(): ?array {
		return $this->acf;
	}

	public function acptGroups(): ?array {
		return $this->acpt;
	}

	public function rankMath(): ?array {
		return null;
	}

	public function iljActive(): bool {
		return false;
	}
}

final class SiteSchemaTest extends TestCase {

	private function acfGroup( string $choiceB = 'B' ): array {
		return array(
			array(
				'key'      => 'group_1',
				'title'    => 'Course facts',
				'location' => array(
					array( array( 'param' => 'post_type', 'operator' => '==', 'value' => 'course' ) ),
					array( array( 'param' => 'post_type', 'operator' => '==', 'value' => 'post' ), array( 'param' => 'post_category', 'operator' => '==', 'value' => 'category:news' ) ),
				),
				'fields'   => array(
					array( 'key' => 'field_a', 'name' => 'duration', 'label' => 'Duration', 'type' => 'number', 'required' => 1, 'choices' => array( 'ignored' => 'x' ) ),
					array( 'key' => 'field_b', 'name' => 'level', 'label' => 'Level', 'type' => 'select', 'required' => 0, 'choices' => array( 'a' => 'A', 'b' => $choiceB ) ),
				),
			),
		);
	}

	public function test_inactive_acf_and_acpt_give_empty_sections(): void {
		$schema = ( new SiteSchema( new FakeSchemaSource() ) )->build();

		$this->assertFalse( $schema['acf']['active'] );
		$this->assertSame( array(), $schema['acf']['groups'] );
		$this->assertNotEmpty( $schema['acf']['note'] );
		$this->assertFalse( $schema['acpt']['active'] );
		$this->assertSame( array(), $schema['acpt']['groups'] );
		$this->assertSame( array( 'course', 'post' ), array_column( $schema['post_types'], 'name' ) );
	}

	public function test_acf_group_lists_its_fields_and_location(): void {
		$src      = new FakeSchemaSource();
		$src->acf = $this->acfGroup();

		$group = ( new SiteSchema( $src ) )->build()['acf']['groups'][0];

		$this->assertSame( 'group_1', $group['key'] );
		$this->assertSame( array( 'course', 'post' ), $group['post_types'] );
		$this->assertSame( array( 'param' => 'post_category', 'operator' => '==', 'value' => 'category:news' ), $group['location'][1][1] );
		$this->assertSame(
			array( 'key' => 'field_a', 'name' => 'duration', 'label' => 'Duration', 'type' => 'number', 'required' => true ),
			$group['fields'][0],
			'a number field carries no choices'
		);
		$this->assertSame( array( 'a' => 'A', 'b' => 'B' ), $group['fields'][1]['choices'] );
		$this->assertFalse( $group['fields'][1]['required'] );
	}

	public function test_schema_version_changes_with_fields_only(): void {
		$src      = new FakeSchemaSource();
		$src->acf = $this->acfGroup();
		$v1       = ( new SiteSchema( $src ) )->build()['schema_version'];

		$src->termCount = 40; // a new post in a category is not a schema change
		$this->assertSame( $v1, ( new SiteSchema( $src ) )->build()['schema_version'] );

		$src->acf = $this->acfGroup( 'Advanced' );
		$this->assertNotSame( $v1, ( new SiteSchema( $src ) )->build()['schema_version'] );
		$this->assertMatchesRegularExpression( '/^[0-9a-f]{64}$/', $v1 );
	}

	public function test_unsigned_schema_request_is_refused(): void {
		if ( ! extension_loaded( 'sodium' ) ) {
			$this->markTestSkipped( 'ext-sodium not loaded' );
		}
		$kp   = sodium_crypto_sign_keypair();
		$key  = new KeyRecord( 'k-read', base64_encode( sodium_crypto_sign_publickey( $kp ) ), KeyRecord::SCOPE_READ, KeyRecord::STATUS_ACTIVE );
		$auth = new RequestAuthenticator( new ArrayKeyStore( array( $key ) ), new SignatureVerifier(), new NonceCache( new ArrayNonceStore() ) );
		$path = '/aware-wave-bridge/v1/schema';
		$ran  = false;
		$work = static function ( string $keyId ) use ( &$ran ): array {
			$ran = true;
			return array( 'status' => 200, 'body' => ( new SiteSchema( new FakeSchemaSource() ) )->build() );
		};

		$out = SignedRoute::run( $auth, new SignedRequest( 'k-read', 'GET', $path, 1000, 'nonce-1', '', '', '198.51.100.1' ), KeyRecord::SCOPE_READ, 1000, $work );
		$this->assertSame( 401, $out['status'] );
		$this->assertFalse( $ran );
		$this->assertArrayNotHasKey( 'post_types', $out['body'] );

		$sig = base64_encode( sodium_crypto_sign_detached( ( new SignatureVerifier() )->canonicalString( 'GET', $path, 1000, 'nonce-2', '' ), sodium_crypto_sign_secretkey( $kp ) ) );
		$ok  = SignedRoute::run( $auth, new SignedRequest( 'k-read', 'GET', $path, 1000, 'nonce-2', '', $sig, '198.51.100.1' ), KeyRecord::SCOPE_READ, 1000, $work );
		$this->assertSame( 200, $ok['status'], 'a read key signed correctly gets the schema' );
	}
}
