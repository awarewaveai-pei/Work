<?php
/**
 * Saved readings (card P10), WP-free: what may be stored, size limit, text kept as text, one member's sealed
 * reading does not open as another's. Ownership, limits and erasure on a real database: tests/wp/readings-check.php.
 */

namespace AwareWave\Oracle\Tests;

use AwareWave\Oracle\Crypto\Vault;
use AwareWave\Oracle\Members\Reading;
use PHPUnit\Framework\TestCase;

final class ReadingUnitTest extends TestCase {

	private function body( array $over = array() ): array {
		return array_merge(
			array(
				'tool'   => 'ziwei',
				'locale' => 'zh-TW',
				'text'   => "## 命格特質\n紫微坐命，**主星**明亮。",
			),
			$over
		);
	}

	public function testCleanKeepsOnlyKnownFields(): void {
		$out = Reading::clean( $this->body( array( 'tier' => 'deep', 'purchase' => array( 'order_id' => 1 ), 'chartId' => 7 ) ) );
		$this->assertSame(
			array(
				'tool'     => 'ziwei',
				'locale'   => 'zh-TW',
				'text'     => "## 命格特質\n紫微坐命，**主星**明亮。",
				'chart_id' => 7,
			),
			$out
		);
	}

	public function testBadFieldsAreRefused(): void {
		$errors = array();
		$this->assertNull( Reading::clean( $this->body( array( 'tool' => '../x', 'locale' => 'fr', 'text' => '   ', 'chartId' => '7' ) ), $errors ) );
		$this->assertSame( array( 'tool', 'locale', 'text', 'chartId' ), $errors );
	}

	public function testTextOverLimitIsRefused(): void {
		$this->assertNotNull( Reading::clean( $this->body( array( 'text' => str_repeat( '字', Reading::TEXT_MAX ) ) ) ) );
		$errors = array();
		$this->assertNull( Reading::clean( $this->body( array( 'text' => str_repeat( '字', Reading::TEXT_MAX + 1 ) ) ), $errors ) );
		$this->assertSame( array( 'text' ), $errors );
	}

	public function testScriptStaysTextThroughSealAndOpen(): void {
		$text = "<script>alert(1)</script>\n<img src=x onerror=alert(2)> [連結](javascript:alert(3))";
		$data = Reading::clean( $this->body( array( 'text' => $text ) ) );
		$key  = random_bytes( SODIUM_CRYPTO_SECRETBOX_KEYBYTES );
		$back = Vault::open( Vault::seal( $data, $key, 'readings:5' ), $key, 'readings:5' );
		$this->assertSame( $text, $back['text'] );
	}

	public function testOneMembersReadingDoesNotOpenAsAnothers(): void {
		$key  = random_bytes( SODIUM_CRYPTO_SECRETBOX_KEYBYTES );
		$blob = Vault::seal( Reading::clean( $this->body() ), $key, 'readings:5' );
		$this->assertNull( Vault::open( $blob, $key, 'readings:6' ) );
		$this->assertNull( Vault::open( $blob, $key, 'charts:5' ) );
	}

	public function testDigestIsPerContentAndKey(): void {
		$a = Reading::clean( $this->body() );
		$b = Reading::clean( $this->body( array( 'text' => 'other' ) ) );
		$this->assertSame( Reading::digest( 'brief', $a, 'k1' ), Reading::digest( 'brief', $a, 'k1' ) );
		$this->assertNotSame( Reading::digest( 'brief', $a, 'k1' ), Reading::digest( 'brief', $b, 'k1' ) );
		$this->assertNotSame( Reading::digest( 'brief', $a, 'k1' ), Reading::digest( 'brief', $a, 'k2' ) );
		$this->assertNotSame( Reading::digest( 'brief', $a, 'k1' ), Reading::digest( 'deep', $a, 'k1' ) );
	}

	public function testPreviewIsFirstTwoLinesWithoutMarkers(): void {
		$this->assertSame( "命格特質\n紫微坐命，主星明亮。", Reading::preview( "## 命格特質\n\n---\n紫微坐命，**主星**明亮。\n- 第三行" ) );
	}

	public function testWithPurchaseAddsTheRecord(): void {
		$out = Reading::withPurchase( Reading::clean( $this->body() ), 11, 22, 33 );
		$this->assertSame( array( 'order_id' => 11, 'item_id' => 22, 'product_id' => 33 ), $out['purchase'] );
		$this->expectException( \InvalidArgumentException::class );
		Reading::withPurchase( Reading::clean( $this->body() ), 0, 22, 33 );
	}
}
