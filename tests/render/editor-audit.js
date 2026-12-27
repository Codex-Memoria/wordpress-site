/**
 * Editor gate: the block editor lays wide blocks out as the site does. Pages and posts open without their template,
 * hence without the folio, yet their wide size is the folio's 53rem (the Scorify feature grid is 848px wide, as on the
 * site); the front page keeps the 1200px of its full-width bands. Exits 1 on any failure.
 *
 * Needs an account that can edit pages: WP_EDITOR_USER and WP_EDITOR_PASSWORD, read from the environment.
 *
 * Usage: WP_EDITOR_USER=… WP_EDITOR_PASSWORD=… npm run editor -- [base URL, default http://localhost:8089]
 */
import { chromium } from 'playwright-core';

import { readManifest } from '../lib/site-pages.js';

const manifest = await readManifest();

const [ base = 'http://localhost:8089' ] = process.argv.slice( 2 );
const { WP_EDITOR_USER: user, WP_EDITOR_PASSWORD: password } = process.env;
// Wide enough for the 1200px container beside the editor's sidebars.
const VIEWPORT = { width: 1680, height: 1000 };
// style.css --cm-folio-wide and theme.json wideSize.
const FOLIO_WIDE = '53rem';
const SITE_WIDE = '1200px';
const FOLIO_WIDE_PX = 848;
const FEATURE_GRID = '.wp-block-group.alignwide.is-layout-grid';
const CANVAS_TIMEOUT_MS = 60000;

/**
 * @param {string} type - REST collection, pages or posts.
 * @param {string} query - Query string selecting one item.
 * @returns {Promise<number>} The ID of the first item.
 */
async function idOf( type, query ) {
	const response = await fetch( `${ base }/wp-json/wp/v2/${ type }?${ query }&_fields=id` );
	const [ item ] = await response.json();
	if ( ! item ) {
		throw new Error( `no ${ type } for ${ query }` );
	}
	return item.id;
}

/**
 * @param {import('playwright-core').Page} page
 * @param {number} id - Post or page to open.
 * @returns {Promise<{ wide: string, grids: number[] }>} The canvas wide size and the width of each feature grid.
 */
async function canvasOf( page, id ) {
	await page.goto( `${ base }/wp-admin/post.php?post=${ id }&action=edit` );
	const canvas = page.frameLocator( 'iframe[name="editor-canvas"]' );
	await canvas.locator( '.is-root-container' ).waitFor( { timeout: CANVAS_TIMEOUT_MS } );
	return canvas.locator( 'body' ).evaluate( ( body, grid ) => ( {
		wide: getComputedStyle( body ).getPropertyValue( '--wp--style--global--wide-size' ).trim(),
		grids: [ ...body.querySelectorAll( grid ) ].map( ( node ) => Math.round( node.getBoundingClientRect().width ) ),
	} ), FEATURE_GRID );
}

if ( ! user || ! password ) {
	console.log( 'FAIL WP_EDITOR_USER and WP_EDITOR_PASSWORD must name an account that can edit pages' );
	process.exit( 1 );
}

const browser = await chromium.launch();
const page = await browser.newPage( { viewport: VIEWPORT } );
await page.goto( `${ base }/wp-login.php` );
await page.fill( '#user_login', user );
await page.fill( '#user_pass', password );
await Promise.all( [ page.waitForURL( /\/wp-admin\// ), page.click( '#wp-submit' ) ] );

const checks = [
	[ 'Scorify page', await idOf( 'pages', 'slug=scorify' ), FOLIO_WIDE, FOLIO_WIDE_PX ],
	[ 'newest post', await idOf( 'posts', 'per_page=1' ), FOLIO_WIDE, null ],
	[ 'front page', await idOf( 'pages', `slug=${ manifest.front_page }` ), SITE_WIDE, null ],
];
let failures = 0;
for ( const [ label, id, wide, gridPx ] of checks ) {
	const found = await canvasOf( page, id );
	const problems = [
		...( found.wide === wide ? [] : [ `wide size ${ found.wide }, expected ${ wide }` ] ),
		...( gridPx === null || ( found.grids.length > 0 && found.grids.every( ( width ) => width === gridPx ) ) ? [] : [ `feature grids ${ JSON.stringify( found.grids ) } wide, expected ${ gridPx }px` ] ),
	];
	failures += problems.length;
	console.log( problems.length === 0 ? `ok   ${ label }` : `FAIL ${ label }\n     ${ problems.join( '\n     ' ) }` );
}
await browser.close();
console.log( failures === 0 ? 'editor gate passed' : `${ failures } editor failures` );
process.exitCode = failures === 0 ? 0 : 1;
