/**
 * Mobile menu gate: the MENU button opens the navigation-overlay template part, in light, dark and high-contrast
 * modes at phone and tablet widths. The overlay replaces core's default list, keeps the logo where the header drew
 * it, numbers its rows inside the header landmark named Menu principal with no landmark nested in the dialog, marks
 * the current page with §, holds a fixed Tab path and gives focus back to MENU on Escape; its contrast toggle drives
 * the header one, and at 200% zoom it scrolls inside the dialog (WCAG 1.4.10). axe-core and the 44px target rule run
 * on the open dialog, which the a11y gate never opens. Exits 1 on any failure.
 *
 * Usage: npm run overlay -- [base URL, default http://localhost:8089]
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

import { chromium, errors } from 'playwright-core';

import { COLOR_MODES } from '../lib/modes.js';
import { readManifest } from '../lib/site-pages.js';

const require = createRequire( import.meta.url );
const axeSource = await readFile( require.resolve( 'axe-core/axe.min.js' ), 'utf8' );
const manifest = await readManifest();

const [ base = 'http://localhost:8089' ] = process.argv.slice( 2 );
// A menu destination, so one row is the current page.
const PAGE = `/${ manifest.menu[ 0 ] }/`;
const WIDTHS = [ 390, 800 ];
const HEIGHT_PX = 844;
// A 1280x720 screen at 200% zoom.
const ZOOMED = { width: 640, height: 360 };
const MIN_ROW_PX = 60;
const MIN_TARGET_PX = 44;
const SETTLE_MS = 2000;
const TAGS = [ 'wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice' ];
const OPEN_BUTTON = '.cm-header .wp-block-navigation__responsive-container-open';
const CONTAINER = '.cm-header .wp-block-navigation__responsive-container';
const HEADER_LOGO = '.cm-header__bar > .cm-logo';
const OVERLAY_LOGO = '.cm-overlay .cm-logo';
const ROW_LINKS = '.cm-overlay__nav .wp-block-navigation-item__content';
// parts/header.html: the ariaLabel of the navigation block.
const MENU_LANDMARK = 'Menu principal';
// One full lap: logo, Fermer, toggle, the menu rows, the two actions, then back to the logo.
const TAB_PATH = [ 'a /', 'button.cm-overlay__close', 'button.cm-contrast-toggle', ...manifest.menu.map( ( slug ) => `a /${ slug }/` ), 'a /adherer/', 'a /adherer/#don', 'a /' ];

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string>} The focused control, as a TAB_PATH entry, or where focus escaped to.
 */
function focusedStop( page ) {
	return page.evaluate( () => {
		const el = document.activeElement;
		if ( ! el?.closest( '.cm-overlay' ) ) {
			return `outside the overlay: ${ el?.tagName.toLowerCase() }.${ [ ...( el?.classList ?? [] ) ].join( '.' ) }`;
		}
		if ( el.href ) {
			const url = new URL( el.href );
			return `a ${ url.pathname }${ url.hash }`;
		}
		return `${ el.tagName.toLowerCase() }.${ el.classList[ 0 ] }`;
	} );
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<void>} Resolves once core's script has opened the dialog from the keyboard.
 */
async function openFromKeyboard( page ) {
	await page.focus( OPEN_BUTTON );
	await page.keyboard.press( 'Enter' );
	await page.waitForSelector( `${ CONTAINER }.is-menu-open .cm-overlay` );
	// Core fades the dialog in from a few pixels lower; geometry is read once it has landed.
	await page.evaluate( () => Promise.all( document.getAnimations().map( ( animation ) => animation.finished ) ) );
}

/**
 * @param {import('playwright-core').Page} page
 * @param {string} selector
 * @returns {Promise<{x: number, y: number, width: number, height: number}>}
 */
function boxOf( page, selector ) {
	return page.evaluate( ( sel ) => {
		const { x, y, width, height } = document.querySelector( sel ).getBoundingClientRect();
		return { x, y, width, height };
	}, selector );
}

