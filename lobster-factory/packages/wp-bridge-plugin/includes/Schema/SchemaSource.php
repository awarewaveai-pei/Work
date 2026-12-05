<?php
/**
 * SchemaSource — what SiteSchema reads from WordPress and its plugins. WpSchemaSource is the real one; tests use a fake,
 * so the normalising and the schema_version are tested without WordPress.
 *
 * A plugin section returns null when the plugin (or its API function) is not there.
 *
 * @package AwareWave\WpBridge\Schema
 */

namespace AwareWave\WpBridge\Schema;

interface SchemaSource {

	/** @return array<int,array{name:string,label:string,hierarchical:bool,taxonomies:string[]}> public + show_in_rest post types */
	public function postTypes(): array;

	/** @return array<int,array{name:string,label:string,hierarchical:bool,object_types:string[],term_count:int}> */
	public function taxonomies(): array;

	/** @return array<int,array<string,mixed>>|null ACF field groups (key, title, location, fields as acf_get_fields gives them) */
	public function acfGroups(): ?array;

	/** @return array<int,array<string,mixed>>|null ACPT field groups (get_acpt_meta_group_objects, objects as arrays) */
	public function acptGroups(): ?array;

	/** @return array{keys:string[],source:string}|null Rank Math post meta keys; null = Rank Math not active */
	public function rankMath(): ?array;

	public function iljActive(): bool;
}
