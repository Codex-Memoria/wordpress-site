<?php
/**
 * Title: Contrast toggle
 * Slug: codex-memoria/contrast-toggle
 * Categories: codex-memoria
 * Inserter: no
 * Description: Button switching the high-contrast mode, wired by assets/js/contrast-toggle.js.
 *
 * @package CodexMemoria
 */

defined( 'ABSPATH' ) || exit;
?>
<!-- wp:html -->
<button type="button" class="cm-contrast-toggle" aria-pressed="false" data-storage-key="<?php echo esc_attr( CodexMemoria\CONTRAST_STORAGE_KEY ); ?>"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"></circle><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"></path></svg><span class="cm-contrast-toggle__label"><?php esc_html_e( 'Contraste renforcé', 'codex-memoria' ); ?></span></button>
<!-- /wp:html -->
