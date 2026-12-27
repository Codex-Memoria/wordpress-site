/**
 * Fallback pages gate: search results, an empty search, a category archive and a 404 each carry one h1 and French
 * strings only, set their text 20px after the folio spine on desktop, and lead somewhere: a
 * 4px search field in the palette whose border holds 3:1, destination rows of at least 44px, results as title and
 * excerpt rows. Exits 1 on any failure.
 *
 * Usage: npm run fallbacks -- [base URL, default http://localhost:8089]
 */
import { chromium } from 'playwright-core';

import { installProbes } from '../lib/color.js';
import { COLOR_MODES } from '../lib/modes.js';

const [ base = 'http://localhost:8089' ] = process.argv.slice( 2 );
const VIEWPORTS = [
	{ name: 'desktop', width: 1440, height: 900 },
	{ name: 'phone', width: 390, height: 844 },
];
const RESULTS = '/?s=libre';
const PAGES = [
	{ path: RESULTS, search: true, destinations: false },
	{ path: '/?s=zzz', search: true, destinations: true },
	{ path: '/category/vie-associative/', search: false, destinations: false },
	{ path: '/page-introuvable/', search: true, destinations: true },
];
// Desktop folio gutter (style.css): --cm-gutter 72px minus --cm-gutter-rule 52px between the spine and the text.
const SPINE_TO_TEXT_PX = 20;
const RADIUS = '4px';
const MIN_BOUNDARY_CONTRAST = 3;
const MIN_TARGET_PX = 44;
const DESTINATIONS = 4;
// Core falls back to these when a block attribute or the French pack is missing.
const ENGLISH = /\b(Search|Results? for|Nothing found|Next Page|Previous Page|Page not found|Read more)\b/;

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Page titles and English strings: one h1 per page, French text only.
 */
async function textProblems( page ) {
	const { titles, text } = await page.evaluate( () => ( {
		titles: document.querySelectorAll( 'h1' ).length,
		text: document.querySelector( 'main' ).innerText,
	} ) );
	const english = text.match( ENGLISH );
	return [
		...( titles === 1 ? [] : [ `${ titles } h1 elements` ] ),
		...( english ? [ `English string "${ english[ 0 ] }"` ] : [] ),
	];
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} A folio whose text does not start 20px after the spine.
 */
async function spineProblems( page ) {
	// A decorative aside sits beside the text, so the text starts at the first block after it.
	const { left, spine } = await page.evaluate( () => {
		const folio = document.querySelector( 'main .cm-folio' );
		const text = folio.querySelector( ':scope > :not(.cm-illustration--aside)' ).getBoundingClientRect();
		const ruleX = folio.getBoundingClientRect().left + parseFloat( getComputedStyle( folio, '::before' ).left );
		return { left: text.left, spine: ruleX };
	} );
	const gap = Math.round( left - spine );
	return gap === SPINE_TO_TEXT_PX ? [] : [ `folio text ${ gap }px after the spine, expected ${ SPINE_TO_TEXT_PX }` ];
}

/**
 * The boundary is checked against both colours it separates: the field's fill and the surface around it.
 *
 * The browser's own field colours ignore the palette: a dark color-scheme paints a mid-grey field.
 *
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} A search field or button off the 4px radius or the palette, or a field border under 3:1 (WCAG 1.4.11).
 */
