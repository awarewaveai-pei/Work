<?php
/**
 * SiteSchema — GET /schema: which fields this site has, so callers never hard-code a site's post types, taxonomies,
 * ACF / ACPT fields or SEO keys. Same code on every site; a plugin that is not active gives an empty section with a note.
 * Read only: it opens no write (B4 decides what may be written from it).
 *
 * schema_version = sha256 of the structure (everything except term counts, which move with every post): equal while
 * the fields are the same, different once any field, type, rule or key changes. B4 can take it back to detect a
 * stale schema.
 *
 * @package AwareWave\WpBridge\Schema
 */

namespace AwareWave\WpBridge\Schema;

final class SiteSchema {

	/** ACF field types whose choices are part of the schema. */
	private const CHOICE_TYPES = array( 'select', 'radio', 'checkbox', 'button_group' );

	/**
	 * Rank Math post meta keys, used when the plugin registers none through register_meta(). Sources (keys only listed
	 * when one of them names it): agency-os/docs/RankMath/RankMath-KB/Miscellaneous/How to Make Polylang Compatible With
	 * Rank Math.md (title, description, focus keyword, robots, Facebook/Twitter keys) and Rank Math support's "stored in
	 * postmeta prefixed rank_math_" reply (advanced_robots, canonical_url). Schema markup (rank_math_schema_*) is B4's.
	 */
	public const RANK_MATH_KNOWN_KEYS = array(
		'rank_math_title',
		'rank_math_description',
		'rank_math_focus_keyword',
		'rank_math_robots',
		'rank_math_advanced_robots',
		'rank_math_canonical_url',
		'rank_math_facebook_title',
		'rank_math_facebook_description',
		'rank_math_facebook_image',
		'rank_math_facebook_image_id',
		'rank_math_twitter_title',
		'rank_math_twitter_description',
		'rank_math_twitter_image',
		'rank_math_twitter_image_id',
		'rank_math_twitter_use_facebook',
	);

	/** @var SchemaSource */
	private $source;

	public function __construct( SchemaSource $source ) {
		$this->source = $source;
	}

	/** @return array<string,mixed> */
	public function build(): array {
		$acf  = $this->source->acfGroups();
		$acpt = $this->source->acptGroups();
		$rm   = $this->source->rankMath();

		$schema = array(
			'post_types'          => self::byName( $this->source->postTypes() ),
			'taxonomies'          => self::byName( $this->source->taxonomies() ),
			'acf'                 => $acf === null
				? array( 'active' => false, 'groups' => array(), 'note' => 'ACF not active (acf_get_field_groups missing)' )
				: array( 'active' => true, 'groups' => array_map( array( self::class, 'acfGroup' ), $acf ) ),
			'acpt'                => $acpt === null
				? array( 'active' => false, 'groups' => array(), 'note' => 'ACPT not active (get_acpt_meta_group_objects missing)' )
				: array( 'active' => true, 'groups' => array_map( array( self::class, 'acptGroup' ), $acpt ), 'source' => 'get_acpt_meta_group_objects' ),
			'rank_math'           => $rm === null
				? array( 'active' => false, 'meta_keys' => array(), 'note' => 'Rank Math not active' )
				: array( 'active' => true, 'meta_keys' => array_values( array_unique( $rm['keys'] ) ), 'source' => $rm['source'] ),
			'internal_link_juicer' => $this->source->iljActive()
				? array( 'active' => true, 'meta_key' => 'ilj_linkdefinition', 'format' => 'indexed array of keyword strings (WordPress serializes it; never a comma string)' )
				: array( 'active' => false ),
		);
		$schema['schema_version'] = self::version( $schema );
		return $schema;
	}

	/** @param array<string,mixed> $schema without schema_version */
	public static function version( array $schema ): string {
		unset( $schema['schema_version'] );
		foreach ( $schema['taxonomies'] as &$t ) {
			unset( $t['term_count'] );
		}
		unset( $t );
		return hash( 'sha256', (string) json_encode( $schema, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ) );
	}

	/**
	 * @param array<int,array<string,mixed>> $rows
	 * @return array<int,array<string,mixed>>
	 */
	private static function byName( array $rows ): array {
		usort(
			$rows,
			static function ( $a, $b ) {
				return strcmp( (string) $a['name'], (string) $b['name'] );
			}
		);
		return $rows;
	}

