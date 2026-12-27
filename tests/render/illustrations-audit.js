/**
 * Illustrations gate: in light, dark and high-contrast modes, each page shows its drawings (art direction slots), painted
 * from the palette presets on the page and kept at 3:1 against the ink band, every drawing hidden from assistive
 * technology and every figure captioned, every box reserved from the viewBox. On desktop the decorative asides stay
 * clear of the text and inside their section, and no block beside one wraps under it, down to the 1280px where they
 * start showing; on phones they are gone and the model figure follows its text.
 * The empty-journal drawing is checked only while the journal lists no post. Exits 1 on any failure.
 *
 * Usage: npm run illustrations -- [base URL, default http://localhost:8089]
 */
import { chromium } from 'playwright-core';

import { contrastRatio, installProbes } from '../lib/color.js';
import { COLOR_MODES } from '../lib/modes.js';

const [ base = 'http://localhost:8089' ] = process.argv.slice( 2 );
const DESKTOP = { width: 1440, height: 900 };
// First width the asides show at (style.css), where the room beside the text column is narrowest.
const NARROW_DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
// Drawings each page shows on desktop, in document order: decorative asides and empty states, captioned figures.
const PAGES = {
	'/': [ 'decorative', 'captioned' ],
	'/adherer/': [ 'captioned' ],
	'/association/': [ 'captioned' ],
	'/contribuer/': [ 'decorative' ],
	'/page-inexistante/': [ 'decorative' ],
};
const JOURNAL = '/actualites/';
// Classes a drawing paints with (art direction), and the preset each takes on the page.
const PRESETS = { ink: 'contrast', soft: 'soft', line: 'line', brand: 'brand', action: 'primary', base: 'base' };
// WCAG 1.4.11: the parts of a captioned drawing that carry its sense.
const MIN_GRAPHIC_RATIO = 3;
const SENSE_CLASSES = [ 'ink', 'soft', 'brand' ];

/**
 * Reads every drawing of the page with the colours it paints and the colour behind it.
 *
 * @param {import('playwright-core').Page} page
 * @returns {Promise<object[]>} One record per .cm-illustration, in document order.
 */
function drawings( page ) {
	return page.evaluate( ( presets ) => {
		const { presetColor, backgroundBehind } = window.cmColor;
		const expected = Object.fromEntries( Object.entries( presets ).map( ( [ name, slug ] ) => [ name, presetColor( slug ) ] ) );
		return [ ...document.querySelectorAll( '.cm-illustration' ) ].map( ( box ) => {
			const svg = box.querySelector( 'svg' );
			const rect = svg.getBoundingClientRect();
			const [ , , vbWidth, vbHeight ] = svg.getAttribute( 'viewBox' ).split( /\s+/ ).map( Number );
			const paints = {};
			for ( const shape of svg.querySelectorAll( '[class]' ) ) {
				const style = getComputedStyle( shape );
				const painted = style.stroke !== 'none' ? style.stroke : style.fill;
				( paints[ shape.getAttribute( 'class' ) ] ??= new Set() ).add( painted );
			}
			return {
				onBand: box.closest( '.has-contrast-background-color' ) !== null,
				shown: svg.getClientRects().length > 0,
				width: rect.width,
				height: rect.height,
				ratio: vbHeight / vbWidth,
				hidden: [ svg.getAttribute( 'aria-hidden' ), svg.getAttribute( 'focusable' ) ].join( '/' ),
				role: svg.getAttribute( 'role' ),
				label: svg.getAttribute( 'aria-label' ) ?? '',
				caption: box.matches( 'figure' ) ? box.querySelector( 'figcaption' )?.textContent.trim() ?? '' : null,
				paints: Object.fromEntries( Object.entries( paints ).map( ( [ name, colors ] ) => [ name, [ ...colors ] ] ) ),
				background: backgroundBehind( box ),
				expected,
			};
		} );
	}, PRESETS );
}

/**
 * A figure's caption is its text alternative, so every drawing stays hidden: a label would repeat the caption.
 *
 * @param {object} drawing - A record from drawings().
 * @param {string} role - 'decorative' or 'captioned'.
 * @returns {string[]} An exposed drawing, an uncaptioned figure, a box not reserved from the viewBox.
 */
function semanticProblems( drawing, role ) {
	return [
		...( Math.abs( drawing.height - drawing.width * drawing.ratio ) <= 1 ? [] : [ `box ${ drawing.width }x${ drawing.height } off its viewBox ratio` ] ),
		...( drawing.hidden === 'true/false' && drawing.role === null && drawing.label === '' ? [] : [ `drawing exposed: aria-hidden/focusable ${ drawing.hidden }, role ${ drawing.role }, label "${ drawing.label }"` ] ),
		...( role === 'decorative' || drawing.caption ? [] : [ 'captioned drawing without a figcaption' ] ),
	];
}

/**
 * @param {object} drawing - A record from drawings().
 * @param {string} role - 'decorative' or 'captioned'.
 * @returns {string[]} A class painted off its preset on the page, or a sense-carrying class under 3:1 on the band.
 */
