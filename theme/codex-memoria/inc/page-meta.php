<?php
/**
 * Page metadata: the description and Open Graph tags search engines and link previews read.
 *
 * @package CodexMemoria
 */

namespace CodexMemoria\Meta;

defined( 'ABSPATH' ) || exit;

/**
 * Builds the meta tags of a page.
 *
 * @param page - title, description, url, type ('website' or 'article'), site name, locale and image URL ('' for none).
 * @returns The tags, one per line, attribute values HTML-escaped.
 */
function tags( array $page ): string {
	$properties = array(
		'og:type'        => $page['type'],
		'og:title'       => $page['title'],
		'og:description' => $page['description'],
		'og:url'         => $page['url'],
		'og:site_name'   => $page['site_name'],
		'og:locale'      => $page['locale'],
		'og:image'       => $page['image'],
	);

	$lines = array( meta( 'name', 'description', $page['description'] ) );
	foreach ( array_filter( $properties, static fn( string $value ): bool => '' !== $value ) as $property => $value ) {
		$lines[] = meta( 'property', $property, $value );
	}
	$lines[] = meta( 'name', 'twitter:card', 'summary' );

	return implode( "\n", $lines ) . "\n";
}

/**
 * @param attribute - Naming attribute, name or property.
 * @param key - Its value.
 * @param content - Tag content.
 */
function meta( string $attribute, string $key, string $content ): string {
	$escape = static fn( string $text ): string => htmlspecialchars( $text, ENT_QUOTES | ENT_HTML5, 'UTF-8' );
	return sprintf( '<meta %s="%s" content="%s">', $attribute, $escape( $key ), $escape( $content ) );
}

/**
 * Decodes the entities WordPress's texturize leaves in titles and excerpts, as the tags escape their content again.
 *
 * @param html - Rendered title or excerpt.
 */
function plain( string $html ): string {
	return trim( html_entity_decode( wp_strip_all_tags( $html ), ENT_QUOTES | ENT_HTML5, 'UTF-8' ) );
}

/**
 * Collects the metadata of a page or post.
 *
 * @param post_id - The queried page, or the posts page on the news index.
 * @returns The input of tags(): the excerpt describes the page, the tagline stands in for a page without one.
 */
function page_of( int $post_id ): array {
	$excerpt = has_excerpt( $post_id ) ? plain( get_the_excerpt( $post_id ) ) : '';
	return array(
		'type'        => 'post' === get_post_type( $post_id ) ? 'article' : 'website',
		'title'       => is_front_page() ? get_bloginfo( 'name' ) : plain( get_the_title( $post_id ) ),
		'description' => '' !== $excerpt ? $excerpt : get_bloginfo( 'description' ),
		'url'         => is_front_page() ? home_url( '/' ) : (string) get_permalink( $post_id ),
		'site_name'   => get_bloginfo( 'name' ),
		'locale'      => get_locale(),
		'image'       => get_site_icon_url( 512 ),
	);
}