/**
 * Core prints its default list next to the template part and hides it with CSS: only the overlay's list may show.
 *
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>}
 */
function listProblems( page ) {
	return page.evaluate( ( sel ) => {
		const lists = [ ...document.querySelectorAll( `${ sel } ul.wp-block-navigation__container` ) ].filter( ( ul ) => ul.checkVisibility() );
		return lists.length === 1 && lists[ 0 ].closest( '.cm-overlay' ) ? [] : [ `${ lists.length } menu lists shown, expected the overlay's only` ];
	}, CONTAINER );
}

/**
 * Rows are 60px, numbered on one counter, and the current page swaps its number for a rubric §.
 * Generated counter text is not readable from script, so the number is checked through the content rule.
 *
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>}
 */
function rowProblems( page ) {
	return page.evaluate( ( [ sel, minRow, count ] ) => {
		const rows = [ ...document.querySelectorAll( sel ) ];
		const probe = document.querySelector( '.cm-overlay' ).appendChild( document.createElement( 'span' ) );
		probe.style.color = 'var(--wp--preset--color--rubric)';
		const rubric = getComputedStyle( probe ).color;
		probe.remove();
		const problems = rows.flatMap( ( row ) => {
			const label = row.textContent.trim();
			const mark = getComputedStyle( row, '::before' );
			const height = row.getBoundingClientRect().height;
			const current = row.getAttribute( 'aria-current' ) === 'page';
			return [
				// Layout rounds to the device pixel: 59.99px is a 60px row.
				...( Math.round( height ) >= minRow ? [] : [ `row "${ label }" ${ height.toFixed( 2 ) }px tall` ] ),
				...( ! current && ! mark.content.includes( 'counter(cm-nav, decimal-leading-zero)' ) ? [ `row "${ label }" unnumbered: ${ mark.content }` ] : [] ),
				...( current && ! mark.content.startsWith( '"§"' ) ? [ `current row "${ label }" shows ${ mark.content }` ] : [] ),
				...( current && mark.color !== rubric ? [ `current row § is ${ mark.color }, expected rubric ${ rubric }` ] : [] ),
			];
		} );
		const list = rows[ 0 ]?.closest( 'ul' );
		const counted = rows.filter( ( row ) => getComputedStyle( row.parentElement ).counterIncrement.startsWith( 'cm-nav' ) );
		return [
			...( rows.length === count ? [] : [ `${ rows.length } rows, expected ${ count }` ] ),
			...( list && getComputedStyle( list ).counterReset.startsWith( 'cm-nav' ) ? [] : [ 'the row list does not reset cm-nav' ] ),
			...( counted.length === rows.length ? [] : [ `${ rows.length - counted.length } rows skip the counter` ] ),
			...( rows.some( ( row ) => row.getAttribute( 'aria-current' ) === 'page' ) ? [] : [ 'no row marks the current page' ] ),
			...problems,
		];
	}, [ ROW_LINKS, MIN_ROW_PX, manifest.menu.length ] );
}

/**
 * The overlay renders inside the header navigation, so that named landmark holds the dialog and its rows, and no
 * landmark nests inside it.
 *
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>}
 */
