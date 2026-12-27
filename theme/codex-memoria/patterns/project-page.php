<?php
/**
 * Title: Page projet
 * Slug: codex-memoria/project-page
 * Categories: codex-memoria
 * Block Types: core/post-content
 * Post Types: page
 * Description: Fiche d'une application : présentation, fonctionnalités, téléchargements, code et licence. À créer comme sous-page de « Projets ».
 *
 * @package CodexMemoria
 */

defined( 'ABSPATH' ) || exit;
?>
<!-- wp:group {"style":{"spacing":{"blockGap":"24px"}},"layout":{"type":"constrained"}} -->
<div class="wp-block-group">
	<!-- wp:paragraph {"fontSize":"large","textColor":"soft"} -->
	<p class="has-soft-color has-text-color has-large-font-size">[Ce que fait l'application, dit simplement, en une ou deux phrases que tout le monde comprend.]</p>
	<!-- /wp:paragraph -->

	<!-- wp:group {"style":{"spacing":{"blockGap":"8px"}},"layout":{"type":"flex","flexWrap":"wrap"}} -->
	<div class="wp-block-group">
		<!-- wp:paragraph {"className":"is-style-tag"} -->
		<p class="is-style-tag">v[X.Y.Z]</p>
		<!-- /wp:paragraph -->

		<!-- wp:paragraph {"className":"is-style-tag"} -->
		<p class="is-style-tag">GNU AGPL-3.0</p>
		<!-- /wp:paragraph -->

		<!-- wp:paragraph {"className":"is-style-tag"} -->
		<p class="is-style-tag">Sans pub · sans pistage</p>
		<!-- /wp:paragraph -->
	</div>
	<!-- /wp:group -->

	<!-- wp:buttons -->
	<div class="wp-block-buttons">
		<!-- wp:button -->
		<div class="wp-block-button"><a class="wp-block-button__link wp-element-button" href="#telecharger">Télécharger</a></div>
		<!-- /wp:button -->

		<!-- wp:button {"className":"is-style-outline"} -->
		<div class="wp-block-button is-style-outline"><a class="wp-block-button__link wp-element-button" href="[URL du dépôt]">Code source</a></div>
		<!-- /wp:button -->
	</div>
	<!-- /wp:buttons -->
</div>
<!-- /wp:group -->

<!-- wp:group {"align":"wide","style":{"spacing":{"margin":{"top":"var:preset|spacing|60"},"blockGap":"24px"}},"layout":{"type":"constrained","justifyContent":"left"}} -->
<div class="wp-block-group alignwide" style="margin-top:var(--wp--preset--spacing--60)">
	<!-- wp:heading {"className":"is-style-section","anchor":"fonctionnalites"} -->
	<h2 class="wp-block-heading is-style-section" id="fonctionnalites">Fonctionnalités</h2>
	<!-- /wp:heading -->

	<!-- wp:group {"align":"wide","style":{"spacing":{"blockGap":"24px"}},"layout":{"type":"grid","columnCount":2,"minimumColumnWidth":"18rem"}} -->
	<div class="wp-block-group alignwide">
		<!-- wp:group {"className":"is-style-card","style":{"spacing":{"blockGap":"8px"}},"layout":{"type":"flex","orientation":"vertical"}} -->
		<div class="wp-block-group is-style-card">
			<!-- wp:heading {"level":3,"fontSize":"large"} -->
			<h3 class="wp-block-heading has-large-font-size">[Fonctionnalité]</h3>
			<!-- /wp:heading -->

			<!-- wp:paragraph {"textColor":"soft"} -->
			<p class="has-soft-color has-text-color">[Ce qu'elle permet de faire, en une phrase.]</p>
			<!-- /wp:paragraph -->
		</div>
		<!-- /wp:group -->

		<!-- wp:group {"className":"is-style-card","style":{"spacing":{"blockGap":"8px"}},"layout":{"type":"flex","orientation":"vertical"}} -->
		<div class="wp-block-group is-style-card">
			<!-- wp:heading {"level":3,"fontSize":"large"} -->
			<h3 class="wp-block-heading has-large-font-size">[Fonctionnalité]</h3>
			<!-- /wp:heading -->

			<!-- wp:paragraph {"textColor":"soft"} -->
			<p class="has-soft-color has-text-color">[Ce qu'elle permet de faire, en une phrase.]</p>
			<!-- /wp:paragraph -->
		</div>
		<!-- /wp:group -->

		<!-- wp:group {"className":"is-style-card","style":{"spacing":{"blockGap":"8px"}},"layout":{"type":"flex","orientation":"vertical"}} -->
		<div class="wp-block-group is-style-card">
			<!-- wp:heading {"level":3,"fontSize":"large"} -->
			<h3 class="wp-block-heading has-large-font-size">[Fonctionnalité]</h3>
			<!-- /wp:heading -->

			<!-- wp:paragraph {"textColor":"soft"} -->
			<p class="has-soft-color has-text-color">[Ce qu'elle permet de faire, en une phrase.]</p>
			<!-- /wp:paragraph -->
		</div>
		<!-- /wp:group -->

		<!-- wp:group {"className":"is-style-card","style":{"spacing":{"blockGap":"8px"}},"layout":{"type":"flex","orientation":"vertical"}} -->
		<div class="wp-block-group is-style-card">
			<!-- wp:heading {"level":3,"fontSize":"large"} -->
			<h3 class="wp-block-heading has-large-font-size">[Fonctionnalité]</h3>
			<!-- /wp:heading -->

			<!-- wp:paragraph {"textColor":"soft"} -->
			<p class="has-soft-color has-text-color">[Ce qu'elle permet de faire, en une phrase.]</p>
			<!-- /wp:paragraph -->
		</div>
		<!-- /wp:group -->
	</div>
	<!-- /wp:group -->
</div>
<!-- /wp:group -->

<!-- wp:group {"anchor":"telecharger","style":{"spacing":{"margin":{"top":"var:preset|spacing|60"},"blockGap":"24px"}},"layout":{"type":"constrained"}} -->
<div id="telecharger" class="wp-block-group" style="margin-top:var(--wp--preset--spacing--60)">
	<!-- wp:heading {"className":"is-style-section"} -->
	<h2 class="wp-block-heading is-style-section">Télécharger</h2>
	<!-- /wp:heading -->

	<!-- wp:table {"hasFixedLayout":true} -->
	<figure class="wp-block-table"><table class="has-fixed-layout"><thead><tr><th>Plateforme</th><th>Où l'obtenir</th></tr></thead><tbody><tr><td>Android</td><td><a href="[URL]">F-Droid</a> · <a href="[URL]">Google Play</a></td></tr><tr><td>Linux</td><td><a href="[URL]">Flathub</a></td></tr><tr><td>Web</td><td><a href="[URL]">[Adresse de l'application]</a></td></tr></tbody></table></figure>
	<!-- /wp:table -->
</div>
<!-- /wp:group -->

<!-- wp:group {"style":{"spacing":{"margin":{"top":"var:preset|spacing|60"},"blockGap":"24px"}},"layout":{"type":"constrained"}} -->
<div class="wp-block-group" style="margin-top:var(--wp--preset--spacing--60)">
	<!-- wp:heading {"className":"is-style-section","anchor":"code"} -->
	<h2 class="wp-block-heading is-style-section" id="code">Code et communauté</h2>
	<!-- /wp:heading -->

	<!-- wp:list {"className":"is-style-rows"} -->
	<ul class="wp-block-list is-style-rows">
		<!-- wp:list-item -->
		<li><a href="[URL du dépôt]">Code source</a></li>
		<!-- /wp:list-item -->

		<!-- wp:list-item -->
		<li><a href="[URL]">Documentation</a></li>
		<!-- /wp:list-item -->

		<!-- wp:list-item -->
		<li><a href="[URL]">Signaler un bug</a></li>
		<!-- /wp:list-item -->

		<!-- wp:list-item -->
		<li><a href="[URL]">Proposer une amélioration</a></li>
		<!-- /wp:list-item -->
	</ul>
	<!-- /wp:list -->

	<!-- wp:heading {"level":3} -->
	<h3 class="wp-block-heading">Licence</h3>
	<!-- /wp:heading -->

	<!-- wp:paragraph -->
	<p>GNU AGPL-3.0. Vous pouvez utiliser, étudier, modifier et redistribuer ce logiciel. Toute version modifiée, y compris proposée en ligne, doit rester libre.</p>
	<!-- /wp:paragraph -->

	<!-- wp:group {"className":"is-style-card","style":{"spacing":{"blockGap":"16px"}},"backgroundColor":"primary-soft","layout":{"type":"flex","orientation":"vertical"}} -->
	<div class="wp-block-group is-style-card has-primary-soft-background-color has-background">
		<!-- wp:heading {"level":3} -->
		<h3 class="wp-block-heading">Améliorer ce projet</h3>
		<!-- /wp:heading -->

		<!-- wp:paragraph {"textColor":"soft"} -->
		<p class="has-soft-color has-text-color">Code, traduction, tests, documentation : le guide de contribution explique par où commencer, même sans expérience.</p>
		<!-- /wp:paragraph -->

		<!-- wp:buttons -->
		<div class="wp-block-buttons">
			<!-- wp:button {"className":"is-style-outline"} -->
			<div class="wp-block-button is-style-outline"><a class="wp-block-button__link wp-element-button" href="/contribuer/">Guide de contribution</a></div>
			<!-- /wp:button -->
		</div>
		<!-- /wp:buttons -->
	</div>
	<!-- /wp:group -->
</div>
<!-- /wp:group -->
