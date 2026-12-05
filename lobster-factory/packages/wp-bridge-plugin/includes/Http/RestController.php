<?php
/**
 * RestController — the WordPress REST glue. The ONLY WP-coupled part of the request path: it parses
 * headers/body/peer into a SignedRequest, runs the WP-free RequestAuthenticator, and on success
 * dispatches a concrete Operation through the WP-free WriteTransaction. All the security + self-heal
 * logic lives in the tested core; this file only wires WP to it.
 *
 * Wire protocol (headers):
 *   X-AWBridge-Key-Id, X-AWBridge-Timestamp, X-AWBridge-Nonce, X-AWBridge-Signature
 * The signature is Ed25519 over: METHOD \n PATH \n TIMESTAMP \n NONCE \n sha256(rawBody)
 * where PATH is the full REST route, e.g. /aware-wave-bridge/v1/option/blogname.
 *
 * @package AwareWave\WpBridge\Http
 */

namespace AwareWave\WpBridge\Http;

use AwareWave\WpBridge\Auth\KeyRecord;
use AwareWave\WpBridge\Auth\NonceCache;
use AwareWave\WpBridge\Auth\SignatureVerifier;
use AwareWave\WpBridge\Auth\WpdbKeyStore;
use AwareWave\WpBridge\Auth\WpdbNonceStore;
use AwareWave\WpBridge\Operation\SetOptionOperation;
use AwareWave\WpBridge\Content\AssetReferenceFinder;
use AwareWave\WpBridge\Content\BlockLibrary;
use AwareWave\WpBridge\Content\MediaSideloader;
use AwareWave\WpBridge\Post\DraftPostEditor;
use AwareWave\WpBridge\Post\PostCreator;
use AwareWave\WpBridge\Product\ProductCreator;
use AwareWave\WpBridge\Newsletter\NewsletterCreator;
use AwareWave\WpBridge\Crm\ContactUpserter;
use AwareWave\WpBridge\Woo\ShippingProfileManager;
use AwareWave\WpBridge\Validation\ContentGate;
use AwareWave\WpBridge\Events\EventView;
use AwareWave\WpBridge\Schema\SiteSchema;
use AwareWave\WpBridge\Schema\WpSchemaSource;
use AwareWave\WpBridge\Events\RecordedWrite;
use AwareWave\WpBridge\Events\Reverter;
use AwareWave\WpBridge\Events\WpdbEventLog;
use AwareWave\WpBridge\Events\WpObjectStore;
use AwareWave\WpBridge\Idempotency\IdempotentWrite;
use AwareWave\WpBridge\Idempotency\WpdbRequestLedger;
use AwareWave\WpBridge\Transaction\Impl\HttpRenderer;
use AwareWave\WpBridge\Transaction\Impl\NullCachePurger;
use AwareWave\WpBridge\Transaction\Impl\OptionSnapshotter;
use AwareWave\WpBridge\Transaction\TransactionResult;
use AwareWave\WpBridge\Transaction\WriteTransaction;

final class RestController {

