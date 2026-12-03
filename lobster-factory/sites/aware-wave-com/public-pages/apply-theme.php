<?php
/**
 * aware-wave.com site frame: Kadence palette (black + gold), fonts, header (logo, menu, account button, sticky),
 * footer, logo + site icon, the two menus (every item opens in a new tab), the contact form (Fluent Forms +
 * FluentCRM feed), the static front page, and the old test posts put back to draft.
 *      wp eval-file apply-theme.php --user=<admin>            re-runnable; same result every time
 *      wp eval-file apply-theme.php rollback --user=<admin>   puts back what the script changed
 * Order on a fresh site: import-assets.php -> apply-theme.php -> write-pages.php publish -> apply-theme.php
 * (the second run sets the front page and fills the menus once the pages exist).
 * The original value of everything touched is kept in option aw_brand_site_theme_backup.
 */
if ( ! defined( 'ABSPATH' ) || ! class_exists( 'WP_CLI' ) ) {
	exit( 1 );
}

const AW_BRAND_BACKUP      = 'aw_brand_site_theme_backup';
const AW_BRAND_FORM_OPTION = 'aw_brand_contact_form';
const AW_BRAND_MENU        = 'Aware Wave 主選單';
const AW_BRAND_FOOTER_MENU = 'Aware Wave 頁尾選單';

$aw_args = isset( $args ) && is_array( $args ) ? $args : array();
if ( get_template() !== 'kadence' ) {
	WP_CLI::error( 'Active theme is not Kadence; nothing changed.' );
}
$aw_copy = json_decode( (string) file_get_contents( __DIR__ . '/copy.json' ), true );
$aw_spec = json_decode( (string) file_get_contents( __DIR__ . '/pages.json' ), true );
if ( ! is_array( $aw_copy ) || ! is_array( $aw_spec ) ) {
	WP_CLI::error( 'copy.json / pages.json missing or invalid; nothing changed.' );
}

