<?php
/**
 * Keeps account names private: core publishes each author's login slug through the users REST route, the users
 * sitemap and the author archives, which hands a password-guessing attack half of what it needs.
 *
 * @package CodexMemoria\Association
 */

namespace CodexMemoria\Association;

defined( 'ABSPATH' ) || exit;

// The routes core registers for users; the block editor reads them as a logged-in user, who keeps them.
const USER_ROUTES = array( '/wp/v2/users', '/wp/v2/users/(?P<id>[\d]+)', '/wp/v2/users/me' );

/**
 * Removes the users routes for visitors who cannot list users.
 *
 * @param endpoints - REST routes by pattern.
 * @returns The routes, without the users ones for such visitors.
 */
function hide_user_routes( array $endpoints ): array {
	if ( current_user_can( 'list_users' ) ) {
		return $endpoints;
	}

	return array_diff_key( $endpoints, array_flip( USER_ROUTES ) );
}

/**
 * Leaves the users out of the sitemap.
 *
 * @param provider - Sitemap provider being registered.
 * @param name - Its name.
 * @returns The provider, or false for the users one.
 */
function drop_users_sitemap( $provider, string $name ) {
	return 'users' === $name ? false : $provider;
}

/**
 * Answers 404 for author archives, including ?author=N, which core redirects to the login slug.
 */
function hide_author_archives(): void {
	if ( ! is_author() && ! isset( $_GET['author'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification -- read-only query test.
		return;
	}

	global $wp_query;
	$wp_query->set_404();
	status_header( 404 );
	nocache_headers();
}

/**
 * Signs public content with the association's name: the feed and oEmbed would otherwise print the author's display
 * name, which defaults to the login.
 *
 * @returns The site name.
 */
function association_as_author(): string {
	return get_bloginfo( 'name' );
}

/**
 * Points oEmbed's author at the association rather than at an author archive.
 *
 * @param data - oEmbed response fields.
 * @returns The fields, the author being the site.
 */
function association_in_oembed( array $data ): array {
	return array( 'author_name' => get_bloginfo( 'name' ), 'author_url' => home_url( '/' ) ) + $data;
}