	/** @param array<string,mixed> $g */
	private static function acfGroup( array $g ): array {
		$rules = array();
		foreach ( (array) ( $g['location'] ?? array() ) as $or ) {
			$and = array();
			foreach ( (array) $or as $r ) {
				$and[] = array( 'param' => (string) ( $r['param'] ?? '' ), 'operator' => (string) ( $r['operator'] ?? '' ), 'value' => (string) ( $r['value'] ?? '' ) );
			}
			$rules[] = $and;
		}
		return array(
			'key'        => (string) ( $g['key'] ?? '' ),
			'title'      => (string) ( $g['title'] ?? '' ),
			'location'   => $rules,
			'post_types' => self::postTypesFromRules( $rules ),
			'fields'     => array_map( array( self::class, 'acfField' ), (array) ( $g['fields'] ?? array() ) ),
		);
	}

	/**
	 * Post types a group is shown on: every "post_type == x" rule. A group whose rules use other params (page template,
	 * taxonomy...) lists them only in location.
	 *
	 * @param array<int,array<int,array<string,string>>> $rules
	 * @return string[]
	 */
	private static function postTypesFromRules( array $rules ): array {
		$out = array();
		foreach ( $rules as $and ) {
			foreach ( $and as $r ) {
				if ( $r['param'] === 'post_type' && $r['operator'] === '==' && $r['value'] !== '' ) {
					$out[] = $r['value'];
				}
			}
		}
		$out = array_values( array_unique( $out ) );
		sort( $out );
		return $out;
	}

	/** @param array<string,mixed> $f */
	private static function acfField( array $f ): array {
		$type = (string) ( $f['type'] ?? '' );
		$out  = array(
			'key'      => (string) ( $f['key'] ?? '' ),
			'name'     => (string) ( $f['name'] ?? '' ),
			'label'    => (string) ( $f['label'] ?? '' ),
			'type'     => $type,
			'required' => ! empty( $f['required'] ),
		);
		if ( in_array( $type, self::CHOICE_TYPES, true ) ) {
			$out['choices'] = (array) ( $f['choices'] ?? array() );
		}
		if ( isset( $f['sub_fields'] ) && is_array( $f['sub_fields'] ) ) {
			$out['sub_fields'] = array_map( array( self::class, 'acfField' ), $f['sub_fields'] );
		}
		if ( isset( $f['layouts'] ) && is_array( $f['layouts'] ) ) {
			$out['layouts'] = array();
			foreach ( $f['layouts'] as $l ) {
				$out['layouts'][] = array(
					'name'       => (string) ( $l['name'] ?? '' ),
					'sub_fields' => array_map( array( self::class, 'acfField' ), (array) ( $l['sub_fields'] ?? array() ) ),
				);
			}
		}
		return $out;
	}

	/**
	 * ACPT documents what its group objects hold (label, belongs rules, meta boxes with field definitions) but not the
	 * property names; this reads the common spellings and marks the result. Checked on a real ACPT site at B5.
	 *
	 * @param array<string,mixed> $g
	 */
	private static function acptGroup( array $g ): array {
		$boxes = array();
		foreach ( (array) ( $g['boxes'] ?? $g['metaBoxes'] ?? array() ) as $b ) {
			$b      = (array) $b;
			$fields = array();
			foreach ( (array) ( $b['fields'] ?? array() ) as $f ) {
				$f        = (array) $f;
				$type     = (string) ( $f['type'] ?? '' );
				$field    = array(
					'name'     => (string) ( $f['name'] ?? $f['fieldName'] ?? '' ),
					'label'    => (string) ( $f['label'] ?? '' ),
					'type'     => $type,
					'required' => ! empty( $f['isRequired'] ?? $f['required'] ?? false ),
				);
				$options  = $f['options'] ?? null;
				if ( is_array( $options ) && $options !== array() ) {
					$field['choices'] = $options;
				}
				$fields[] = $field;
			}
			$boxes[] = array( 'name' => (string) ( $b['name'] ?? $b['boxName'] ?? '' ), 'label' => (string) ( $b['label'] ?? '' ), 'fields' => $fields );
		}
		return array(
			'name'           => (string) ( $g['name'] ?? $g['groupName'] ?? '' ),
			'label'          => (string) ( $g['label'] ?? '' ),
			'belongs'        => $g['belongs'] ?? $g['belongsTo'] ?? array(),
			'boxes'          => $boxes,
			'shape_verified' => false,
		);
	}
}
