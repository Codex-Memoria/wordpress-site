<?php
/**
 * Title: Illustration · modèle de l’association
 * Slug: codex-memoria/illustration-home-association-model
 * Categories: codex-memoria
 * Inserter: no
 * Description: Loop from members and donors to the association, its free apps and everyone, beside the barred advertising loop; the caption is its text alternative, for the ink band.
 *
 * @package CodexMemoria
 */

defined( 'ABSPATH' ) || exit;

// Inlined, not an <img>: the drawing's classes take their colour from the active colour mode (style.css).
$codex_memoria_illustration = file_get_contents( get_stylesheet_directory() . '/assets/images/illustrations/home-association-model.svg' );
?>
<!-- wp:html -->
<figure class="cm-illustration" style="--cm-illustration-width:480px">
<?php echo $codex_memoria_illustration; // phpcs:ignore WordPress.Security.EscapeOutput -- trusted theme asset. ?>
<figcaption>Le modèle de l’association, en boucle&nbsp;: les membres et les donateurs financent l’association, qui développe des applications libres rendues à tous, et chacun peut devenir membre. À côté, la boucle de la publicité et de la revente de données est barrée.</figcaption>
</figure>
<!-- /wp:html -->
