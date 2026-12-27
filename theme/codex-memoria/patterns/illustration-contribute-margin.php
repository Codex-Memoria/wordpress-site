<?php
/**
 * Title: Illustration · marge annotée
 * Slug: codex-memoria/illustration-contribute-margin
 * Categories: codex-memoria
 * Inserter: no
 * Description: Page of code whose margin carries a bug mark, a translation, a test tick, a note and a brace, beside the contribute lead from 1280px. Decorative.
 *
 * @package CodexMemoria
 */

defined( 'ABSPATH' ) || exit;

// Inlined, not an <img>: the drawing's classes take their colour from the active colour mode (style.css).
$codex_memoria_illustration = file_get_contents( get_stylesheet_directory() . '/assets/images/illustrations/contribute-margin.svg' );
?>
<!-- wp:html -->
<div class="cm-illustration cm-illustration--aside alignright" style="--cm-illustration-width:400px"><?php echo $codex_memoria_illustration; // phpcs:ignore WordPress.Security.EscapeOutput -- trusted theme asset. ?></div>
<!-- /wp:html -->
