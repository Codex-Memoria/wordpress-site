/**
 * Project cards gate: the « Projets » page shows one card per project page of content/site.json, and the home shows
 * only those, each card linking to its project page and showing the manifest excerpt in full. A card for a page the
 * manifest does not hold (lab data, a stray draft) fails the gate. A lone card spans its whole grid row rather than
 * sitting in one column beside empty ones. Exits 1 on any failure.
 *
 * Usage: npm run projects -- [base URL, default http://localhost:8089]
 */
import { chromium } from 'playwright-core';

import { pagePath, readManifest } from '../lib/site-pages.js';

const manifest = await readManifest();

const [ base = 'http://localhost:8089' ] = process.argv.slice( 2 );
// projets.html and accueil.html both list the children of this page.
const PROJECTS = 'projets';
const CARD = '.wp-block-query .is-style-card:has(.wp-block-post-title a)';
const projects = new Map(
	manifest.pages
		.filter( ( spec ) => spec.parent === PROJECTS )
		.map( ( spec ) => [ new URL( pagePath( manifest.pages, spec.slug ), base ).href, normalized( spec.excerpt ) ] )
);

/**
 * Folds the no-break spaces and curly apostrophes French typography adds at render time.
 *
 * @param {string} text - Excerpt as authored or as rendered.
 * @returns {string} The text with plain spaces and apostrophes, trimmed.
 */
function normalized( text ) {
	return text.replace( /[\s  ]+/g, ' ' ).replaceAll( '’', "'" ).trim();
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<{ href: string, excerpt: string }[]>} Each card's title link and excerpt text, in page order.
 */
function cards( page ) {
	return page.$$eval( CARD, ( nodes ) => nodes.map( ( node ) => ( {
		href: node.querySelector( '.wp-block-post-title a' ).href,
		excerpt: node.querySelector( '.wp-block-post-excerpt__excerpt' )?.textContent ?? '',
	} ) ) );
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} A lone card narrower than the grid it sits in.
 */
function loneCardProblems( page ) {
	return page.$$eval( '.wp-block-query .wp-block-post-template.is-layout-grid', ( grids ) => grids
		.filter( ( grid ) => grid.children.length === 1 )
		.map( ( grid ) => [ grid.getBoundingClientRect().width, grid.firstElementChild.getBoundingClientRect().width ] )
		.filter( ( [ row, item ] ) => Math.abs( row - item ) > 0.5 )
		.map( ( [ row, item ] ) => `lone card ${ Math.round( item ) }px wide in a ${ Math.round( row ) }px grid` ) );
}

/**
 * @param {{ href: string, excerpt: string }[]} shown - Cards a page shows.
 * @returns {string[]} Cards that point outside the manifest's projects or misquote their excerpt.
 */
function strayCards( shown ) {
	return shown.flatMap( ( { href, excerpt } ) => {
		if ( ! projects.has( href ) ) {
			return [ `card links to ${ href }, not a project page of the manifest` ];
		}
		const expected = projects.get( href );
		return normalized( excerpt ) === expected ? [] : [ `card for ${ href } reads "${ normalized( excerpt ) }", expected "${ expected }"` ];
	} );
}

const browser = await chromium.launch();
const page = await browser.newPage( { viewport: { width: 1440, height: 900 } } );
const listingPath = pagePath( manifest.pages, PROJECTS );
const results = [];

await page.goto( base + listingPath, { waitUntil: 'networkidle' } );
const listed = await cards( page );
const listedHrefs = new Set( listed.map( ( card ) => card.href ) );
const missing = [ ...projects.keys() ].filter( ( href ) => ! listedHrefs.has( href ) );
results.push( [ listingPath, [ ...strayCards( listed ), ...missing.map( ( href ) => `no card for ${ href }` ), ...await loneCardProblems( page ) ] ] );

await page.goto( `${ base }/`, { waitUntil: 'networkidle' } );
const featured = await cards( page );
const emptyHome = projects.size > 0 && featured.length === 0 ? [ 'no project card' ] : [];
results.push( [ '/', [ ...strayCards( featured ), ...emptyHome, ...await loneCardProblems( page ) ] ] );
await browser.close();

let failures = 0;
for ( const [ path, problems ] of results ) {
	failures += problems.length;
	console.log( problems.length === 0 ? `ok   ${ path }` : `FAIL ${ path }\n     ${ problems.join( '\n     ' ) }` );
}
console.log( failures === 0 ? 'project cards gate passed' : `${ failures } project card failures` );
process.exitCode = failures === 0 ? 0 : 1;