	public function register(): void {
		register_rest_route(
			AWBRIDGE_REST_NAMESPACE,
			'/health',
			array(
				'methods'             => 'GET',
				'permission_callback' => '__return_true',
				'callback'            => array( $this, 'health' ),
			)
		);

		register_rest_route(
			AWBRIDGE_REST_NAMESPACE,
			'/option/(?P<name>[A-Za-z0-9_\-]+)',
			array(
				'methods'             => 'POST',
				'permission_callback' => '__return_true', // auth is enforced inside (signature-based, not WP cookies)
				'callback'            => array( $this, 'setOption' ),
			)
		);

		register_rest_route(
			AWBRIDGE_REST_NAMESPACE,
			'/post',
			array(
				'methods'             => 'POST',
				'permission_callback' => '__return_true',
				'callback'            => array( $this, 'createPost' ),
			)
		);

		// DraftPostEditor: list not-live posts + read a post (read scope), replace a not-live post's content (write scope,
		// compare-and-set on the content read). The video embed on a bridge site reads and writes the draft it made
		// through POST /post here, never through /wp/v2.
		register_rest_route(
			AWBRIDGE_REST_NAMESPACE,
			'/drafts',
			array(
				'methods'             => 'POST',
				'permission_callback' => '__return_true',
				'callback'            => array( $this, 'listDrafts' ),
			)
		);

		register_rest_route(
			AWBRIDGE_REST_NAMESPACE,
			'/post/read',
			array(
				'methods'             => 'POST',
				'permission_callback' => '__return_true',
				'callback'            => array( $this, 'readPost' ),
			)
		);

		register_rest_route(
			AWBRIDGE_REST_NAMESPACE,
			'/draft/update',
			array(
				'methods'             => 'POST',
				'permission_callback' => '__return_true',
				'callback'            => array( $this, 'updateDraft' ),
			)
		);

		register_rest_route(
			AWBRIDGE_REST_NAMESPACE,
			'/product',
			array(
				'methods'             => 'POST',
				'permission_callback' => '__return_true',
				'callback'            => array( $this, 'createProduct' ),
			)
		);

		register_rest_route(
			AWBRIDGE_REST_NAMESPACE,
			'/woo/shipping-profile',
			array(
				'methods'             => 'POST',
				'permission_callback' => '__return_true',
				'callback'            => array( $this, 'applyShippingProfile' ),
			)
		);

		// Create a FluentCRM email campaign as a DRAFT only (never schedules, never sends — see
		// NewsletterCreator). The operator reviews recipients and sends manually in FluentCRM.
		register_rest_route(
			AWBRIDGE_REST_NAMESPACE,
			'/newsletter',
			array(
				'methods'             => 'POST',
				'permission_callback' => '__return_true',
				'callback'            => array( $this, 'createNewsletter' ),
			)
		);

		// Upsert one FluentCRM contact (email key) with lists/tags. No sequences, no mail (see ContactUpserter).
		register_rest_route(
			AWBRIDGE_REST_NAMESPACE,
			'/fluentcrm/contact',
			array(
				'methods'             => 'POST',
				'permission_callback' => '__return_true',
				'callback'            => array( $this, 'upsertContact' ),
			)
		);

		// B2: put one recorded write's object back to its before state (signed write; 409 when changed since).
		register_rest_route(
			AWBRIDGE_REST_NAMESPACE,
			'/revert/(?P<event>\d+)',
			array(
				'methods'             => 'POST',
				'permission_callback' => '__return_true',
				'callback'            => array( $this, 'revertEvent' ),
			)
		);

		// B2: one object's write history, newest first (signed read). ?object=post:123 | option:<name>. The query string
		// is not covered by the signature: it only filters. before/after only for a write key (EventView).
		register_rest_route(
			AWBRIDGE_REST_NAMESPACE,
			'/events',
			array(
				'methods'             => 'GET',
				'permission_callback' => '__return_true',
				'callback'            => array( $this, 'listEvents' ),
			)
		);

		// B3: which post types, taxonomies, ACF / ACPT fields, Rank Math keys and ILJ this site has (signed read).
		register_rest_route(
			AWBRIDGE_REST_NAMESPACE,
			'/schema',
			array(
				'methods'             => 'GET',
				'permission_callback' => '__return_true',
				'callback'            => array( $this, 'schema' ),
			)
		);

		// Read-only: which posts still contain a file URL (the controller asks before deleting a stored image or
		// video). Signed with any active key (read scope); POST because the needles travel in the signed body.
		register_rest_route(
			AWBRIDGE_REST_NAMESPACE,
			'/asset-references',
			array(
				'methods'             => 'POST',
				'permission_callback' => '__return_true',
				'callback'            => array( $this, 'assetReferences' ),
			)
		);

		// Read-only capability manifest: which block types /post accepts + their fields + examples.
		// Public (no signature) — it exposes no site data or secrets, only what the engine can build,
		// so an AI/app discovers capabilities without a hand-written doc that drifts from the code.
		register_rest_route(
			AWBRIDGE_REST_NAMESPACE,
			'/blocks',
			array(
				'methods'             => 'GET',
				'permission_callback' => '__return_true',
				'callback'            => array( $this, 'blocks' ),
			)
		);
	}

	/** Posts that still contain any of the given file URL fragments (see AssetReferenceFinder). */
	public function assetReferences( $request ) {
		$auth = $this->authenticate( $request, KeyRecord::SCOPE_READ );
		if ( ! $auth->authenticated() ) {
			$this->audit( 'auth_denied', array( 'reason' => $auth->auditReason() ) );
			return new \WP_REST_Response( array( 'ok' => false, 'error' => $auth->reason() ), $auth->httpStatus() );
		}
		$needles = AssetReferenceFinder::needles( json_decode( (string) $request->get_body(), true ) );
		if ( $needles === null ) {
			return new \WP_REST_Response( array( 'ok' => false, 'error' => 'invalid_payload' ), 400 );
		}
		global $wpdb;
		$result = ( new AssetReferenceFinder( $wpdb ) )->find( $needles );
		if ( ! $result['ok'] ) {
			$this->audit( 'asset_references_failed', array( 'key' => $auth->keyId(), 'error' => $result['error'] ) );
			return new \WP_REST_Response( $result, 500 );
		}
		foreach ( $result['references'] as &$ref ) {
			$link        = get_permalink( $ref['id'] );
			$ref['link'] = is_string( $link ) ? $link : '';
		}
		unset( $ref );
		return new \WP_REST_Response( $result, 200 );
	}

	/** Self-describing block manifest (see BlockLibrary::manifest()). */
	public function blocks( $request ) {
		return new \WP_REST_Response(
			array(
				'version' => AWBRIDGE_VERSION,
				'blocks'  => ( new BlockLibrary() )->manifest(),
			),
			200
		);
	}

	/** Public health probe: version, sodium, table integrity, server time (for clock-skew diagnosis). */
	public function health( $request ) {
		global $wpdb;
		$keyStore   = new WpdbKeyStore( $wpdb );
		$nonceStore = new WpdbNonceStore( $wpdb );

		return new \WP_REST_Response(
			array(
				'name'             => 'aware-wave-wp-bridge',
				'version'          => AWBRIDGE_VERSION,
				// Native libsodium extension (fast). Not required — WordPress bundles a pure-PHP
				// fallback (sodium_compat), so what actually matters is crypto_ready below.
				'sodium_extension' => extension_loaded( 'sodium' ),
				// The decisive check: does Ed25519 sign+verify actually WORK on this host (via the
				// extension OR WordPress's bundled pure-PHP polyfill)? If true, signed writes work.
				'crypto_ready'     => $this->cryptoReady(),
				'server_time'      => time(),
				'schema'           => array(
					'keys_ok'   => $keyStore->hasExpectedColumns(),
					'nonces_pk' => $nonceStore->hasPrimaryKeyOnNonce(),
					'requests_pk' => ( new WpdbRequestLedger( $wpdb ) )->hasPrimaryKey(),
					'events_pk'   => ( new WpdbEventLog( $wpdb ) )->hasPrimaryKey(),
				),
			),
			200
		);
	}

