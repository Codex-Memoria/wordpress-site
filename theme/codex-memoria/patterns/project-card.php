<?php
/**
 * Title: Project card
 * Slug: codex-memoria/project-card
 * Categories: codex-memoria
 * Inserter: no
 * Description: One project card for a post template listing project pages: the page's featured image as app icon, the title and the licence, then the excerpt.
 *
 * @package CodexMemoria
 */

defined( 'ABSPATH' ) || exit;
?>
<!-- wp:group {"className":"is-style-card","style":{"spacing":{"blockGap":"16px"},"dimensions":{"minHeight":"100%"}},"layout":{"type":"flex","orientation":"vertical"}} -->
<div class="wp-block-group is-style-card" style="min-height:100%">
	<!-- wp:group {"style":{"spacing":{"blockGap":"16px"}},"layout":{"type":"flex","flexWrap":"nowrap","verticalAlignment":"center"}} -->
	<div class="wp-block-group">
		<!-- wp:post-featured-image {"width":"56px","height":"56px","scale":"cover","style":{"border":{"radius":"12px"}}} /-->

		<!-- wp:group {"style":{"spacing":{"blockGap":"4px"}},"layout":{"type":"flex","orientation":"vertical"}} -->
		<div class="wp-block-group">
			<!-- wp:post-title {"isLink":true,"level":3,"style":{"elements":{"link":{"color":{"text":"var:preset|color|contrast"}}}}} /-->

			<!-- wp:paragraph {"className":"is-style-label"} -->
			<p class="is-style-label">Licence GNU AGPL-3.0</p>
			<!-- /wp:paragraph -->
		</div>
		<!-- /wp:group -->
	</div>
	<!-- /wp:group -->

	<!-- wp:post-excerpt {"textColor":"soft","excerptLength":30} /-->
</div>
<!-- /wp:group -->
