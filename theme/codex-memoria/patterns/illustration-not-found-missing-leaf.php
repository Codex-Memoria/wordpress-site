<?php
/**
 * Title: Illustration · feuillet manquant
 * Slug: codex-memoria/illustration-not-found-missing-leaf
 * Categories: codex-memoria
 * Inserter: no
 * Description: Gutter that skips a leaf, with a dashed empty leaf in its place, beside the 404 message from 1280px. Decorative.
 *
 * @package CodexMemoria
 */

defined( 'ABSPATH' ) || exit;

// Inlined, not an <img>: the drawing's classes take their colour from the active colour mode (style.css).
$codex_memoria_illustration = file_get_contents( get_stylesheet_directory() . '/assets/images/illustrations/not-found-missing-leaf.svg' );
?>
<!-- wp:html -->
<div class="cm-illustration cm-illustration--aside alignright" style="--cm-illustration-width:360px"><?php echo $codex_memoria_illustration; // phpcs:ignore WordPress.Security.EscapeOutput -- trusted theme asset. ?></div>
<!-- /wp:html -->