async function landmarkProblems( page ) {
	const landmarks = page.getByRole( 'navigation', { name: MENU_LANDMARK, exact: true } );
	const count = await landmarks.count();
	const rows = count === 1 ? await landmarks.locator( ROW_LINKS ).count() : 0;
	const nested = await page.locator( CONTAINER ).getByRole( 'navigation' ).count();
	return [
		...( count === 1 && rows === manifest.menu.length ? [] : [ `${ count } navigation landmarks named ${ MENU_LANDMARK }, holding ${ rows } rows` ] ),
		...( nested === 0 ? [] : [ `${ nested } navigation landmarks nested in the dialog` ] ),
	];
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Horizontal overflow of the page or of the dialog.
 */
function overflowProblems( page ) {
	return page.evaluate( ( sel ) => {
		const root = document.documentElement;
		const dialog = document.querySelector( sel );
		const overflows = { page: root.scrollWidth - root.clientWidth, dialog: dialog.scrollWidth - dialog.clientWidth };
		return Object.entries( overflows ).filter( ( [ , px ] ) => px > 0 ).map( ( [ where, px ] ) => `${ px }px horizontal overflow in the ${ where }` );
	}, CONTAINER );
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} axe-core violations inside the open dialog, and its controls under 44px.
 */
async function dialogA11yProblems( page ) {
	await page.addScriptTag( { content: axeSource } );
	const result = await page.evaluate( ( [ sel, tags ] ) => window.axe.run( { include: [ sel ] }, { runOnly: { type: 'tag', values: tags }, resultTypes: [ 'violations' ] } ), [ CONTAINER, TAGS ] );
	const small = await page.evaluate( ( [ sel, min ] ) => [ ...document.querySelectorAll( `${ sel } :is(a[href], button)` ) ]
		.filter( ( el ) => el.checkVisibility() )
		.map( ( el ) => ( { label: ( el.textContent || el.getAttribute( 'aria-label' ) ).trim().slice( 0, 30 ), box: el.getBoundingClientRect() } ) )
		.filter( ( { box } ) => box.width < min || box.height < min )
		.map( ( { label, box } ) => `target under ${ min }px: "${ label }" ${ Math.round( box.width ) }x${ Math.round( box.height ) }` ), [ CONTAINER, MIN_TARGET_PX ] );
	return [ ...result.violations.map( ( v ) => `[${ v.impact }] ${ v.id }: ${ v.nodes.map( ( n ) => n.target.join( ' ' ) ).slice( 0, 3 ).join( ', ' ) }` ), ...small ];
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Stops where Tab leaves TAB_PATH.
 */
async function tabPathProblems( page ) {
	const walked = [ await focusedStop( page ) ];
	for ( let stop = 1; stop < TAB_PATH.length; stop++ ) {
		await page.keyboard.press( 'Tab' );
		walked.push( await focusedStop( page ) );
	}
	return walked.flatMap( ( stop, index ) => ( stop === TAB_PATH[ index ] ? [] : [ `Tab stop ${ index + 1 } is ${ stop }, expected ${ TAB_PATH[ index ] }` ] ) );
}

/**
 * @param {Promise<unknown>} wait - A Playwright wait with a timeout.
 * @returns {Promise<boolean>} Whether the awaited state came before the timeout.
 */
async function arrives( wait ) {
	try {
		await wait;
		return true;
	} catch ( error ) {
		if ( error instanceof errors.TimeoutError ) {
			return false;
		}
		throw error;
	}
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} The header toggle not following a press on the overlay toggle.
 */
async function toggleProblems( page ) {
	const pressed = () => page.$$eval( '.cm-contrast-toggle', ( toggles ) => toggles.map( ( toggle ) => toggle.getAttribute( 'aria-pressed' ) ) );
	const expected = String( ( await pressed() )[ 0 ] !== 'true' );
	await page.click( '.cm-overlay .cm-contrast-toggle' );
	// The press applies inside a view transition, a frame after the click.
	const synced = await arrives( page.waitForFunction( ( value ) => [ ...document.querySelectorAll( '.cm-contrast-toggle' ) ].every( ( toggle ) => toggle.getAttribute( 'aria-pressed' ) === value ), expected, { timeout: SETTLE_MS } ) );
	return synced ? [] : [ `a press in the overlay left the toggles at [${ await pressed() }], expected all ${ expected }` ];
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Escape leaving the dialog open or focus elsewhere than MENU.
 */
async function escapeProblems( page ) {
	await page.keyboard.press( 'Escape' );
	const state = await page.evaluate( ( [ container, button ] ) => ( {
		open: document.querySelector( container ).classList.contains( 'is-menu-open' ),
		onButton: document.activeElement === document.querySelector( button ),
	} ), [ CONTAINER, OPEN_BUTTON ] );
	return [ ...( state.open ? [ 'Escape left the dialog open' ] : [] ), ...( state.onButton ? [] : [ 'Escape did not return focus to MENU' ] ) ];
}

/**
 * The logo keeps its place and its pixels when the header bar turns into the overlay bar.
 *
 * @param {import('playwright-core').Page} page
 * @param {() => Promise<void>} open
 * @returns {Promise<string[]>}
 */
async function logoShiftProblems( page, open ) {
	const closed = await boxOf( page, HEADER_LOGO );
	const closedPixels = await page.screenshot( { clip: closed } );
	await open();
	const opened = await boxOf( page, OVERLAY_LOGO );
	const openedPixels = await page.screenshot( { clip: closed } );
	const shift = [ 'x', 'y', 'width', 'height' ].filter( ( key ) => Math.abs( closed[ key ] - opened[ key ] ) > 0.5 );
	return [
		...( shift.length === 0 ? [] : [ `logo moved: ${ shift.map( ( key ) => `${ key } ${ closed[ key ].toFixed( 1 ) } -> ${ opened[ key ].toFixed( 1 ) }` ).join( ', ' ) }` ] ),
		...( closedPixels.equals( openedPixels ) ? [] : [ 'logo pixels differ between the header and the overlay' ] ),
	];
}

/**
 * @param {import('playwright-core').Browser} browser
 * @param {import('../lib/modes.js').ColorMode} mode
 * @param {number} width
 * @returns {Promise<string[]>}
 */
async function overlayProblems( browser, mode, width ) {
	const context = await browser.newContext( { viewport: { width, height: HEIGHT_PX }, colorScheme: mode.colorScheme, contrast: mode.contrast } );
	const page = await context.newPage();
	await page.goto( base + PAGE, { waitUntil: 'networkidle' } );
	await page.evaluate( () => document.fonts.ready );
	const problems = [
		...await logoShiftProblems( page, () => openFromKeyboard( page ) ),
		...await listProblems( page ),
		...await rowProblems( page ),
		...await landmarkProblems( page ),
		...await overflowProblems( page ),
		...await dialogA11yProblems( page ),
		...await tabPathProblems( page ),
		// Last but Escape: the press switches the colour mode under test.
		...await toggleProblems( page ),
		...await escapeProblems( page ),
	];
	await context.close();
	return problems;
}

/**
 * At 200% zoom the overlay is taller than the viewport: it scrolls inside the dialog while the page stays put.
 *
 * @param {import('playwright-core').Browser} browser
 * @returns {Promise<string[]>}
 */
async function zoomProblems( browser ) {
	const context = await browser.newContext( { viewport: ZOOMED } );
	const page = await context.newPage();
	await page.goto( base + PAGE, { waitUntil: 'networkidle' } );
	await openFromKeyboard( page );
	await page.focus( '.cm-overlay__actions .is-style-outline a' );
	const state = await page.evaluate( ( sel ) => {
		const dialog = document.querySelector( sel );
		const last = document.activeElement.getBoundingClientRect();
		return {
			scrolls: dialog.scrollHeight > dialog.clientHeight && dialog.scrollTop > 0,
			lastShown: last.top >= 0 && last.bottom <= innerHeight,
			pageScroll: window.scrollY,
		};
	}, CONTAINER );
	await context.close();
	return [
		...( state.scrolls ? [] : [ 'the dialog does not scroll to its last control' ] ),
		...( state.lastShown ? [] : [ 'the last control stays out of view' ] ),
		...( state.pageScroll === 0 ? [] : [ `the page behind scrolled by ${ state.pageScroll }px` ] ),
	].map( ( problem ) => `${ ZOOMED.width }x${ ZOOMED.height }: ${ problem }` );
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
	for ( const width of WIDTHS ) {
		failures += await report( `${ mode.name.padEnd( 8 ) } ${ width }px`, () => overlayProblems( browser, mode, width ) );
	}
}
failures += await report( 'scrolls inside the dialog at 200% zoom', () => zoomProblems( browser ) );
await browser.close();
console.log( failures === 0 ? 'overlay gate passed' : `${ failures } overlay failures` );
process.exitCode = failures === 0 ? 0 : 1;
