<?php
/**
 * ContentGate — the one Kadence check every route that saves post content runs before it writes (/post, /draft/update).
 *
 * Content with block markup is parsed (WordPress parse_blocks, injected) and run through KadenceValidator; a broken
 * Kadence block (missing kbVersion / uniqueID) is refused with the violations instead of being saved unstyled. Plain
 * HTML without block comments passes, as on /post since it began validating.
 *
 * @package AwareWave\WpBridge\Validation
 */

namespace AwareWave\WpBridge\Validation;

final class ContentGate {

	public const ERROR = 'invalid_kadence_blocks';

	/** @var callable(string):array parse_blocks */
	private $parseBlocks;
	/** @var KadenceValidator */
	private $validator;

	public function __construct( callable $parseBlocks, ?KadenceValidator $validator = null ) {
		$this->parseBlocks = $parseBlocks;
		$this->validator   = $validator ?? new KadenceValidator();
	}

	/**
	 * Null when the content may be saved; otherwise the 422 body (same shape on every route).
	 *
	 * @return array{ok:false,error:string,reason:string,violations:array}|null
	 */
	public function refusal( string $content ): ?array {
		if ( strpos( $content, '<!-- wp:' ) === false ) {
			return null;
		}
		$blocks = ( $this->parseBlocks )( $content );
		$result = $this->validator->validate( is_array( $blocks ) ? $blocks : array() );
		if ( $result->isValid() ) {
			return null;
		}
		return array( 'ok' => false, 'error' => self::ERROR, 'reason' => self::ERROR, 'violations' => $result->toArray() );
	}
}
