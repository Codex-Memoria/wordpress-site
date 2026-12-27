<?php
/**
 * Title: Logo mark
 * Slug: codex-memoria/logo-mark
 * Categories: codex-memoria
 * Inserter: no
 * Description: Seahorse mark alone, linking to the home page.
 *
 * @package CodexMemoria
 */

defined( 'ABSPATH' ) || exit;

$codex_memoria_mark = file_get_contents( get_stylesheet_directory() . '/assets/images/mark.svg' );
?>
<!-- wp:html -->
<a class="cm-logo cm-logo--mark" href="<?php echo esc_url( home_url( '/' ) ); ?>" aria-label="<?php esc_attr_e( 'Codex Memoria — accueil', 'codex-memoria' ); ?>"><?php echo $codex_memoria_mark; // phpcs:ignore WordPress.Security.EscapeOutput -- trusted theme asset. ?></a>
<!-- /wp:html -->
