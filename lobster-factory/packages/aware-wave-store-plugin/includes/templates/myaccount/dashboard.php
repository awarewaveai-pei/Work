<?php
defined( 'ABSPATH' ) || exit;
$current_user = wp_get_current_user();
?>
<p>
<?php
printf(
	/* translators: 1: user name, 2: logout URL */
	wp_kses_post( __( 'Hello %1$s (not %1$s? <a href="%2$s">Log out</a>)', 'woocommerce' ) ),
	esc_html( $current_user->display_name ),
	esc_url( wc_logout_url() )
);
?>
</p>
<?php
do_action( 'woocommerce_account_dashboard' );
do_action( 'woocommerce_before_my_account' );
do_action( 'woocommerce_after_my_account' );
