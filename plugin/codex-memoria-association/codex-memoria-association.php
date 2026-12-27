<?php
/**
 * Plugin Name: Codex Memoria — Association
 * Description: Réglages › Association : courriel, liens d'adhésion et de don, adresses GitHub, documents officiels. Les pages et le thème les affichent là où ils écrivent {{association:clé}}. Ajoute aussi les en-têtes de sécurité des pages publiques, la balise de validation Google Search Console, et garde privés les identifiants des comptes.
 * Version: 1.2.0
 * Requires at least: 7.1
 * Requires PHP: 8.1
 * Author: Codex Memoria
 * License: GNU Affero General Public License v3
 * License URI: https://www.gnu.org/licenses/agpl-3.0.html
 * Text Domain: codex-memoria-association
 *
 * @package CodexMemoria\Association
 */

namespace CodexMemoria\Association;

defined( 'ABSPATH' ) || exit;

require_once __DIR__ . '/inc/values.php';
require_once __DIR__ . '/inc/settings.php';
require_once __DIR__ . '/inc/headers.php';
require_once __DIR__ . '/inc/accounts.php';
require_once __DIR__ . '/inc/search-console.php';

/**
 * Writes the stored values into a rendered block, or leaves the block out when one of its values is empty, and leaves
 * out a list or button group whose items all went.
 *
 * Runs before the theme's French typography (priority 10), so the values get its spacing too.
 *
 * @param block_content - Rendered block markup.
 * @param block - Parsed block, read for its name.
 * @returns The filled markup, or an empty string.
 */
function fill_block( string $block_content, array $block ): string {
	if ( is_emptied( (string) $block['blockName'], $block_content ) ) {
		return '';
	}
	if ( ! str_contains( $block_content, '{{association' ) ) {
		return $block_content;
	}

	return fill( $block_content, stored_values() ) ?? '';
}
add_filter( 'render_block', __NAMESPACE__ . '\fill_block', 5, 2 );

add_action( 'wp_head', __NAMESPACE__ . '\print_verification_tag', 1 );
add_action( 'send_headers', __NAMESPACE__ . '\send_security_headers' );
add_filter( 'rest_endpoints', __NAMESPACE__ . '\hide_user_routes' );
add_filter( 'wp_sitemaps_add_provider', __NAMESPACE__ . '\drop_users_sitemap', 10, 2 );
// Before redirect_canonical (priority 10), which sends ?author=N to the archive named after the login.
add_action( 'template_redirect', __NAMESPACE__ . '\hide_author_archives', 0 );
add_filter( 'the_author', __NAMESPACE__ . '\association_as_author' );
add_filter( 'oembed_response_data', __NAMESPACE__ . '\association_in_oembed' );
add_action( 'init', __NAMESPACE__ . '\register_option' );
add_action( 'admin_init', __NAMESPACE__ . '\register_form' );
add_action( 'admin_menu', __NAMESPACE__ . '\add_page' );
