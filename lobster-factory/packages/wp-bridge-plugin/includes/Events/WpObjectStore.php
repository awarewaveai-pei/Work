<?php
/**
 * WpObjectStore — the WordPress ObjectStore: options and posts.
 *
 *   option:<name>  state {value}                                          ; null = option not set
 *   post:<id>      state {post_type, post_status, post_title, post_excerpt, post_content} ; null = gone or in the trash
 *
 * Writes go in unfiltered and unslashed (kses off, like DraftPostEditor), so a restored post_content is the stored bytes
 * again; making a post "not exist" trashes it (never a hard delete), and a trashed post is untrashed to restore it.
 * B4: when /post/update can change meta, terms or the featured image, those fields join the post state here.
 *
 * @package AwareWave\WpBridge\Events
 */

namespace AwareWave\WpBridge\Events;

final class WpObjectStore implements ObjectStore {

	private const ABSENT      = "\0__awbridge_absent__";
	private const POST_FIELDS = array( 'post_type', 'post_status', 'post_title', 'post_excerpt', 'post_content' );

	public function supports( string $objectType ): bool {
		return $objectType === 'option' || $objectType === 'post';
	}

	public function read( string $objectType, string $objectId ): ?array {
		if ( $objectType === 'option' ) {
			$value = get_option( $objectId, self::ABSENT );
			return $value === self::ABSENT ? null : array( 'value' => $value );
		}
		$post = get_post( self::postId( $objectId ) );
		if ( ! is_object( $post ) || (string) $post->post_status === 'trash' ) {
			return null;
		}
		$state = array();
		foreach ( self::POST_FIELDS as $f ) {
			$state[ $f ] = (string) $post->$f;
		}
		return $state;
	}

	public function write( string $objectType, string $objectId, ?array $state ): void {
		if ( $objectType === 'option' ) {
			if ( $state === null ) {
				delete_option( $objectId );
			} else {
				update_option( $objectId, $state['value'] );
			}
			return;
		}

		$id   = self::postId( $objectId );
		$post = get_post( $id );
		if ( ! is_object( $post ) ) {
			throw new \RuntimeException( 'post ' . $id . ' no longer exists' );
		}
		if ( $state === null ) {
			if ( ! wp_trash_post( $id ) ) {
				throw new \RuntimeException( 'trash failed' );
			}
			return;
		}
		if ( (string) $post->post_type !== (string) $state['post_type'] ) {
			throw new \RuntimeException( 'post type differs' );
		}
		if ( (string) $post->post_status === 'trash' && ! wp_untrash_post( $id ) ) {
			throw new \RuntimeException( 'untrash failed' );
		}
		kses_remove_filters();
		try {
			$r = wp_update_post(
				wp_slash(
					array(
						'ID'           => $id,
						'post_status'  => (string) $state['post_status'],
						'post_title'   => (string) $state['post_title'],
						'post_excerpt' => (string) $state['post_excerpt'],
						'post_content' => (string) $state['post_content'],
					)
				),
				true
			);
		} finally {
			kses_init();
		}
		if ( ! is_int( $r ) || $r !== $id ) {
			throw new \RuntimeException( 'update failed' );
		}
	}

	private static function postId( string $objectId ): int {
		return ctype_digit( $objectId ) ? (int) $objectId : 0;
	}
}
