<?php
/**
 * Tells FluentCRM who has finished signing up (operator 2026-12-04: 「要怎麼知道申請的人還沒去建立帳號並寄信提醒?」):
 * the moment a member's email is verified (WelcomeGift::VERIFIED, the same moment the 50-point gift is given), the
 * contact with that email gets the tag 已驗證會員. The trial-application automation sends its reminder only to
 * contacts without it (public-pages/apply-theme.php). A verified member who never applied becomes a contact with
 * status `transactional`: FluentCRM sends that status automation notices (e.g. 點數快用完) but never newsletters.
 *
 * Only this plugin knows who verified, so this is the one piece of code; the emails and their timing live in
 * FluentCRM. Without FluentCRM active it does nothing. A CRM failure never blocks verification: it is logged.
 *
 * @package AwareWave\Store
 */

namespace AwareWave\Store;

final class CrmMemberTag {

	const TAG = array( 'title' => '已驗證會員', 'slug' => 'aw-verified-member' );
	/** Set once every member verified before 1.6.4 got the tag (the hook below only sees new verifications). */
	const OPT_BACKFILLED = 'aware_wave_crm_verified_backfilled';

	public function register(): void {
		add_action( WelcomeGift::VERIFIED, array( $this, 'onVerified' ) );
		add_action( 'admin_init', array( $this, 'backfill' ) );
	}

	/**
	 * Members who verified before this version have no tag, and the trial reminder would ask them to verify again
	 * (Codex 2026-12-04). Tags them once; with FluentCRM inactive, a member failing, or a later onVerified failing, it
	 * runs again on a later admin page load (tagging is idempotent). Returns how many members were tagged.
	 */
	public function backfill(): int {
		if ( get_option( self::OPT_BACKFILLED ) || ! function_exists( 'FluentCrmApi' ) ) {
			return 0;
		}
		$done   = 0;
		$failed = 0;
		foreach ( get_users( array( 'meta_key' => EmailVerification::META_VERIFIED, 'fields' => 'ID' ) ) as $uid ) {
			$user = get_userdata( (int) $uid );
			if ( ! $user || ! EmailVerification::isUserVerified( (int) $uid ) ) {
				continue;
			}
			try {
				if ( ! self::apply( (string) $user->user_email, (string) $user->display_name, (int) $user->ID, FluentCrmApi( 'tags' ), FluentCrmApi( 'contacts' ) ) ) {
					throw new \RuntimeException( 'tag 已驗證會員 not found or created' );
				}
				++$done;
			} catch ( \Throwable $e ) {
				++$failed;
				error_log( 'aware-wave-store: FluentCRM tag 已驗證會員 backfill failed for user ' . (int) $uid . ': ' . $e->getMessage() );
			}
		}
		if ( 0 === $failed ) {
			update_option( self::OPT_BACKFILLED, gmdate( 'c' ), false );
		}
		return $done;
	}

	/** @param int|string $userId */
	public function onVerified( $userId ): void {
		if ( ! function_exists( 'FluentCrmApi' ) ) {
			delete_option( self::OPT_BACKFILLED ); // FluentCRM off now: the backfill tags this member once it is back
			return;
		}
		$user = get_userdata( (int) $userId );
		if ( ! $user || ! is_email( $user->user_email ) ) {
			return;
		}
		try {
			$ok = self::apply( (string) $user->user_email, (string) $user->display_name, (int) $user->ID, FluentCrmApi( 'tags' ), FluentCrmApi( 'contacts' ) );
		} catch ( \Throwable $e ) {
			$ok = false;
			error_log( 'aware-wave-store: FluentCRM tag 已驗證會員 not added for user ' . (int) $userId . ': ' . $e->getMessage() );
		}
		if ( ! $ok ) {
			delete_option( self::OPT_BACKFILLED ); // the backfill (idempotent) tags every verified member again on a later admin page load
		}
	}

	/**
	 * Tag the contact; make one (transactional, never subscribed) when the email has none. False = the tag could not be
	 * found or created, nothing was written.
	 *
	 * @param object $tags     FluentCrmApi('tags'): importBulk(array) returns rows with ->id
	 * @param object $contacts FluentCrmApi('contacts'): getContact(email) returns ?object with attachTags(ids); createOrUpdate(array)
	 */
	public static function apply( string $email, string $name, int $userId, $tags, $contacts ): bool {
		$ids = array();
		foreach ( (array) $tags->importBulk( array( self::TAG ) ) as $row ) {
			$ids[] = (int) $row->id;
		}
		if ( ! $ids ) {
			return false;
		}
		$contact = $contacts->getContact( $email );
		if ( $contact ) {
			$contact->attachTags( $ids );
			return true;
		}
		$contacts->createOrUpdate( array( 'email' => $email, 'first_name' => $name, 'user_id' => $userId, 'status' => 'transactional', 'tags' => $ids ) );
		return true;
	}
}
