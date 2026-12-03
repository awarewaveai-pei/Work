<?php
/** Apply generated public tool pages through the installed BlockLibrary. Run with wp eval-file. */
if ( ! defined( 'ABSPATH' ) || ! class_exists( 'WP_CLI' ) ) {
	exit( 1 );
}

const AW_PUBLIC_PAGES_BACKUP = 'aw_public_pages_backup';
const AW_PUBLIC_PAGES_META = '_aw_public_pages';

function aw_public_fail( string $message ): void {
	WP_CLI::error( $message . ' Nothing written in this phase.' );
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
		aw_public_save( (int) $id, array( 'post_title' => $old['title'], 'post_content' => wp_slash( $old['content'] ), 'post_parent' => $old['parent'], 'post_status' => $old['status'] ) );
	}
	delete_option( AW_PUBLIC_PAGES_BACKUP );
	WP_CLI::success( 'Managed pages rolled back.' );
	return;
}

$file = __DIR__ . '/pages.json';
$data = is_readable( $file ) ? json_decode( file_get_contents( $file ), true ) : null;
if ( ! is_array( $data ) || ! isset( $data['pages'] ) || ! is_array( $data['pages'] ) ) {
	aw_public_fail( 'pages.json missing or invalid.' );
}
$library = new \AwareWave\WpBridge\Content\BlockLibrary();
$validator = new \AwareWave\WpBridge\Validation\KadenceValidator();
$planned = array();
$seen = array();
foreach ( $data['pages'] as $page ) {
	if ( ! is_array( $page ) || ! isset( $page['path'], $page['title'], $page['blocks'] ) || ! is_string( $page['path'] ) || ! is_string( $page['title'] ) || ! is_array( $page['blocks'] ) || ! preg_match( '~^/tools/(?:[a-z0-9-]+/|category/(?:[a-z0-9-]+/)?)?$~', $page['path'] ) || isset( $seen[ $page['path'] ] ) ) {
		aw_public_fail( 'Invalid or duplicate page spec.' );
	}
	$seen[ $page['path'] ] = true;
	$built = $library->composePage( $page['blocks'] );
	if ( ! empty( $built['unknown'] ) ) {
		aw_public_fail( $page['path'] . ': unknown brick ' . implode( ', ', $built['unknown'] ) );
	}
	$checked = $validator->validate( parse_blocks( $built['content'] ) );
	if ( ! $checked->isValid() ) {
		aw_public_fail( $page['path'] . ': ' . wp_json_encode( $checked->toArray() ) );
	}
	$slug = trim( $page['path'], '/' );
	$existing = get_page_by_path( $slug, OBJECT, 'page' );
	if ( $existing && get_post_meta( $existing->ID, AW_PUBLIC_PAGES_META, true ) !== '1' ) {
		aw_public_fail( $page['path'] . ': existing page is not managed.' );
	}
	$planned[] = array( 'path' => $page['path'], 'slug' => basename( $slug ), 'title' => $page['title'], 'content' => $built['content'], 'existing' => $existing );
}
if ( ! isset( $seen['/tools/'], $seen['/tools/category/'] ) ) {
	aw_public_fail( 'Parent pages missing.' );
}
foreach ( $planned as $page ) {
	$parent_path = dirname( rtrim( $page['path'], '/' ) );
	if ( $parent_path !== '/tools' && $parent_path !== '/' && ! isset( $seen[ $parent_path . '/' ] ) ) {
		aw_public_fail( $page['path'] . ': parent page missing.' );
	}
}
usort( $planned, function ( $a, $b ) { return substr_count( $a['path'], '/' ) <=> substr_count( $b['path'], '/' ) ?: strcmp( $a['path'], $b['path'] ); } );
if ( ! is_array( $backup ) ) {
	$backup = array( 'created' => array(), 'updated' => array() );
}
update_option( AW_PUBLIC_PAGES_BACKUP, $backup, false );
$ids = array();
foreach ( $planned as $page ) {
	$path = $page['path'];
	$parent_path = dirname( rtrim( $path, '/' ) );
	$parent = $parent_path === '/' ? 0 : ( $ids[ $parent_path . '/' ] ?? 0 );
	if ( $parent_path !== '/' && ! $parent ) {
		WP_CLI::error( $path . ': parent not created. Run rollback.' );
	}
	$existing = $page['existing'];
	if ( $existing ) {
		$id = (int) $existing->ID;
		if ( ! in_array( $id, $backup['created'], true ) && ! isset( $backup['updated'][ $id ] ) ) {
			$backup['updated'][ $id ] = array( 'title' => $existing->post_title, 'content' => $existing->post_content, 'parent' => (int) $existing->post_parent, 'status' => $existing->post_status );
			update_option( AW_PUBLIC_PAGES_BACKUP, $backup, false );
		}
		wp_save_post_revision( $id );
		aw_public_save( $id, array( 'post_title' => $page['title'], 'post_content' => wp_slash( $page['content'] ), 'post_parent' => $parent ) );
	} else {
		$result = wp_insert_post( array( 'post_type' => 'page', 'post_status' => 'draft', 'post_name' => $page['slug'], 'post_title' => $page['title'], 'post_content' => wp_slash( $page['content'] ), 'post_parent' => $parent ), true );
		if ( is_wp_error( $result ) || ! $result ) {
			WP_CLI::error( $path . ': creation failed. Run rollback.' );
		}
		$id = (int) $result;
		update_post_meta( $id, AW_PUBLIC_PAGES_META, '1' );
		$backup['created'][] = $id;
		update_option( AW_PUBLIC_PAGES_BACKUP, $backup, false );
	}
	$ids[ $path ] = $id;
}
WP_CLI::success( count( $planned ) . ' managed pages saved; new pages are drafts.' );