	/**
	 * Prove Ed25519 actually works here by doing a real ephemeral keypair sign+verify roundtrip.
	 * Returns true whether the native sodium extension is loaded OR WordPress's bundled sodium_compat
	 * polyfill is providing the functions. This is the check that decides whether signed writes can run.
	 */
	private function cryptoReady(): bool {
		if ( ! function_exists( 'sodium_crypto_sign_keypair' ) ) {
			return false;
		}
		try {
			$keypair = sodium_crypto_sign_keypair();
			$secret  = sodium_crypto_sign_secretkey( $keypair );
			$public  = sodium_crypto_sign_publickey( $keypair );
			$sig     = sodium_crypto_sign_detached( 'awbridge-selftest', $secret );
			return sodium_crypto_sign_verify_detached( $sig, 'awbridge-selftest', $public );
		} catch ( \Throwable $e ) {
			return false;
		}
	}

	public function setOption( $request ) {
		$auth = $this->authenticate( $request, KeyRecord::SCOPE_WRITE );
		if ( ! $auth->authenticated() ) {
			$this->audit( 'auth_denied', array( 'reason' => $auth->auditReason() ) );
			return new \WP_REST_Response( array( 'ok' => false, 'error' => $auth->reason() ), $auth->httpStatus() );
		}

		$name = (string) $request->get_param( 'name' );
		if ( ! OptionAllowlist::fromStored( get_option( OptionAllowlist::ADMIN_OPTION, array() ) )->allows( $name ) ) {
			$this->audit( 'option_denied', array( 'key' => $auth->keyId(), 'option' => $name ) );
			return new \WP_REST_Response( array( 'ok' => false, 'error' => 'option_not_allowed', 'reason' => 'option_not_allowed', 'option' => $name ), 403 );
		}
		$payload = json_decode( (string) $request->get_body(), true );
		if ( ! is_array( $payload ) || ! array_key_exists( 'value', $payload ) ) {
			return new \WP_REST_Response( array( 'ok' => false, 'error' => 'invalid_payload' ), 400 );
		}

		$affected = ( isset( $payload['affectedUrls'] ) && is_array( $payload['affectedUrls'] ) && $payload['affectedUrls'] !== array() )
			? array_values( array_filter( $payload['affectedUrls'], 'is_string' ) )
			: array( home_url( '/' ) );

		$op     = new SetOptionOperation( $name, $payload['value'], $affected );
		$dryRun = ( $request->get_param( 'dry_run' ) === 'true' );

		$tx   = new WriteTransaction( new OptionSnapshotter(), new HttpRenderer(), new NullCachePurger() );
		$work = function () use ( $tx, $op, $dryRun, $auth, $name ) {
			$result = $tx->execute( $op, $dryRun );
			$this->audit(
				'option_write',
				array( 'key' => $auth->keyId(), 'option' => $name, 'status' => $result->status(), 'reason' => $result->reason() )
			);
			return array( 'status' => $this->statusFor( $result ), 'body' => $this->envelope( $result ) );
		};
		// A dry run writes nothing, so it leaves no event.
		$out = $dryRun ? $work() : $this->recorded( $request, $auth->keyId(), $payload, 'option', $name, $work, null );
		return new \WP_REST_Response( $out['body'], $out['status'] );
	}

	/** Create a full blog post draft (content + categories + tags + SEO + excerpt), atomic + verified. */
	public function createPost( $request ) {
		$auth = $this->authenticate( $request, KeyRecord::SCOPE_WRITE );
		if ( ! $auth->authenticated() ) {
			$this->audit( 'auth_denied', array( 'reason' => $auth->auditReason() ) );
			return new \WP_REST_Response( array( 'ok' => false, 'error' => $auth->reason() ), $auth->httpStatus() );
		}

		$spec = json_decode( (string) $request->get_body(), true );
		if ( ! is_array( $spec ) ) {
			return new \WP_REST_Response( array( 'ok' => false, 'error' => 'invalid_payload' ), 400 );
		}

		// request_id: a retry of the same write returns the first answer instead of creating a second post. Claimed
		// before the image sideload, so a retry does not upload the pictures twice either.
		$out = $this->idempotent( $request, $auth->keyId(), $spec, function () use ( $request, $spec, $auth ) {
			return $this->recorded( $request, $auth->keyId(), $spec, 'post', null, function () use ( $spec, $auth ) {
				// Every attachment this request adds (block images, featured image) goes on the event, so a revert removes it.
				$created = array();
				$collect = static function ( $attachmentId ) use ( &$created ) {
					$created[] = 'attachment:' . (int) $attachmentId;
				};
				add_action( 'add_attachment', $collect );
				try {
					$out = $this->createPostOnce( $spec, $auth->keyId() );
				} finally {
					remove_action( 'add_attachment', $collect );
				}
				$out['created'] = $created;
				return $out;
			}, self::idFrom( 'post_id' ) );
		} );
		return new \WP_REST_Response( $out['body'], $out['status'] );
	}

