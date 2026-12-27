<?php
/**
 * Page metadata tags: description first, Open Graph values escaped, empty values left out. Exits 1 on the first
 * failure.
 *
 * Usage: php tests/page-meta.test.php
 */

namespace CodexMemoria\Meta;

define( 'ABSPATH', __DIR__ );
require dirname( __DIR__ ) . '/theme/codex-memoria/inc/page-meta.php';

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

$page  = array(
	'type'        => 'website',
	'title'       => 'L\'association « Codex »',
	'description' => 'Logiciels libres & sans pub',
	'url'         => 'https://codex-memoria.fr/association/',
	'site_name'   => 'Codex Memoria',
	'locale'      => 'fr_FR',
	'image'       => '',
);
$lines = explode( "\n", trim( tags( $page ) ) );

check( 'opens with the description', $lines[0], '<meta name="description" content="Logiciels libres &amp; sans pub">' );
check( 'escapes quotes in values', $lines[2], '<meta property="og:title" content="L&apos;association « Codex »">' );
check( 'leaves out an empty image', count( preg_grep( '/og:image/', $lines ) ), 0 );
check( 'closes with a summary card', end( $lines ), '<meta name="twitter:card" content="summary">' );
check( 'prints the image when there is one', str_contains( tags( array( 'image' => 'https://codex-memoria.fr/icon.png' ) + $page ), '<meta property="og:image" content="https://codex-memoria.fr/icon.png">' ), true );
