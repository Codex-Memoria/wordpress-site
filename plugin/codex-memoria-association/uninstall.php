<?php
/**
 * Removes the stored association values when the plugin is deleted from Plugins.
 *
 * @package CodexMemoria\Association
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

delete_option( 'codex_memoria_association' );
