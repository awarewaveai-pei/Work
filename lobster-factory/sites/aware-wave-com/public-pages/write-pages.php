<?php
/**
 * Writes the pages in pages.json to aware-wave.com through the installed wp-bridge BlockLibrary.
 *      wp eval-file write-pages.php --user=<admin>            build, validate, then save (new pages = drafts)
 *      wp eval-file write-pages.php publish --user=<admin>    same, then publish every page in pages.json
 *      wp eval-file write-pages.php rollback --user=<admin>   put back what this script changed
 * Every page is composed and checked by KadenceValidator before anything is written. Only pages carrying the
 * _aw_public_pages marker are ever updated; an unmarked page at the same address stops the run.
 * Pictures: {media: "<name>"} = the media-library item import-assets.php stored under that name.
 * {type: "contact_form"} / {type: "trial_form"} = the Fluent Forms form apply-theme.php created for that language.
 */
if ( ! defined( 'ABSPATH' ) || ! class_exists( 'WP_CLI' ) ) {
	exit( 1 );
}

const AW_PUBLIC_PAGES_BACKUP = 'aw_brand_site_pages_backup';
const AW_PUBLIC_PAGES_META   = '_aw_public_pages';
const AW_BRAND_ASSET_META    = '_aw_brand_asset';
const AW_BRAND_FORM_OPTION   = 'aw_brand_contact_form';
const AW_PAGE_META           = array(
	'_kad_post_title'            => 'hide',
	'_kad_post_layout'           => 'fullwidth',
	'_kad_post_content_style'    => 'unboxed',
	'_kad_post_vertical_padding' => 'hide',
);

function aw_public_fail( string $message ): void {
	WP_CLI::error( $message . ' Nothing written in this phase.' );
}

// Other languages (FALANG-PLAN.md F2): pages.json `translations.<locale>` is written into Falang's own fields, post meta
// `_<locale>_<field>` + `_<locale>_published` (Falang Core/Post.php get_post_field_translation). What this script last
// wrote is remembered (md5 per page and key); a stored value that differs from it was changed by a person in Falang's
// screen and is kept, with a warning -- the same rule as translate-en.php.
const AW_PUBLIC_PAGES_APPLIED = 'aw_brand_site_pages_translations_applied';
const AW_TRANSLATED_FIELDS    = array( 'title' => 'post_title', 'excerpt' => 'post_excerpt', 'content' => 'post_content' );

function aw_public_translate( int $id, array $by_locale, array &$backup, array &$applied ): void {
	foreach ( $by_locale as $locale => $fields ) {
		$values = array( '_' . $locale . '_published' => '1' );
		foreach ( AW_TRANSLATED_FIELDS as $field => $post_field ) {
			if ( isset( $fields[ $field ] ) ) {
				$values[ '_' . $locale . '_' . $post_field ] = (string) $fields[ $field ];
			}
		}
		foreach ( $values as $key => $value ) {
			$exists  = metadata_exists( 'post', $id, $key );
			$current = $exists ? (string) get_post_meta( $id, $key, true ) : null;
			if ( $current === $value ) {
				$applied[ $id ][ $key ] = md5( $value );
				continue;
			}
			if ( $exists && ( $applied[ $id ][ $key ] ?? null ) !== md5( $current ) ) {
				WP_CLI::warning( "Page $id $key: changed on the site, kept (copy it into the dictionary, or delete the field to take the built one)." );
				continue;
			}
			// rollback restores the value from before this script first wrote the key (null = delete); a page this script
			// created is trashed instead, and a post it does not manage (a credit-pack product) keeps its keys in `meta`
			if ( isset( $backup['updated'][ $id ] ) ) {
				if ( ! array_key_exists( $key, (array) ( $backup['updated'][ $id ]['meta'] ?? array() ) ) ) {
					$backup['updated'][ $id ]['meta'][ $key ] = $current;
					update_option( AW_PUBLIC_PAGES_BACKUP, $backup, false );
				}
			} elseif ( ! in_array( $id, (array) ( $backup['created'] ?? array() ), true ) && ! array_key_exists( $key, (array) ( $backup['meta'][ $id ] ?? array() ) ) ) {
				$backup['meta'][ $id ][ $key ] = $current;
				update_option( AW_PUBLIC_PAGES_BACKUP, $backup, false );
			}
			update_post_meta( $id, $key, wp_slash( $value ) );
			if ( (string) get_post_meta( $id, $key, true ) !== $value ) {
				WP_CLI::error( "Page $id $key: stored value differs from what was built. Run rollback." );
			}
			$applied[ $id ][ $key ] = md5( $value );
		}
	}
	update_option( AW_PUBLIC_PAGES_APPLIED, $applied, false );
}

