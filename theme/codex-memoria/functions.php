<?php
/**
 * Codex Memoria theme setup.
 *
 * @package CodexMemoria
 */

namespace CodexMemoria;

defined( 'ABSPATH' ) || exit;

require_once __DIR__ . '/inc/french-typography.php';
require_once __DIR__ . '/inc/page-contents.php';
require_once __DIR__ . '/inc/page-meta.php';

const CONTRAST_STORAGE_KEY = 'cm-contrast';

// Post types whose templates (page.html, single.html) set their content in a folio.
const FOLIO_POST_TYPES = array( 'page', 'post' );

// Blocks that render reader-facing prose; containers among them re-process their children, which the rules allow.
const FRENCH_TEXT_BLOCKS = array(
	'core/paragraph',
	'core/heading',
	'core/list-item',
	'core/button',
	'core/quote',
	'core/pullquote',
	'core/table',
	'core/details',
	'core/footnotes',
	'core/post-title',
	'core/post-excerpt',
	'core/query-title',
	'core/site-tagline',
	'core/navigation-link',
	'core/post-navigation-link',
	'core/breadcrumbs',
);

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
 * Opens the content of a folio page or post with its « Sur cette page » list.
 *
 * @param block_content - Rendered post content.
 * @param block - Parsed post-content block.
 * @param instance - Block instance, read for the post it renders.
 * @returns The content, preceded by the contents list when the queried post has enough linked sections.
 */
function prepend_page_contents( string $block_content, array $block, \WP_Block $instance ): string {
	// Query loops render post content too; only the queried post's own folio gets a list.
	$post_id = $instance->context['postId'] ?? null;
	if ( ! is_singular( FOLIO_POST_TYPES ) || is_front_page() || get_queried_object_id() !== $post_id ) {
		return $block_content;
	}

	$sections = Contents\sections( parse_blocks( get_post( $post_id )->post_content ), __NAMESPACE__ . '\Contents\first_tag_id' );

	return Contents\navigation( $sections ) . $block_content;
}
add_filter( 'render_block_core/post-content', __NAMESPACE__ . '\prepend_page_contents', 10, 3 );

const CONTRAST_TOGGLE_MODULE = 'codex-memoria/contrast-toggle';

// The contrast toggle's modules in assets/js, the entry first, each with the files its relative imports name.
const CONTRAST_MODULES = array(
	'contrast-toggle.js'     => array( 'contrast-controller.js', 'contrast-state.js', 'contrast-tooltip.js' ),
	'contrast-controller.js' => array( 'contrast-state.js' ),
	'contrast-state.js'      => array(),
	'contrast-tooltip.js'    => array(),
);

/**
 * @param file - File name in assets/js.
 * @returns The file's public URL.
 */
function script_module_url( string $file ): string {
	return get_stylesheet_directory_uri() . '/assets/js/' . $file;
}

/**
 * Enqueues the contrast toggle, each module it imports versioned by its own file.
 *
 * The imports stay relative, so node --test loads the files as they are. Each imported module is registered under the
 * URL a relative import resolves to: the import map then sends that URL on to the module's ?ver URL.
 */
function enqueue_contrast_toggle(): void {
	foreach ( CONTRAST_MODULES as $file => $imports ) {
		wp_register_script_module(
			array_key_first( CONTRAST_MODULES ) === $file ? CONTRAST_TOGGLE_MODULE : script_module_url( $file ),
			script_module_url( $file ),
			array_map( __NAMESPACE__ . '\script_module_url', $imports ),
			(string) filemtime( get_stylesheet_directory() . '/assets/js/' . $file )
		);
	}

	wp_enqueue_script_module( CONTRAST_TOGGLE_MODULE );
}
add_action( 'wp_enqueue_scripts', __NAMESPACE__ . '\enqueue_contrast_toggle' );

/**
 * Applies the stored contrast choice before first paint, so the page never flashes the other mode.
 */
function print_contrast_preload(): void {
	printf(
		"<script>try{var v=localStorage.getItem(%s);if(v){document.documentElement.dataset.contrast=v;}}catch(e){}</script>\n",
		wp_json_encode( CONTRAST_STORAGE_KEY )
	);
}
add_action( 'wp_head', __NAMESPACE__ . '\print_contrast_preload', 1 );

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
 * Prints the description and Open Graph tags of pages, posts and the news index; archives, search and 404 have none.
 */
function print_page_meta(): void {
	if ( ! is_singular() && ! is_home() ) {
		return;
	}

	echo Meta\tags( Meta\page_of( is_home() ? (int) get_option( 'page_for_posts' ) : get_queried_object_id() ) ); // phpcs:ignore WordPress.Security.EscapeOutput -- tags() escapes every value.
}
add_action( 'wp_head', __NAMESPACE__ . '\print_page_meta', 3 );

/**
 * Prints the no-script stylesheet: the overlay menu and the contrast toggle need script modules.
 */
function print_no_script_styles(): void {
	$path = get_stylesheet_directory() . '/assets/css/no-script.css';
	$url  = add_query_arg( 'ver', (string) filemtime( $path ), get_stylesheet_directory_uri() . '/assets/css/no-script.css' );

	printf( "<noscript><link rel=\"stylesheet\" href=\"%s\"></noscript>\n", esc_url( $url ) );
}
add_action( 'wp_head', __NAMESPACE__ . '\print_no_script_styles', 20 );

/**
 * Removes core's emoji loader and its feed and email rewriting: all load images from s.w.org, a third-party host.
 */
function disable_emoji(): void {
	remove_action( 'wp_head', 'print_emoji_detection_script', 7 );
	remove_action( 'embed_head', 'print_emoji_detection_script' );
	// Core's opt-out: wp_enqueue_emoji_styles() adds no styles while this deprecated printer is unhooked.
	remove_action( 'wp_print_styles', 'print_emoji_styles' );
	remove_filter( 'the_content_feed', 'wp_staticize_emoji' );
	remove_filter( 'comment_text_rss', 'wp_staticize_emoji' );
	remove_filter( 'wp_mail', 'wp_staticize_emoji_for_email' );
}
add_action( 'init', __NAMESPACE__ . '\disable_emoji' );

/**
 * Applies French typography to the rendered markup of prose blocks.
 *
 * @param block_content - Rendered markup of the block.
 * @param block - Parsed block, read for its name.
 * @returns The markup with French spacing when the block renders prose, unchanged otherwise.
 */
function apply_french_spacing( string $block_content, array $block ): string {
	if ( ! in_array( $block['blockName'], FRENCH_TEXT_BLOCKS, true ) ) {
		return $block_content;
	}

	return Typography\apply_to_html( $block_content );
}

/**
 * Hooks French typography into block rendering when the site speaks French.
 */
function register_french_typography(): void {
	if ( ! str_starts_with( get_locale(), 'fr' ) ) {
		return;
	}

	add_filter( 'render_block', __NAMESPACE__ . '\apply_french_spacing', 10, 2 );
}
add_action( 'after_setup_theme', __NAMESPACE__ . '\register_french_typography' );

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