	/**
	 * @param array<string,mixed> $spec
	 * @return array{status:int,body:array}
	 */
	private function createPostOnce( array $spec, string $keyId ): array {
		unset( $spec['request_id'] );
		// Free composition: if the AI sent a "blocks" list, the BlockLibrary assembles valid Kadence
		// markup from it (no fixed template — the block order/mix is whatever the content needs).
		if ( isset( $spec['blocks'] ) && is_array( $spec['blocks'] ) ) {
			$spec['blocks']  = $this->sideloadBlockImages( $spec['blocks'] );
			// Optional per-request styling overrides (tenant re-skin); defaults reproduce soulful's look.
			$theme           = ( isset( $spec['theme'] ) && is_array( $spec['theme'] ) ) ? $spec['theme'] : array();
			$composed        = ( new BlockLibrary( $theme ) )->compose( $spec['blocks'] );
			$spec['content'] = $composed['content'];
			if ( $composed['unknown'] !== array() ) {
				return array(
					'status' => 422,
					'body'   => array( 'ok' => false, 'error' => 'unsupported_block_types', 'unknown' => array_values( array_unique( $composed['unknown'] ) ) ),
				);
			}
		}

		if ( empty( $spec['title'] ) || empty( $spec['content'] ) ) {
			return array( 'status' => 400, 'body' => array( 'ok' => false, 'error' => 'title_and_content_required' ) );
		}

		// Broken Kadence markup (missing kbVersion / uniqueID) is rejected with hints, not saved unstyled.
		$refusal = $this->contentGate()->refusal( (string) $spec['content'] );
		if ( $refusal !== null ) {
			return array( 'status' => 422, 'body' => $refusal );
		}

		$result = ( new PostCreator() )->create( $spec );

		$this->audit( 'post_create', array( 'key' => $keyId, 'status' => $result['status'], 'post_id' => $result['post_id'] ?? null ) );

		$result['ok'] = ( $result['status'] === 'committed' );
		return array( 'status' => $result['ok'] ? 201 : 409, 'body' => $result );
	}

	/** The Kadence check every content-saving route runs (see ContentGate). */
	private function contentGate(): ContentGate {
		return new ContentGate(
			static function ( string $content ): array {
				return parse_blocks( $content );
			}
		);
	}

	/**
	 * Run a write route's work at most once per (key, request_id) -- see IdempotentWrite. Every write route goes
	 * through here.
	 *
	 * @param mixed                                  $payload decoded body.
	 * @param callable():array{status:int,body:array} $work
	 * @return array{status:int,body:array}
	 */
	private function idempotent( $request, string $keyId, $payload, callable $work ): array {
		global $wpdb;
		$out = ( new IdempotentWrite( new WpdbRequestLedger( $wpdb ) ) )->run(
			$payload,
			$keyId,
			(string) $request->get_route(),
			(string) $request->get_body(),
			$work,
			time()
		);
		if ( ! empty( $out['body']['idempotent_replay'] ) || in_array( $out['body']['error'] ?? '', array( 'request_in_progress', 'request_id_reused', 'idempotency_store_unavailable' ), true ) ) {
			$this->audit( 'idempotency', array( 'key' => $keyId, 'route' => (string) $request->get_route(), 'status' => $out['status'], 'error' => $out['body']['error'] ?? null ) );
		}
		return $out;
	}

	/**
	 * Record a write route's work in awbridge_events (see RecordedWrite): no record, no write.
	 *
	 * @param mixed                                  $payload decoded body (its request_id is recorded).
	 * @param callable():array{status:int,body:array} $work
	 * @return array{status:int,body:array}
	 */
	private function recorded( $request, string $keyId, $payload, string $objectType, ?string $objectId, callable $work, ?callable $idFromResult ): array {
		$out = $this->recorder()->record( $keyId, (string) $request->get_route(), RecordedWrite::requestId( $payload ), $objectType, $objectId, $work, $idFromResult, time() );
		if ( ( $out['body']['error'] ?? '' ) === 'event_log_unavailable' || ( $out['body']['event_complete'] ?? true ) === false ) {
			$this->audit( 'event_log', array( 'key' => $keyId, 'route' => (string) $request->get_route(), 'status' => $out['status'], 'event_id' => $out['body']['event_id'] ?? null, 'error' => $out['body']['error'] ?? 'event_incomplete' ) );
		}
		return $out;
	}

	private function recorder(): RecordedWrite {
		global $wpdb;
		return new RecordedWrite( new WpdbEventLog( $wpdb ), new WpObjectStore() );
	}

	/** Object id from a committed create's body field (an int id). */
	private static function idFrom( string $field ): callable {
		return static function ( array $body ) use ( $field ): ?string {
			$v = $body[ $field ] ?? null;
			return ( is_int( $v ) || is_string( $v ) ) && (string) $v !== '' ? (string) $v : null;
		};
	}

