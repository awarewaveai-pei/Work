<?php
defined( 'ABSPATH' ) || exit;
$current_user = wp_get_current_user();
?>
<?php // the sidebar carries 登出; the greeting is one quiet line above the wallet card (MyAccountDoors::CSS) ?>
<p class="awbridge-hello"><?php echo esc_html( $current_user->display_name ); ?>，您好</p>
<?php
do_action( 'woocommerce_account_dashboard' );
do_action( 'woocommerce_before_my_account' );
do_action( 'woocommerce_after_my_account' );
