<?php
/**
 * Title: News row
 * Slug: codex-memoria/news-item
 * Categories: codex-memoria
 * Inserter: no
 * Description: One news row (date, category, title) for a post template.
 *
 * @package CodexMemoria
 */

defined( 'ABSPATH' ) || exit;
?>
<!-- wp:group {"style":{"spacing":{"blockGap":"8px 32px"}},"layout":{"type":"flex","flexWrap":"wrap","verticalAlignment":"baseline"}} -->
<div class="wp-block-group">
	<!-- wp:post-date {"format":"d/m/Y","style":{"layout":{"selfStretch":"fixed","flexSize":"120px"}}} /-->
	<!-- wp:post-terms {"term":"category","textColor":"primary","style":{"layout":{"selfStretch":"fixed","flexSize":"160px"}}} /-->
	<!-- wp:post-title {"isLink":true,"level":3,"style":{"typography":{"fontWeight":"500"},"elements":{"link":{"color":{"text":"var:preset|color|contrast"}}}},"fontSize":"large"} /-->
</div>
<!-- /wp:group -->