	/** Revert one event (see Reverter). Signed write; a request_id makes a retry return the first answer. */
	public function revertEvent( $request ) {
		global $wpdb;
		$eventId = (int) $request->get_param( 'event' );
		$raw     = (string) $request->get_body();
		$payload = $raw === '' ? array() : json_decode( $raw, true );
		$out     = SignedRoute::run(
			$this->authenticator(),
			$this->signedRequest( $request ),
			KeyRecord::SCOPE_WRITE,
			time(),
			function ( string $keyId ) use ( $request, $payload, $eventId, $wpdb ) {
				if ( ! is_array( $payload ) ) {
					return array( 'status' => 400, 'body' => array( 'ok' => false, 'error' => 'invalid_payload' ) );
				}
				return $this->idempotent( $request, $keyId, $payload, function () use ( $request, $payload, $eventId, $keyId, $wpdb ) {
					$out = ( new Reverter( new WpdbEventLog( $wpdb ), new WpObjectStore() ) )->revert(
						$eventId,
						$keyId,
						(string) $request->get_route(),
						RecordedWrite::requestId( $payload ),
						time(),
						static function ( array $event ): ?array {
							// An option taken off the allowlist since the event cannot be written through the bridge, a revert included.
							if ( $event['object_type'] === 'option' && ! OptionAllowlist::fromStored( get_option( OptionAllowlist::ADMIN_OPTION, array() ) )->allows( (string) $event['object_id'] ) ) {
								return array( 'status' => 403, 'body' => array( 'ok' => false, 'error' => 'option_not_allowed', 'reason' => 'option_not_allowed', 'option' => (string) $event['object_id'] ) );
							}
							return null;
						}
					);
					$this->audit( 'revert', array( 'key' => $keyId, 'event' => $eventId, 'status' => $out['status'], 'error' => $out['body']['error'] ?? null ) );
					return $out;
				} );
			}
		);
		if ( ! $out['auth']->authenticated() ) {
			$this->audit( 'auth_denied', array( 'reason' => $out['auth']->auditReason() ) );
		}
		return new \WP_REST_Response( $out['body'], $out['status'] );
	}

	/** The site's field schema (see SiteSchema). Signed read; writes nothing. */
	public function schema( $request ) {
		$out = SignedRoute::run(
			$this->authenticator(),
			$this->signedRequest( $request ),
			KeyRecord::SCOPE_READ,
			time(),
			static function ( string $keyId ): array {
				$schema       = ( new SiteSchema( new WpSchemaSource() ) )->build();
				$schema['ok'] = true;
				return array( 'status' => 200, 'body' => $schema );
			}
		);
		if ( ! $out['auth']->authenticated() ) {
			$this->audit( 'auth_denied', array( 'reason' => $out['auth']->auditReason() ) );
		}
		return new \WP_REST_Response( $out['body'], $out['status'] );
	}

	/** Whether the bridge may write this event's object today (same allowlist rule as /option and /revert). */
	public function mayWriteEventObject( array $event ): bool {
		return $event['object_type'] !== 'option'
			|| OptionAllowlist::fromStored( get_option( OptionAllowlist::ADMIN_OPTION, array() ) )->allows( (string) $event['object_id'] );
	}

	/** One object's write events, newest first. Signed read. */
	public function listEvents( $request ) {
		$auth = $this->authenticate( $request, KeyRecord::SCOPE_READ );
		if ( ! $auth->authenticated() ) {
			$this->audit( 'auth_denied', array( 'reason' => $auth->auditReason() ) );
			return new \WP_REST_Response( array( 'ok' => false, 'error' => $auth->reason() ), $auth->httpStatus() );
		}
		$object = (string) $request->get_param( 'object' );
		if ( ! preg_match( '/^([a-z_]{1,32}):(.{1,191})$/s', $object, $m ) ) {
			return new \WP_REST_Response( array( 'ok' => false, 'error' => 'object_required', 'hint' => 'object=post:<id> or option:<name>' ), 400 );
		}
		$limit = (int) ( $request->get_param( 'limit' ) ?? 50 );
		global $wpdb;
		try {
			$events = ( new WpdbEventLog( $wpdb ) )->forObject( $m[1], $m[2], $limit > 0 ? $limit : 50 );
		} catch ( \AwareWave\WpBridge\Events\EventLogUnavailable $e ) {
			return new \WP_REST_Response( array( 'ok' => false, 'error' => 'event_log_unavailable' ), 503 );
		}
		return new \WP_REST_Response( array( 'ok' => true, 'object' => $object, 'events' => EventView::forScope( $events, (string) $auth->scope(), array( $this, 'mayWriteEventObject' ) ) ), 200 );
	}

	/** The site's newest not-live posts (draft, pending). Signed read. */
	public function listDrafts( $request ) {
		$auth = $this->authenticate( $request, KeyRecord::SCOPE_READ );
		if ( ! $auth->authenticated() ) {
			$this->audit( 'auth_denied', array( 'reason' => $auth->auditReason() ) );
			return new \WP_REST_Response( array( 'ok' => false, 'error' => $auth->reason() ), $auth->httpStatus() );
		}
		$result       = $this->draftEditor()->listDrafts();
		$result['ok'] = true;
		return new \WP_REST_Response( $result, 200 );
	}

	/** One blog post's raw content + status + content_sha256 (the precondition for /draft/update). Signed read. */
	public function readPost( $request ) {
		$auth = $this->authenticate( $request, KeyRecord::SCOPE_READ );
		if ( ! $auth->authenticated() ) {
			$this->audit( 'auth_denied', array( 'reason' => $auth->auditReason() ) );
			return new \WP_REST_Response( array( 'ok' => false, 'error' => $auth->reason() ), $auth->httpStatus() );
		}
		$postId = DraftPostEditor::postId( json_decode( (string) $request->get_body(), true ) );
		if ( $postId === null ) {
			return new \WP_REST_Response( array( 'ok' => false, 'error' => 'invalid_payload' ), 400 );
		}
		$result       = $this->draftEditor()->read( $postId );
		$result['ok'] = ( $result['status'] === 'ok' );
		return new \WP_REST_Response( $result, $result['ok'] ? 200 : $this->draftErrorStatus( $result['reason'] ) );
	}

