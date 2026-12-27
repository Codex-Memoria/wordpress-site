<?php
/**
 * Title: Illustration · où va votre argent
 * Slug: codex-memoria/illustration-funding-flow
 * Categories: codex-memoria
 * Inserter: no
 * Description: Memberships and donations flowing through the association to hosting, store developer accounts and development tools, without proportions; the caption, the figure's text alternative, lists the three items.
 *
 * @package CodexMemoria
 */

defined( 'ABSPATH' ) || exit;

// Inlined, not an <img>: the drawing's classes take their colour from the active colour mode (style.css).
$codex_memoria_illustration = file_get_contents( get_stylesheet_directory() . '/assets/images/illustrations/funding-flow.svg' );
?>
<!-- wp:html -->
<figure class="cm-illustration" style="--cm-illustration-width:560px">
<?php echo $codex_memoria_illustration; // phpcs:ignore WordPress.Security.EscapeOutput -- trusted theme asset. ?>
<figcaption>
<p>Les adhésions et les dons alimentent l’association, qui les consacre à trois postes&nbsp;:</p>
<ol class="wp-block-list">
<li>l’hébergement&#8239;;</li>
<li>les comptes développeur des magasins d’applications&#8239;;</li>
<li>les outils de développement.</li>
</ol>
<p>Le schéma ne représente pas de proportions.</p>
</figcaption>
</figure>
<!-- /wp:html -->
