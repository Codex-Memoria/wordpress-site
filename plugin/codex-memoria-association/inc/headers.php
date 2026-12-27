<?php
/**
 * Security headers of public pages; the host already sends HSTS.
 *
 * A Content-Security-Policy is left out: core prints inline scripts (script module import map, emoji-free settings)
 * that a strict policy would need nonces for.
 *
 * @package CodexMemoria\Association
 */

namespace CodexMemoria\Association;

defined( 'ABSPATH' ) || exit;

const SECURITY_HEADERS = array(
	'X-Content-Type-Options' => 'nosniff',
	'Referrer-Policy'        => 'strict-origin-when-cross-origin',
	'X-Frame-Options'        => 'SAMEORIGIN',
	'Permissions-Policy'     => 'camera=(), microphone=(), geolocation=()',
);

/**
 * Sends the security headers and withholds the PHP version PHP announces.
 */
function send_security_headers(): void {
	foreach ( SECURITY_HEADERS as $name => $value ) {
		header( "{$name}: {$value}" );
	}
	header_remove( 'X-Powered-By' );
}
