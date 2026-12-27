<?php
/**
 * Google Search Console: the tag that proves the association owns the site.
 *
 * @package CodexMemoria\Association
 */

namespace CodexMemoria\Association;

defined( 'ABSPATH' ) || exit;

/**
 * Builds the verification tag.
 *
 * @param code - Code Search Console gives, without its tag.
 * @returns The meta tag, or an empty string when no code is set.
 */
function verification_tag( string $code ): string {
	if ( '' === $code ) {
		return '';
	}

	return sprintf( "<meta name=\"google-site-verification\" content=\"%s\">\n", htmlspecialchars( $code, ENT_QUOTES | ENT_HTML5, 'UTF-8' ) );
}

/**
 * Prints the tag on the front page, the only page Search Console reads it from.
 */
function print_verification_tag(): void {
	if ( ! is_front_page() ) {
		return;
	}

	echo verification_tag( stored_values()['google_site_verification'] ?? '' ); // phpcs:ignore WordPress.Security.EscapeOutput -- verification_tag() escapes the code.
}
