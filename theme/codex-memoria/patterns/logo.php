<?php
/**
 * Title: Logo
 * Slug: codex-memoria/logo
 * Categories: codex-memoria
 * Inserter: no
 * Description: Horizontal logo linking to the home page, painted from the palette.
 *
 * @package CodexMemoria
 */

defined( 'ABSPATH' ) || exit;

// Inlined, not an <img>: the SVG classes take their fill from the active color mode.
$codex_memoria_logo = file_get_contents( get_stylesheet_directory() . '/assets/images/logo.svg' );
?>
<!-- wp:html -->
<a class="cm-logo" href="<?php echo esc_url( home_url( '/' ) ); ?>" aria-label="<?php esc_attr_e( 'Codex Memoria — accueil', 'codex-memoria' ); ?>"><?php echo $codex_memoria_logo; // phpcs:ignore WordPress.Security.EscapeOutput -- trusted theme asset. ?></a>
<!-- /wp:html -->
