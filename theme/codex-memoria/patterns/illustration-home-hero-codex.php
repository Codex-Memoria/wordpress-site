<?php
/**
 * Title: Illustration · codex ouvert
 * Slug: codex-memoria/illustration-home-hero-codex
 * Categories: codex-memoria
 * Inserter: no
 * Description: Open book of numbered code held by two braces, beside the home manifesto from 1280px. Decorative.
 *
 * @package CodexMemoria
 */

defined( 'ABSPATH' ) || exit;

// Inlined, not an <img>: the drawing's classes take their colour from the active colour mode (style.css).
$codex_memoria_illustration = file_get_contents( get_stylesheet_directory() . '/assets/images/illustrations/home-hero-codex.svg' );
?>
<!-- wp:html -->
<div class="cm-illustration cm-illustration--aside cm-illustration--hero alignright" style="--cm-illustration-width:440px"><?php echo $codex_memoria_illustration; // phpcs:ignore WordPress.Security.EscapeOutput -- trusted theme asset. ?></div>
<!-- /wp:html -->
