<?php
/**
 * One piece of a report slot's text, for a page that keeps its own Kadence blocks and puts a shortcode inside each
 * block's text (WP-free). The engine's slot formats (lib/ziwei/deepUnits.ts):
 *   cards     "1. **宮名｜標題**" then indented body lines; cards separated by a blank line
 *   list      "- item" lines, continuation lines indented
 *   timeline  "- 歲數｜年份｜宮｜名字：內容" lines
 *   paragraph / paragraph_list  paragraphs separated by blank lines, list lines "- ..."
 *
 * Selectors (all optional, combined left to right):
 *   item=N        the Nth card / list item / timeline line (1-based)
 *   part=all|tag|title|body|age|years|palace   inside the item (cards: tag = 宮名, title; timeline: the four fields + body)
 *   p=N | p=N+    the Nth paragraph (N+ = from the Nth to the end) of what is left; list lines are not paragraphs
 *   li=N          the Nth "- " line of what is left
 * An item or paragraph the report does not have → '' (the page hides the block, see Report\SlotBlock::inline).
 *
 * @package AwareWave\Oracle\Report
 */

namespace AwareWave\Oracle\Report;

final class Pick {

	const PARTS = array( 'all', 'tag', 'title', 'body', 'age', 'years', 'palace' );

	/**
	 * @param array{item?:int,part?:string,p?:string,li?:int} $sel
	 */
	public static function text( string $text, string $format, array $sel ): string {
		$text = str_replace( array( "\r\n", "\r" ), "\n", $text );
		$item = (int) ( $sel['item'] ?? 0 );
		$part = (string) ( $sel['part'] ?? 'all' );
		if ( $item > 0 ) {
			$items = $format === 'cards' ? self::cards( $text ) : self::bullets( $text );
			if ( ! isset( $items[ $item - 1 ] ) ) {
				return '';
			}
			$text = $format === 'cards' ? self::cardPart( $items[ $item - 1 ], $part ) : self::linePart( $items[ $item - 1 ], $format, $part );
		}
		if ( isset( $sel['li'] ) && (int) $sel['li'] > 0 ) {
			$lines = self::bullets( $text );
			$text  = $lines[ (int) $sel['li'] - 1 ] ?? '';
			$text  = preg_replace( '/^[-*+]\s+/', '', $text );
		}
		if ( isset( $sel['p'] ) && preg_match( '/^([1-9][0-9]?)(\+?)$/', (string) $sel['p'], $m ) ) {
			$paras = self::paragraphs( $text );
			$from  = (int) $m[1] - 1;
			$text  = $m[2] === '+' ? implode( "\n\n", array_slice( $paras, $from ) ) : ( $paras[ $from ] ?? '' );
		}
		return trim( $text );
	}

	/** @return array<int,string> each card from its "N. " line to the next card */
	public static function cards( string $text ): array {
		$parts = preg_split( '/^(?=\d{1,2}\.\s)/m', $text );
		$out   = array();
		foreach ( (array) $parts as $p ) {
			if ( preg_match( '/^\d{1,2}\.\s/', (string) $p ) ) {
				$out[] = rtrim( (string) $p );
			}
		}
		return $out;
	}

	/** @return array<int,string> each "- " line with its indented continuation lines */
	public static function bullets( string $text ): array {
		$out = array();
		foreach ( explode( "\n", $text ) as $line ) {
			if ( preg_match( '/^[-*+]\s+/', $line ) ) {
				$out[] = $line;
			} elseif ( $out && preg_match( '/^\s+\S/', $line ) ) {
				$out[ count( $out ) - 1 ] .= "\n" . $line;
			}
		}
		return $out;
	}

	/**
	 * @return array<int,string> segments separated by blank lines; a run of "- " lines (with continuations) is one
	 * segment of its own, so p=N counts the same way whether or not the text has a list
	 */
	public static function paragraphs( string $text ): array {
		$out  = array();
		$cur  = array();
		$list = false;
		foreach ( explode( "\n", $text ) as $line ) {
			$t = trim( $line );
			if ( $t === '' ) {
				if ( $cur ) {
					$out[] = implode( "\n", $cur );
				}
				$cur  = array();
				$list = false;
				continue;
			}
			$isItem = (bool) preg_match( '/^[-*+]\s+/', $t );
			$isCont = $list && ! $isItem && preg_match( '/^\s+\S/', $line );
			if ( $cur && ( $isItem !== $list ) && ! $isCont ) {
				$out[] = implode( "\n", $cur );
				$cur   = array();
			}
			$list  = $isItem || $isCont;
			$cur[] = $t;
		}
		if ( $cur ) {
			$out[] = implode( "\n", $cur );
		}
		return $out;
	}

	private static function cardPart( string $card, string $part ): string {
		$lines = explode( "\n", $card );
		$head  = (string) preg_replace( '/^\d{1,2}\.\s+/', '', (string) array_shift( $lines ) );
		$head  = trim( str_replace( '**', '', $head ) );
		$split = explode( '｜', $head, 2 );
		// the card's own indent (up to 3 spaces) only: a list item's deeper continuation keeps its indent
		$body = implode( "\n", array_map( function ( $l ) {
			return rtrim( (string) preg_replace( '/^ {1,3}/', '', $l ) );
		}, $lines ) );
		switch ( $part ) {
			case 'tag':
				return count( $split ) === 2 ? trim( $split[0] ) : '';
			case 'title':
				return trim( count( $split ) === 2 ? $split[1] : $head );
			case 'body':
				return trim( $body );
			default:
				return trim( $head . "\n" . $body );
		}
	}

	private static function linePart( string $line, string $format, string $part ): string {
		$line = trim( (string) preg_replace( '/^[-*+]\s+/', '', $line ) );
		if ( $format !== 'timeline' || $part === 'all' ) {
			return $line;
		}
		// 歲數｜年份｜宮｜名字：內容 (full-width or ASCII colon after the name)
		$f = explode( '｜', $line, 4 );
		if ( count( $f ) < 4 ) {
			return $part === 'body' ? $line : '';
		}
		$nb = preg_split( '/[：:]/u', $f[3], 2 );
		$map = array(
			'age'    => $f[0],
			'years'  => $f[1],
			'palace' => $f[2],
			'title'  => $nb[0] ?? '',
			'body'   => $nb[1] ?? '',
		);
		return trim( (string) ( $map[ $part ] ?? '' ) );
	}

	/**
	 * Inline HTML of a picked piece: escaped text; **x** → <strong>; paragraphs → <br><br>, lines → <br>.
	 * Never more than that — the surrounding Kadence block decides every look.
	 */
	public static function inlineHtml( string $text ): string {
		$html = htmlspecialchars( $text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8' );
		$html = (string) preg_replace( '/\*\*(.+?)\*\*/u', '<strong>$1</strong>', $html );
		$html = str_replace( "\n\n", '<br><br>', $html );
		return str_replace( "\n", '<br>', $html );
	}
}
