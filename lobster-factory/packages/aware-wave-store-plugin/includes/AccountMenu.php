<?php
/**
 * My Account menu for a points shop (W7 2026-12-04): no 下載次數 / 地址 (nothing ships, checkout asks the billing
 * details), 「點數紀錄」 after 控制台 (CreditsPage), and a dashboard template without WooCommerce's sentence about
 * shipping addresses (includes/templates/myaccount/dashboard.php keeps the greeting and every hook WooCommerce's own fires).
 *
 * @package AwareWave\Store
 */

namespace AwareWave\Store;

final class AccountMenu {
	public function register(): void {
		add_filter( 'woocommerce_account_menu_items', array( $this, 'items' ) );
		add_filter( 'woocommerce_locate_template', array( $this, 'template' ), 10, 3 );
	}

	public function items( array $items ): array {
		unset( $items['downloads'], $items['edit-address'] );
		$out = array();
		foreach ( $items as $key => $label ) {
			$out[ $key ] = $label;
			if ( $key === 'dashboard' ) {
				$out['awarewave-credits'] = '點數紀錄';
			}
		}
		return $out;
	}

	public function template( string $template, string $templateName, string $templatePath ): string {
		if ( $templateName === 'myaccount/dashboard.php' ) {
			return __DIR__ . '/templates/myaccount/dashboard.php';   // under includes/: every release zip ships includes/ (release-wp-bridge.sh, release.yml)
		}
		return $template;
	}
}
