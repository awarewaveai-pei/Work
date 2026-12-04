<?php
/**
 * Puts the brand pictures in ../brand-assets into the media library, each under a fixed name (post meta
 * _aw_brand_asset) that pages.json and apply-theme.php refer to. Re-runnable: an unchanged file is left alone,
 * a changed file is imported again and takes over the name (the older item stays in the library, unnamed).
 *      wp eval-file import-assets.php --user=<admin>
 */
if ( ! defined( 'ABSPATH' ) || ! class_exists( 'WP_CLI' ) ) {
	exit( 1 );
}
require_once ABSPATH . 'wp-admin/includes/file.php';
require_once ABSPATH . 'wp-admin/includes/media.php';
require_once ABSPATH . 'wp-admin/includes/image.php';

$aw_assets = array(
	'logo'     => array( 'aw-logo-horizontal.png', 'Aware Wave' ),
	'icon'     => array( 'aw-icon-512.png', 'Aware Wave' ),
	'og'       => array( 'aw-logo-stacked-black.png', 'Aware Wave' ),
	'hero'     => array( 'aw-hero.webp', 'Aware Wave 金色波浪主視覺' ),
	'bridge'   => array( 'aw-bridge.webp', 'AI 助手經授權操作網站後台' ),
	'flow'     => array( 'aw-flow.webp', '從文章、圖片、影片到發布的流程' ),
	'website'  => array( 'aw-website.webp', '在電腦與手機上呈現的品牌網站' ),
	'commerce' => array( 'aw-commerce.webp', '電商商品與行銷內容' ),
	'content'  => array( 'aw-content.webp', '文章、圖片、影片與信件等內容素材' ),
	'about'    => array( 'aw-about.webp', '金色波紋' ),
	'cta'      => array( 'aw-cta.webp', '金色波浪' ),
	'hero-loop' => array( 'aw-hero-loop.mp4', 'Aware Wave 金色波浪循環影片' ), // 5 s loop made from the hero picture by the local video engine
);
// One picture per tool page (name tool-<key>, file aw-tool-<key>.webp).
foreach ( array( 'content' => '內容行銷', 'design' => '設計編輯器', 'studio' => '商品設計工作室', 'video' => '影片製作', 'social' => '社群發文', 'outreach' => '行銷開發信', 'tarot' => '塔羅製圖', 'cognitive' => 'AI LEGO Cognitive Engineering OS', 'meeting' => '會議即時翻譯' ) as $aw_key => $aw_alt ) {
	$aw_assets[ 'tool-' . $aw_key ] = array( 'aw-tool-' . $aw_key . '.webp', $aw_alt );
}
$dir = dirname( __DIR__ ) . '/brand-assets';
foreach ( $aw_assets as $name => $spec ) {
	$path = $dir . '/' . $spec[0];
	if ( ! is_readable( $path ) ) {
		WP_CLI::error( "Missing file $path" );
	}
	$sha   = sha1_file( $path );
	$found = get_posts( array( 'post_type' => 'attachment', 'post_status' => 'inherit', 'meta_key' => '_aw_brand_asset', 'meta_value' => $name, 'numberposts' => -1, 'fields' => 'ids' ) );
	$same  = 0;
	foreach ( $found as $id ) {
		if ( get_post_meta( $id, '_aw_brand_asset_sha1', true ) === $sha ) {
			$same = (int) $id;
		}
	}
	if ( $same ) {
		WP_CLI::log( "$name = $same (unchanged)" );
		continue;
	}
	$tmp = wp_tempnam( $spec[0] );
	copy( $path, $tmp );
	$id = media_handle_sideload( array( 'name' => $spec[0], 'tmp_name' => $tmp ), 0, $spec[1] );
	if ( is_wp_error( $id ) ) {
		@unlink( $tmp );
		WP_CLI::error( "$name: " . $id->get_error_message() );
	}
	foreach ( $found as $old_id ) {
		delete_post_meta( $old_id, '_aw_brand_asset' ); // the name moves to the new file only after it is in
	}
	update_post_meta( $id, '_aw_brand_asset', $name );
	update_post_meta( $id, '_aw_brand_asset_sha1', $sha );
	update_post_meta( $id, '_wp_attachment_image_alt', $spec[1] );
	WP_CLI::log( "$name = $id (imported)" );
}
WP_CLI::success( count( $aw_assets ) . ' brand pictures in the media library.' );
