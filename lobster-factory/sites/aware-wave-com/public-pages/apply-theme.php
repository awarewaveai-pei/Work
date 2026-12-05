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
if ( ! is_array( $aw_copy ) || ! is_array( $aw_spec ) || ! is_array( $aw_copy['frame'] ?? null ) ) {
	WP_CLI::error( 'copy.json / pages.json missing or invalid; nothing changed.' );
}
// Menu labels, header button, WooCommerce page titles: copy.json `frame` (build-specs.mjs translates it with the pages).
$aw_frame = $aw_copy['frame'];
// Other languages: Falang (FALANG-PLAN.md) or, until the switch, TranslatePress. Never both (each rewrites the URLs).
$aw_falang = class_exists( '\Falang\Model\Falang_Model' );
$aw_tr     = (array) ( $aw_spec['translations'] ?? array() );
if ( $aw_falang && class_exists( 'TRP_Translate_Press' ) ) {
	WP_CLI::error( 'Falang and TranslatePress are both active: deactivate one; nothing changed.' );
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
	'heading_font'                    => array( 'family' => 'Noto Serif TC', 'google' => true, 'variant' => array( '600', '700' ), 'fallback' => '"Songti TC", "PMingLiU", serif' ),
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
	'header_button_label'             => (string) $aw_frame['button'],
	'header_button_link'              => home_url( '/trial/' ),
	'header_button_target'            => true,
	'header_button_style'             => 'filled',
	'header_button_size'              => 'medium',
	'mobile_button_label'      => (string) $aw_frame['button'],
	'mobile_button_link'       => home_url( '/trial/' ),
	'mobile_button_target'     => true,
	'mobile_trigger_color'            => array( 'color' => 'palette3', 'hover' => 'palette1' ),
	'header_popup_background'         => array( 'desktop' => array( 'color' => 'palette8' ) ),
	'header_popup_close_color'        => array( 'color' => 'palette3', 'hover' => 'palette1' ),
	'mobile_navigation_color'         => array( 'color' => 'palette3', 'hover' => 'palette1', 'active' => 'palette1' ),
	'mobile_navigation_typography'    => array( 'size' => array( 'desktop' => 18 ) ),
	'buttons_color'                   => array( 'color' => 'palette9', 'hover' => 'palette9' ),
	'buttons_background'              => array( 'color' => 'palette1', 'hover' => 'palette2' ),
	'buttons_border_radius'           => array( 'size' => array( 'mobile' => '', 'tablet' => '', 'desktop' => 999 ) ),
	'buttons_typography'              => array( 'weight' => '600', 'variant' => '600' ),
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
	'footer_html_content'             => aw_brand_footer_html( (string) ( $aw_copy['site']['footer_blurb'] ?? '' ) ),
	'footer_html_typography'          => array( 'color' => 'palette5', 'size' => array( 'desktop' => 14 ), 'lineHeight' => array( 'desktop' => 1.8 ) ),
	'footer_html_link_color'          => array( 'color' => 'palette4', 'hover' => 'palette1' ),
	'footer_navigation_color'         => array( 'color' => 'palette4', 'hover' => 'palette1', 'active' => 'palette1' ),
	'footer_navigation_typography'    => array( 'size' => array( 'desktop' => 14 ) ),
	// 我的帳號: the account menu as a row of tabs above the content (Kadence's own setting), no avatar
	'woo_account_navigation_layout'   => 'above',
	'woo_account_navigation_avatar'   => false,
);
$aw_options = array(
	'blogname'        => 'Aware Wave',
	'blogdescription' => (string) ( $aw_copy['site']['tagline'] ?? '' ),
);
$aw_nav = array(
	'primary' => (array) $aw_frame['nav']['primary'] + array( '@language' => '' ),
	'footer'  => (array) $aw_frame['nav']['footer'] + array( '@language' => '' ),
);
$aw_test_posts = array( 1 => 'draft', 62 => 'draft', 69 => 'draft' ); // old test articles; the sample page (2) is drafted too
$aw_test_pages = array( 2 => 'draft' );
$aw_titles     = (array) $aw_frame['woo_titles']; // WooCommerce pages still carried the English install titles

