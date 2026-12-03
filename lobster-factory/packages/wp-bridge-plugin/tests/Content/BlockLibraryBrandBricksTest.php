<?php
/**
 * 0.25.0 bricks: "open in new tab" through Kadence's own switches, section background picture / video /
 * overlay / shape divider, heading weight / gradient text, column width and alignment, styled image,
 * video_file, styled accordion. Contracts pinned here:
 *   - new_tab sets the Kadence attribute AND (static blocks) the saved <a>, so the editor shows the switch on;
 *   - colours stay palette tokens (no literal hex in any attribute);
 *   - a URL that could break out of an attribute / url() / block comment is refused.
 */

namespace AwareWave\WpBridge\Tests\Content;

use AwareWave\WpBridge\Content\BlockLibrary;
use PHPUnit\Framework\TestCase;

final class BlockLibraryBrandBricksTest extends TestCase {

	private function compose( array $blocks ): array {
		return ( new BlockLibrary() )->composePage( $blocks );
	}

	public function test_new_tab_uses_kadence_fields(): void {
		$res = $this->compose( array( array( 'type' => 'section', 'columns' => array( array( 'blocks' => array(
			array( 'type' => 'buttons', 'buttons' => array( array( 'text' => 'Go', 'link' => '/a/', 'new_tab' => true, 'icon' => 'fe_arrowRight' ), array( 'text' => 'Stay', 'link' => '/b/' ) ) ),
			array( 'type' => 'card', 'title' => 'T', 'text' => 'x', 'link' => '/c/', 'new_tab' => true ),
			array( 'type' => 'paragraph', 'text' => 'L', 'style' => array( 'link' => '/d/', 'new_tab' => true ) ),
			array( 'type' => 'card', 'title' => 'S', 'text' => 'y', 'link' => '', 'static' => true, 'new_tab' => true ),
		) ) ) ) ) );
		$this->assertSame( array(), $res['unknown'] );
		$c = $res['content'];
		$this->assertSame( 1, substr_count( $c, '"target":"_blank"' ), 'only the button that asked for it' );
		$this->assertStringContainsString( '"icon":"fe_arrowRight","iconSide":"right"', $c );
		$this->assertStringContainsString( 'href="/c/" target="_blank" rel="noopener noreferrer"><div class="kt-blocks-info-box-media-container">', $c );
		$this->assertSame( 1, substr_count( $c, 'kt-blocks-info-box-link-wrap info-box-link kt-blocks-info-box-media-align-top kt-info-halign-left" href=' ), 'the static card has no link' );
		$this->assertStringContainsString( '<div class="kt-blocks-info-box-link-wrap info-box-link kt-blocks-info-box-media-align-top kt-info-halign-left"><div', $c );
		$this->assertStringContainsString( '"linkTarget":true', $c );
		$this->assertStringContainsString( 'hls-none" target="_blank" rel="noopener noreferrer">', $c );
	}

	public function test_section_media_and_shapes_are_attributes_with_palette_colours(): void {
		$res = $this->compose( array( array( 'type' => 'section', 'options' => array(
			'bg_image'   => array( 'url' => 'https://example.com/a.webp', 'id' => 7, 'position' => 'center top' ),
			'mobile_bg_image' => array( 'url' => 'https://example.com/a.webp', 'id' => 7, 'position' => 'center bottom', 'size' => 'contain', 'color' => 'palette9' ),
			'bg_video'   => array( 'url' => 'https://example.com/a.mp4' ),
			'overlay'    => array( 'color' => 'palette9', 'opacity' => 70 ),
			'min_height' => array( 720, 560 ),
			'radius'     => 24,
			'bottom_sep' => array( 'shape' => 'wave', 'color' => 'palette8', 'height' => 80 ),
		), 'columns' => array( array(
			'blocks' => array(
				array( 'type' => 'heading', 'text' => 'H', 'level' => 1, 'style' => array( 'weight' => '700', 'gradient' => array( 'from' => 'palette1', 'to' => 'palette2', 'angle' => 90 ), 'max_width' => 760, 'line_height' => 1.15 ) ),
				array( 'type' => 'image', 'url' => 'https://example.com/p.webp', 'alt' => 'p', 'id' => 9, 'options' => array( 'radius' => 16, 'border' => 'palette7', 'max_width' => 900 ) ),
				array( 'type' => 'video_file', 'url' => 'https://example.com/v.mp4', 'options' => array( 'poster' => 'https://example.com/v.webp' ) ),
				array( 'type' => 'accordion', 'panes' => array( array( 'title' => 'Q', 'content' => 'A' ) ), 'options' => array( 'styled' => true, 'faq_schema' => true ) ),
			),
			'style'  => array( 'max_width' => 820, 'align' => 'center', 'valign' => 'middle', 'gradient' => array( 'from' => 'palette8', 'to' => 'palette9' ) ),
		) ) ) ) );
		$this->assertSame( array(), $res['unknown'] );
		$c = $res['content'];
		foreach ( array( '"mobileBackground":[{"enable":true,"bgColor":"palette9","bgImg":"https://example.com/a.webp","bgImgID":7,"bgImgSize":"contain","bgImgPosition":"center bottom"', '"bgImg":"https://example.com/a.webp"', '"bgImgID":7', '"bgImgPosition":"center top"', '"backgroundSettingTab":"video"', '"local":"https://example.com/a.mp4"', '"overlay":"palette9","overlayOpacity":70', '"minHeight":720,"minHeightMobile":560', '"bottomSep":"wave","bottomSepColor":"palette8","bottomSepHeight":80', '"fontWeight":"700"', '"enableTextGradient":true', '"maxWidth":[820,"",""]', '"textAlign":["center","",""]', '"backgroundType":"gradient"', '"imgMaxWidth":900', '"faqSchema":true', '"contentBgColor":"palette8"' ) as $needle ) {
			$this->assertStringContainsString( $needle, $c );
		}
		$this->assertStringContainsString( '<video autoplay loop muted poster="https://example.com/v.webp" src="https://example.com/v.mp4" playsinline></video>', $c );
		preg_match_all( '/<!-- wp:[a-z0-9\/-]+ (\{.*?\}) \/?-->/s', $c, $m );
		foreach ( $m[1] as $json ) {
			$this->assertDoesNotMatchRegularExpression( '/#[0-9A-Fa-f]{3,8}\b/', $json, 'palette tokens only' );
		}
	}

	public function test_unsafe_media_urls_are_refused(): void {
		foreach ( array( 'javascript:alert(1)', "https://e.com/a.mp4'); x", 'https://e.com/a--> b', 'https://e.com/a b.mp4' ) as $bad ) {
			$res = $this->compose( array(
				array( 'type' => 'video_file', 'url' => $bad ),
				array( 'type' => 'section', 'options' => array( 'bg_image' => array( 'url' => $bad ), 'bg_video' => array( 'url' => $bad ) ), 'columns' => array( array( 'blocks' => array() ) ) ),
			) );
			$this->assertContains( 'video_file:bad_url', $res['unknown'] );
			$this->assertStringNotContainsString( 'bgImg', $res['content'] );
			$this->assertStringNotContainsString( 'backgroundVideo', $res['content'] );
		}
	}
}
