<?php
/**
 * Page contents: which headings count as § sections, their anchors, and when the list shows. Exits 1 on the first
 * failure.
 *
 * Usage: php tests/page-contents.test.php
 */

namespace CodexMemoria\Contents;

define( 'ABSPATH', __DIR__ );
require dirname( __DIR__ ) . '/theme/codex-memoria/inc/page-contents.php';

// WordPress escapers, as navigation() calls them; core's versions also encode the same characters.
function esc_attr( string $text ): string {
	return htmlspecialchars( $text, ENT_QUOTES );
}

function esc_html( string $text ): string {
	return htmlspecialchars( $text, ENT_QUOTES );
}

/**
 * Reads the id of the first tag, as first_tag_id() does with the HTML API.
 *
 * @param html - Block markup.
 */
function fake_id_of( string $html ): ?string {
	return preg_match( '/^\s*<[a-z0-9]+\b[^>]*\sid="([^"]+)"/i', $html, $match ) ? $match[1] : null;
}

/**
 * @param html - Heading markup.
 * @param attrs - Block attributes.
 */
function heading( string $html, array $attrs = array() ): array {
	return array( 'blockName' => 'core/heading', 'attrs' => $attrs, 'innerBlocks' => array(), 'innerHTML' => $html );
}

/**
 * @param html - Opening markup of the group.
 * @param children - Inner blocks.
 */
function group( string $html, array $children ): array {
	return array( 'blockName' => 'core/group', 'attrs' => array(), 'innerBlocks' => $children, 'innerHTML' => $html . '</div>' );
}

/**
 * Prints ok, or the mismatch and exits 1.
 *
 * @param name - Behaviour under test.
 * @param got - Actual value.
 * @param want - Expected value.
 */
function check( string $name, $got, $want ): void {
	if ( $got !== $want ) {
		fwrite( STDERR, sprintf( "not ok - %s\n  want: %s\n  got:  %s\n", $name, var_export( $want, true ), var_export( $got, true ) ) );
		exit( 1 );
	}
	echo "ok - {$name}\n";
}

$section = 'is-style-section';
$blocks  = array(
	heading( '<h2 id="mission">Notre mission</h2>' ),
	heading( '<h3 id="detail">Détail</h3>', array( 'level' => 3 ) ),
	group(
		'<div id="adhesion" class="wp-block-group">',
		array(
			heading( '<h2 class="is-style-section">Devenir membre</h2>', array( 'className' => $section ) ),
			heading( '<h2>Encadré</h2>' ),
		)
	),
	group( '<div class="wp-block-group">', array( heading( '<h2 class="is-style-section">Sans ancre</h2>', array( 'className' => $section ) ) ) ),
	heading( "<h2 id=\"argent\">Où va\n votre &laquo;&nbsp;argent&nbsp;&raquo;</h2>" ),
);

$found = sections( $blocks, __NAMESPACE__ . '\fake_id_of' );

check( 'counts flow h2 and section-styled h2 at any depth, as style.css numbers them', array_column( $found, 'number' ), array( 1, 2, 3, 4 ) );
check( 'skips subheadings and nested h2 without the section style', array_column( $found, 'title' ), array( 'Notre mission', 'Devenir membre', 'Sans ancre', 'Où va votre « argent »' ) );
check( 'anchors a section on its heading id, else on the group it opens', array_column( $found, 'anchor' ), array( 'mission', 'adhesion', null, 'argent' ) );

check( 'lists only the anchored sections, keeping their § numbers', substr_count( navigation( $found ), '<li>' ), 3 );
check( 'numbers each entry like its gutter mark', str_contains( navigation( $found ), '§&nbsp;04</span> Où va votre « argent »' ), true );
check( 'shows nothing under three anchored sections', navigation( array_slice( $found, 0, 3 ) ), '' );
