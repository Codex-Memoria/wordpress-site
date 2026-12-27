/**
 * Rows gate: in every bordered row list (link rows, rows, news rows), each row starts on the rule that ends the one
 * above, so its text sits midway between its rules, and a link row is no taller than plain wrapping makes it (pretty
 * wrapping can leave an empty line after the <br> before its description). Desktop and phone. Exits 1 on any failure.
 *
 * Usage: npm run rows -- [base URL, default http://localhost:8089]
 */
import { chromium } from 'playwright-core';

import { innerPagePaths, readManifest } from '../lib/site-pages.js';

const manifest = await readManifest();

const [ base = 'http://localhost:8089' ] = process.argv.slice( 2 );
const VIEWPORTS = [
	{ name: 'desktop', width: 1440, height: 900 },
	{ name: 'phone', width: 390, height: 844 },
];
const PATHS = [ '/', ...innerPagePaths( manifest ), `/category/${ manifest.default_category.slug }/`, '/?s=libre', '/page-introuvable/' ];
const ROW_LISTS = '.is-style-rows, .is-style-links, .cm-rows';
const TOLERANCE_PX = 0.5;

/**
 * @param {import('playwright-core').Page} page
 * @param {number} tolerance - Sub-pixel rounding allowed, in px.
 * @returns {Promise<string[]>} Gaps between rows, and link rows taller than plain wrapping makes them.
 */
function rowProblems( page, tolerance ) {
	return page.evaluate( ( [ selector, slack ] ) => [ ...document.querySelectorAll( selector ) ].flatMap( ( list ) => {
		const rows = [ ...list.children ].filter( ( row ) => row.getClientRects().length > 0 );
		const excerpt = ( node ) => node.textContent.replace( /\s+/g, ' ' ).trim().slice( 0, 24 );
		const name = `${ list.className.split( ' ' ).find( ( name ) => /^(is-style-|cm-)/.test( name ) ) } "${ rows.length > 0 ? excerpt( rows[ 0 ] ) : '' }"`;
		const gaps = rows.slice( 1 ).map( ( row, index ) => row.getBoundingClientRect().top - rows[ index ].getBoundingClientRect().bottom ).filter( ( gap ) => Math.abs( gap ) > slack );
		const tall = list.matches( '.is-style-links' )
			? rows.filter( ( row ) => {
				const height = row.getBoundingClientRect().height;
				row.style.textWrap = 'wrap';
				const plain = row.getBoundingClientRect().height;
				row.style.textWrap = '';
				return height - plain > slack;
			} )
			: [];
		return [
			...gaps.map( ( gap ) => `${ name }: ${ Math.round( gap ) }px between rows` ),
			...tall.map( ( row ) => `${ name }: row "${ excerpt( row ) }" taller than plain wrapping` ),
		];
	} ), [ ROW_LISTS, tolerance ] );
}

const browser = await chromium.launch();
let failures = 0;
for ( const viewport of VIEWPORTS ) {
	const page = await browser.newPage( { viewport } );
	for ( const path of PATHS ) {
		await page.goto( base + path, { waitUntil: 'networkidle' } );
		const problems = await rowProblems( page, TOLERANCE_PX );
		failures += problems.length;
		console.log( problems.length === 0 ? `ok   ${ viewport.name } ${ path }` : `FAIL ${ viewport.name } ${ path }\n     ${ problems.join( '\n     ' ) }` );
	}
	await page.close();
}
await browser.close();
console.log( failures === 0 ? 'rows gate passed' : `${ failures } row failures` );
process.exitCode = failures === 0 ? 0 : 1;
