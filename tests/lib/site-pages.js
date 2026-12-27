/**
 * Public paths of the pages listed in content/site.json, for the browser gates.
 */
import { readFile } from 'node:fs/promises';

/**
 * @typedef {object} PageSpec
 * @property {string} slug - Page slug, unique in the manifest.
 * @property {string} [parent] - Slug of the parent page, absent for a top-level page.
 */

/**
 * @typedef {object} Manifest
 * @property {readonly PageSpec[]} pages - Page specs, in seeding order.
 * @property {string} front_page - Slug of the page shown at /.
 * @property {string} posts_page - Slug of the page listing the posts.
 */

/**
 * @returns {Promise<Manifest>} The parsed content/site.json.
 */
export async function readManifest() {
	return JSON.parse( await readFile( new URL( '../../content/site.json', import.meta.url ), 'utf8' ) );
}

/**
 * Builds the permalink path WordPress gives a page: the slugs of its ancestors, then its own.
 *
 * @param {readonly PageSpec[]} pages - The manifest's page specs.
 * @param {string} slug - Slug of the page to locate.
 * @returns {string} The path, such as /projets/scorify/.
 * @throws {Error} When a slug is missing from pages, or a page is its own ancestor.
 */
export function pagePath( pages, slug ) {
	const bySlug = new Map( pages.map( ( page ) => [ page.slug, page ] ) );
	const slugs = [];
	for ( let current = slug; current !== undefined; current = bySlug.get( current ).parent ) {
		if ( ! bySlug.has( current ) ) {
			throw new Error( `unknown page "${ current }"` );
		}
		if ( slugs.includes( current ) ) {
			throw new Error( `page "${ current }" is its own ancestor` );
		}
		slugs.unshift( current );
	}
	return `/${ slugs.join( '/' ) }/`;
}

/**
 * @param {Manifest} manifest - The parsed content/site.json.
 * @returns {string[]} The path of every page but the front page, served at / instead, in manifest order.
 */
export function innerPagePaths( manifest ) {
	return manifest.pages.filter( ( page ) => page.slug !== manifest.front_page ).map( ( page ) => pagePath( manifest.pages, page.slug ) );
}
