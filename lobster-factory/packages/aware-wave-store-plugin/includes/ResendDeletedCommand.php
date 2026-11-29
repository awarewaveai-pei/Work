<?php
/**
 * wp aw-store resend-deleted <wp_user_id> -- one-off for a WP user deleted before this plugin was active (M10 reconcile).
 *
 * @package AwareWave\Store
 */

namespace AwareWave\Store;

final class ResendDeletedCommand {

	/** @var MemberEvents */
	private $events;

	public function __construct( MemberEvents $events ) {
		$this->events = $events;
	}

	/** @param array<int,string> $args */
	public function __invoke( $args ): void {
		$out = $this->events->resendDeleted( (int) ( $args[0] ?? 0 ) );
		if ( $out === 'queued' ) {
			\WP_CLI::success( 'member_deleted queued for WP user ' . (int) $args[0] . '; Action Scheduler sends it.' );
			return;
		}
		$msgs = array(
			'user_exists'     => 'WP user ' . (int) ( $args[0] ?? 0 ) . ' still exists; nothing sent.',
			'schedule_failed' => 'Action Scheduler refused the event; nothing queued. Check that WooCommerce is active, then run again.',
		);
		\WP_CLI::error( $msgs[ $out ] ?? 'Give a WP user id.' ); // exits non-zero
	}
}
