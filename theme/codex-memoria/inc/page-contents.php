<?php
/**
 * Page contents: the « Sur cette page » list of the numbered § sections of a folio.
 *
 * @package CodexMemoria
 */

namespace CodexMemoria\Contents;

defined( 'ABSPATH' ) || exit;

// Below three sections the page reads at a glance; GOV.UK shows its contents list for multi-part guides only.
const MIN_SECTIONS = 3;

/**
 * Lists the sections style.css numbers with a § mark: h2 children of the content, and h2 headings with the section
 * style at any depth, in document order. Pattern references are not expanded; the theme's patterns hold no section.
 *
 * @param blocks - Parsed blocks of the post content.
 * @param id_of - Returns the id attribute of the first tag of a block's markup, or null.
 * @returns Each section's § number, title and anchor; the anchor is the heading id, else the id of the group the
 *          heading opens, else null.
 */
function sections( array $blocks, callable $id_of ): array {
	$sections = array();
	collect( $blocks, true, null, $id_of, $sections );
	return $sections;
}

/**
 * Appends the sections found in blocks to $sections.
 *
 * @param blocks - Sibling parsed blocks.
 * @param top - Whether the blocks are direct children of the content.
 * @param group_id - Id of the parent group, offered to the heading that opens it.
 * @param id_of - Reads the id of a block's first tag.
 * @param sections - Sections found so far, numbered in order.
 */
function collect( array $blocks, bool $top, ?string $group_id, callable $id_of, array &$sections ): void {
	foreach ( $blocks as $index => $block ) {
		if ( is_section( $block, $top ) ) {
			$sections[] = array(
				'number' => count( $sections ) + 1,
				'title'  => plain_text( $block['innerHTML'] ),
				'anchor' => $id_of( $block['innerHTML'] ) ?? ( 0 === $index ? $group_id : null ),
			);
			continue;
		}

		if ( ! empty( $block['innerBlocks'] ) ) {
			$id = 'core/group' === $block['blockName'] ? $id_of( $block['innerHTML'] ) : null;
			collect( $block['innerBlocks'], false, $id, $id_of, $sections );
		}
	}
}

/**
 * Tells whether a parsed block is a level-2 heading that style.css counts as a section.
 *
 * @param block - Parsed block.
 * @param top - Whether the block is a direct child of the content.
 */
function is_section( array $block, bool $top ): bool {
	if ( 'core/heading' !== $block['blockName'] || 2 !== ( $block['attrs']['level'] ?? 2 ) ) {
		return false;
	}

	$classes = explode( ' ', $block['attrs']['className'] ?? '' );
	return $top || in_array( 'is-style-section', $classes, true );
}

/**
 * Returns the reader-facing text of a block's markup, on one line.
 *
 * @param html - Block markup.
 */
function plain_text( string $html ): string {
	$text = html_entity_decode( strip_tags( $html ), ENT_QUOTES | ENT_HTML5, 'UTF-8' );
	return trim( preg_replace( '/\s+/u', ' ', $text ) );
}

/**
 * Builds the contents navigation for the sections that have an anchor.
 *
 * @param sections - Sections as returned by sections().
 * @returns The navigation markup, or an empty string below MIN_SECTIONS linked sections.
 */
function navigation( array $sections ): string {
	$linked = array_filter( $sections, static fn( array $section ): bool => null !== $section['anchor'] );
	if ( count( $linked ) < MIN_SECTIONS ) {
		return '';
	}

	$items = '';
	foreach ( $linked as $section ) {
		$items .= sprintf(
			'<li><a href="#%s"><span class="cm-contents__number" aria-hidden="true">§&nbsp;%02d</span> %s</a></li>',
			esc_attr( $section['anchor'] ),
			$section['number'],
			esc_html( $section['title'] )
		);
	}

	return '<nav class="cm-contents" aria-labelledby="cm-contents-title">'
		. '<h2 id="cm-contents-title" class="cm-contents__title">Sur cette page</h2>'
		. '<ol class="cm-contents__list" role="list">' . $items . '</ol></nav>';
}

/**
 * Returns the id attribute of the first tag of a block's markup.
 *
 * @param html - Block markup.
 * @returns The id, or null when the first tag has none.
 */
function first_tag_id( string $html ): ?string {
	$tags = new \WP_HTML_Tag_Processor( $html );
	if ( ! $tags->next_tag() ) {
		return null;
	}

	$id = $tags->get_attribute( 'id' );
	return is_string( $id ) && '' !== $id ? $id : null;
}
