<?php
/**
 * French typography on rendered markup: text nodes are spaced, literal elements, attributes and text that is not
 * valid UTF-8 keep their bytes. apply_to_html() needs WordPress's HTML API, so this runs inside a WordPress install
 * with the theme active. Exits 1 on the first failure.
 *
 * Usage: wp eval-file - < tests/wp/french-typography-html.test.php
 */

namespace CodexMemoria\Typography;

/**
 * Asserts that apply_to_html() turns $in into $want.
 *
 * @param name - Behaviour under test, printed on failure.
 * @param in - Markup before spacing.
 * @param want - Expected markup after spacing.
 */
function check_html( string $name, string $in, string $want ): void {
	$got = apply_to_html( $in );
	if ( $got !== $want ) {
		fwrite( STDERR, sprintf( "not ok - %s\n  input: %s\n  want:  %s\n  got:   %s\n", $name, json_encode( $in, JSON_INVALID_UTF8_SUBSTITUTE ), json_encode( $want, JSON_INVALID_UTF8_SUBSTITUTE ), json_encode( $got, JSON_INVALID_UTF8_SUBSTITUTE ) ) );
		exit( 1 );
	}
	echo "ok - {$name}\n";
}

check_html( 'spaces the text of an element', '<p>Qui sommes-nous ?</p>', '<p>Qui sommes-nous' . NNBSP . '?</p>' );
check_html(
	'keeps a code element literal and spaces the prose around it',
	'<p>Clé : <code>a : b ?</code>, stockée ?</p>',
	'<p>Clé' . NBSP . ': <code>a : b ?</code>, stockée' . NNBSP . '?</p>'
);
check_html(
	'keeps a pre literal past the code nested in it',
	'<pre><code>x : y</code> z ? w</pre><p>Après : fin</p>',
	'<pre><code>x : y</code> z ? w</pre><p>Après' . NBSP . ': fin</p>'
);
check_html( 'keeps kbd and samp literal', '<p><kbd>Ctrl : C</kbd> <samp>ok ?</samp></p>', '<p><kbd>Ctrl : C</kbd> <samp>ok ?</samp></p>' );
check_html(
	'leaves attributes exactly as authored',
	'<a href="/?s=l\'été" title="l\'été : oui ?">l\'été : oui ?</a>',
	'<a href="/?s=l\'été" title="l\'été : oui ?">l’été' . NBSP . ': oui' . NNBSP . '?</a>'
);
check_html( 'leaves text that is not valid UTF-8 as authored', "<p>caf\xE9 : oui ?</p>", "<p>caf\xE9 : oui ?</p>" );
check_html( 'leaves markup without French punctuation untouched', '<p class="x">Bonjour</p>', '<p class="x">Bonjour</p>' );
