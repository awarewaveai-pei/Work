<?php
/**
 * WpSchemaSource — SchemaSource on WordPress. Each plugin section is read only through the plugin's own API and is null
 * when that API is missing (plugin inactive), never an error.
 *
 * @package AwareWave\WpBridge\Schema
 */

namespace AwareWave\WpBridge\Schema;

final class WpSchemaSource implements SchemaSource {

	public function postTypes(): array {
		$out = array();
		// ACPT registers its custom post types through register_post_type, so they appear here like any other.
		foreach ( get_post_types( array( 'public' => true, 'show_in_rest' => true ), 'objects' ) as $pt ) {
			$out[] = array(
				'name'         => (string) $pt->name,
				'label'        => (string) $pt->label,
				'hierarchical' => (bool) $pt->hierarchical,
				'taxonomies'   => array_values( get_object_taxonomies( $pt->name, 'names' ) ),
			);
		}
		return $out;
	}

	public function taxonomies(): array {
		$out = array();
		foreach ( get_taxonomies( array( 'show_in_rest' => true ), 'objects' ) as $tax ) {
			$count = wp_count_terms( array( 'taxonomy' => $tax->name, 'hide_empty' => false ) );
			$out[] = array(
				'name'         => (string) $tax->name,
				'label'        => (string) $tax->label,
				'hierarchical' => (bool) $tax->hierarchical,
				'object_types' => array_values( (array) $tax->object_type ),
				'term_count'   => is_numeric( $count ) ? (int) $count : 0,
			);
		}
		return $out;
	}

	public function acfGroups(): ?array {
		if ( ! function_exists( 'acf_get_field_groups' ) || ! function_exists( 'acf_get_fields' ) ) {
			return null;
		}
		$out = array();
		foreach ( (array) acf_get_field_groups() as $g ) {
			$fields   = acf_get_fields( $g );
			$out[]    = array(
				'key'      => $g['key'] ?? '',
				'title'    => $g['title'] ?? '',
				'location' => $g['location'] ?? array(),
				'fields'   => is_array( $fields ) ? $fields : array(),
			);
		}
		return $out;
	}

	public function acptGroups(): ?array {
		if ( ! function_exists( 'get_acpt_meta_group_objects' ) ) {
			return null;
		}
		$groups = get_acpt_meta_group_objects();
		// stdClass trees -> arrays (only data; the objects carry no behaviour we need).
		$arr = json_decode( (string) wp_json_encode( is_array( $groups ) ? $groups : array() ), true );
		return is_array( $arr ) ? $arr : array();
	}

	public function rankMath(): ?array {
		if ( ! defined( 'RANK_MATH_VERSION' ) && ! class_exists( 'RankMath' ) ) {
			return null;
		}
		$registered = array();
		foreach ( array_keys( get_registered_meta_keys( 'post' ) ) as $k ) {
			if ( strpos( (string) $k, 'rank_math_' ) === 0 ) {
				$registered[] = (string) $k;
			}
		}
		return $registered !== array()
			? array( 'keys' => $registered, 'source' => 'register_meta' )
			: array( 'keys' => SiteSchema::RANK_MATH_KNOWN_KEYS, 'source' => 'known_list (Rank Math registers no rank_math_* meta through register_meta here)' );
	}

	public function iljActive(): bool {
		// Internal Link Juicer: its version constant or its post-meta class (PostCreator writes ilj_linkdefinition for it).
		return defined( 'ILJ_VERSION' ) || class_exists( 'ILJ\Database\Postmeta' );
	}
}
