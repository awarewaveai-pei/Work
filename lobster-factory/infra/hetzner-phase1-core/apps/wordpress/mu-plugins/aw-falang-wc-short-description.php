<?php
/**
 * Plugin Name: AwareWave Falang product short description
 * Description: WooCommerce product short descriptions in the visitor's Falang language everywhere, the cart included.
 *
 * Free Falang 1.4.9 translates the short description only through `woocommerce_short_description`, which needs the
 * global $post: the block cart and checkout read it through the Store API (REST, no $post), so /en/cart/ showed the
 * Chinese text under an English product name. This hooks the product getter itself and asks Falang's own
 * translate_post_field (it honours `_<locale>_published` and falls back to the original). 'view' context only: the
 * admin edit screen and saves read 'edit' and are untouched. Without Falang nothing is hooked.
 * Deploy: copy into wp-content/mu-plugins/ of the aware-wave.com WordPress (FALANG-PLAN.md F5).
 */

add_filter(
	'woocommerce_product_get_short_description',
	function ( $value, $product ) {
		global $falang_core;
		if ( '' === (string) $value || ! ( $falang_core instanceof \Falang_Public ) || ! class_exists( '\\Falang\\Core\\Post' ) || $falang_core->is_default() ) {
			return $value;
		}
		$post = get_post( $product->get_id() );
		if ( ! $post instanceof \WP_Post ) {
			return $value;
		}
		return ( new \Falang\Core\Post( $post->ID ) )->translate_post_field( $post, 'post_excerpt', $falang_core->get_current_language(), $value );
	},
	10,
	2
);
