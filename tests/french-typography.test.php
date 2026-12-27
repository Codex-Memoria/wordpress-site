<?php
/**
 * French spacing rules: each case also checks that a second pass changes nothing,
 * since container blocks such as quote and details re-process their children. Exits 1 on the first failure.
 *
 * Usage: php tests/french-typography.test.php
 */

namespace CodexMemoria\Typography;

define( 'ABSPATH', __DIR__ );
require dirname( __DIR__ ) . '/theme/codex-memoria/inc/french-typography.php';

/**
 * Asserts that french_spacing() turns $in into $want and leaves $want unchanged.
 *
 * @param name - Behaviour under test, printed on failure.
 * @param in - Text before spacing.
 * @param want - Expected text after spacing.
 */
function check( string $name, string $in, string $want ): void {
	foreach ( array( $in, $want ) as $input ) {
		$got = french_spacing( $input );
		if ( $got !== $want ) {
			fwrite( STDERR, sprintf( "not ok - %s\n  input: %s\n  want:  %s\n  got:   %s\n", $name, json_encode( $input ), json_encode( $want ), json_encode( $got ) ) );
			exit( 1 );
		}
	}
	echo "ok - {$name}\n";
}

check( 'binds the question mark with a narrow no-break space', 'Qui sommes-nous ?', 'Qui sommes-nous' . NNBSP . '?' );
check( 'adds the narrow no-break space a question mark lacks', 'Pourquoi?', 'Pourquoi' . NNBSP . '?' );
check( 'binds a run of high punctuation as one', 'Vraiment ?!', 'Vraiment' . NNBSP . '?!' );
check( 'binds the colon with a no-break space', 'Siège : [VILLE]', 'Siège' . NBSP . ': [VILLE]' );
check( 'binds a colon that ends the text', 'Courriel :', 'Courriel' . NBSP . ':' );
check( 'leaves times, schemes and query strings alone', '12:30 https://x.org/?s=a', '12:30 https://x.org/?s=a' );
check( 'binds the spaces inside guillemets', '« bon premier ticket »', '«' . NBSP . 'bon premier ticket' . NBSP . '»' );
check( 'turns straight double quotes into guillemets', '"libre"', '«' . NBSP . 'libre' . NBSP . '»' );
check( 'curls apostrophes between letters', "l'association d'un", 'l’association d’un' );
check( 'binds the euro sign to its amount', '[MONTANT] €', '[MONTANT]' . NBSP . '€' );
check( 'groups thousands without joining separate numbers', '10 428 dons en 1901 2024', '10' . NNBSP . '428 dons en 1901 2024' );
check( 'binds the section mark to its number', '§ 04 — Contribuer', '§' . NBSP . '04 — Contribuer' );
check( 'binds the semicolon with a narrow no-break space', 'ceci ; cela', 'ceci' . NNBSP . '; cela' );

try {
	french_spacing( "Qui \xff ?" );
	fwrite( STDERR, "not ok - rejects text that is not valid UTF-8\n" );
	exit( 1 );
} catch ( \UnexpectedValueException $error ) {
	echo "ok - rejects text that is not valid UTF-8\n";
}
