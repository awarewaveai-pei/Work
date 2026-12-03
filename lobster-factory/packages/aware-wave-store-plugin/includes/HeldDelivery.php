<?php
/**
 * A queued event is never dropped (M10 reconcile): switch off / key unset -> kept and tried again every HOLD_DELAY;
 * MAX_ATTEMPTS used up -> kept and tried again every TAIL_DELAY, one e-mail to the site admin per event. Shared by
 * PaymentSender and MemberEvents; the app answers a resent event_id with its first result, so a late send is safe.
 *
 * @package AwareWave\Store
 */

namespace AwareWave\Store;

final class HeldDelivery {

	const HOLD_DELAY = 3600;
	const TAIL_DELAY = 21600; // 6 h, the backoff ceiling
	const SEEN_OPTION = 'awstore_alerted_events';
	const SEEN_KEEP   = 200;

	/** @var callable(string,string,string):mixed to, subject, body */
	private $mail;
	/** @var callable():array ids already alerted */
	private $seenGet;
	/** @var callable(array):void */
	private $seenSet;

	/**
	 * @param callable(string,string,string):mixed|null $mail to, subject, body; true = sent
	 * @param callable():array|null                    $seenGet event_ids already alerted (default: option awstore_alerted_events)
	 * @param callable(array):void|null                $seenSet
	 */
	public function __construct( ?callable $mail = null, ?callable $seenGet = null, ?callable $seenSet = null ) {
		$this->mail    = $mail ?? function ( string $to, string $subject, string $body ) {
			return function_exists( 'wp_mail' ) && $to !== '' ? wp_mail( $to, $subject, $body ) : false;
		};
		$this->seenGet = $seenGet ?? function (): array {
			return function_exists( 'get_option' ) ? (array) get_option( self::SEEN_OPTION, array() ) : array();
		};
		$this->seenSet = $seenSet ?? function ( array $ids ): void {
			if ( function_exists( 'update_option' ) ) {
				update_option( self::SEEN_OPTION, $ids, false );
			}
		};
	}

	/** Switch off / key unset: same job, later. Callers log or note only while !isHeld(), so the hourly retry stays quiet. @return array{0:int,1:array} */
	public static function hold( array $job, int $now ): array {
		$job['held'] = 1;
		return array( $now + self::HOLD_DELAY, $job );
	}

	public static function isHeld( array $job ): bool {
		return ! empty( $job['held'] );
	}

	/** Attempts used up: slow tail retry; one alert per event_id (option, not job), marked only once wp_mail said true. @return array{0:int,1:array} */
	public function tail( array $job, int $now, string $what, string $why ): array {
		$sends = (int) ( $job['attempt'] ?? 0 ) + 1;
		$id    = (string) ( $job['event_id'] ?? '' );
		$seen  = (array) call_user_func( $this->seenGet );
		if ( ! in_array( $id, $seen, true ) ) {
			$to   = function_exists( 'get_option' ) ? (string) get_option( 'admin_email', '' ) : '';
			$sent = call_user_func(
				$this->mail,
				$to,
				'[AwareWave] ' . $what . ' ' . $id . ' 送不出去',
				$what . ' ' . $id . ' 已失敗 ' . $sends . ' 次（' . $why . '）。事件不會丟掉，之後每 6 小時再送一次；請檢查 app 端與密鑰。'
			);
			if ( $sent === true ) {
				$seen[] = $id;
				call_user_func( $this->seenSet, array_slice( $seen, -self::SEEN_KEEP ) );
			}
		}
		$job['tailed']  = 1; // callers log / note only while this is unset
		$job['attempt'] = $sends;
		return array( $now + self::TAIL_DELAY, $job );
	}
}
