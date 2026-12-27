<?php
/**
 * Title: Actualités à venir
 * Slug: codex-memoria/empty-news
 * Categories: codex-memoria
 * Inserter: no
 * Description: Empty state of a news query: where to follow the association until the first post is published.
 *
 * @package CodexMemoria
 */

defined( 'ABSPATH' ) || exit;
?>
<!-- wp:group {"className":"is-style-card","style":{"spacing":{"blockGap":"16px"}}} -->
<div class="wp-block-group is-style-card">
	<!-- wp:paragraph -->
	<p>Aucune actualité pour le moment.</p>
	<!-- /wp:paragraph -->

	<!-- wp:list {"className":"is-style-links"} -->
	<ul class="wp-block-list is-style-links">
		<!-- wp:list-item -->
		<li><a href="/feed/">S'abonner au flux RSS</a></li>
		<!-- /wp:list-item -->

		<!-- wp:list-item -->
		<li><a href="/association/#principes">Lire nos principes</a></li>
		<!-- /wp:list-item -->
	</ul>
	<!-- /wp:list -->
</div>
<!-- /wp:group -->
