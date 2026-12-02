<?php
/**
 * ContactUpserter — upserts one FluentCRM contact (email is the unique key) and attaches lists / tags.
 *
 * RED LINE: no automation sequences, no campaign, no mail. A new contact is created `subscribed` (the caller has
 * already established consent) unless the call gives `new_contact_status` = transactional; an existing contact keeps
 * its status, so an unsubscribed person is never re-subscribed by a sync. Lists and tags are matched by title and created when missing.
 *
 * Managed tags: with `managed_tag_prefix`, the caller owns every tag whose title starts with that prefix. The given
 * tags are the whole managed set: a prefixed tag the contact has but the call does not name is detached; tags outside
 * the prefix (added by hand in FluentCRM) are never touched. Only missing tags are attached, so a repeat call writes
 * nothing.
 *
 * @package AwareWave\WpBridge\Crm
 */

namespace AwareWave\WpBridge\Crm;

final class ContactUpserter {

	private const SUBSCRIBER_MODEL = '\FluentCrm\App\Models\Subscriber';
	private const LIST_MODEL       = '\FluentCrm\App\Models\Lists';
	private const TAG_MODEL        = '\FluentCrm\App\Models\Tag';
	/** The statuses a caller may give a NEW contact (FluentCRM 3.3.5 app/Functions/helpers.php:575-583 lists both). */
	private const NEW_CONTACT_STATUSES = array( 'subscribed', 'transactional' );

	/**
	 * @param array<string,mixed> $spec {
	 *     @type string   $email      Required.
	 *     @type string   $first_name Optional.
	 *     @type string   $last_name  Optional.
	 *     @type string   $phone      Optional.
	 *     @type string[] $lists      List titles to attach.
	 *     @type string[] $tags       Tag titles to attach.
	 *     @type string   $managed_tag_prefix Optional. Tags with this title prefix are replaced by `tags`, not added to.
	 *     @type string   $new_contact_status Optional. subscribed (default) | transactional; anything else = bad_status.
	 * }
	 * @return array<string,mixed> status=committed|failed plus contact_id/created or reason.
	 */
	public function upsert( array $spec ): array {
		if ( ! class_exists( self::SUBSCRIBER_MODEL ) ) {
			return array( 'status' => 'failed', 'reason' => 'fluentcrm_not_active' );
		}

		$email = isset( $spec['email'] ) ? strtolower( trim( (string) $spec['email'] ) ) : '';
		if ( $email === '' || ! is_email( $email ) ) {
			return array( 'status' => 'failed', 'reason' => 'email_required' );
		}
		// A new contact's status: absent = subscribed (callers that already hold consent); a sync that holds no marketing
		// consent (member tags) passes transactional, which FluentCRM campaigns never select. Nothing else is accepted.
		$newStatus = isset( $spec['new_contact_status'] ) ? (string) $spec['new_contact_status'] : 'subscribed';
		if ( ! in_array( $newStatus, self::NEW_CONTACT_STATUSES, true ) ) {
			return array( 'status' => 'failed', 'reason' => 'bad_status' );
		}

		$model = self::SUBSCRIBER_MODEL;
		try {
			$contact = $model::where( 'email', $email )->first();
			$created = false;
			if ( ! $contact ) {
				$data = array( 'email' => $email, 'status' => $newStatus );
				foreach ( array( 'first_name', 'last_name', 'phone' ) as $field ) {
					if ( ! empty( $spec[ $field ] ) ) {
						$data[ $field ] = trim( (string) $spec[ $field ] );
					}
				}
				$contact = $model::create( $data );
				$created = true;
			} else {
				// Fill only blanks: a contact the operator already edited in FluentCRM is not overwritten.
				$patch = array();
				foreach ( array( 'first_name', 'last_name', 'phone' ) as $field ) {
					if ( empty( $contact->$field ) && ! empty( $spec[ $field ] ) ) {
						$patch[ $field ] = trim( (string) $spec[ $field ] );
					}
				}
				if ( $patch ) {
					$contact->fill( $patch );
					$contact->save();
				}
			}

			if ( ! $contact || empty( $contact->id ) ) {
				return array( 'status' => 'failed', 'reason' => 'create_failed' );
			}

			$listIds = $this->ids( self::LIST_MODEL, $this->titles( $spec['lists'] ?? array() ) );
			$tagIds  = $this->ids( self::TAG_MODEL, $this->titles( $spec['tags'] ?? array() ) );
			if ( $listIds ) {
				$contact->attachLists( $listIds );
			}
			$prefix   = isset( $spec['managed_tag_prefix'] ) ? trim( (string) $spec['managed_tag_prefix'] ) : '';
			$attached = 0;
			$detached = 0;
			if ( $prefix === '' ) {
				if ( $tagIds ) {
					$contact->attachTags( $tagIds );
				}
			} else {
				$current = array();   // id => title of the tags the contact has now
				foreach ( $contact->tags()->get() as $t ) {
					$current[ (int) $t->id ] = (string) $t->title;
				}
				$add = array_values( array_diff( $tagIds, array_keys( $current ) ) );
				$drop = array();
				foreach ( $current as $id => $title ) {
					if ( strpos( $title, $prefix ) === 0 && ! in_array( $id, $tagIds, true ) ) {
						$drop[] = $id;
					}
				}
				if ( $add ) {
					$contact->attachTags( $add );
				}
				if ( $drop ) {
					$contact->detachTags( $drop );
				}
				$attached = count( $add );
				$detached = count( $drop );
			}
		} catch ( \Throwable $e ) {
			return array( 'status' => 'failed', 'reason' => 'upsert_failed', 'detail' => $e->getMessage() );
		}

		return array(
			'status'         => 'committed',
			'contact_id'     => (int) $contact->id,
			'created'        => $created,
			'contact_status' => (string) $contact->status,
		) + ( $prefix === '' ? array() : array( 'tags_attached' => $attached, 'tags_detached' => $detached ) );
	}

	/**
	 * @param mixed $raw
	 * @return string[]
	 */
	private function titles( $raw ): array {
		if ( ! is_array( $raw ) ) {
			return array();
		}
		$out = array();
		foreach ( $raw as $t ) {
			$t = trim( (string) $t );
			if ( $t !== '' ) {
				$out[ $t ] = $t;
			}
		}
		return array_values( $out );
	}

	/**
	 * Ids of the named lists/tags, creating the missing ones. A title matches byte for byte: MySQL's _ci collation would
	 * return a hand-typed `Aw·TEST` for `AW·TEST`, which the managed-prefix detach (strpos, byte exact) could then never
	 * remove. A new row whose slug another row already has gets a hash suffix: FluentCRM has no unique index on slug
	 * (database/migrations/Tags.php) but its own tag form refuses a duplicate slug (TagsController.php `unique:fc_tags,slug`).
	 *
	 * @param string[] $titles
	 * @return int[]
	 */
	private function ids( string $model, array $titles ): array {
		$ids = array();
		foreach ( $titles as $title ) {
			$row = null;
			foreach ( $model::where( 'title', $title )->get() as $candidate ) {
				if ( (string) $candidate->title === $title ) {
					$row = $candidate;
					break;
				}
			}
			if ( ! $row ) {
				$slug = sanitize_title( $title );
				if ( $model::where( 'slug', $slug )->first() ) {
					$slug .= '-' . substr( md5( $title ), 0, 8 );
				}
				$row = $model::create( array( 'title' => $title, 'slug' => $slug ) );
			}
			if ( $row && ! empty( $row->id ) ) {
				$ids[] = (int) $row->id;
			}
		}
		return $ids;
	}
}