async function searchProblems( page ) {
	const found = await page.evaluate( () => {
		const input = document.querySelector( 'main .wp-block-search__input' );
		const button = document.querySelector( 'main .wp-block-search__button' );
		if ( ! input || ! button ) {
			return null;
		}
		const { contrastRatio, presetColor, backgroundBehind } = window.cmColor;
		const style = getComputedStyle( input );
		const buttonStyle = getComputedStyle( button );
		const colours = ( css ) => `${ css.backgroundColor } / ${ css.color }`;
		return {
			inputRadius: style.borderTopLeftRadius,
			buttonRadius: buttonStyle.borderTopLeftRadius,
			inputColours: colours( style ),
			buttonColours: colours( buttonStyle ),
			field: `${ presetColor( 'surface' ) } / ${ presetColor( 'contrast' ) }`,
			action: `${ presetColor( 'primary' ) } / ${ presetColor( 'on-primary' ) }`,
			contrast: Math.min( ...[ input, input.parentElement ].map( ( node ) => contrastRatio( style.borderTopColor, backgroundBehind( node ) ) ) ),
		};
	} );
	if ( ! found ) {
		return [ 'no search field' ];
	}
	return [
		...( found.inputRadius === RADIUS ? [] : [ `search field radius ${ found.inputRadius }` ] ),
		...( found.buttonRadius === RADIUS ? [] : [ `search button radius ${ found.buttonRadius }` ] ),
		...( found.inputColours === found.field ? [] : [ `search field ${ found.inputColours }, expected surface / ink ${ found.field }` ] ),
		...( found.buttonColours === found.action ? [] : [ `search button ${ found.buttonColours }, expected primary / on-primary ${ found.action }` ] ),
		...( found.contrast >= MIN_BOUNDARY_CONTRAST ? [] : [ `search field border ${ found.contrast.toFixed( 2 ) }:1` ] ),
	];
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Missing destination rows, or rows under the 44px target.
 */
async function destinationProblems( page ) {
	const heights = await page.evaluate( () => [ ...document.querySelectorAll( 'main .is-style-links > li' ) ].map( ( row ) => Math.round( row.getBoundingClientRect().height ) ) );
	return [
		...( heights.length === DESTINATIONS ? [] : [ `${ heights.length } destination rows, expected ${ DESTINATIONS }` ] ),
		...heights.filter( ( height ) => height < MIN_TARGET_PX ).map( ( height ) => `destination row ${ height }px tall` ),
	];
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Results that print a full post body, or rows without a title link and an excerpt.
 */
async function resultProblems( page ) {
	const found = await page.evaluate( () => ( {
		bodies: document.querySelectorAll( 'main .wp-block-post-content' ).length,
		rows: [ ...document.querySelectorAll( 'main .cm-rows > li' ) ].map( ( row ) => Boolean( row.querySelector( 'h2 a' ) && row.querySelector( '.wp-block-post-excerpt' ) ) ),
	} ) );
	return [
		...( found.bodies === 0 ? [] : [ `${ found.bodies } full post bodies` ] ),
		...( found.rows.length > 0 ? [] : [ 'no result rows' ] ),
		...( found.rows.every( Boolean ) ? [] : [ 'a result row without its title link or excerpt' ] ),
	];
}

/**
 * @param {import('playwright-core').Page} page
 * @param {{path: string, search: boolean, destinations: boolean}} target
 * @param {string} viewport
 * @returns {Promise<string[]>} Every problem of the page in the current mode and viewport.
 */
async function pageProblems( page, target, viewport ) {
	await page.goto( base + target.path, { waitUntil: 'networkidle' } );
	await installProbes( page );
	return [
		...await textProblems( page ),
		...( viewport === 'desktop' ? await spineProblems( page ) : [] ),
		...( target.search ? await searchProblems( page ) : [] ),
		...( target.destinations ? await destinationProblems( page ) : [] ),
		...( target.path === RESULTS ? await resultProblems( page ) : [] ),
	];
}

const browser = await chromium.launch();
let failures = 0;
for ( const mode of COLOR_MODES ) {
	for ( const viewport of VIEWPORTS ) {
		const context = await browser.newContext( { viewport, colorScheme: mode.colorScheme, contrast: mode.contrast } );
		const page = await context.newPage();
		for ( const target of PAGES ) {
			const label = `${ mode.name.padEnd( 8 ) } ${ viewport.name.padEnd( 7 ) } ${ target.path }`;
			const problems = await pageProblems( page, target, viewport.name ).catch( ( error ) => [ error.message.split( '\n' )[ 0 ] ] );
			failures += problems.length;
			console.log( problems.length === 0 ? `ok   ${ label }` : `FAIL ${ label }\n     ${ problems.join( '\n     ' ) }` );
		}
		await context.close();
	}
}
await browser.close();
console.log( failures === 0 ? 'fallbacks gate passed' : `${ failures } fallback failures` );
process.exitCode = failures === 0 ? 0 : 1;
