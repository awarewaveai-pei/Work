<?php
/**
 * My Account 「點數紀錄」 (operator 2026-12-04, W7): the unit's last 20 wallet rows from the same summary as the doors
 * (one fetch, same cache). The app sends `ledger` only to the unit's manager; a member sees one sentence.
 *
 * @package AwareWave\Store
 */

namespace AwareWave\Store;

final class CreditsPage {
	/** @var Summary */
	private $summary;

	public function __construct( Summary $summary ) {
		$this->summary = $summary;
	}

	public function register(): void {
		add_filter( 'woocommerce_get_query_vars', array( $this, 'queryVars' ) );
		add_action( 'woocommerce_account_awarewave-credits_endpoint', array( $this, 'render' ) );
		add_action( 'init', array( $this, 'flushOnce' ), 20 );
	}

	public function queryVars( array $vars ): array {
		$vars['awarewave-credits'] = 'awarewave-credits';
		return $vars;
	}

	public function flushOnce(): void {
		if ( get_option( 'awstore_credits_rewrite_version' ) !== AWSTORE_VERSION ) {
			flush_rewrite_rules();
			update_option( 'awstore_credits_rewrite_version', AWSTORE_VERSION );   // autoloaded: read on every init
		}
	}

	private static function e( string $value ): string {
		return htmlspecialchars( $value, ENT_QUOTES, 'UTF-8' );
	}

	public static function html( array $outcome ): string {
		if ( ( $outcome['ok'] ?? false ) !== true ) {
			return '<p>暫時讀不到你的產品清單。</p>';
		}
		$data = $outcome['data'];
		if ( ( $data['role'] ?? '' ) !== 'manager' || ! isset( $data['ledger'] ) ) {
			return '<p>點數紀錄只有單位管理者看得到</p>';
		}
		$out = '<style>' . MyAccountDoors::CSS . '</style><h3>點數紀錄</h3><p>目前點數 ' . self::e( number_format( (float) $data['balance'] ) ) . '</p>';
		if ( ! empty( $data['buy_url'] ) ) {
			$out .= '<div class="awbridge-actions awbridge-buy">' . '<a class="button awbridge-btn" href="' . self::e( $data['buy_url'] ) . '">購買點數</a>' . '</div>';
		}
		$out .= '<table class="awbridge-ledger"><thead><tr><th>日期</th><th>項目</th><th>點數</th></tr></thead><tbody>';
		$rows = $data['ledger'];
		usort( $rows, function ( $a, $b ) { return strcmp( $b['at'], $a['at'] ); } );
		foreach ( $rows as $row ) {
			$at = strtotime( $row['at'] );
			$date = $at === false ? '' : gmdate( 'Y-m-d H:i', $at + 8 * 3600 );
			$units = (float) $row['units'];
			$out .= '<tr><td>' . self::e( $date ) . '</td><td>' . self::e( $row['label'] ) . '</td><td>' . self::e( ( $units > 0 ? '+' : '' ) . number_format( $units ) ) . '</td></tr>';
		}
		return $out . '</tbody></table>';
	}

	public function render(): void {
		$userId = get_current_user_id();
		if ( $userId < 1 ) {
			return;
		}
		if ( ! EmailVerification::isUserVerified( $userId ) ) {
			echo '<p>' . self::e( MyAccountDoors::message( 'email_unverified' ) ) . '</p>';
			return;
		}
		echo self::html( $this->summary->fetch( $userId ) ); // phpcs:ignore WordPress.Security.EscapeOutput
	}
}
