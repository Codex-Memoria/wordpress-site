<?php
/**
 * Title: Illustration · journal vide
 * Slug: codex-memoria/illustration-journal-empty
 * Categories: codex-memoria
 * Inserter: no
 * Description: Ruled page with no written line and a cursor, under the empty news state. Decorative.
 *
 * @package CodexMemoria
 */

defined( 'ABSPATH' ) || exit;

// Inlined, not an <img>: the drawing's classes take their colour from the active colour mode (style.css).
$codex_memoria_illustration = file_get_contents( get_stylesheet_directory() . '/assets/images/illustrations/journal-empty.svg' );
?>
<!-- wp:html -->
<div class="cm-illustration cm-illustration--empty-state" style="--cm-illustration-width:240px"><?php echo $codex_memoria_illustration; // phpcs:ignore WordPress.Security.EscapeOutput -- trusted theme asset. ?></div>
<!-- /wp:html -->
