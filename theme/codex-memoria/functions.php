<?php
/**
 * Codex Memoria theme setup.
 *
 * @package CodexMemoria
 */

namespace CodexMemoria;

defined( 'ABSPATH' ) || exit;

// Post types whose templates (page.html, single.html) set their content in a folio.
const FOLIO_POST_TYPES = array( 'page', 'post' );

/**
 * Enqueues the child stylesheet, which block themes do not load on their own, after the parent's so it wins equal-specificity rules.
 */
function enqueue_styles(): void {
	$path = get_stylesheet_directory() . '/style.css';

	wp_enqueue_style( 'codex-memoria', get_stylesheet_uri(), array( 'twentytwentyfive-style' ), (string) filemtime( $path ) );
}
add_action( 'wp_enqueue_scripts', __NAMESPACE__ . '\enqueue_styles' );

/**
 * Loads style.css in the editors, so block styles and colour modes look as they do on the site.
 */
function add_editor_styles(): void {
	add_editor_style( 'style.css' );
}
add_action( 'after_setup_theme', __NAMESPACE__ . '\add_editor_styles' );

/**
 * Gives the post editor the folio's wide size. Pages and posts open in the editor without their template, so without
 * the .cm-folio that sets it on the site; the front page keeps the 1200px of its full-width bands.
 *
 * @param settings - Block editor settings.
 * @param context - Editor context, read for the edited post.
 * @returns The settings, with the folio wide size when a page or post other than the front page is edited.
 */
function add_folio_wide_size_to_editor( array $settings, \WP_Block_Editor_Context $context ): array {
	$post = $context->post;
	if ( ! $post instanceof \WP_Post || ! in_array( $post->post_type, FOLIO_POST_TYPES, true ) || (int) get_option( 'page_on_front' ) === $post->ID ) {
		return $settings;
	}

	$settings['styles'][] = array( 'css' => '.editor-styles-wrapper { --wp--style--global--wide-size: var(--cm-folio-wide); }' );

	return $settings;
}
add_filter( 'block_editor_settings_all', __NAMESPACE__ . '\add_folio_wide_size_to_editor', 10, 2 );

/**
 * Appends the SVG favicon, which follows the colour scheme, to core's PNG site icons; Safari and touch icons keep the PNGs.
 *
 * @param tags - Site icon tags printed by core.
 * @returns The tags with the SVG favicon appended.
 */
function add_svg_favicon( array $tags ): array {
	$tags[] = sprintf(
		'<link rel="icon" href="%s" type="image/svg+xml" sizes="any" />',
		esc_url( get_stylesheet_directory_uri() . '/assets/images/favicon.svg' )
	);

	return $tags;
}
add_filter( 'site_icon_meta_tags', __NAMESPACE__ . '\add_svg_favicon' );

/**
 * Tints the mobile browser chrome with the page background of each colour scheme: the base token of theme.json and of the dark block in style.css.
 */
function print_theme_color(): void {
	echo '<meta name="theme-color" content="#F3F6F7" media="(prefers-color-scheme: light)">' . "\n";
	echo '<meta name="theme-color" content="#0D1A26" media="(prefers-color-scheme: dark)">' . "\n";
}
add_action( 'wp_head', __NAMESPACE__ . '\print_theme_color', 2 );

/**
 * Registers the identity's block styles; their look lives in style.css.
 */
function register_block_styles(): void {
	$styles = array(
		'core/paragraph'    => array(
			'rubric' => __( 'Rubrique', 'codex-memoria' ),
			'tag'    => __( 'Étiquette', 'codex-memoria' ),
			'arrow'  => __( 'Lien fléché', 'codex-memoria' ),
			'label'  => __( 'Mention', 'codex-memoria' ),
		),
		'core/group'        => array(
			'card'   => __( 'Carte', 'codex-memoria' ),
			'gutter' => __( 'Marge numérotée', 'codex-memoria' ),
		),
		'core/list'         => array(
			'rows'  => __( 'Lignes', 'codex-memoria' ),
			'links' => __( 'Liens en lignes', 'codex-memoria' ),
		),
		'core/heading'      => array(
			'section' => __( 'Section numérotée (§)', 'codex-memoria' ),
		),
		'core/social-links' => array(
			'text' => __( 'Liens texte', 'codex-memoria' ),
		),
	);

	foreach ( $styles as $block => $variants ) {
		foreach ( $variants as $name => $label ) {
			register_block_style( $block, array( 'name' => $name, 'label' => $label ) );
		}
	}
}
add_action( 'init', __NAMESPACE__ . '\register_block_styles' );

/**
 * Gives pages an excerpt field: project cards show it under the title of each child page of « Projets ».
 */
function add_page_excerpts(): void {
	add_post_type_support( 'page', 'excerpt' );
}
add_action( 'init', __NAMESPACE__ . '\add_page_excerpts' );

/**
 * Registers the pattern category used by the theme's patterns.
 */
function register_pattern_category(): void {
	register_block_pattern_category( 'codex-memoria', array( 'label' => 'Codex Memoria' ) );
}
add_action( 'init', __NAMESPACE__ . '\register_pattern_category' );
