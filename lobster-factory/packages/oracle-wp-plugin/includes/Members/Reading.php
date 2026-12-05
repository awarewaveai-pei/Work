<?php
/**
 * What a saved reading ("my readings", card P10) may contain (WP-free, unit-tested). Only clean() decides what
 * is stored from a request: unknown keys are dropped, nothing is coerced from a wrong type.
 *
 * The text is the engine's reading exactly as it was shown (its light markdown, lib/ai/readingMarkdown.ts), kept
 * as data: it is never escaped, filtered for HTML or rendered as HTML here; every display writes it as text
 * (assets/reading-text.js, the engine's components/ReadingText.tsx).
 *
 * Tier: "brief" = a free reading the member saved; "deep" = a paid report (ORACLE-WP-SPEC §8 Z3). A request can
 * only ever save a brief (Readings::create's caller decides the tier, never the body); the purchase record of a
 * deep report is added on the server by withPurchase().
 *
 * @package AwareWave\Oracle\Members
 */

namespace AwareWave\Oracle\Members;

final class Reading {

	const TIER_BRIEF = 'brief';
	const TIER_DEEP  = 'deep';
	const TIERS      = array( self::TIER_BRIEF, self::TIER_DEEP );
	/** Characters (not bytes). The longest current reading is ~6,000; a deep report is written per chapter. */
	const TEXT_MAX = 40000;
	/** The engine's languages (Embed\LocaleMap). */
	const LOCALES = array( 'zh-TW', 'en' );
	/** Request bodies above this many bytes are refused before decoding (TEXT_MAX characters as \uXXXX escapes = 240 KB). */
	const BODY_MAX = 250000;
	/** Preview: the first two non-empty lines, each at most this many characters. */
	const PREVIEW_LINES = 2;
	const PREVIEW_CHARS = 80;

	/**
	 * @param mixed             $in     decoded JSON body: { tool, locale, text, chartId? }
	 * @param array<int,string> $errors fields that failed
	 * @return array{tool:string,locale:string,text:string,chart_id:int|null}|null
	 */
	public static function clean( $in, array &$errors = array() ): ?array {
		$errors = array();
		if ( ! is_array( $in ) ) {
			$errors[] = 'body';
			return null;
		}
		$tool = $in['tool'] ?? null;
		if ( ! is_string( $tool ) || ! preg_match( '/^[a-z0-9][a-z0-9-]{0,39}$/', $tool ) ) {
			$errors[] = 'tool';
		}
		$locale = $in['locale'] ?? null;
		if ( ! is_string( $locale ) || ! in_array( $locale, self::LOCALES, true ) ) {
			$errors[] = 'locale';
		}
		$text = self::text( $in['text'] ?? null );
		if ( $text === null ) {
			$errors[] = 'text';
		}
		$chart = $in['chartId'] ?? null;
		if ( $chart !== null && ! ( is_int( $chart ) && $chart > 0 ) ) {
			$errors[] = 'chartId';
		}
		if ( $errors ) {
			return null;
		}
		return array(
			'tool'     => $tool,
			'locale'   => $locale,
			'text'     => $text,
			'chart_id' => $chart,
		);
	}

	/**
	 * A deep report's purchase record (Z3), added on the server after the shop confirmed the order. Not
	 * reachable from a request body.
	 *
	 * @param array{tool:string,locale:string,text:string,chart_id:int|null} $data a clean() result
	 * @return array<string,mixed>
	 */
	public static function withPurchase( array $data, int $orderId, int $itemId, int $productId ): array {
		if ( $orderId <= 0 || $itemId <= 0 || $productId <= 0 ) {
			throw new \InvalidArgumentException( 'purchase ids must be positive' );
		}
		$data['purchase'] = array(
			'order_id'   => $orderId,
			'item_id'    => $itemId,
			'product_id' => $productId,
		);
		return $data;
	}

	/**
	 * The same reading saved twice is one row: the key of the content (keyed hash, so the database never holds
	 * a value that could be matched against a guessed text without the site key).
	 *
	 * @param array<string,mixed> $data
	 */
	public static function digest( string $tier, array $data, string $key ): string {
		return hash_hmac( 'sha256', $tier . "\n" . $data['tool'] . "\n" . $data['locale'] . "\n" . $data['text'], 'aworacle-reading|' . $key );
	}

	/** The first lines of the text as plain words (markdown markers off), for the list. */
	public static function preview( string $text ): string {
		$out = array();
		foreach ( explode( "\n", $text ) as $line ) {
			$line = trim( (string) preg_replace( '/^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+|\d{1,3}[.)]\s+)/u', '', $line ) );
			$line = trim( str_replace( array( '**', '__', '`' ), '', $line ) );
			if ( $line === '' || preg_match( '/^([-*_])(?:\s*\1){2,}$/', $line ) ) {
				continue;
			}
			$out[] = mb_strlen( $line, 'UTF-8' ) > self::PREVIEW_CHARS ? mb_substr( $line, 0, self::PREVIEW_CHARS, 'UTF-8' ) . '…' : $line;
			if ( count( $out ) === self::PREVIEW_LINES ) {
				break;
			}
		}
		return implode( "\n", $out );
	}

	/**
	 * Valid UTF-8, line breaks as \n, control characters other than \n and \t out, not empty, at most TEXT_MAX.
	 * Nothing else is changed: "<script>" stays the seven characters it is. Also the rule for each slot of a deep
	 * report (Report\DeepReport).
	 *
	 * @param mixed $v
	 */
	public static function text( $v ): ?string {
		if ( ! is_string( $v ) || strlen( $v ) > self::TEXT_MAX * 4 || ! preg_match( '//u', $v ) ) {
			return null;
		}
		$v = str_replace( array( "\r\n", "\r" ), "\n", $v );
		$v = (string) preg_replace( '/[\x00-\x08\x0B-\x1F\x7F]/u', '', $v );
		if ( trim( $v ) === '' || mb_strlen( $v, 'UTF-8' ) > self::TEXT_MAX ) {
			return null;
		}
		return $v;
	}
}