function aw_public_save( int $id, array $fields ): void {
	$result = wp_update_post( array_merge( array( 'ID' => $id ), $fields ), true );
	if ( is_wp_error( $result ) ) {
		WP_CLI::error( 'Page ' . $id . ': ' . $result->get_error_message() . '. Run rollback.' );
	}
}

$aw_args = isset( $args ) && is_array( $args ) ? $args : array();
if ( get_template() !== 'kadence' ) {
	aw_public_fail( 'Kadence theme required.' );
}
if ( ! class_exists( '\AwareWave\WpBridge\Content\BlockLibrary' ) || ! method_exists( '\AwareWave\WpBridge\Content\BlockLibrary', 'composePage' ) || ! class_exists( '\AwareWave\WpBridge\Validation\KadenceValidator' ) || ! method_exists( '\AwareWave\WpBridge\Validation\KadenceValidator', 'validate' ) ) {
	aw_public_fail( 'wp-bridge BlockLibrary and KadenceValidator required.' );
}

$backup = get_option( AW_PUBLIC_PAGES_BACKUP );
if ( in_array( 'rollback', $aw_args, true ) ) {
	if ( ! is_array( $backup ) || ! isset( $backup['created'], $backup['updated'] ) ) {
		aw_public_fail( 'No backup exists.' );
	}
	foreach ( array_reverse( $backup['created'] ) as $id ) {
		if ( get_post_meta( $id, AW_PUBLIC_PAGES_META, true ) === '1' ) {
			wp_trash_post( $id );
		}
	}
	foreach ( $backup['updated'] as $id => $old ) {
		if ( get_post_meta( $id, AW_PUBLIC_PAGES_META, true ) !== '1' ) {
			WP_CLI::error( 'Managed marker missing on ' . $id . '; backup kept.' );
		}
		wp_save_post_revision( (int) $id );
		$restore = array( 'post_title' => $old['title'], 'post_content' => wp_slash( $old['content'] ), 'post_parent' => $old['parent'], 'post_status' => $old['status'] );
		if ( isset( $old['excerpt'] ) ) {
			$restore['post_excerpt'] = wp_slash( $old['excerpt'] );
		}
		aw_public_save( (int) $id, $restore );
		foreach ( (array) ( $old['meta'] ?? array() ) as $mk => $mv ) {
			null === $mv ? delete_post_meta( (int) $id, $mk ) : update_post_meta( (int) $id, $mk, wp_slash( $mv ) ); // update_post_meta unslashes: block JSON keeps its backslashes only this way
		}
	}
	foreach ( (array) ( $backup['meta'] ?? array() ) as $id => $metas ) {
		foreach ( (array) $metas as $mk => $mv ) {
			null === $mv ? delete_post_meta( (int) $id, $mk ) : update_post_meta( (int) $id, $mk, wp_slash( $mv ) );
		}
	}
	delete_option( AW_PUBLIC_PAGES_BACKUP );
	delete_option( AW_PUBLIC_PAGES_APPLIED );
	WP_CLI::success( 'Managed pages rolled back.' );
	return;
}

$file = __DIR__ . '/pages.json';
$data = is_readable( $file ) ? json_decode( file_get_contents( $file ), true ) : null;
if ( ! is_array( $data ) || ! isset( $data['pages'] ) || ! is_array( $data['pages'] ) ) {
	aw_public_fail( 'pages.json missing or invalid.' );
}

/** Named pictures -> media-library url + id; the contact_form / trial_form placeholders -> the Fluent Forms brick of
 * that language's form (apply-theme.php makes one per language: option aw_brand_contact_form[_<locale>]). */
