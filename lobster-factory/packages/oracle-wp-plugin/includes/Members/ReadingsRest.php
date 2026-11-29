<?php
/**
 * REST aworacle/v1 for saved readings (card P10). Same access rule as the other member routes (Rest::permit:
 * login + wp_rest nonce → else 401; multisite non-member → 403); saving off (no AWORACLE_DATA_KEY) → 503.
 *   GET    /readings          the member's list: { items: [{id, tier, tool, locale, created_at, preview, locked}], limits }
 *   POST   /readings          { tool, locale, text, chartId? } → 201 { id, existing: false } | 200 { id, existing: true }
 *                             (the same reading again); always tier "brief" — a request cannot make a paid one
 *   GET    /readings/{id}     { id, tier, tool, locale, created_at, chartId, text }
 *   DELETE /readings/{id}     anyone else's id is 404
 * The text goes out as JSON data; nothing here or in the member page turns it into HTML.
 *
 * @package AwareWave\Oracle\Members
 */

namespace AwareWave\Oracle\Members;

use AwareWave\Oracle\Settings\Options;

final class ReadingsRest {

	public function register(): void {
		add_action( 'rest_api_init', array( $this, 'routes' ) );
	}

	public function routes(): void {
		register_rest_route(
			Rest::NS,
			'/readings',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( $this, 'listItems' ),
					'permission_callback' => array( Rest::class, 'permit' ),
				),
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( $this, 'createItem' ),
					'permission_callback' => array( Rest::class, 'permit' ),
				),
			)
		);
		register_rest_route(
			Rest::NS,
			'/readings/(?P<id>[1-9][0-9]{0,18})',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( $this, 'getItem' ),
					'permission_callback' => array( Rest::class, 'permit' ),
				),
				array(
					'methods'             => \WP_REST_Server::DELETABLE,
					'callback'            => array( $this, 'deleteItem' ),
					'permission_callback' => array( Rest::class, 'permit' ),
				),
			)
		);
	}

	/** @return \WP_REST_Response|\WP_Error */
	public function listItems( \WP_REST_Request $request ) {
		$key = self::keyOrError();
		if ( $key instanceof \WP_Error ) {
			return $key;
		}
		$items = array();
		foreach ( Readings::listFor( get_current_user_id(), $key ) as $row ) {
			$item = self::head( $row );
			if ( $row['data'] !== null ) {
				$item['preview'] = Reading::preview( (string) ( $row['data']['text'] ?? '' ) );
			}
			$items[] = $item;
		}
		return self::noStore(
			new \WP_REST_Response(
				array(
					'items'  => $items,
					'limits' => Readings::LIMITS,
				),
				200
			)
		);
	}

	/** @return \WP_REST_Response|\WP_Error */
	public function getItem( \WP_REST_Request $request ) {
		$key = self::keyOrError();
		if ( $key instanceof \WP_Error ) {
			return $key;
		}
		$row = Readings::get( get_current_user_id(), (int) $request['id'], $key );
		if ( ! $row ) {
			return self::notFound();
		}
		$item = self::head( $row );
		if ( $row['data'] !== null ) {
			$item['chartId'] = $row['data']['chart_id'] ?? null;
			$item['text']    = (string) ( $row['data']['text'] ?? '' );
		}
		return self::noStore( new \WP_REST_Response( $item, 200 ) );
	}

	/** @return \WP_REST_Response|\WP_Error */
	public function createItem( \WP_REST_Request $request ) {
		$key = self::keyOrError();
		if ( $key instanceof \WP_Error ) {
			return $key;
		}
		if ( strlen( (string) $request->get_body() ) > Reading::BODY_MAX ) {
			return new \WP_Error( 'aworacle_too_large', __( 'This reading is too long to save.', 'aware-wave-oracle' ), array( 'status' => 413 ) );
		}
		$errors = array();
		$data   = Reading::clean( $request->get_json_params(), $errors );
		$userId = get_current_user_id();
		// A chart id must be one of the member's own charts.
		if ( $data !== null && $data['chart_id'] !== null && Store::get( 'charts', $userId, $data['chart_id'], $key ) === null ) {
			$data     = null;
			$errors[] = 'chartId';
		}
		if ( $data === null ) {
			return new \WP_Error(
				'aworacle_invalid',
				__( 'Some fields are missing or not valid.', 'aware-wave-oracle' ),
				array(
					'status' => 400,
					'fields' => $errors,
				)
			);
		}
		$out = Readings::create( $userId, $data, $key, Reading::TIER_BRIEF );
		if ( $out['status'] === Readings::AT_LIMIT ) {
			return new \WP_Error(
				'aworacle_limit',
				/* translators: %d: how many readings a member may keep */
				sprintf( __( 'You can keep up to %d readings. Delete one on your account page first.', 'aware-wave-oracle' ), Readings::LIMITS[ Reading::TIER_BRIEF ] ),
				array( 'status' => 409 )
			);
		}
		if ( $out['status'] === Readings::FAILED ) {
			return new \WP_Error( 'aworacle_write_failed', __( 'Something went wrong. Reload the page and try again.', 'aware-wave-oracle' ), array( 'status' => 500 ) );
		}
		$existing = $out['status'] === Readings::EXISTING;
		return new \WP_REST_Response(
			array(
				'id'       => $out['id'],
				'existing' => $existing,
			),
			$existing ? 200 : 201
		);
	}

	/** Deleting needs no key: a member can always remove rows, even ones the current key cannot open. */
	public function deleteItem( \WP_REST_Request $request ) {
		if ( ! Readings::delete( get_current_user_id(), (int) $request['id'] ) ) {
			return self::notFound();
		}
		return new \WP_REST_Response( array( 'deleted' => true ), 200 );
	}

	/**
	 * @param array{id:int,tier:string,data:array<string,mixed>|null,created_at:string} $row
	 * @return array<string,mixed>
	 */
	private static function head( array $row ): array {
		$out = array(
			'id'         => $row['id'],
			'tier'       => $row['tier'],
			'locked'     => $row['data'] === null,
			'created_at' => $row['created_at'],
		);
		if ( $row['data'] !== null ) {
			$out['tool']   = (string) ( $row['data']['tool'] ?? '' );
			$out['locale'] = (string) ( $row['data']['locale'] ?? '' );
		}
		return $out;
	}

	/** @return string|\WP_Error */
	private static function keyOrError() {
		$key = Options::dataKey();
		if ( $key === '' ) {
			return new \WP_Error( 'aworacle_storage_off', __( 'Saving is not available on this site yet.', 'aware-wave-oracle' ), array( 'status' => 503 ) );
		}
		return $key;
	}

	private static function notFound(): \WP_Error {
		return new \WP_Error( 'aworacle_not_found', __( 'Not found.', 'aware-wave-oracle' ), array( 'status' => 404 ) );
	}

	private static function noStore( \WP_REST_Response $res ): \WP_REST_Response {
		$res->header( 'Cache-Control', 'no-store' );
		return $res;
	}
}
