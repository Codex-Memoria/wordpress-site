/**
 * Footer gate: four columns on one row on desktop that stack on phones, the horizontal logo painted from the palette
 * in every colour mode, the tagline as text, mono labels in the soft ink, no empty social list exposed while the
 * profile URLs are empty, and an underlined source-code link. Target sizes and text contrast are the a11y gate's.
 * Exits 1 on any failure.
 *
 * Usage: npm run footer -- [base URL, default http://localhost:8089]
 */
import { chromium } from 'playwright-core';

import { readPreset } from '../lib/color.js';
import { COLOR_MODES } from '../lib/modes.js';

const [ base = 'http://localhost:8089' ] = process.argv.slice( 2 );
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const COLUMN_LABELS = [ 'Association', 'Suivre', 'Légal' ];
const MIN_TARGET_PX = 44;
// The logo's viewBox is 784x367; the stacked mark alone is 192x354, narrower than tall.
const MIN_LOGO_RATIO = 2;

/**
 * @param {import('playwright-core').Page} page
 * @param {{width: number, height: number}} viewport
 * @returns {Promise<string[]>} Columns out of order: one row from left to right on desktop, one stack on phones.
 */
async function columnProblems( page, viewport ) {
	await page.setViewportSize( viewport );
	const boxes = await page.evaluate( () => [ ...document.querySelector( '.cm-footer__grid' ).children ].map( ( column ) => {
		const box = column.getBoundingClientRect();
		return { left: Math.round( box.left ), top: Math.round( box.top ) };
	} ) );
	const stacked = viewport.width < DESKTOP.width;
	const ordered = boxes.every( ( box, index ) => index === 0 || ( stacked
		? box.left === boxes[ 0 ].left && box.top > boxes[ index - 1 ].top
		: box.top === boxes[ 0 ].top && box.left > boxes[ index - 1 ].left ) );
	return boxes.length === 4 && ordered ? [] : [ `${ viewport.width }px: columns at ${ JSON.stringify( boxes ) }, expected 4 ${ stacked ? 'stacked' : 'on one row' }` ];
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Labels that are not uppercase mono in the soft ink, or out of the canvas order.
 */
async function labelProblems( page ) {
	const [ soft, mono ] = [ await readPreset( page, 'soft' ), await page.evaluate( () => getComputedStyle( document.documentElement ).getPropertyValue( '--wp--preset--font-family--mono' ).trim() ) ];
	const labels = await page.evaluate( () => [ ...document.querySelectorAll( '.cm-footer__grid .is-style-label' ) ].map( ( label ) => {
		const style = getComputedStyle( label );
		return { text: label.textContent.trim(), color: style.color, font: style.fontFamily, transform: style.textTransform };
	} ) );
	return [
		...( JSON.stringify( labels.map( ( label ) => label.text ) ) === JSON.stringify( COLUMN_LABELS ) ? [] : [ `labels ${ JSON.stringify( labels.map( ( label ) => label.text ) ) }` ] ),
		...labels.filter( ( label ) => label.color !== soft || label.font !== mono || label.transform !== 'uppercase' ).map( ( label ) => `label ${ JSON.stringify( label ) }, expected uppercase ${ mono } in ${ soft }` ),
	];
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} A logo that is not the horizontal lockup, not painted in the mode's ink, or too small a target.
 */
async function logoProblems( page ) {
	const ink = await readPreset( page, 'contrast' );
	const logo = await page.evaluate( () => {
		const link = document.querySelector( '.cm-footer .cm-logo' );
		const svg = link?.querySelector( 'svg' )?.getBoundingClientRect();
		const box = link?.getBoundingClientRect();
		return link ? {
			ratio: svg.width / svg.height,
			width: box.width,
			height: box.height,
			name: link.getAttribute( 'aria-label' ),
			fills: [ ...new Set( [ ...link.querySelectorAll( '.ink' ) ].map( ( path ) => getComputedStyle( path ).fill ) ) ],
		} : null;
	} );
	if ( ! logo ) {
		return [ 'no logo link in the footer' ];
	}
	return [
		...( logo.ratio >= MIN_LOGO_RATIO ? [] : [ `logo is ${ logo.ratio.toFixed( 2 ) }:1, expected the horizontal lockup` ] ),
		...( logo.width >= MIN_TARGET_PX && logo.height >= MIN_TARGET_PX ? [] : [ `logo link ${ Math.round( logo.width ) }x${ Math.round( logo.height ) }` ] ),
		...( logo.name ? [] : [ 'logo link has no accessible name' ] ),
		...( logo.fills.length === 1 && logo.fills[ 0 ] === ink ? [] : [ `wordmark painted ${ logo.fills.join( ', ' ) }, expected ${ ink }` ] ),
	];
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} A missing or hidden tagline, a duplicate name line, an exposed empty list, a plain source link.
 */
async function contentProblems( page ) {
	const found = await page.evaluate( () => {
		const footer = document.querySelector( '.cm-footer' );
		const tagline = footer.querySelector( '.wp-block-site-tagline' );
		const source = [ ...footer.querySelectorAll( '.cm-footer__legal a' ) ].find( ( a ) => a.textContent.includes( 'Code source' ) );
		return {
			tagline: tagline && tagline.getClientRects().length > 0 ? tagline.textContent.trim() : '',
			nameLines: [ ...footer.querySelectorAll( 'p' ) ].filter( ( p ) => p.textContent.trim() === 'Codex Memoria' ).length,
			emptyLists: [ ...footer.querySelectorAll( 'ul' ) ].filter( ( ul ) => ! ul.querySelector( 'li' ) && ul.getClientRects().length > 0 ).length,
			unlinked: footer.querySelectorAll( '.wp-social-link:not(:has(a[href]))' ).length,
			source: source ? getComputedStyle( source ).textDecorationLine : null,
		};
	} );
	return [
		...( found.tagline ? [] : [ 'no visible tagline' ] ),
		...( found.nameLines === 0 ? [] : [ 'the name repeats the logo as a text line' ] ),
		...( found.emptyLists === 0 ? [] : [ `${ found.emptyLists } empty list(s) rendered` ] ),
		...( found.unlinked === 0 ? [] : [ `${ found.unlinked } social item(s) without a link` ] ),
		...( found.source?.includes( 'underline' ) ? [] : [ `source code link decoration: ${ found.source }` ] ),
	];
}

/**
 * @param {string} label
 * @param {() => Promise<string[]>} check
 * @returns {Promise<number>} Number of failures.
 */
async function report( label, check ) {
	const problems = await check();
	console.log( problems.length === 0 ? `ok   ${ label }` : `FAIL ${ label }\n     ${ problems.join( '\n     ' ) }` );
	return problems.length;
}

const browser = await chromium.launch();
let failures = 0;
for ( const mode of COLOR_MODES ) {
	const context = await browser.newContext( { viewport: DESKTOP, colorScheme: mode.colorScheme, contrast: mode.contrast } );
	const page = await context.newPage();
	await page.goto( base + '/', { waitUntil: 'networkidle' } );
	failures += await report( `${ mode.name }: horizontal logo in the palette`, () => logoProblems( page ) );
	failures += await report( `${ mode.name }: column labels`, () => labelProblems( page ) );
	if ( mode.name === 'light' ) {
		failures += await report( 'tagline, social list and source link', () => contentProblems( page ) );
		failures += await report( 'columns on one row, stacked on phones', async () => [ ...await columnProblems( page, DESKTOP ), ...await columnProblems( page, PHONE ) ] );
	}
	await context.close();
}
await browser.close();
console.log( failures === 0 ? 'footer gate passed' : `${ failures } footer failures` );
process.exitCode = failures === 0 ? 0 : 1;