$aw_media   = array();
$aw_resolve = function ( $node, string $locale = '' ) use ( &$aw_resolve, &$aw_media ) {
	if ( ! is_array( $node ) ) {
		return $node;
	}
	$kind = $node['type'] ?? '';
	if ( 'contact_form' === $kind || 'trial_form' === $kind ) {
		$option = ( 'contact_form' === $kind ? AW_BRAND_FORM_OPTION : 'aw_brand_trial_form' ) . ( '' === $locale ? '' : '_' . $locale );
		$id     = (int) get_option( $option, 0 );
		if ( $id <= 0 ) {
			aw_public_fail( "Form $option missing: run apply-theme.php first." );
		}
		return array( 'type' => 'form', 'form_id' => $id );
	}
	if ( isset( $node['media'] ) && is_string( $node['media'] ) ) {
		$name = $node['media'];
		if ( ! isset( $aw_media[ $name ] ) ) {
			$found = get_posts( array( 'post_type' => 'attachment', 'post_status' => 'inherit', 'meta_key' => AW_BRAND_ASSET_META, 'meta_value' => $name, 'numberposts' => 1, 'fields' => 'ids' ) );
			if ( ! $found ) {
				aw_public_fail( 'Picture "' . $name . '" is not in the media library: run import-assets.php first.' );
			}
			$aw_media[ $name ] = array( 'id' => (int) $found[0], 'url' => (string) wp_get_attachment_url( (int) $found[0] ) );
		}
		unset( $node['media'] );
		$node['url'] = $aw_media[ $name ]['url'];
		$node['id']  = $aw_media[ $name ]['id'];
	}
	foreach ( $node as $k => $v ) {
		$node[ $k ] = $aw_resolve( $v, $locale );
	}
	return $node;
};