function colourProblems( drawing, role ) {
	const used = Object.entries( drawing.paints );
	if ( ! drawing.onBand ) {
		return used.filter( ( [ name, colors ] ) => colors.join() !== drawing.expected[ name ] ).map( ( [ name, colors ] ) => `.${ name } painted ${ colors.join( ', ' ) }, preset ${ drawing.expected[ name ] }` );
	}
	const sense = role === 'captioned' ? used.filter( ( [ name ] ) => SENSE_CLASSES.includes( name ) ) : [];
	const knockout = drawing.paints.brand && drawing.paints.base ? [ [ 'base on brand', contrastRatio( drawing.paints.base[ 0 ], drawing.paints.brand[ 0 ] ) ] ] : [];
	return [ ...sense.map( ( [ name, colors ] ) => [ `.${ name } on the band`, contrastRatio( colors[ 0 ], drawing.background ) ] ), ...knockout ]
		.filter( ( [ , value ] ) => value < MIN_GRAPHIC_RATIO )
		.map( ( [ what, value ] ) => `${ what } at ${ value.toFixed( 2 ) }:1` );
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Asides missing, overlapping a line of text, with a block beside them running under them,
 *   or overflowing their section.
 */
function asideProblems( page ) {
	return page.evaluate( () => [ ...document.querySelectorAll( '.cm-illustration--aside' ) ].flatMap( ( aside ) => {
		const box = aside.getBoundingClientRect();
		if ( box.width === 0 ) {
			return [ `aside not shown at ${ innerWidth }px` ];
		}
		const walker = document.createTreeWalker( aside.parentElement, NodeFilter.SHOW_TEXT );
		const lines = [];
		for ( let node = walker.nextNode(); node; node = walker.nextNode() ) {
			const range = document.createRange();
			range.selectNodeContents( node );
			lines.push( ...[ ...range.getClientRects() ].filter( ( rect ) => node.textContent.trim() && rect.width > 0 ) );
		}
		const overlaps = lines.filter( ( rect ) => rect.left < box.right && rect.right > box.left && rect.top < box.bottom && rect.bottom > box.top );
		// A block level with the float must end before it: a wider one only shortens its lines there and wraps under it.
		const wrapping = [ ...aside.parentElement.children ].filter( ( block ) => {
			const rect = block.getBoundingClientRect();
			return block !== aside && rect.height > 0 && rect.top < box.bottom && rect.bottom > box.top && rect.right > box.left + 0.5;
		} );
		const section = aside.parentElement.getBoundingClientRect();
		return [
			...( overlaps.length === 0 ? [] : [ `aside overlaps ${ overlaps.length } text line(s)` ] ),
			...wrapping.map( ( block ) => `<${ block.localName }> beside the aside runs under it at ${ innerWidth }px` ),
			...( box.bottom <= section.bottom + 1 ? [] : [ `aside overflows its section by ${ Math.round( box.bottom - section.bottom ) }px` ] ),
		];
	} ) );
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Asides still shown on a phone, figures wider than the screen, a model figure above its text.
 */
function phoneProblems( page ) {
	return page.evaluate( () => {
		const shownAsides = [ ...document.querySelectorAll( '.cm-illustration--aside' ) ].filter( ( aside ) => aside.getClientRects().length > 0 );
		const wide = [ ...document.querySelectorAll( 'figure.cm-illustration' ) ].filter( ( figure ) => figure.getBoundingClientRect().right > document.documentElement.clientWidth );
		const text = document.querySelector( '.cm-why__text' );
		const model = text?.parentElement.querySelector( 'figure.cm-illustration' );
		return [
			...shownAsides.map( () => 'aside shown on a phone' ),
			...wide.map( () => 'figure wider than the screen' ),
			...( model && model.getBoundingClientRect().top < text.getBoundingClientRect().bottom ? [ 'model figure above its text' ] : [] ),
		];
	} );
}

/**
 * @param {import('playwright-core').Browser} browser
 * @param {object} mode - Colour mode to emulate.
 * @param {string} path - Page to audit.
 * @param {string[]} roles - Drawings the page shows, in document order.
 * @returns {Promise<string[]>} Every problem found on the page in that mode.
 */
async function auditPage( browser, mode, path, roles ) {
	const page = await browser.newPage( { colorScheme: mode.colorScheme, contrast: mode.contrast, viewport: DESKTOP } );
	await page.goto( base + path, { waitUntil: 'networkidle' } );
	await installProbes( page );
	const found = await drawings( page );
	const problems = found.length === roles.length
		? found.flatMap( ( drawing, index ) => [ ...semanticProblems( drawing, roles[ index ] ), ...colourProblems( drawing, roles[ index ] ) ] )
		: [ `${ found.length } drawings, expected ${ roles.length }` ];
	problems.push( ...await asideProblems( page ) );
	await page.setViewportSize( NARROW_DESKTOP );
	problems.push( ...await asideProblems( page ) );
	await page.setViewportSize( PHONE );
	problems.push( ...await phoneProblems( page ) );
	await page.close();
	return problems;
}

/**
 * @param {import('playwright-core').Browser} browser
 * @returns {Promise<Record<string, string[]>>} Pages to audit: the fixed ones, plus the journal while it lists no post.
 */
async function pagesToAudit( browser ) {
	const page = await browser.newPage();
	await page.goto( base + JOURNAL, { waitUntil: 'networkidle' } );
	const empty = await page.locator( '.wp-block-query-no-results' ).count() > 0;
	await page.close();
	console.log( empty ? `ok   ${ JOURNAL } lists no post: the empty journal is audited` : `skip ${ JOURNAL } lists posts: the empty journal is not shown` );
	return empty ? { ...PAGES, [ JOURNAL ]: [ 'decorative' ] } : PAGES;
}

const browser = await chromium.launch();
let failures = 0;
const pages = await pagesToAudit( browser );
for ( const mode of COLOR_MODES ) {
	for ( const [ path, roles ] of Object.entries( pages ) ) {
		const problems = await auditPage( browser, mode, path, roles );
		failures += problems.length;
		console.log( problems.length === 0 ? `ok   ${ path }, ${ mode.name }` : `FAIL ${ path }, ${ mode.name }\n     ${ problems.join( '\n     ' ) }` );
	}
}
await browser.close();
console.log( failures === 0 ? 'illustrations gate passed' : `${ failures } illustrations failures` );
process.exitCode = failures === 0 ? 0 : 1;