function aw_brand_footer_html( string $blurb ): string {
	return '<strong>Aware Wave</strong><br>' . esc_html( $blurb ) . '<br>{copyright} {year} {site-title}';
}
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
	if ( array_key_exists( 'custom_css', $bk ) ) {
		wp_update_custom_css_post( (string) $bk['custom_css'] );
	}
	foreach ( $bk['menus_created'] as $mid ) {
		wp_delete_nav_menu( (int) $mid );
	}
	foreach ( $bk['post_status'] as $id => $status ) {
		wp_update_post( array( 'ID' => (int) $id, 'post_status' => $status ) );
	}
	foreach ( (array) ( $bk['post_title'] ?? array() ) as $id => $title ) {
		wp_update_post( array( 'ID' => (int) $id, 'post_title' => $title ) );
	}
	foreach ( (array) ( $bk['post_meta'] ?? array() ) as $id => $metas ) { // Falang translations this script wrote on pages it does not own
		foreach ( (array) $metas as $key => $v ) {
			null === $v ? delete_post_meta( (int) $id, $key ) : update_post_meta( (int) $id, $key, wp_slash( $v ) );
		}
	}
	foreach ( array( 'form_created', 'trial_form_created' ) as $made ) {
		if ( ! empty( $bk[ $made ] ) ) {
			global $wpdb;
			$wpdb->update( $wpdb->prefix . 'fluentform_forms', array( 'status' => 'unpublished' ), array( 'id' => (int) $bk[ $made ] ) );
		}
	}
	foreach ( (array) ( $bk['funnels_created'] ?? array() ) as $fid ) {
		global $wpdb;
		$wpdb->update( $wpdb->prefix . 'fc_funnels', array( 'status' => 'draft' ), array( 'id' => (int) $fid ) );
	}
	if ( ! empty( $bk['falang_languages_created'] ) && class_exists( '\Falang\Model\Falang_Model' ) ) {
		$fm = new \Falang\Model\Falang_Model();
		$_GET['_wpnonce'] = wp_create_nonce( 'falang_action' ); // Falang's own delete-language handler checks it
		foreach ( (array) $bk['falang_languages_created'] as $locale ) {
			$lang = $fm->get_language_by_locale( $locale );
			if ( $lang ) {
				$fm->delete_language( $lang->term_id );
			}
		}
		unset( $_GET['_wpnonce'] );
	}
	if ( ! empty( $bk['falang_strings'] ) && class_exists( '\Falang\Model\Falang_Model' ) ) {
		$fm = new \Falang\Model\Falang_Model();
		foreach ( (array) $bk['falang_strings'] as $locale => $strings ) {
			$lang = in_array( $locale, (array) ( $bk['falang_languages_created'] ?? array() ), true ) ? null : $fm->get_language_by_locale( $locale );
			if ( $lang && ! empty( $lang->mo_id ) ) {
				null === $strings || '' === $strings ? delete_post_meta( $lang->mo_id, '_falang_strings_translations' ) : update_post_meta( $lang->mo_id, '_falang_strings_translations', wp_slash( $strings ) );
			}
		}
	}
	delete_option( AW_BRAND_BACKUP );
	WP_CLI::success( 'Site frame rolled back (the contact and trial forms are kept, unpublished; the email automations are kept as drafts).' );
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
if ( ! array_key_exists( 'custom_css', $bk ) ) {
	$bk['custom_css'] = (string) wp_get_custom_css();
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
// Customizer > Additional CSS (the one place for site CSS). WooCommerce's [add_to_cart] prints the price and the
// button with no space between them and has no setting for it; this block is replaced on every run.
$aw_css = "/* aw-brand:start */
.add_to_cart_inline{display:flex;align-items:center;justify-content:flex-end;gap:20px;margin:0;font-size:20px;color:var(--global-palette3)}
.add_to_cart_inline .amount,.add_to_cart_inline .button{white-space:nowrap}
.add_to_cart_inline del{opacity:.55;font-size:.8em}
@media (max-width:767px){.add_to_cart_inline{justify-content:space-between;flex-wrap:wrap;gap:10px 14px;font-size:18px}}
@media (max-width:767px){.woocommerce-account .account-navigation-wrap ul{display:flex;flex-wrap:nowrap;overflow-x:auto;gap:4px;margin:0 0 24px;padding:0;border:0}.woocommerce-account .account-navigation-wrap li{flex:none;margin:0}.woocommerce-account .account-navigation-wrap li a{white-space:nowrap;padding:8px 14px}}
/* aw-brand:end */";
wp_update_custom_css_post( trim( preg_replace( '~/\* aw-brand:start \*/.*?/\* aw-brand:end \*/~s', '', (string) wp_get_custom_css() ) . "
" . $aw_css ) );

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
	update_option( AW_BRAND_FORM_OPTION, $form_id, false );
	$bk['form_created'] = $form_id;
	update_option( AW_BRAND_BACKUP, $bk, false );
	WP_CLI::log( "contact form $form_id created" );
} else {
	$wpdb->update( $forms, array( 'status' => 'published' ), array( 'id' => $form_id ) ); // a rollback leaves it unpublished
}

// ---- trial application form (Fluent Forms): same recipe as the contact form above. The FluentCRM feed is added
// below for both forms; nothing here sends mail. Created once; later runs leave the form alone (edit it in Fluent Forms).
$trial_id   = (int) get_option( 'aw_brand_trial_form', 0 );
$trial_spec = (array) ( $aw_spec['trial_form'] ?? array() );
if ( $trial_spec && ( $trial_id <= 0 || ! $wpdb->get_var( $wpdb->prepare( "SELECT id FROM $forms WHERE id = %d", $trial_id ) ) ) ) {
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
			WP_CLI::error( "Form 3 has no $need field to copy the shape from; trial form not created." );
		}
	}
	$L     = (array) ( $trial_spec['fields'] ?? array() );
	$field = function ( string $element, string $name, string $label, bool $required, array $choices = array() ) use ( $tpl ): array {
		$f                                  = $tpl[ $element ];
		$f['attributes']['name']            = $name;
		$f['attributes']['id']              = 'fluentform_aw_trial_' . $name;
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
		$f['uniqElKey']               = 'el_aw_trial_' . $name;
		return $f;
	};
	$fields = array(
		$field( 'input_text', 'name', (string) ( $L['name'] ?? '姓名' ), true ),
		$field( 'input_email', 'email', (string) ( $L['email'] ?? 'Email' ), true ),
		$field( 'input_text', 'brand', (string) ( $L['brand'] ?? '品牌或公司' ), false ),
		$field( 'input_checkbox', 'tools', (string) ( $L['tools'] ?? '想試用的工具' ), true, array_values( (array) ( $trial_spec['options'] ?? array() ) ) ),
		$field( 'textarea', 'goal', (string) ( $L['goal'] ?? '想解決的事' ), false ),
		$field( 'input_checkbox', 'consent', (string) ( $L['consent'] ?? '訂閱' ), true, array( (string) ( $trial_spec['consent_option'] ?? '訂閱電子報' ) ) ),
	);
	foreach ( $fields as $i => $f ) {
		$fields[ $i ]['index'] = $i;
	}
	$submit                                 = $src['submitButton'];
	$submit['settings']['btn_text']         = (string) ( $trial_spec['submit'] ?? '送出' );
	$submit['settings']['button_ui']        = array( 'type' => 'default', 'text' => $submit['settings']['btn_text'], 'img_url' => '' );
	$submit['settings']['button_style']     = '';
	$submit['settings']['background_color'] = 'var(--global-palette1)';
	$submit['settings']['color']            = 'var(--global-palette9)';
	$now = current_time( 'mysql' );
	$wpdb->insert( $forms, array( 'title' => 'Aware Wave 免費試用申請', 'status' => 'published', 'form_fields' => wp_json_encode( array( 'fields' => $fields, 'submitButton' => $submit ) ), 'has_payment' => 0, 'type' => 'form', 'created_by' => get_current_user_id(), 'created_at' => $now, 'updated_at' => $now ) );
	$trial_id = (int) $wpdb->insert_id;
	if ( $trial_id <= 0 ) {
		WP_CLI::error( 'Trial form insert failed: ' . $wpdb->last_error );
	}
	$settings = json_decode( (string) $wpdb->get_var( "SELECT value FROM $fmeta WHERE form_id = 3 AND meta_key = 'formSettings'" ), true );
	if ( ! is_array( $settings ) ) { // Fluent Forms shows nothing for a form that has no settings row
		$wpdb->delete( $forms, array( 'id' => $trial_id ) );
		WP_CLI::error( 'Form 3 has no formSettings to copy; trial form not created.' );
	}
	if ( is_array( $settings ) ) {
		if ( ! empty( $trial_spec['redirect'] ) ) { // after submit the applicant lands on the 新手開始 page
			$settings['confirmation']['redirectTo'] = 'customUrl';
			$settings['confirmation']['customUrl']  = home_url( (string) $trial_spec['redirect'] );
		}
		$settings['confirmation']['messageToShow'] = '<p>' . esc_html( (string) ( $trial_spec['after'] ?? '' ) ) . '</p><p><a class="button" href="' . esc_url( home_url( (string) ( $trial_spec['after_link'] ?? '/my-account/' ) ) ) . '">' . esc_html( (string) ( $trial_spec['after_cta'] ?? '建立帳號' ) ) . '</a></p>';
		$wpdb->insert( $fmeta, array( 'form_id' => $trial_id, 'meta_key' => 'formSettings', 'value' => wp_json_encode( $settings ) ) );
	}
	$wpdb->insert( $fmeta, array( 'form_id' => $trial_id, 'meta_key' => '_primary_email_field', 'value' => 'email' ) );
	update_option( 'aw_brand_trial_form', $trial_id, false );
	$bk['trial_form_created'] = $trial_id;
	update_option( AW_BRAND_BACKUP, $bk, false );
	WP_CLI::log( "trial form $trial_id created" );
} elseif ( $trial_id > 0 ) {
	$wpdb->update( $forms, array( 'status' => 'published' ), array( 'id' => $trial_id ) );
}