// Dark site: cards sit on the page background (palette9) or a raised band (palette8); they take the other one's border.
$library   = new \AwareWave\WpBridge\Content\BlockLibrary( array( 'cardBg' => 'palette8', 'accTitleBg' => 'palette8', 'accContentBg' => 'palette8', 'outlineBorder' => 'palette1' ) );
$validator = new \AwareWave\WpBridge\Validation\KadenceValidator();
$planned   = array();
$seen      = array();
foreach ( $data['pages'] as $page ) {
	if ( ! is_array( $page ) || ! isset( $page['path'], $page['title'], $page['blocks'] ) || ! is_string( $page['path'] ) || ! is_string( $page['title'] ) || ! is_array( $page['blocks'] ) || ! preg_match( '~^/(?:[a-z0-9-]+/){0,3}$~', $page['path'] ) || isset( $seen[ $page['path'] ] ) ) {
		aw_public_fail( 'Invalid or duplicate page spec.' );
	}
	$seen[ $page['path'] ] = true;
	$built = $library->composePage( $aw_resolve( $page['blocks'] ) );
	if ( ! empty( $built['unknown'] ) ) {
		aw_public_fail( $page['path'] . ': unknown brick ' . implode( ', ', $built['unknown'] ) );
	}
	$checked = $validator->validate( parse_blocks( $built['content'] ) );
	if ( ! $checked->isValid() ) {
		aw_public_fail( $page['path'] . ': ' . wp_json_encode( $checked->toArray() ) );
	}
	// "/" is the front page: a top-level page with its own slug.
	$slug = $page['path'] === '/' ? ( isset( $page['slug'] ) && preg_match( '/^[a-z0-9-]+$/', (string) $page['slug'] ) ? $page['slug'] : 'home' ) : trim( $page['path'], '/' );
	$existing = get_page_by_path( $slug, OBJECT, 'page' );
	if ( $existing && get_post_meta( $existing->ID, AW_PUBLIC_PAGES_META, true ) !== '1' ) {
		aw_public_fail( $page['path'] . ': existing page is not managed.' );
	}
	$planned[] = array( 'path' => $page['path'], 'slug' => basename( $slug ), 'title' => $page['title'], 'excerpt' => (string) ( $page['description'] ?? '' ), 'content' => $built['content'], 'existing' => $existing );
}
// 我的帳號: WooCommerce's account page, found by WooCommerce's own setting (its address is WooCommerce's to choose). It is
// taken over like any managed page (previous state in the backup, rollback puts it back and drops the marker); its
// content must still carry WooCommerce's shortcode, or the login and the dashboard would vanish.
$aw_account = null;
if ( isset( $data['account'] ) ) {
	$acc_id = function_exists( 'wc_get_page_id' ) ? (int) wc_get_page_id( 'myaccount' ) : 0;
	if ( $acc_id <= 0 || get_post_type( $acc_id ) !== 'page' ) {
		aw_public_fail( 'WooCommerce account page not found (WooCommerce > Settings > Advanced > My account page).' );
	}
	if ( ! is_array( $data['account']['blocks'] ?? null ) ) {
		aw_public_fail( 'Invalid account spec.' );
	}
	$built = $library->composePage( $aw_resolve( $data['account']['blocks'] ) );
	if ( ! empty( $built['unknown'] ) ) {
		aw_public_fail( 'account: unknown brick ' . implode( ', ', $built['unknown'] ) );
	}
	$checked = $validator->validate( parse_blocks( $built['content'] ) );
	if ( ! $checked->isValid() ) {
		aw_public_fail( 'account: ' . wp_json_encode( $checked->toArray() ) );
	}
	if ( substr_count( $built['content'], '[woocommerce_my_account]' ) !== 1 ) {
		aw_public_fail( 'account: the page must carry [woocommerce_my_account] exactly once.' );
	}
	$aw_account = array( 'id' => $acc_id, 'content' => $built['content'] );
}
// Other languages: built and checked here with the Chinese pages, written after each page is saved. Without Falang
// (TranslatePress still serving /en/) they are not written at all.
$aw_falang = class_exists( '\Falang\Model\Falang_Model' );
if ( ! empty( $data['translations'] ) && ! $aw_falang ) {
	WP_CLI::warning( 'Falang is not active: pages.json translations are not written.' );
}
if ( ! empty( $data['translations'] ) && $aw_falang ) {
	if ( ! is_array( $data['translations'] ) ) {
		aw_public_fail( 'Invalid translations.' );
	}
	$falang_model = new \Falang\Model\Falang_Model();
	// credit-pack wording (written after the pages): every template present, only the known placeholders
	foreach ( array_merge( array( '' => $data ), $data['translations'] ) as $locale => $tr ) {
		foreach ( array( 'title', 'excerpt', 'excerpt_sale' ) as $field ) {
			$tpl  = $tr['pack_product'][ $field ] ?? null;
			$left = is_string( $tpl ) ? preg_replace( '/\{(units|price|regular|sale|zhe|off)\}/', '', $tpl ) : '';
			if ( ! is_string( $tpl ) || '' === $tpl || preg_match( '/\{[a-z_]+\}/', $left ) ) {
				aw_public_fail( "pages.json pack_product.$field ($locale): missing, empty or with an unknown placeholder (rebuild with build-specs.mjs)." );
			}
		}
	}
	$by_path      = array();
	foreach ( $planned as $i => $page ) {
		$by_path[ $page['path'] ] = $i;
	}
	foreach ( $data['translations'] as $locale => $tr ) {
		if ( ! preg_match( '/^[a-z]{2,3}(?:_[A-Z]{2})?$/', (string) $locale ) || ! $falang_model->get_language_by_locale( $locale ) ) {
			aw_public_fail( "Translation $locale: not a language in Falang (add it in Falang > Languages, or run apply-theme.php)." );
		}
		$paths = array_map( function ( $p ) { return is_array( $p ) ? ( $p['path'] ?? null ) : null; }, (array) ( $tr['pages'] ?? array() ) );
		if ( $paths !== array_column( $data['pages'], 'path' ) ) {
			aw_public_fail( "Translation $locale: its pages are not the Chinese pages (rebuild pages.json)." );
		}
		foreach ( $tr['pages'] as $page ) {
			if ( ! is_string( $page['title'] ?? null ) || ! is_array( $page['blocks'] ?? null ) ) {
				aw_public_fail( "Translation $locale {$page['path']}: invalid spec." );
			}
			$built = $library->composePage( $aw_resolve( $page['blocks'], $locale ) );
			$checked = empty( $built['unknown'] ) ? $validator->validate( parse_blocks( $built['content'] ) ) : null;
			if ( ! $checked || ! $checked->isValid() ) {
				aw_public_fail( "Translation $locale {$page['path']}: " . ( $checked ? wp_json_encode( $checked->toArray() ) : 'unknown brick ' . implode( ', ', $built['unknown'] ) ) );
			}
			$planned[ $by_path[ $page['path'] ] ]['tr'][ $locale ] = array( 'title' => $page['title'], 'excerpt' => (string) ( $page['description'] ?? '' ), 'content' => $built['content'] );
		}
		if ( $aw_account ) {
			$built = $library->composePage( $aw_resolve( (array) ( $tr['account']['blocks'] ?? array() ), $locale ) );
			$checked = empty( $built['unknown'] ) ? $validator->validate( parse_blocks( $built['content'] ) ) : null;
			if ( ! $checked || ! $checked->isValid() || substr_count( $built['content'], '[woocommerce_my_account]' ) !== 1 ) {
				aw_public_fail( "Translation $locale account: invalid, or not carrying [woocommerce_my_account] exactly once." );
			}
			$aw_account['tr'][ $locale ] = array( 'content' => $built['content'] );
		}
	}
}
foreach ( $planned as $page ) {
	$parent_path = dirname( rtrim( $page['path'], '/' ) );
	if ( $page['path'] !== '/' && $parent_path !== '/' && $parent_path !== '\\' && ! isset( $seen[ $parent_path . '/' ] ) ) {
		aw_public_fail( $page['path'] . ': parent page missing.' );
	}
}
// Credit-pack buy buttons ([add_to_cart sku="aw-credits-N"]) print nothing when no product has that SKU. The pack is
// the one published product whose _awarewave_credit_units is N; give it the SKU when it has none, refuse otherwise.
$aw_skus = array();
foreach ( $planned as $page ) {
	preg_match_all( '/sku=(?:\\\\u0022|"|&quot;)(aw-credits-(\d+))/', $page['content'], $m, PREG_SET_ORDER );
	foreach ( $m as $hit ) {
		$aw_skus[ $hit[1] ] = $hit[2];
	}
}
$aw_sku_writes = array();
foreach ( $aw_skus as $sku => $units ) {
	if ( ! function_exists( 'wc_get_product_id_by_sku' ) ) {
		aw_public_fail( 'WooCommerce required for the credit packs.' );
	}
	$owner = wc_get_product_id_by_sku( $sku );
	if ( $owner ) {
		// the SKU must still sit on a published pack of the same size, or the button would sell the wrong thing
		if ( get_post_status( $owner ) !== 'publish' || (string) get_post_meta( $owner, '_awarewave_credit_units', true ) !== (string) $units ) {
			aw_public_fail( "Credit pack $sku: product $owner has that SKU but is not a published $units-credit pack." );
		}
		continue;
	}
	$packs = get_posts( array( 'post_type' => 'product', 'post_status' => 'publish', 'meta_key' => '_awarewave_credit_units', 'meta_value' => $units, 'numberposts' => 2, 'fields' => 'ids' ) );
	if ( count( $packs ) !== 1 || wc_get_product( $packs[0] )->get_sku() !== '' ) {
		aw_public_fail( "Credit pack $sku: need exactly one published product with $units credit units and no SKU (found " . count( $packs ) . ').' );
	}
	$aw_sku_writes[ (int) $packs[0] ] = $sku;
}
foreach ( $aw_sku_writes as $pid => $sku ) {
	$product = wc_get_product( $pid );
	$product->set_sku( $sku );
	$product->save();
	WP_CLI::log( "Product $pid SKU set to $sku" );
}