	/** Replace a not-live post's content if it is still what was read. Signed write; a live post or a post changed since
	 * the read is refused (409), the status never changes. */
	public function updateDraft( $request ) {
		$auth = $this->authenticate( $request, KeyRecord::SCOPE_WRITE );
		if ( ! $auth->authenticated() ) {
			$this->audit( 'auth_denied', array( 'reason' => $auth->auditReason() ) );
			return new \WP_REST_Response( array( 'ok' => false, 'error' => $auth->reason() ), $auth->httpStatus() );
		}
		$payload = json_decode( (string) $request->get_body(), true );
		$postId  = DraftPostEditor::postId( $payload );
		if ( $postId === null ) {
			return new \WP_REST_Response( array( 'ok' => false, 'error' => 'invalid_payload' ), 400 );
		}
		// Same Kadence check as /post: the save below runs with kses off, so nothing else would catch broken markup.
		if ( is_string( $payload['content'] ?? null ) ) {
			$refusal = $this->contentGate()->refusal( $payload['content'] );
			if ( $refusal !== null ) {
				$this->audit( 'draft_update', array( 'key' => $auth->keyId(), 'post_id' => $postId, 'status' => 'refused', 'reason' => ContentGate::ERROR ) );
				return new \WP_REST_Response( $refusal, 422 );
			}
		}
		$out = $this->recorded( $request, $auth->keyId(), $payload, 'post', (string) $postId, function () use ( $payload, $postId, $auth ) {
			$result = $this->draftEditor()->update( $postId, $payload['content'] ?? null, $payload['expect_sha256'] ?? null );
			$this->audit( 'draft_update', array( 'key' => $auth->keyId(), 'post_id' => $postId, 'status' => $result['status'], 'reason' => $result['reason'] ) );
			$result['ok'] = ( $result['status'] === 'committed' );
			return array( 'status' => $result['ok'] ? 200 : $this->draftErrorStatus( $result['reason'] ), 'body' => $result );
		}, null );
		return new \WP_REST_Response( $out['body'], $out['status'] );
	}

	private function draftEditor(): DraftPostEditor {
		return new DraftPostEditor(
			static function ( int $id ) {
				return get_post( $id );
			},
			static function ( array $args ) {
				// wp_update_post() wp_unslash()es its input (see PostCreator); a WP_Error is the failure. Saved unfiltered,
				// like a wp-admin editor: a signed request has no user, so kses would rewrite the draft's own markup
				// (it collapses "--" inside block comments); kses_init() puts the filters back as they were.
				kses_remove_filters();
				try {
					return wp_update_post( wp_slash( $args ), true );
				} finally {
					kses_init();
				}
			},
			static function ( int $limit ): array {
				$posts = get_posts(
					array(
						'post_type'        => 'post',
						'post_status'      => DraftPostEditor::EDITABLE_STATUSES,
						'numberposts'      => $limit,
						'orderby'          => 'modified',
						'order'            => 'DESC',
						'suppress_filters' => true,
					)
				);
				return array_map(
					static function ( $p ) {
						return (object) array(
							'ID'            => $p->ID,
							'post_title'    => $p->post_title,
							'post_status'   => $p->post_status,
							'post_modified' => mysql_to_rfc3339( $p->post_modified ), // the /wp/v2 "modified" format
						);
					},
					$posts
				);
			}
		);
	}

	/** Map a DraftPostEditor refusal/failure reason to an HTTP status. */
	private function draftErrorStatus( string $reason ): int {
		switch ( $reason ) {
			case 'post_not_found':
				return 404;
			case 'content_required':
			case 'expect_sha256_required':
				return 400;
			default: // post_not_draft, content_changed, update_failed, status_changed, verify_failed
				return 409;
		}
	}

	/** Create a WooCommerce product (simple or variable), atomic + verified. Description accepts a
	 * blocks[] list composed to Kadence markup (same engine as POST /post), or raw description HTML. */
	public function createProduct( $request ) {
		$auth = $this->authenticate( $request, KeyRecord::SCOPE_WRITE );
		if ( ! $auth->authenticated() ) {
			$this->audit( 'auth_denied', array( 'reason' => $auth->auditReason() ) );
			return new \WP_REST_Response( array( 'ok' => false, 'error' => $auth->reason() ), $auth->httpStatus() );
		}

		$spec = json_decode( (string) $request->get_body(), true );
		if ( ! is_array( $spec ) ) {
			return new \WP_REST_Response( array( 'ok' => false, 'error' => 'invalid_payload' ), 400 );
		}

		// Free composition for the long description: a blocks[] list is assembled into valid Kadence
		// markup by the SAME BlockLibrary that powers POST /post — so a product description is real
		// Kadence blocks, not a bare <p>. The composed markup overrides any raw 'description' string.
		if ( isset( $spec['blocks'] ) && is_array( $spec['blocks'] ) ) {
			$spec['blocks'] = $this->sideloadBlockImages( $spec['blocks'] );
			$theme          = ( isset( $spec['theme'] ) && is_array( $spec['theme'] ) ) ? $spec['theme'] : array();
			$composed       = ( new BlockLibrary( $theme ) )->compose( $spec['blocks'] );
			if ( $composed['unknown'] !== array() ) {
				return new \WP_REST_Response(
					array( 'ok' => false, 'error' => 'unsupported_block_types', 'unknown' => array_values( array_unique( $composed['unknown'] ) ) ),
					422
				);
			}
			$spec['description'] = $composed['content'];
		}

		$out = $this->recorded( $request, $auth->keyId(), $spec, 'product', null, function () use ( $spec, $auth ) {
			$result = ( new ProductCreator() )->create( $spec );
			$this->audit( 'product_create', array( 'key' => $auth->keyId(), 'status' => $result['status'], 'product_id' => $result['product_id'] ?? null ) );
			$result['ok'] = ( $result['status'] === 'committed' );
			return array( 'status' => $result['ok'] ? 201 : $this->productErrorStatus( $result['reason'] ?? '' ), 'body' => $result );
		}, self::idFrom( 'product_id' ) );
		return new \WP_REST_Response( $out['body'], $out['status'] );
	}

