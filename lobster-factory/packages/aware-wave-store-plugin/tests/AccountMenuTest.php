<?php
namespace AwareWave\Store\Tests;

use AwareWave\Store\AccountMenu;
use AwareWave\Store\CreditsPage;
use PHPUnit\Framework\TestCase;

final class AccountMenuTest extends TestCase {
	public function test_menu_and_credits_page(): void {
		$items = ( new AccountMenu() )->items( array( 'dashboard' => 'Dashboard', 'downloads' => 'Downloads', 'edit-address' => 'Address', 'orders' => 'Orders' ) );
		$this->assertSame( array( 'dashboard', 'awarewave-credits', 'orders' ), array_keys( $items ) );
		$this->assertSame( '點數紀錄', $items['awarewave-credits'] );
		$rows = array( array( 'at' => '2026-12-03T02:00:00Z', 'units' => 50, 'label' => '舊' ), array( 'at' => '2026-12-04T02:00:00Z', 'units' => -1, 'label' => '新' ) );
		$html = CreditsPage::html( array( 'ok' => true, 'data' => array( 'role' => 'manager', 'balance' => 49, 'ledger' => $rows ) ) );
		$this->assertLessThan( strpos( $html, '舊' ), strpos( $html, '新' ) );
		$this->assertStringContainsString( '+50', $html );
		$this->assertStringContainsString( '點數紀錄只有單位管理者看得到', CreditsPage::html( array( 'ok' => true, 'data' => array( 'role' => 'member' ) ) ) );
	}

	public function test_dashboard_template_is_shipped_inside_includes(): void {
		$path = ( new \AwareWave\Store\AccountMenu() )->template( '/wc/dashboard.php', 'myaccount/dashboard.php', '' );
		$this->assertFileExists( $path );
		$this->assertStringContainsString( DIRECTORY_SEPARATOR . 'includes' . DIRECTORY_SEPARATOR, str_replace( '/', DIRECTORY_SEPARATOR, $path ) );   // the release zip ships includes/ only
		$this->assertSame( '/wc/orders.php', ( new \AwareWave\Store\AccountMenu() )->template( '/wc/orders.php', 'myaccount/orders.php', '' ) );
	}
}