// Palette roles (Kadence's own): 1 accent, 2 accent hover, 3 headings, 4 body, 5 caption, 6 dim / fine lines,
// 7 borders and raised glow, 8 raised surface, 9 page background (and text on a gold button).
$aw_palette = array(
	array( 'color' => '#D8B45A', 'slug' => 'palette1', 'name' => 'Palette Color 1' ),
	array( 'color' => '#F1D896', 'slug' => 'palette2', 'name' => 'Palette Color 2' ),
	array( 'color' => '#F8F4EA', 'slug' => 'palette3', 'name' => 'Palette Color 3' ),
	array( 'color' => '#CBC6BA', 'slug' => 'palette4', 'name' => 'Palette Color 4' ),
	array( 'color' => '#9C968A', 'slug' => 'palette5', 'name' => 'Palette Color 5' ),
	array( 'color' => '#6E695F', 'slug' => 'palette6', 'name' => 'Palette Color 6' ),
	array( 'color' => '#2B2822', 'slug' => 'palette7', 'name' => 'Palette Color 7' ),
	array( 'color' => '#151412', 'slug' => 'palette8', 'name' => 'Palette Color 8' ),
	array( 'color' => '#0B0B0C', 'slug' => 'palette9', 'name' => 'Palette Color 9' ),
);
$aw_cjk  = '"PingFang TC", "Microsoft JhengHei", sans-serif';
$aw_mods = array(
	'site_background'                 => array( 'desktop' => array( 'color' => 'palette9' ) ),
	'content_background'              => array( 'desktop' => array( 'color' => 'palette9' ) ),
	'base_font'                       => array( 'family' => 'Noto Sans TC', 'google' => true, 'fallback' => $aw_cjk, 'weight' => '400', 'variant' => 'regular', 'size' => array( 'desktop' => 17 ), 'lineHeight' => array( 'desktop' => 1.75 ), 'color' => 'palette4' ),
	'heading_font'                    => array( 'family' => 'Noto Sans TC', 'google' => true, 'variant' => array( '500', '700' ), 'fallback' => $aw_cjk ),
	'load_fonts_local'                => true,
	'header_desktop_items'            => array( 'main' => array( 'main_left' => array( 'logo' ), 'main_left_center' => array(), 'main_center' => array( 'navigation' ), 'main_right_center' => array(), 'main_right' => array( 'button' ) ) ),
	'header_mobile_items'             => array( 'popup' => array( 'popup_content' => array( 'mobile-navigation', 'mobile-button' ) ), 'main' => array( 'main_left' => array( 'mobile-logo' ), 'main_center' => array(), 'main_right' => array( 'popup-toggle' ) ) ),
	'logo_layout'                     => array( 'include' => array( 'mobile' => 'logo', 'tablet' => 'logo', 'desktop' => 'logo' ) ),
	'logo_width'                      => array( 'size' => array( 'mobile' => 150, 'tablet' => 170, 'desktop' => 190 ) ),
	'header_wrap_background'          => array( 'desktop' => array( 'color' => 'palette9' ) ),
	'header_main_background'          => array( 'desktop' => array( 'color' => 'palette9' ) ),
	'header_main_height'              => array( 'size' => array( 'mobile' => 64, 'tablet' => '', 'desktop' => 80 ) ),
	'header_main_bottom_border'       => array( 'desktop' => array( 'width' => 1, 'unit' => 'px', 'style' => 'solid', 'color' => 'palette7' ) ),
	'header_sticky'                   => 'main',
	'mobile_header_sticky'            => 'main',
	'primary_navigation_color'        => array( 'color' => 'palette4', 'hover' => 'palette1', 'active' => 'palette1' ),
	'primary_navigation_typography'   => array( 'size' => array( 'desktop' => 16 ), 'weight' => '500', 'variant' => '500' ),
	'primary_navigation_spacing'      => array( 'size' => 2.2, 'unit' => 'em' ),
	'header_button_label'             => '我的帳號',
	'header_button_link'              => home_url( '/my-account/' ),
	'header_button_target'            => true,
	'header_button_style'             => 'filled',
	'header_button_size'              => 'medium',
	'mobile_button_label'      => '我的帳號',
	'mobile_button_link'       => home_url( '/my-account/' ),
	'mobile_button_target'     => true,
	'mobile_trigger_color'            => array( 'color' => 'palette3', 'hover' => 'palette1' ),
	'header_popup_background'         => array( 'desktop' => array( 'color' => 'palette8' ) ),
	'header_popup_close_color'        => array( 'color' => 'palette3', 'hover' => 'palette1' ),
	'mobile_navigation_color'         => array( 'color' => 'palette3', 'hover' => 'palette1', 'active' => 'palette1' ),
	'mobile_navigation_typography'    => array( 'size' => array( 'desktop' => 18 ) ),
	'buttons_color'                   => array( 'color' => 'palette9', 'hover' => 'palette9' ),
	'buttons_background'              => array( 'color' => 'palette1', 'hover' => 'palette2' ),
	'buttons_border_radius'           => array( 'size' => array( 'mobile' => '', 'tablet' => '', 'desktop' => 4 ) ),
	'buttons_typography'              => array( 'weight' => '700', 'variant' => '700' ),
	'footer_items'                    => array(
		'top'    => array( 'top_1' => array(), 'top_2' => array(), 'top_3' => array(), 'top_4' => array(), 'top_5' => array() ),
		'middle' => array( 'middle_1' => array(), 'middle_2' => array(), 'middle_3' => array(), 'middle_4' => array(), 'middle_5' => array() ),
		'bottom' => array( 'bottom_1' => array( 'footer-html' ), 'bottom_2' => array( 'footer-navigation' ), 'bottom_3' => array(), 'bottom_4' => array(), 'bottom_5' => array() ),
	),
	'footer_bottom_columns'           => '2',
	'footer_bottom_layout'            => array( 'mobile' => 'row', 'tablet' => '', 'desktop' => 'equal' ),
	'footer_bottom_background'        => array( 'desktop' => array( 'color' => 'palette8' ) ),
	'footer_bottom_top_border'        => array( 'desktop' => array( 'width' => 1, 'unit' => 'px', 'style' => 'solid', 'color' => 'palette7' ) ),
	'footer_bottom_top_spacing'       => array( 'size' => array( 'mobile' => '', 'tablet' => '', 'desktop' => 48 ), 'unit' => array( 'mobile' => 'px', 'tablet' => 'px', 'desktop' => 'px' ) ),
	'footer_bottom_bottom_spacing'    => array( 'size' => array( 'mobile' => '', 'tablet' => '', 'desktop' => 48 ), 'unit' => array( 'mobile' => 'px', 'tablet' => 'px', 'desktop' => 'px' ) ),
	'footer_html_content'             => '<strong>Aware Wave</strong><br>' . esc_html( (string) ( $aw_copy['site']['footer_blurb'] ?? '' ) ) . '<br>{copyright} {year} {site-title}',
	'footer_html_typography'          => array( 'color' => 'palette5', 'size' => array( 'desktop' => 14 ), 'lineHeight' => array( 'desktop' => 1.8 ) ),
	'footer_html_link_color'          => array( 'color' => 'palette4', 'hover' => 'palette1' ),
	'footer_navigation_color'         => array( 'color' => 'palette4', 'hover' => 'palette1', 'active' => 'palette1' ),
	'footer_navigation_typography'    => array( 'size' => array( 'desktop' => 14 ) ),
);
$aw_options = array(
	'blogname'        => 'Aware Wave',
	'blogdescription' => (string) ( $aw_copy['site']['tagline'] ?? '' ),
);
$aw_nav = array(
	'primary' => array( '/tools/' => 'AI 工具', '/services/' => '服務', '/pricing/' => '點數方案', '/about/' => '關於', '/contact/' => '聯絡', '/en/' => 'English' ),
	'footer'  => array( '/tools/' => 'AI 工具', '/services/' => '服務', '/pricing/' => '點數方案', '/about/' => '關於', '/contact/' => '聯絡', '/terms-of-service/' => '服務條款', '/privacy-policy/' => '隱私權政策', '/en/' => 'English' ),
);
$aw_test_posts = array( 1 => 'draft', 62 => 'draft', 69 => 'draft' ); // old test articles; the sample page (2) is drafted too
$aw_test_pages = array( 2 => 'draft' );
$aw_titles     = array( 'shop' => '商店', 'cart' => '購物車', 'checkout' => '結帳', 'my-account' => '我的帳號' ); // WooCommerce pages still carried the English install titles