// ---- FluentCRM feed of both forms: FluentCRM's own Fluent Forms integration reads one `fluentcrm_feeds` meta row
// per feed (FluentCRM app/Services/ExternalIntegrations/FluentForm/Bootstrap.php). The older `_fluentform_fluentcrm_feeds`
// row this script used to write is read by nothing, so no contact was ever made; it is removed here. A form that
// already has a `fluentcrm_feeds` row is left alone (edit it in Fluent Forms > 整合).
if ( function_exists( 'FluentCrmApi' ) ) {
	$crm_ids = function ( string $api, array $items ): array {
		$ids = array();
		foreach ( (array) FluentCrmApi( $api )->importBulk( $items ) as $row ) {
			$ids[] = (string) $row->id;
		}
		return $ids;
	};
	$list = $crm_ids( 'lists', array( array( 'title' => '潛在客戶', 'slug' => 'aw-prospects' ) ) );
	foreach ( array(
		array( $form_id, 'Aware Wave 聯絡表單', array( array( 'title' => '潛在客戶', 'slug' => 'prospect' ), array( 'title' => '網站詢問', 'slug' => 'website-inquiry' ) ) ),
		array( $trial_id, 'Aware Wave 免費試用申請', array( array( 'title' => '潛在客戶', 'slug' => 'prospect' ), array( 'title' => '試用申請', 'slug' => 'trial-applicant' ) ) ),
	) as $one ) {
		list( $fid, $feed_name, $tags ) = $one;
		if ( $fid <= 0 ) {
			continue;
		}
		$wpdb->delete( $fmeta, array( 'form_id' => $fid, 'meta_key' => '_fluentform_fluentcrm_feeds' ) );
		if ( $wpdb->get_var( $wpdb->prepare( "SELECT id FROM $fmeta WHERE form_id = %d AND meta_key = 'fluentcrm_feeds'", $fid ) ) ) {
			continue;
		}
		$wpdb->insert( $fmeta, array( 'form_id' => $fid, 'meta_key' => 'fluentcrm_feeds', 'value' => wp_json_encode( array(
			'name' => $feed_name, 'first_name' => '', 'last_name' => '', 'full_name' => '{inputs.name}', 'email' => 'email',
			'other_fields' => array( array( 'item_value' => '', 'label' => '' ) ), 'company_fields' => array( array( 'item_value' => '', 'label' => '' ) ),
			'list_id' => (string) ( $list[0] ?? '' ), 'tag_ids' => $crm_ids( 'tags', $tags ), 'tag_ids_selection_type' => 'simple', 'tag_routers' => array(),
			'skip_if_exists' => false, 'double_opt_in' => false, 'force_subscribe' => false, 'skip_primary_data' => false,
			'conditionals' => array( 'conditions' => array(), 'status' => false, 'type' => 'all' ), 'run_events_only' => array(), 'remove_tags' => array(), 'enabled' => true,
		) ) ) );
		WP_CLI::log( "FluentCRM feed added to form $fid" );
	}
	// ---- two FluentCRM automations, built through FluentCRM's own import endpoint, which always saves a DRAFT.
	// Nothing is sent until someone publishes them in FluentCRM > 自動化. Each is created once; later runs leave it
	// alone (edit the emails there). Run with --user=<admin>: the import runs as that user.
	//  1. 試用申請後信件: starts on a trial-form submission; the last email (the reminder) goes only to contacts without
	//     the tag 已驗證會員, which the store plugin adds when a member verifies the email (CrmMemberTag).
	//  2. 點數快用完: starts each time the tag AW·點數快用完 is added; next-admin's hourly member sync adds it when a
	//     wallet drops below 20 and removes it after a top-up, so the next low balance mails again (member-tags.ts
	//     lowCredits). The title must stay byte-identical to that one: the bridge matches tags by title.
	// The yes/no check needs FluentCRM Pro (fluentcampaign-pro), and so does the tag trigger.
	$verified_tag = $crm_ids( 'tags', array( array( 'title' => '已驗證會員', 'slug' => 'aw-verified-member' ) ) );
	$low_tag      = $crm_ids( 'tags', array( array( 'title' => 'AW·點數快用完', 'slug' => 'aw-low-points' ) ) );
	$mock         = json_decode( wp_json_encode( \FluentCrm\App\Models\FunnelCampaign::getMock() ), true ); // its `settings` is an object; the import reads arrays
	$email_step   = function ( int $id, array $e, array $extra = array() ) use ( $mock ): array {
		return $extra + array( 'id' => $id, 'type' => 'action', 'action_name' => 'send_custom_email', 'title' => (string) $e['subject'], 'description' => '', 'settings' => array(
			'send_email_to_type' => 'contact', 'send_email_custom' => '', 'is_scheduled' => 'no', 'scheduled_at' => '', 'skip_if_overdue' => 'no',
			'mailer_settings'    => array( 'from_name' => '', 'from_email' => '', 'reply_to_name' => '', 'reply_to_email' => '', 'is_custom' => 'no' ),
			'campaign'           => array_merge( $mock, array( 'title' => (string) $e['subject'], 'email_subject' => (string) $e['subject'], 'email_pre_header' => (string) ( $e['preheader'] ?? '' ), 'email_body' => (string) $e['body_html'] ) ),
		) );
	};
	$wait_step = function ( int $id, int $days ): array {
		return array( 'id' => $id, 'type' => 'action', 'action_name' => 'fluentcrm_wait_times', 'title' => "等 $days 天", 'description' => '', 'settings' => array( 'wait_type' => 'unit_wait', 'wait_time_amount' => (string) $days, 'wait_time_unit' => 'days', 'is_timestamp_wait' => '', 'wait_date_time' => '', 'to_day' => array(), 'to_day_time' => '' ) );
	};
	$import_funnel = function ( string $option, array $funnel, array $steps ) use ( $wpdb, &$bk ): void {
		$have = (int) get_option( $option, 0 );
		if ( $have > 0 && $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}fc_funnels WHERE id = %d", $have ) ) ) {
			return;
		}
		if ( ! current_user_can( 'manage_options' ) ) {
			WP_CLI::error( 'Run with --user=<admin>: the email automations are imported as that user.' );
		}
		$req = new WP_REST_Request( 'POST', '/fluent-crm/v2/funnels/import' );
		$req->set_param( 'funnel', $funnel );
		$req->set_param( 'sequences', $steps );
		$res  = rest_do_request( $req );
		$data = $res->get_data();
		$fid  = (int) ( is_array( $data ) ? ( is_object( $data['funnel'] ?? null ) ? $data['funnel']->id : ( $data['funnel']['id'] ?? 0 ) ) : 0 );
		if ( $res->is_error() || $fid <= 0 ) {
			WP_CLI::error( "Automation \"{$funnel['title']}\" import failed: " . wp_json_encode( $data ) );
		}
		update_option( $option, $fid, false );
		$bk['funnels_created'][] = $fid;
		update_option( AW_BRAND_BACKUP, $bk, false );
		WP_CLI::log( "automation $fid \"{$funnel['title']}\" created as a draft" );
	};
	if ( ! class_exists( '\FluentCampaign\App\Services\Funnel\Conditions\FunnelCondition' ) ) {
		WP_CLI::warning( 'FluentCRM Pro is not active: the two email automations are not created.' );
	} else {
		$emails = (array) ( $trial_spec['emails'] ?? array() );
		if ( $emails && $trial_id > 0 ) {
			$steps = array();
			$id    = 0;
			$last  = count( $emails ) - 1;
			foreach ( $emails as $i => $e ) {
				if ( (int) $e['wait_days'] > 0 ) {
					$steps[] = $wait_step( ++$id, (int) $e['wait_days'] );
				}
				if ( $i === $last && $i > 0 ) { // the reminder: only for contacts not yet verified
					$check   = ++$id;
					$steps[] = array( 'id' => $check, 'type' => 'conditional', 'action_name' => 'funnel_condition', 'title' => '還沒驗證會員？', 'description' => '', 'settings' => array( 'conditions' => array( array( array( 'source' => array( 'segment', 'tags' ), 'operator' => 'not_in', 'value' => array_map( 'intval', $verified_tag ) ) ) ) ) );
					$steps[] = $email_step( ++$id, $e, array( 'parent_id' => $check, 'condition_type' => 'yes' ) );
				} else {
					$steps[] = $email_step( ++$id, $e );
				}
			}
			$import_funnel( 'aw_brand_trial_funnel', array(
				'title'        => 'Aware Wave 試用申請後信件',
				'trigger_name' => 'fluentform_submission_inserted',
				'settings'     => array( 'form_id' => (string) $trial_id, 'primary_fields' => array( 'first_name' => '{inputs.name}', 'last_name' => '', 'email' => '{inputs.email}' ), 'other_fields' => array( array( 'field_key' => '', 'field_value' => '' ) ), 'subscription_status' => 'subscribed' ),
				'conditions'   => array( 'update_type' => 'update', 'run_only_one' => 'yes' ),
			), $steps );
		}
		$low = (array) ( $trial_spec['low_points_email'] ?? array() );
		if ( $low ) {
			$import_funnel( 'aw_brand_low_points_funnel', array(
				'title'        => 'Aware Wave 點數快用完',
				'trigger_name' => 'fluentcrm_contact_added_to_tags',
				'settings'     => array( 'tags' => array_map( 'intval', $low_tag ), 'select_type' => 'any' ),
				'conditions'   => array( 'run_multiple' => 'yes' ),
			), array( $email_step( 1, $low ) ) );
		}
	}
} else {
	WP_CLI::warning( 'FluentCRM is not active: the forms save entries but add no contact.' );
}