usort( $planned, function ( $a, $b ) { return substr_count( $a['path'], '/' ) <=> substr_count( $b['path'], '/' ) ?: strcmp( $a['path'], $b['path'] ); } );
if ( ! is_array( $backup ) ) {
	$backup = array( 'created' => array(), 'updated' => array() );
}
update_option( AW_PUBLIC_PAGES_BACKUP, $backup, false );
$publish = in_array( 'publish', $aw_args, true );
$ids     = array();
$applied = (array) get_option( AW_PUBLIC_PAGES_APPLIED, array() );
foreach ( $planned as $page ) {
	$path        = $page['path'];
	$parent_path = $path === '/' ? '/' : str_replace( '\\', '/', dirname( rtrim( $path, '/' ) ) );
	$parent      = $parent_path === '/' ? 0 : ( $ids[ $parent_path . '/' ] ?? 0 );
	if ( $parent_path !== '/' && ! $parent ) {
		WP_CLI::error( $path . ': parent not created. Run rollback.' );
	}
	$existing = $page['existing'];
	if ( $existing ) {
		$id = (int) $existing->ID;
		if ( ! in_array( $id, $backup['created'], true ) && ! isset( $backup['updated'][ $id ] ) ) {
			$meta = array();
			foreach ( array_keys( AW_PAGE_META ) as $mk ) {
				$meta[ $mk ] = metadata_exists( 'post', $id, $mk ) ? get_post_meta( $id, $mk, true ) : null;
			}
			$backup['updated'][ $id ] = array( 'title' => $existing->post_title, 'excerpt' => $existing->post_excerpt, 'content' => $existing->post_content, 'parent' => (int) $existing->post_parent, 'status' => $existing->post_status, 'meta' => $meta );
			update_option( AW_PUBLIC_PAGES_BACKUP, $backup, false );
		}
		wp_save_post_revision( $id );
		aw_public_save( $id, array( 'post_title' => $page['title'], 'post_excerpt' => $page['excerpt'], 'post_content' => wp_slash( $page['content'] ), 'post_parent' => $parent ) );
	} else {
		$result = wp_insert_post( array( 'post_type' => 'page', 'post_status' => 'draft', 'post_name' => $page['slug'], 'post_title' => $page['title'], 'post_excerpt' => $page['excerpt'], 'post_content' => wp_slash( $page['content'] ), 'post_parent' => $parent ), true );
		if ( is_wp_error( $result ) || ! $result ) {
			WP_CLI::error( $path . ': creation failed. Run rollback.' );
		}
		$id = (int) $result;
		update_post_meta( $id, AW_PUBLIC_PAGES_META, '1' );
		$backup['created'][] = $id;
		update_option( AW_PUBLIC_PAGES_BACKUP, $backup, false );
	}
	clean_post_cache( $id );
	if ( get_post_field( 'post_content', $id, 'raw' ) !== $page['content'] ) {
		WP_CLI::error( $path . ': stored content differs from what was built (a save filter rewrote it; run with --user=<admin>). Run rollback.' );
	}
	foreach ( AW_PAGE_META as $mk => $mv ) {
		update_post_meta( $id, $mk, $mv );
	}
	aw_public_translate( $id, $page['tr'] ?? array(), $backup, $applied );
	if ( $publish && get_post_status( $id ) !== 'publish' ) {
		aw_public_save( $id, array( 'post_status' => 'publish' ) );
	}
	$ids[ $path ] = $id;
	WP_CLI::log( $path . ' -> ' . $id . ' (' . get_post_status( $id ) . ')' );
}
if ( $aw_account ) {
	$id = $aw_account['id'];
	if ( ! in_array( $id, $backup['created'], true ) && ! isset( $backup['updated'][ $id ] ) ) {
		$old  = get_post( $id );
		$meta = array();
		foreach ( array_merge( array_keys( AW_PAGE_META ), array( AW_PUBLIC_PAGES_META ) ) as $mk ) {
			$meta[ $mk ] = metadata_exists( 'post', $id, $mk ) ? get_post_meta( $id, $mk, true ) : null;
		}
		$backup['updated'][ $id ] = array( 'title' => $old->post_title, 'excerpt' => $old->post_excerpt, 'content' => $old->post_content, 'parent' => (int) $old->post_parent, 'status' => $old->post_status, 'meta' => $meta );
		update_option( AW_PUBLIC_PAGES_BACKUP, $backup, false );
	}
	update_post_meta( $id, AW_PUBLIC_PAGES_META, '1' );
	wp_save_post_revision( $id );
	aw_public_save( $id, array( 'post_content' => wp_slash( $aw_account['content'] ) ) );
	clean_post_cache( $id );
	if ( get_post_field( 'post_content', $id, 'raw' ) !== $aw_account['content'] ) {
		WP_CLI::error( 'account: stored content differs from what was built (run with --user=<admin>). Run rollback.' );
	}
	foreach ( AW_PAGE_META as $mk => $mv ) {
		update_post_meta( $id, $mk, $mv );
	}
	aw_public_translate( $id, $aw_account['tr'] ?? array(), $backup, $applied );
	$ids['(account)'] = $id;
	WP_CLI::log( get_page_uri( $id ) . ' -> ' . $id . ' (account page)' );
}
// Credit-pack products in other languages (FALANG-PLAN.md F5): the name and short description are the shop's own, so
// a translation is written only where the Chinese still reads exactly as pages.json `pack_product` renders it with
// the product's WooCommerce prices; wording changed in the shop is left alone, with a warning. {zhe} = the Chinese
// discount (8 = 80% of the price), {off} = percent off.
if ( $aw_falang && ! empty( $data['translations'] ) && $aw_skus ) {
	$warned    = array();
	$pack_text = function ( array $tpl, int $pid, string $units ): array {
		$p       = wc_get_product( $pid );
		$regular = (string) $p->get_regular_price();
		$sale    = (string) $p->get_sale_price();
		$pct     = ( '' !== $sale && (float) $regular > 0 ) ? (int) round( 100 * (float) $sale / (float) $regular ) : 100;
		$vars    = array( '{units}' => $units, '{price}' => (string) $p->get_price(), '{regular}' => $regular, '{sale}' => $sale, '{zhe}' => (string) ( 0 === $pct % 10 ? $pct / 10 : $pct ), '{off}' => (string) ( 100 - $pct ) );
		return array( 'title' => strtr( (string) ( $tpl['title'] ?? '' ), $vars ), 'excerpt' => strtr( (string) ( $pct < 100 ? ( $tpl['excerpt_sale'] ?? '' ) : ( $tpl['excerpt'] ?? '' ) ), $vars ) );
	};
	foreach ( $aw_skus as $sku => $units ) {
		$pid  = (int) wc_get_product_id_by_sku( $sku );
		$zh   = $pack_text( (array) ( $data['pack_product'] ?? array() ), $pid, (string) $units );
		$by   = array();
		foreach ( $data['translations'] as $locale => $tr ) {
			$t = $pack_text( (array) ( $tr['pack_product'] ?? array() ), $pid, (string) $units );
			foreach ( array( 'title' => 'post_title', 'excerpt' => 'post_excerpt' ) as $field => $post_field ) {
				if ( get_post_field( $post_field, $pid, 'raw' ) === $zh[ $field ] ) {
					$by[ $locale ][ $field ] = $t[ $field ];
					continue;
				}
				if ( ! isset( $warned[ $pid ][ $field ] ) ) { // once per product and field, not once per language
					WP_CLI::warning( "Product $pid ($sku) $post_field is not \"{$zh[ $field ]}\" (changed in the shop): no translation built for it." );
					$warned[ $pid ][ $field ] = true;
				}
				// a translation this script wrote earlier carries the old prices: take it away (Falang then shows the
				// Chinese); one a person changed in Falang's screen is theirs and stays
				$key = '_' . $locale . '_' . $post_field;
				if ( metadata_exists( 'post', $pid, $key ) && ( $applied[ $pid ][ $key ] ?? null ) === md5( (string) get_post_meta( $pid, $key, true ) ) ) {
					delete_post_meta( $pid, $key );
					unset( $applied[ $pid ][ $key ] );
					update_option( AW_PUBLIC_PAGES_APPLIED, $applied, false );
					WP_CLI::warning( "Product $pid $key: the earlier translation is out of date, removed." );
				}
			}
		}
		aw_public_translate( $pid, $by, $backup, $applied );
		WP_CLI::log( "Product $pid ($sku) translated: " . implode( ', ', array_map( function ( $l ) use ( $by ) { return $l . ' ' . implode( '+', array_keys( $by[ $l ] ) ); }, array_keys( $by ) ) ) );
	}
}
// A managed page that is no longer in pages.json (e.g. the old hand-written /en/, replaced by TranslatePress) is
// retired on publish: drafted, never deleted; its previous state goes into the backup like any updated page.
// Rollback returns the site to before the FIRST managed run, so a retired page that a managed run created is trashed.
if ( $publish ) {
	foreach ( get_posts( array( 'post_type' => 'page', 'post_status' => 'publish', 'meta_key' => AW_PUBLIC_PAGES_META, 'meta_value' => '1', 'numberposts' => -1, 'fields' => 'ids' ) ) as $old_id ) {
		$old_id = (int) $old_id;
		if ( in_array( $old_id, $ids, true ) ) {
			continue;
		}
		if ( ! in_array( $old_id, $backup['created'], true ) && ! isset( $backup['updated'][ $old_id ] ) ) {
			$old = get_post( $old_id );
			$backup['updated'][ $old_id ] = array( 'title' => $old->post_title, 'excerpt' => $old->post_excerpt, 'content' => $old->post_content, 'parent' => (int) $old->post_parent, 'status' => $old->post_status, 'meta' => array() );
			update_option( AW_PUBLIC_PAGES_BACKUP, $backup, false );
		}
		aw_public_save( $old_id, array( 'post_status' => 'draft' ) );
		WP_CLI::log( get_page_uri( $old_id ) . ' -> ' . $old_id . ' (retired: draft)' );
	}
}
WP_CLI::success( count( $planned ) . ' managed pages saved' . ( $publish ? ' and published.' : '; new pages are drafts.' ) );