function aw_brand_merge( $base, $over ) {
	if ( ! is_array( $base ) || ! is_array( $over ) ) {
		return $over;
	}
	foreach ( $over as $k => $v ) {
		$is_assoc   = is_array( $v ) && array() !== $v && array_keys( $v ) !== range( 0, count( $v ) - 1 );
		$base[ $k ] = ( $is_assoc && isset( $base[ $k ] ) && is_array( $base[ $k ] ) ) ? aw_brand_merge( $base[ $k ], $v ) : $v;
	}
	return $base;
}
function aw_brand_asset( string $name ): int {
	$found = get_posts( array( 'post_type' => 'attachment', 'post_status' => 'inherit', 'meta_key' => '_aw_brand_asset', 'meta_value' => $name, 'numberposts' => 1, 'fields' => 'ids' ) );
	return $found ? (int) $found[0] : 0;
}

// ---- rollback
if ( in_array( 'rollback', $aw_args, true ) ) {
	$bk = get_option( AW_BRAND_BACKUP );
	if ( ! is_array( $bk ) ) {
		WP_CLI::error( 'No backup found; nothing changed.' );
	}
	foreach ( $bk['mods'] as $k => $v ) {
		null === $v ? remove_theme_mod( $k ) : set_theme_mod( $k, $v );
	}
	null === $bk['palette'] ? delete_option( 'kadence_global_palette' ) : update_option( 'kadence_global_palette', $bk['palette'] );
	foreach ( $bk['options'] as $k => $v ) {
		null === $v ? delete_option( $k ) : update_option( $k, $v );
	}
	set_theme_mod( 'nav_menu_locations', $bk['menu_locations'] );
	foreach ( $bk['menus_created'] as $mid ) {
		wp_delete_nav_menu( (int) $mid );
	}
	foreach ( $bk['post_status'] as $id => $status ) {
		wp_update_post( array( 'ID' => (int) $id, 'post_status' => $status ) );
	}
	foreach ( (array) ( $bk['post_title'] ?? array() ) as $id => $title ) {
		wp_update_post( array( 'ID' => (int) $id, 'post_title' => $title ) );
	}
	if ( ! empty( $bk['form_created'] ) ) {
		global $wpdb;
		$wpdb->update( $wpdb->prefix . 'fluentform_forms', array( 'status' => 'unpublished' ), array( 'id' => (int) $bk['form_created'] ) );
	}
	delete_option( AW_BRAND_BACKUP );
	WP_CLI::success( 'Site frame rolled back (the contact form is kept, unpublished).' );
	return;
}