	/** Apply WooCommerce shipping zones/classes from a declarative POD profile. Signed write only. */
	public function applyShippingProfile( $request ) {
		$auth = $this->authenticate( $request, KeyRecord::SCOPE_WRITE );
		if ( ! $auth->authenticated() ) {
			$this->audit( 'auth_denied', array( 'reason' => $auth->auditReason() ) );
			return new \WP_REST_Response( array( 'ok' => false, 'error' => $auth->reason() ), $auth->httpStatus() );
		}

		$spec = json_decode( (string) $request->get_body(), true );
		if ( ! is_array( $spec ) ) {
			return new \WP_REST_Response( array( 'ok' => false, 'error' => 'invalid_payload' ), 400 );
		}

		$out = $this->recorded( $request, $auth->keyId(), $spec, 'shipping_profile', null, function () use ( $spec, $auth ) {
			$result = ( new ShippingProfileManager() )->apply( $spec );
			$this->audit(
				'woo_shipping_profile_apply',
				array( 'key' => $auth->keyId(), 'status' => $result['status'], 'profile' => $result['profile'] ?? null, 'reason' => $result['reason'] ?? null )
			);
			$result['ok'] = ( $result['status'] === 'committed' );
			return array( 'status' => $result['ok'] ? 200 : $this->shippingProfileErrorStatus( $result['reason'] ?? '' ), 'body' => $result );
		}, self::idFrom( 'profile' ) );
		return new \WP_REST_Response( $out['body'], $out['status'] );
	}

	/**
	 * Create a FluentCRM email campaign as a DRAFT. Signed write (SCOPE_WRITE). NEVER sends — the
	 * draft is the deliverable; the operator reviews recipients and sends manually in FluentCRM.
	 */
	public function createNewsletter( $request ) {
		$auth = $this->authenticate( $request, KeyRecord::SCOPE_WRITE );
		if ( ! $auth->authenticated() ) {
			$this->audit( 'auth_denied', array( 'reason' => $auth->auditReason() ) );
			return new \WP_REST_Response( array( 'ok' => false, 'error' => $auth->reason() ), $auth->httpStatus() );
		}

		$spec = json_decode( (string) $request->get_body(), true );
		if ( ! is_array( $spec ) ) {
			return new \WP_REST_Response( array( 'ok' => false, 'error' => 'invalid_payload' ), 400 );
		}

		$out = $this->recorded( $request, $auth->keyId(), $spec, 'newsletter', null, function () use ( $spec, $auth ) {
			$result = ( new NewsletterCreator() )->create( $spec );
			$this->audit(
				'newsletter_draft_create',
				array( 'key' => $auth->keyId(), 'status' => $result['status'], 'campaign_id' => $result['campaign_id'] ?? null )
			);
			$result['ok'] = ( $result['status'] === 'committed' );
			return array( 'status' => $result['ok'] ? 201 : $this->newsletterErrorStatus( $result['reason'] ?? '' ), 'body' => $result );
		}, self::idFrom( 'campaign_id' ) );
		return new \WP_REST_Response( $out['body'], $out['status'] );
	}

	/** Upsert a FluentCRM contact. Signed write (SCOPE_WRITE). Never starts a sequence or sends mail. */
	public function upsertContact( $request ) {
		$auth = $this->authenticate( $request, KeyRecord::SCOPE_WRITE );
		if ( ! $auth->authenticated() ) {
			$this->audit( 'auth_denied', array( 'reason' => $auth->auditReason() ) );
			return new \WP_REST_Response( array( 'ok' => false, 'error' => $auth->reason() ), $auth->httpStatus() );
		}

		$spec = json_decode( (string) $request->get_body(), true );
		if ( ! is_array( $spec ) ) {
			return new \WP_REST_Response( array( 'ok' => false, 'error' => 'invalid_payload' ), 400 );
		}

		$out = $this->recorded( $request, $auth->keyId(), $spec, 'fluentcrm_contact', null, function () use ( $spec, $auth ) {
			$result = ( new ContactUpserter() )->upsert( $spec );
			$this->audit(
				'fluentcrm_contact_upsert',
				array( 'key' => $auth->keyId(), 'status' => $result['status'], 'contact_id' => $result['contact_id'] ?? null, 'reason' => $result['reason'] ?? null )
			);
			if ( $result['status'] === 'committed' ) {
				$result['ok'] = true;
				return array( 'status' => 200, 'body' => $result );
			}
			$result['ok'] = false;
			switch ( $result['reason'] ?? '' ) {
				case 'fluentcrm_not_active':
					$code = 422; // dependency missing
					break;
				case 'email_required':
				case 'bad_status':
					$code = 400; // bad input
					break;
				default: // create_failed / upsert_failed
					$code = 409;
			}
			return array( 'status' => $code, 'body' => $result );
		}, self::idFrom( 'contact_id' ) );
		return new \WP_REST_Response( $out['body'], $out['status'] );
	}