// ---- English through TranslatePress (operator 2026-12-04: why not a translation plugin -- 「你處理就好」). Chinese is
// the default; every page gets an English copy under /en/ whose strings come from en.json (translate-en.php). This
// sets only the languages, the URL slugs and the switcher: no floating dropdown, the menus carry one plain link to
// the other language ('@language' in $aw_nav).
$aw_lang_item = 0;
// ---- other languages through Falang (FALANG-PLAN.md F3): Chinese is the default; one language per pages.json
// `translations` key. Pages are written by write-pages.php; this sets the languages, what Falang may translate, the
// WordPress language packs (WooCommerce, Fluent Forms, Kadence speak the visitor's language through them) and the
// string translations of the header button, the footer line and the tagline. Menus and WooCommerce titles: below.
$aw_languages = array( 'zh_TW' => array( '繁體中文', 'zh', 'tw' ), 'en_US' => array( 'English', 'en', 'us' ), 'ja' => array( '日本語', 'ja', 'jp' ) );
if ( $aw_falang ) {
	// WPLANG is not backed up: activating Falang already set it to English before this runs, and the site's language
	// is Chinese in every state; update_default_lang() below sets it back to zh_TW.
	if ( ! array_key_exists( 'falang', $bk['options'] ) ) {
		$bk['options']['falang'] = get_option( 'falang', null );
		update_option( AW_BRAND_BACKUP, $bk, false );
	}
	$fm = new \Falang\Model\Falang_Model();
	foreach ( array_merge( array( 'zh_TW' ), array_keys( $aw_tr ) ) as $order => $locale ) {
		if ( ! isset( $aw_languages[ $locale ] ) ) {
			WP_CLI::error( "No Falang name and code for $locale: add it to \$aw_languages." );
		}
		if ( $fm->get_language_by_locale( $locale ) ) {
			continue;
		}
		list( $name, $slug, $flag ) = $aw_languages[ $locale ];
		// Falang's own add-language form handler (it checks this nonce and reads $_POST['locale'] for the language pack)
		$_POST = array( 'name' => $name, 'slug' => $slug, 'locale' => $locale, 'flag' => $flag, 'order' => $order, 'rtl' => 0, '_wpnonce' => wp_create_nonce( 'falang_action' ) );
		$added = $fm->add_language( $_POST );
		$_POST = array();
		if ( ! $added ) {
			WP_CLI::error( "Falang could not add $locale: " . wp_json_encode( get_settings_errors() ) );
		}
		$bk['falang_languages_created'][] = $locale;
		update_option( AW_BRAND_BACKUP, $bk, false );
		$fm = new \Falang\Model\Falang_Model();
	}
	$fm->update_default_lang( 'zh_TW' );
	$fo = (array) get_option( 'falang', array() );
	foreach ( array( 'post', 'page', 'nav_menu_item', 'product', 'product_variation' ) as $type ) {
		$fo['post_type'][ $type ] = array_merge( is_array( $fo['post_type'][ $type ] ?? null ) ? $fo['post_type'][ $type ] : array(), array( 'translatable' => true ) ); // `1` is ignored, tested
	}
	$fo['taxonomy']['product_cat'] = array_merge( is_array( $fo['taxonomy']['product_cat'] ?? null ) ? $fo['taxonomy']['product_cat'] : array(), array( 'translatable' => true ) );
	update_option( 'falang', $fo );
	foreach ( array_keys( $aw_tr ) as $locale ) {
		// `wp language plugin install` takes ONE plugin, then languages. English is WordPress's own; it has no pack.
		$cmds = 'en_US' === $locale ? array() : array( "language core install $locale", "language plugin install woocommerce $locale", "language plugin install fluentform $locale", "language plugin install fluent-crm $locale", "language theme install kadence $locale" );
		foreach ( $cmds as $cmd ) {
			$r = WP_CLI::runcommand( $cmd, array( 'return' => 'all', 'exit_error' => false, 'launch' => false ) );
			if ( $r->return_code ) {
				WP_CLI::warning( "$cmd: " . trim( $r->stderr ) );
			}
		}
		$f = (array) ( $aw_tr[ $locale ]['frame'] ?? array() );
		$pairs = array(
			(string) $aw_frame['button']                          => $f['button'] ?? null,
			$aw_mods['footer_html_content']                       => isset( $f['footer_blurb'] ) ? aw_brand_footer_html( (string) $f['footer_blurb'] ) : null,
			(string) $aw_options['blogdescription']               => $f['tagline'] ?? null,
		);
		$lang = $fm->get_language_by_locale( $locale );
		// rollback puts back this language's string translations as they were before the first run (a language this
		// script added is deleted instead, strings included)
		if ( ! array_key_exists( $locale, (array) ( $bk['falang_strings'] ?? array() ) ) ) {
			$bk['falang_strings'][ $locale ] = empty( $lang->mo_id ) ? null : get_post_meta( $lang->mo_id, '_falang_strings_translations', true );
			update_option( AW_BRAND_BACKUP, $bk, false );
		}
		$mo   = new \Falang\Core\Falang_Mo();
		$mo->import_from_db( $lang );
		foreach ( $pairs as $original => $translation ) {
			if ( ! is_string( $translation ) || '' === trim( $translation ) ) {
				WP_CLI::error( "pages.json translations.$locale.frame is incomplete: rebuild it with build-specs.mjs." );
			}
			$mo->add_entry( $mo->make_entry( $original, $translation ) );
		}
		$mo->export_to_db( $lang );
	}
	flush_rewrite_rules( false );
} elseif ( class_exists( 'TRP_Translate_Press' ) ) {
	if ( ! array_key_exists( 'trp_settings', $bk['options'] ) ) {
		$bk['options']['trp_settings'] = get_option( 'trp_settings', null );
		update_option( AW_BRAND_BACKUP, $bk, false );
	}
	$trp_settings = (array) get_option( 'trp_settings', array() );
	$trp_settings = array_merge( $trp_settings, array(
		'default-language'                      => 'zh_TW',
		'translation-languages'                 => array( 'zh_TW', 'en_US' ),
		'publish-languages'                     => array( 'zh_TW', 'en_US' ),
		'url-slugs'                             => array( 'zh_TW' => 'zh', 'en_US' => 'en' ),
		'add-subdirectory-to-default-language'  => 'no',
		'native_or_english_name'                => 'native_name',
		'trp-ls-floater'                        => 'no',
	) );
	update_option( 'trp_settings', $trp_settings );
	// The switcher (v2) keeps its own settings: its floating dropdown off, the menu link as text only (no flag)
	if ( ! array_key_exists( 'trp_language_switcher_settings', $bk['options'] ) ) {
		$bk['options']['trp_language_switcher_settings'] = get_option( 'trp_language_switcher_settings', null );
		update_option( AW_BRAND_BACKUP, $bk, false );
	}
	$trp_ls = (array) get_option( 'trp_language_switcher_settings', array() );
	$trp_ls['floater']['enabled'] = false;
	foreach ( array( 'desktop', 'mobile' ) as $view ) {
		$trp_ls['menu']['layoutCustomizer'][ $view ]['flagIconPosition'] = 'hide';
		$trp_ls['menu']['layoutCustomizer'][ $view ]['languageNames']    = 'full';
	}
	update_option( 'trp_language_switcher_settings', $trp_ls );
	$trp = TRP_Translate_Press::get_trp_instance();
	$trp->get_component( 'query' )->check_table( 'zh_TW', 'en_US' );
	$trp->get_component( 'settings' )->create_menu_entries( array( 'zh_TW', 'en_US' ) ); // its own menu items; two languages add 'opposite_language'
	foreach ( get_posts( array( 'post_type' => 'language_switcher', 'post_status' => 'publish', 'numberposts' => -1 ) ) as $ls ) {
		if ( $ls->post_content === 'opposite_language' ) {
			$aw_lang_item = (int) $ls->ID;
		}
	}
} else {
	WP_CLI::warning( 'Neither Falang nor TranslatePress is active: no other languages, and the menus get no language link.' );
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
		if ( '@language' === $path ) {
			if ( $aw_falang ) { // Falang's switcher item: the other languages as plain links (names, no flags, no dropdown)
				$iid = wp_update_nav_menu_item( $mid, 0, array( 'menu-item-title' => 'Languages', 'menu-item-url' => '#falang_switcher', 'menu-item-type' => 'custom', 'menu-item-status' => 'publish', 'menu-item-position' => ++$pos ) );
				if ( is_wp_error( $iid ) ) {
					WP_CLI::error( 'Menu language switcher: ' . $iid->get_error_message() );
				}
				update_post_meta( $iid, '_falang_menu_item', array( 'hide_current' => 1, 'display_flags' => 0, 'display_name' => 1, 'dropdown' => 0 ) );
			} elseif ( $aw_lang_item ) { // TranslatePress' "opposite language" item: it writes the other language's name itself
				wp_update_nav_menu_item( $mid, 0, array( 'menu-item-title' => get_the_title( $aw_lang_item ), 'menu-item-object' => 'language_switcher', 'menu-item-object-id' => $aw_lang_item, 'menu-item-type' => 'post_type', 'menu-item-status' => 'publish', 'menu-item-position' => ++$pos ) );
			}
			continue;
		}
		$page = get_page_by_path( trim( $path, '/' ), OBJECT, 'page' );
		if ( ! $page || $page->post_status !== 'publish' ) {
			WP_CLI::warning( "Menu $slot: $path is not published yet; skipped (run again after write-pages.php publish)." );
			continue;
		}
		$iid = wp_update_nav_menu_item( $mid, 0, array( 'menu-item-title' => $label, 'menu-item-object' => 'page', 'menu-item-object-id' => $page->ID, 'menu-item-type' => 'post_type', 'menu-item-status' => 'publish', 'menu-item-position' => ++$pos, 'menu-item-target' => '_blank' ) );
		if ( $aw_falang && ! is_wp_error( $iid ) ) {
			foreach ( $aw_tr as $locale => $t ) {
				$label_tr = $t['frame']['nav'][ $slot ][ $path ] ?? null;
				if ( ! is_string( $label_tr ) || '' === $label_tr ) {
					WP_CLI::error( "pages.json translations.$locale.frame.nav.$slot lacks $path: rebuild it with build-specs.mjs." );
				}
				update_post_meta( $iid, '_' . $locale . '_post_title', $label_tr );
				update_post_meta( $iid, '_' . $locale . '_published', '1' );
			}
		}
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
	if ( $p && $aw_falang ) { // the title only; an empty translated content falls back to the page's own (Falang Core/Post.php)
		foreach ( $aw_tr as $locale => $t ) {
			$title_tr = $t['frame']['woo_titles'][ $slug ] ?? null;
			if ( ! is_string( $title_tr ) || '' === $title_tr ) {
				WP_CLI::error( "pages.json translations.$locale.frame.woo_titles lacks $slug: rebuild it with build-specs.mjs." );
			}
			foreach ( array( '_post_title' => $title_tr, '_published' => '1' ) as $field => $value ) {
				$key = '_' . $locale . $field;
				if ( ! isset( $bk['post_meta'][ $p->ID ] ) || ! array_key_exists( $key, $bk['post_meta'][ $p->ID ] ) ) {
					$bk['post_meta'][ $p->ID ][ $key ] = metadata_exists( 'post', $p->ID, $key ) ? get_post_meta( $p->ID, $key, true ) : null;
					update_option( AW_BRAND_BACKUP, $bk, false );
				}
				update_post_meta( $p->ID, $key, $value );
			}
		}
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