// ---- backup (first value seen wins; later runs only add keys)
$bk = get_option( AW_BRAND_BACKUP );
if ( ! is_array( $bk ) ) {
	$bk = array( 'mods' => array(), 'palette' => get_option( 'kadence_global_palette', null ), 'options' => array(), 'menu_locations' => get_theme_mod( 'nav_menu_locations', array() ), 'menus_created' => array(), 'post_status' => array(), 'form_created' => 0 );
}
$mods_raw = (array) get_theme_mods();
foreach ( array_merge( array_keys( $aw_mods ), array( 'custom_logo' ) ) as $k ) {
	if ( ! array_key_exists( $k, $bk['mods'] ) ) {
		$bk['mods'][ $k ] = array_key_exists( $k, $mods_raw ) ? $mods_raw[ $k ] : null;
	}
}
foreach ( array_merge( array_keys( $aw_options ), array( 'show_on_front', 'page_on_front', 'site_icon' ) ) as $k ) {
	if ( ! array_key_exists( $k, $bk['options'] ) ) {
		$bk['options'][ $k ] = get_option( $k, null );
	}
}
foreach ( $aw_test_posts + $aw_test_pages as $id => $status ) {
	$p = get_post( $id );
	if ( $p && ! isset( $bk['post_status'][ $id ] ) ) {
		$bk['post_status'][ $id ] = $p->post_status;
	}
}
update_option( AW_BRAND_BACKUP, $bk, false );

// ---- palette, theme settings, site name
$pal = json_decode( (string) get_option( 'kadence_global_palette', '' ), true );
if ( ! is_array( $pal ) ) {
	$pal = json_decode( (string) \Kadence\kadence()->get_default_palette(), true );
}
$pal['palette'] = $aw_palette;
$pal['active']  = 'palette';
update_option( 'kadence_global_palette', wp_json_encode( $pal ) );
$defaults = \Kadence\Options\Component::defaults();
foreach ( $aw_mods as $k => $v ) {
	$base = get_theme_mod( $k, $defaults[ $k ] ?? null );
	set_theme_mod( $k, is_array( $v ) ? aw_brand_merge( is_array( $base ) ? $base : array(), $v ) : $v );
}
foreach ( $aw_options as $k => $v ) {
	update_option( $k, $v );
}

// ---- logo + site icon
$logo = aw_brand_asset( 'logo' );
$icon = aw_brand_asset( 'icon' );
if ( $logo && $icon ) {
	set_theme_mod( 'custom_logo', $logo );
	update_option( 'site_icon', $icon );
} else {
	WP_CLI::warning( 'Logo / icon not in the media library yet: run import-assets.php, then this script again.' );
}

