/**
 * Print gate: in every colour mode, paper carries dark grey ink on white only, the logo, the title, an inline § before
 * each section, external and mail targets spelled out after their link text in normal flow, and the brand column of
 * the footer; navigation, buttons, the contrast toggle and search are left off. Exits 1 on any failure.
 *
 * Usage: npm run print -- [base URL, default http://localhost:8089] [directory to save one PDF per page and mode]
 */
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

import { COLOR_MODES } from '../lib/modes.js';

const [ base = 'http://localhost:8089', pdfDir ] = process.argv.slice( 2 );
// The OS modes, plus the header toggle's high contrast over a dark scheme.
const MODES = [
	...COLOR_MODES.map( ( mode ) => ( { ...mode, toggle: false } ) ),
	{ name: 'toggle', colorScheme: 'dark', contrast: 'no-preference', toggle: true },
];
// The home carries the inverted ink band, whose element-styled headings print in the band's light text colour.
const PAGES = [ '/', '/mentions-legales/', '/association/', '/contact/' ];
// The soft ink (#333333) is the lightest text colour paper may carry.
const MAX_INK_CHANNEL = 0x33;
const LOGO_PX = 40;
const OFF_PAPER = [ '.skip-link', '.cm-header .wp-block-navigation', '.cm-contrast-toggle', '.wp-block-buttons', '.wp-block-search', '.wp-block-social-links' ];

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Text that is not dark grey, a background that is not white, a logo not in black.
 */
async function inkProblems( page ) {
	return page.evaluate( ( maxChannel ) => {
		const channels = ( css ) => css.match( /[\d.]+/g ).map( Number );
		const isInk = ( css ) => {
			const [ r, g, b ] = channels( css );
			return r === g && g === b && r <= maxChannel;
		};
		const isPaper = ( css ) => {
			const [ r, g, b, alpha = 1 ] = channels( css );
			return alpha === 0 || ( r === 255 && g === 255 && b === 255 );
		};
		const rendered = [ document.documentElement, document.body, ...document.body.querySelectorAll( '*' ) ].filter( ( element ) => element.getClientRects().length > 0 );
		const hasText = ( element ) => [ ...element.childNodes ].some( ( node ) => node.nodeType === Node.TEXT_NODE && node.textContent.trim() );
		const name = ( element ) => element.tagName.toLowerCase() + ( element.className && typeof element.className === 'string' ? '.' + element.className.trim().split( /\s+/ ).join( '.' ) : '' );
		return [
			...rendered.filter( hasText ).filter( ( element ) => ! isInk( getComputedStyle( element ).color ) ).map( ( element ) => `${ name( element ) } text ${ getComputedStyle( element ).color }` ),
			...rendered.filter( ( element ) => ! isPaper( getComputedStyle( element ).backgroundColor ) ).map( ( element ) => `${ name( element ) } background ${ getComputedStyle( element ).backgroundColor }` ),
			...[ ...document.querySelectorAll( '.cm-logo path' ) ].filter( ( path ) => ! isInk( getComputedStyle( path ).fill ) ).map( () => 'logo path not in ink' ).slice( 0, 1 ),
		];
	}, MAX_INK_CHANNEL );
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Screen controls still printed, a missing logo or title, a footer wider than its brand column.
 */
async function layoutProblems( page ) {
	const found = await page.evaluate( ( offPaper ) => ( {
		printed: offPaper.filter( ( selector ) => [ ...document.querySelectorAll( selector ) ].some( ( element ) => element.getClientRects().length > 0 ) ),
		logo: document.querySelector( '.cm-header .cm-logo svg' )?.getBoundingClientRect().height,
		title: document.querySelector( 'h1' )?.getClientRects().length ?? 0,
		footer: [ ...document.querySelector( '.cm-footer__grid' ).children ].map( ( column ) => column.getClientRects().length > 0 ),
		header: getComputedStyle( document.querySelector( '.wp-site-blocks > header' ) ).position,
	} ), OFF_PAPER );
	return [
		...found.printed.map( ( selector ) => `${ selector } is printed` ),
		...( Math.round( found.logo ) === LOGO_PX ? [] : [ `header logo ${ found.logo }px high, expected ${ LOGO_PX }` ] ),
		...( found.title > 0 ? [] : [ 'no printed h1' ] ),
		...( JSON.stringify( found.footer ) === JSON.stringify( [ true, false, false, false ] ) ? [] : [ `footer columns printed ${ JSON.stringify( found.footer ) }, expected the brand column only` ] ),
		...( found.header === 'static' ? [] : [ `header is ${ found.header }, a sticky box repeats or clips on paper` ] ),
	];
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Sections without an inline § mark, link targets not spelled out in flow, row arrows still drawn.
 */
async function annotationProblems( page ) {
	return page.evaluate( () => {
		const sections = [ ...document.querySelectorAll( '.wp-block-post-content > h2' ) ].map( ( heading ) => getComputedStyle( heading, '::before' ) );
		const links = [ ...document.querySelectorAll( '.wp-block-post-content a:is([href^="http"], [href^="mailto:"])' ) ].map( ( link ) => ( {
			href: link.getAttribute( 'href' ),
			after: getComputedStyle( link, '::after' ),
		} ) );
		const arrows = [ ...document.querySelectorAll( '.is-style-links > li' ) ].filter( ( row ) => getComputedStyle( row, '::before' ).display !== 'none' );
		return [
			...sections.filter( ( mark ) => ! mark.content.startsWith( '"§' ) || mark.display !== 'inline' ).map( ( mark ) => `section mark ${ mark.content } displayed ${ mark.display }` ),
			...links.filter( ( { href, after } ) => after.content !== JSON.stringify( ` (${ href })` ) || after.position !== 'static' ).map( ( { href, after } ) => `${ href }: ::after ${ after.content } ${ after.position }` ),
			...( arrows.length === 0 ? [] : [ `${ arrows.length } link row arrow(s) printed` ] ),
		];
	} );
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

if ( pdfDir ) {
	await mkdir( pdfDir, { recursive: true } );
}
const browser = await chromium.launch();
let failures = 0;
for ( const mode of MODES ) {
	const context = await browser.newContext( { colorScheme: mode.colorScheme, contrast: mode.contrast } );
	const page = await context.newPage();
	for ( const path of PAGES ) {
		await page.goto( base + path, { waitUntil: 'networkidle' } );
		if ( mode.toggle ) {
			await page.evaluate( () => {
				document.documentElement.dataset.contrast = 'more';
			} );
		}
		await page.emulateMedia( { media: 'print' } );
		const label = `${ mode.name } ${ path }`;
		failures += await report( `${ label }: ink on white`, () => inkProblems( page ) );
		failures += await report( `${ label }: logo, title, brand footer, no controls`, () => layoutProblems( page ) );
		failures += await report( `${ label }: section marks, spelled-out targets`, () => annotationProblems( page ) );
		if ( pdfDir ) {
			const slug = path.replaceAll( '/', '' );
			await page.pdf( { path: join( pdfDir, `${ slug }-${ mode.name }.pdf` ), format: 'A4', printBackground: true, preferCSSPageSize: true } );
		}
		await page.emulateMedia( { media: 'screen' } );
	}
	await context.close();
}
await browser.close();
console.log( failures === 0 ? 'print gate passed' : `${ failures } print failures` );
process.exitCode = failures === 0 ? 0 : 1;