	/** Map a NewsletterCreator failure reason to an HTTP status. */
	private function newsletterErrorStatus( string $reason ): int {
		switch ( $reason ) {
			case 'fluentcrm_not_active':
				return 422; // dependency missing
			case 'title_subject_body_required':
				return 400; // bad input
			default: // create_failed / unexpected_non_draft_status
				return 409;
		}
	}

	/** Map a ProductCreator rollback reason to an HTTP status (bad input 400, conflict 409, dependency 422). */
	private function productErrorStatus( string $reason ): int {
		switch ( $reason ) {
			case 'woocommerce_not_active':
				return 422;
			case 'name_and_price_required':
			case 'name_required':
			case 'price_not_numeric':
			case 'invalid_sku':
			case 'attributes_required':
			case 'variations_required':
			case 'variation_price_required':
			case 'variation_attribute_unknown':
			case 'sale_price_not_numeric':
			case 'sale_price_not_below_regular':
				return 400;
			case 'duplicate_sku_in_request':
				return 409;
			case 'sku_exists':
				return 409;
			default: // verify_failed, save_failed, variation_save_failed
				return 409;
		}
	}

	/** Map a ShippingProfileManager failure reason to an HTTP status. */
	private function shippingProfileErrorStatus( string $reason ): int {
		switch ( $reason ) {
			case 'woocommerce_not_active':
				return 422;
			case 'profile_required':
			case 'classes_required':
			case 'class_slug_required':
			case 'zones_required':
			case 'invalid_zone':
			case 'zone_name_required':
			case 'zone_locations_required':
			case 'zone_methods_required':
			case 'invalid_method':
			case 'only_flat_rate_supported':
			case 'unknown_shipping_class':
				return 400;
			default:
				return 409;
		}
	}

	/**
	 * Sideload image-block URLs into the media library so they become real Kadence Image blocks.
	 * Walks the block list; for each 'image' block with a 'url' (and no id yet), downloads it and
	 * injects the resulting media id + local url. Failures leave the block as a URL-only core image.
	 *
	 * @param array<int,array<string,mixed>> $blocks
	 * @return array<int,array<string,mixed>>
	 */
	private function sideloadBlockImages( array $blocks ): array {
		$loader = new MediaSideloader();
		foreach ( $blocks as $i => $b ) {
			if ( ( ( $b['type'] ?? '' ) === 'image' ) && empty( $b['id'] ) && ! empty( $b['url'] ) ) {
				$res = $loader->sideload( (string) $b['url'], (string) ( $b['alt'] ?? '' ) );
				if ( $res !== null ) {
					$blocks[ $i ]['id']  = $res['id'];
					$blocks[ $i ]['url'] = $res['url'];
				}
			}
		}
		return $blocks;
	}

	private function authenticate( $request, string $requiredScope ): AuthResult {
		return $this->authenticator()->authenticate( $this->signedRequest( $request ), $requiredScope, time() );
	}

	private function authenticator(): RequestAuthenticator {
		global $wpdb;
		return new RequestAuthenticator(
			new WpdbKeyStore( $wpdb ),
			new SignatureVerifier(),
			new NonceCache( new WpdbNonceStore( $wpdb ) )
		);
	}

	private function signedRequest( $request ): SignedRequest {
		return new SignedRequest(
			(string) $request->get_header( 'x_awbridge_key_id' ),
			(string) $request->get_method(),
			(string) $request->get_route(),
			(int) $request->get_header( 'x_awbridge_timestamp' ),
			(string) $request->get_header( 'x_awbridge_nonce' ),
			(string) $request->get_body(),
			(string) $request->get_header( 'x_awbridge_signature' ),
			$this->clientIp()
		);
	}

	/** Verified peer address. CONTRACT: never trust a raw client header here (see SignedRequest). */
	private function clientIp(): string {
		// REMOTE_ADDR is the connection peer. Behind the Cloudflare front this becomes CF-Connecting-IP
		// validated against Cloudflare ranges — a deliberate later addition, not a raw XFF read.
		return isset( $_SERVER['REMOTE_ADDR'] ) ? (string) $_SERVER['REMOTE_ADDR'] : '';
	}

	/** @return array<string,mixed> */
	private function envelope( TransactionResult $r ): array {
		return array(
			'ok'                 => $r->isCommitted(),
			'status'             => $r->status(),
			'reason'             => $r->reason(),
			'render_hash_before' => $r->renderHashBefore(),
			'render_hash_after'  => $r->renderHashAfter(),
			'purged_urls'        => $r->purgedUrls(),
			'detail'             => $r->detail(),
		);
	}

	private function statusFor( TransactionResult $r ): int {
		switch ( $r->status() ) {
			case TransactionResult::COMMITTED:
			case TransactionResult::DRY_RUN:
				return 200;
			case TransactionResult::ROLLED_BACK:
				return 409;
			case TransactionResult::UNVERIFIABLE:
				return 422;
			case TransactionResult::BLOCKED_IRREVERSIBLE:
				return 403;
			default: // ROLLBACK_FAILED
				return 500;
		}
	}

	/** @param array<string,mixed> $data */
	private function audit( string $event, array $data ): void {
		// Minimal append-only audit to the PHP error log for now; a structured EventLog table is a
		// later brick. auditReason (precise) lands here, never on the wire.
		error_log( '[awbridge] ' . $event . ' ' . wp_json_encode( $data ) );
	}
}