// ---- contact form (Fluent Forms): field shapes are copied from the site's own form 3 so they match this
// Fluent Forms version; labels and choices are ours. Created once; later runs leave the form alone.
global $wpdb;
$form_id = (int) get_option( AW_BRAND_FORM_OPTION, 0 );
$forms   = $wpdb->prefix . 'fluentform_forms';
$fmeta   = $wpdb->prefix . 'fluentform_form_meta';
if ( $form_id <= 0 || ! $wpdb->get_var( $wpdb->prepare( "SELECT id FROM $forms WHERE id = %d", $form_id ) ) ) {
	$src = json_decode( (string) $wpdb->get_var( "SELECT form_fields FROM $forms WHERE id = 3" ), true );
	$tpl = array();
	foreach ( (array) ( $src['fields'] ?? array() ) as $f ) {
		$key = ( $f['element'] ?? '' ) === 'input_checkbox' ? ( ( $f['attributes']['name'] ?? '' ) === 'pages_needed' ? 'input_checkbox' : '' ) : ( $f['element'] ?? '' );
		if ( $key !== '' && ! isset( $tpl[ $key ] ) ) {
			$tpl[ $key ] = $f;
		}
	}
	foreach ( array( 'input_text', 'input_email', 'input_checkbox', 'textarea' ) as $need ) {
		if ( ! isset( $tpl[ $need ] ) ) {
			WP_CLI::error( "Form 3 has no $need field to copy the shape from; contact form not created." );
		}
	}
	$field = function ( string $element, string $name, string $label, bool $required, array $choices = array() ) use ( $tpl ): array {
		$f                                  = $tpl[ $element ];
		$f['attributes']['name']            = $name;
		$f['attributes']['id']              = 'fluentform_aw_' . $name;
		$f['attributes']['placeholder']     = '';
		$f['attributes']['value']           = $element === 'input_checkbox' ? array() : '';
		$f['settings']['label']             = $label;
		$f['settings']['admin_field_label'] = $name;
		$f['settings']['help_message']      = '';
		$f['settings']['validation_rules']['required'] = array( 'value' => $required, 'message' => '請填寫' . $label );
		if ( isset( $f['settings']['conditional_logics'] ) ) {
			$f['settings']['conditional_logics'] = array( 'type' => 'any', 'status' => false, 'conditions' => array( array( 'field' => '', 'value' => '', 'operator' => '' ) ) );
		}
		if ( $choices ) {
			$f['settings']['advanced_options'] = array_map( function ( $c ) { return array( 'label' => $c, 'value' => $c, 'calc_value' => '' ); }, $choices );
		}
		$f['editor_options']['title'] = $label;
		$f['uniqElKey']               = 'el_aw_' . $name;
		return $f;
	};
	$fields = array(
		$field( 'input_text', 'name', '姓名', true ),
		$field( 'input_email', 'email', 'Email', true ),
		$field( 'input_text', 'website', '公司或網站（選填）', false ),
		$field( 'input_checkbox', 'topics', '想了解的項目', false, array_values( (array) ( $aw_spec['contact_form']['options'] ?? array() ) ) ),
		$field( 'textarea', 'message', '需求說明', true ),
	);
	foreach ( $fields as $i => $f ) {
		$fields[ $i ]['index'] = $i;
	}
	$submit                               = $src['submitButton'];
	$submit['settings']['btn_text']       = '送出';
	$submit['settings']['button_ui']      = array( 'type' => 'default', 'text' => '送出', 'img_url' => '' );
	$submit['settings']['button_style']   = '';
	$submit['settings']['background_color'] = 'var(--global-palette1)';
	$submit['settings']['color']          = 'var(--global-palette9)';
	$now = current_time( 'mysql' );
	$wpdb->insert( $forms, array( 'title' => 'Aware Wave 聯絡表單', 'status' => 'published', 'form_fields' => wp_json_encode( array( 'fields' => $fields, 'submitButton' => $submit ) ), 'has_payment' => 0, 'type' => 'form', 'created_by' => get_current_user_id(), 'created_at' => $now, 'updated_at' => $now ) );
	$form_id = (int) $wpdb->insert_id;
	if ( $form_id <= 0 ) {
		WP_CLI::error( 'Contact form insert failed: ' . $wpdb->last_error );
	}
	$settings = json_decode( (string) $wpdb->get_var( "SELECT value FROM $fmeta WHERE form_id = 3 AND meta_key = 'formSettings'" ), true );
	if ( is_array( $settings ) ) {
		$settings['confirmation']['messageToShow'] = (string) ( $aw_spec['contact_form']['after'] ?? '' );
		$wpdb->insert( $fmeta, array( 'form_id' => $form_id, 'meta_key' => 'formSettings', 'value' => wp_json_encode( $settings ) ) );
	}
	$wpdb->insert( $fmeta, array( 'form_id' => $form_id, 'meta_key' => '_primary_email_field', 'value' => 'email' ) );
	$feed = json_decode( (string) $wpdb->get_var( "SELECT value FROM $fmeta WHERE form_id = 3 AND meta_key = '_fluentform_fluentcrm_feeds'" ), true );
	if ( is_array( $feed ) && isset( $feed[0] ) && is_array( $feed[0] ) ) {
		$one               = $feed[0];
		$one['feed_name']  = 'Aware Wave 聯絡表單';
		$one['first_name'] = '{inputs.name}';
		$one['last_name']  = '';
		$one['email']      = '{inputs.email}';
		$one['tags']       = 'prospect,website-inquiry';
		$one['note']       = '項目:{inputs.topics} 網站:{inputs.website} 需求:{inputs.message}';
		$wpdb->insert( $fmeta, array( 'form_id' => $form_id, 'meta_key' => '_fluentform_fluentcrm_feeds', 'value' => wp_json_encode( array( $one ) ) ) );
	}
	update_option( AW_BRAND_FORM_OPTION, $form_id, false );
	$bk['form_created'] = $form_id;
	update_option( AW_BRAND_BACKUP, $bk, false );
	WP_CLI::log( "contact form $form_id created" );
} else {
	$wpdb->update( $forms, array( 'status' => 'published' ), array( 'id' => $form_id ) ); // a rollback leaves it unpublished
}

