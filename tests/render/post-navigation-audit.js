/**
 * Post navigation gate: on the newest post and the one before it, each neighbour link shows its direction label
 * (« Actualité précédente », « Actualité suivante ») above the neighbour's title, carries both in its accessible name
 * (WCAG 1.3.1, 2.4.4: the arrow is aria-hidden) and is a 44px target, on desktop and phone. Exits 1 on any failure.
 *
 * Usage: npm run post-navigation -- [base URL, default http://localhost:8089]
 */
import { chromium } from 'playwright-core';

import { pagePath, readManifest } from '../lib/site-pages.js';

const manifest = await readManifest();

const [ base = 'http://localhost:8089' ] = process.argv.slice( 2 );
const VIEWPORTS = [
	{ name: 'desktop', width: 1440, height: 900 },
	{ name: 'phone', width: 390, height: 844 },
];
// templates/single.html: the label of each post-navigation-link block.
const LABELS = { prev: 'Actualité précédente', next: 'Actualité suivante' };
const MIN_TARGET_PX = 44;

/**
 * @typedef {object} NeighbourLink
 * @property {string} rel - prev or next.
 * @property {string} href - The neighbour's URL.
 * @property {string} text - Rendered text, as a sighted reader sees it, whitespace collapsed.
 * @property {boolean} named - Whether the accessible name is that text (WCAG 2.5.3).
 * @property {number} height - Link box height in px.
 */

/**
 * @param {string} text - Visible text, whitespace collapsed.
 * @returns {RegExp} Matches a name of exactly those words, whatever spaces separate them.
 */
function wholeName( text ) {
	return new RegExp( `^${ text.split( ' ' ).map( ( word ) => word.replace( /[.*+?^${}()|[\]\\]/g, '\\$&' ) ).join( '\\s+' ) }$` );
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<NeighbourLink[]>} The post's neighbour links, in document order.
 */
async function neighbourLinks( page ) {
	const found = [];
	for ( const link of await page.locator( '.wp-block-post-navigation-link a' ).all() ) {
		const shown = await link.evaluate( ( anchor ) => ( { rel: anchor.rel, href: anchor.href, text: anchor.innerText.replace( /\s+/g, ' ' ).trim(), height: anchor.getBoundingClientRect().height } ) );
		const named = await page.getByRole( 'link', { name: wholeName( shown.text ) } ).count() > 0;
		found.push( { ...shown, named } );
	}
	return found;
}

/**
 * @param {NeighbourLink} link
 * @param {string} title - The neighbour's title, as its own page shows it, whitespace collapsed.
 * @returns {string[]} Text other than the label then the title, a name other than that text, a target under 44px.
 */
function linkProblems( link, title ) {
	const expected = `${ LABELS[ link.rel ] } ${ title }`;
	return [
		...( link.text === expected ? [] : [ `${ link.rel } link shows "${ link.text }", expected "${ expected }"` ] ),
		...( link.named ? [] : [ `${ link.rel } link is not named by its text "${ link.text }"` ] ),
		...( link.height >= MIN_TARGET_PX ? [] : [ `${ link.rel } link ${ Math.round( link.height ) }px tall` ] ),
	];
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string | null>} The newest post's path, null when the journal lists none.
 */
async function newestPost( page ) {
	await page.goto( base + pagePath( manifest.pages, manifest.posts_page ), { waitUntil: 'networkidle' } );
	const link = await page.$( 'main .cm-rows .wp-block-post-title a' );
	return link ? new URL( await link.evaluate( ( anchor ) => anchor.href ) ).pathname : null;
}

/**
 * @param {import('playwright-core').Page} page
 * @param {string} path - A post.
 * @returns {Promise<{ problems: string[], previous: string | null }>} The post's problems, and its previous neighbour.
 */
async function auditPost( page, path ) {
	await page.goto( base + path, { waitUntil: 'networkidle' } );
	const links = await neighbourLinks( page );
	const problems = [];
	for ( const link of links ) {
		await page.goto( link.href, { waitUntil: 'domcontentloaded' } );
		problems.push( ...linkProblems( link, ( await page.locator( 'h1' ).innerText() ).replace( /\s+/g, ' ' ).trim() ) );
	}
	const previous = links.find( ( link ) => link.rel === 'prev' );
	return { problems, previous: previous ? new URL( previous.href ).pathname : null };
}

const browser = await chromium.launch();
let failures = 0;
for ( const viewport of VIEWPORTS ) {
	const page = await browser.newPage( { viewport } );
	const newest = await newestPost( page );
	if ( newest === null ) {
		console.log( `skip ${ viewport.name }: the journal lists no post` );
		await page.close();
		continue;
	}
	// The newest post has only a previous neighbour; the one before it shows the next link.
	const first = await auditPost( page, newest );
	if ( first.previous === null ) {
		console.log( `skip ${ viewport.name }: ${ newest } has no previous post` );
		await page.close();
		continue;
	}
	const posts = [ [ newest, first.problems ], [ first.previous, ( await auditPost( page, first.previous ) ).problems ] ];
	for ( const [ path, problems ] of posts ) {
		failures += problems.length;
		console.log( problems.length === 0 ? `ok   ${ viewport.name } ${ path }` : `FAIL ${ viewport.name } ${ path }\n     ${ problems.join( '\n     ' ) }` );
	}
	await page.close();
}
await browser.close();
console.log( failures === 0 ? 'post navigation gate passed' : `${ failures } post navigation failures` );
process.exitCode = failures === 0 ? 0 : 1;
