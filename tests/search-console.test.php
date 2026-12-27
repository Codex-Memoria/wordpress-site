<?php
/**
 * Search Console tag: built from the stored code, on the front page only. Exits 1 on the first failure.
 *
 * Usage: php tests/search-console.test.php
 */

namespace CodexMemoria\Association;

define( 'ABSPATH', __DIR__ );

$front_page = true;
$stored     = array();

/**
 * Stands in for WordPress: whether the front page is being rendered.
 */
function is_front_page(): bool {
	return $GLOBALS['front_page'];
}

/**
 * Stands in for the settings: the stored association values.
 */
function stored_values(): array {
	return $GLOBALS['stored'];
}

require dirname( __DIR__ ) . '/plugin/codex-memoria-association/inc/search-console.php';

/**
 * Prints ok, or the mismatch and exits 1.
 *
 * @param name - Behaviour under test.
 * @param got - Actual value.
 * @param want - Expected value.
 */
function check( string $name, string $got, string $want ): void {
	if ( $got !== $want ) {
		fwrite( STDERR, sprintf( "not ok - %s\n  want: %s\n  got:  %s\n", $name, $want, $got ) );
		exit( 1 );
	}
	echo "ok - {$name}\n";
}

/**
 * Returns what the page head receives.
 */
function printed(): string {
	ob_start();
	print_verification_tag();

	return ob_get_clean();
}

check( 'escapes the code it writes', verification_tag( 'a"><script>' ), "<meta name=\"google-site-verification\" content=\"a&quot;&gt;&lt;script&gt;\">\n" );
check( 'prints nothing while no code is set', printed(), '' );

$stored = array( 'google_site_verification' => 'abc-123' );
check( 'prints the stored code on the front page', printed(), "<meta name=\"google-site-verification\" content=\"abc-123\">\n" );

$front_page = false;
check( 'prints nothing on the other pages', printed(), '' );