// ---- menus: this script's own two menus; every item opens in a new tab (WordPress' own menu-item switch)
$menu_ids = array();
foreach ( array( 'primary' => AW_BRAND_MENU, 'footer' => AW_BRAND_FOOTER_MENU ) as $slot => $name ) {
	$menu = wp_get_nav_menu_object( $name );
	if ( ! $menu ) {
		$mid = wp_create_nav_menu( $name );
		if ( is_wp_error( $mid ) ) {
			WP_CLI::error( 'Menu: ' . $mid->get_error_message() );
		}
		$bk['menus_created'][] = (int) $mid;
		update_option( AW_BRAND_BACKUP, $bk, false );
	} else {
		$mid = (int) $menu->term_id;
		if ( ! in_array( $mid, array_map( 'intval', $bk['menus_created'] ), true ) ) {
			WP_CLI::error( "A menu named \"$name\" exists that this script did not create; rename it and re-run." );
		}
	}
	$mid = (int) $mid;
	foreach ( (array) wp_get_nav_menu_items( $mid, array( 'post_status' => 'any' ) ) as $item ) {
		if ( $item instanceof WP_Post ) {
			wp_delete_post( $item->ID, true );
		}
	}
	$pos = 0;
	foreach ( $aw_nav[ $slot ] as $path => $label ) {
		$page = get_page_by_path( trim( $path, '/' ), OBJECT, 'page' );
		if ( ! $page || $page->post_status !== 'publish' ) {
			WP_CLI::warning( "Menu $slot: $path is not published yet; skipped (run again after write-pages.php publish)." );
			continue;
		}
		wp_update_nav_menu_item( $mid, 0, array( 'menu-item-title' => $label, 'menu-item-object' => 'page', 'menu-item-object-id' => $page->ID, 'menu-item-type' => 'post_type', 'menu-item-status' => 'publish', 'menu-item-position' => ++$pos, 'menu-item-target' => '_blank' ) );
	}
	$menu_ids[ $slot ] = $mid;
}
$loc            = (array) get_theme_mod( 'nav_menu_locations', array() );
$loc['primary'] = $menu_ids['primary'];
$loc['mobile']  = $menu_ids['primary'];
$loc['footer']  = $menu_ids['footer'];
set_theme_mod( 'nav_menu_locations', $loc );

// ---- WooCommerce page titles in Chinese (title only; slugs and content untouched)
foreach ( $aw_titles as $slug => $title ) {
	$p = get_page_by_path( $slug, OBJECT, 'page' );
	if ( $p && $p->post_title !== $title ) {
		if ( ! isset( $bk['post_title'][ $p->ID ] ) ) {
			$bk['post_title'][ $p->ID ] = $p->post_title;
			update_option( AW_BRAND_BACKUP, $bk, false );
		}
		wp_update_post( array( 'ID' => $p->ID, 'post_title' => $title ) );
	}
}

// ---- front page + old test content out of sight
$home = get_page_by_path( 'home', OBJECT, 'page' );
if ( $home && $home->post_status === 'publish' && get_post_meta( $home->ID, '_aw_public_pages', true ) === '1' ) {
	update_option( 'show_on_front', 'page' );
	update_option( 'page_on_front', (int) $home->ID );
	foreach ( $aw_test_posts + $aw_test_pages as $id => $status ) {
		if ( isset( $bk['post_status'][ $id ] ) && get_post_status( $id ) === 'publish' ) {
			wp_update_post( array( 'ID' => $id, 'post_status' => $status ) );
		}
	}
} else {
	WP_CLI::warning( 'Home page not published yet: front page unchanged (run again after write-pages.php publish).' );
}
WP_CLI::success( 'Site frame applied: palette, ' . count( $aw_mods ) . ' theme settings, logo ' . $logo . ', icon ' . $icon . ', form ' . $form_id . ', menus ' . implode( ',', $menu_ids ) . '.' );
