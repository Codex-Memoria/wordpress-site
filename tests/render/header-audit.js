/**
 * Header gate. With scripts, the bar keeps one row at every width, shows the MENU button below 960px, and sticks
 * without hiding a fragment target or the focused control (WCAG 2.4.11); it turns static on short viewports
 * (WCAG 1.4.10). Without scripts, the menu and Adhérer show inline and the script-only controls are hidden.
 * Exits 1 on any failure.
 *
 * Usage: npm run header -- [base URL, default http://localhost:8089]
 */
import { chromium } from 'playwright-core';

import { readManifest } from '../lib/site-pages.js';

const manifest = await readManifest();

const [ base = 'http://localhost:8089' ] = process.argv.slice( 2 );
const HEADER = '.wp-site-blocks > header.wp-block-template-part';
const OPEN_BUTTON = '.cm-header .wp-block-navigation__responsive-container-open';
const INLINE_MENU = '.cm-header .wp-block-navigation__responsive-container';
const NO_SCRIPT_SHEET = 'no-script.css';
// Mirrors the 960px media query in style.css: the inline menu needs about 880px of row.
const OVERLAY_BELOW_PX = 960;
const MIN_TARGET_PX = 44;
// The anchor target clears the bar by spacing|30, the scroll padding's breathing room, less the up to 1px Chromium
// loses by snapping the scroll offset to whole pixels when the target sits at a fractional y.
const ANCHOR_CLEARANCE_PX = 15;
const ROW_WIDTHS = [ 320, 390, 599, 600, 700, 900, 959, 960, 1440 ];
const NO_SCRIPT_VIEWPORTS = [ { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 } ];
const LONG_PAGE = '/association/';
const ANCHOR = '#financement';
const MAX_TAB_STOPS = 120;
const HEADER_LINKS = [ ...manifest.menu.map( ( slug ) => `/${ slug }/` ), '/adherer/' ];

/**
 * @param {import('playwright-core').Page} page
 * @param {string} selector
 * @returns {Promise<{shown: boolean, width: number, height: number}>} Whether the element renders a box, and its size.
 */
function boxOf( page, selector ) {
	return page.evaluate( ( sel ) => {
		const el = document.querySelector( sel );
		const box = el?.getBoundingClientRect();
		const shown = Boolean( el && box.width > 0 && box.height > 0 && getComputedStyle( el ).visibility !== 'hidden' );
		return { shown, width: box?.width ?? 0, height: box?.height ?? 0 };
	}, selector );
}

/**
 * One row means the bar never grows past its --cm-header-bar token: a wrapped row would add a line.
 *
 * @param {import('playwright-core').Page} page
 * @param {number} width
 * @returns {Promise<string[]>}
 */
async function rowProblems( page, width ) {
	await page.setViewportSize( { width, height: 900 } );
	const row = await page.evaluate( ( sel ) => {
		const header = document.querySelector( sel );
		const bar = parseFloat( getComputedStyle( document.documentElement ).getPropertyValue( '--cm-header-bar' ) );
		return {
			height: header.getBoundingClientRect().height,
			// The bar plus the header's 1px bottom rule.
			expected: bar + 1,
			position: getComputedStyle( header ).position,
			overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
		};
	}, HEADER );
	const button = await boxOf( page, OPEN_BUTTON );
	const menu = await boxOf( page, INLINE_MENU );
	const overlay = width < OVERLAY_BELOW_PX;
	console.log( `     ${ width }px: header ${ Math.round( row.height ) }px, ${ overlay ? 'MENU button' : 'inline menu' }` );
	return [
		...( Number.isFinite( row.expected ) && Math.round( row.height ) === row.expected ? [] : [ `header ${ row.height }px tall, expected one ${ row.expected }px row` ] ),
		...( row.position === 'sticky' ? [] : [ `header is ${ row.position }, expected sticky` ] ),
		...( row.overflow > 0 ? [ `${ row.overflow }px horizontal overflow` ] : [] ),
		...( button.shown === overlay ? [] : [ `MENU button ${ button.shown ? 'shown' : 'hidden' }` ] ),
		...( menu.shown === ! overlay ? [] : [ `inline menu ${ menu.shown ? 'shown' : 'hidden' }` ] ),
		...( ! overlay || ( button.width >= MIN_TARGET_PX && button.height >= MIN_TARGET_PX ) ? [] : [ `MENU button ${ Math.round( button.width ) }x${ Math.round( button.height ) }` ] ),
	].map( ( problem ) => `${ width }px: ${ problem }` );
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>}
 */
async function rowsProblems( page ) {
	await page.goto( base + '/', { waitUntil: 'networkidle' } );
	const problems = [];
	for ( const width of ROW_WIDTHS ) {
		problems.push( ...await rowProblems( page, width ) );
	}
	return problems;
}

/**
 * @param {import('playwright-core').Page} page
 * @param {{width: number, height: number}} viewport
 * @returns {Promise<string[]>} A fragment target that lands under the bar or touches it.
 */
async function anchorProblems( page, viewport ) {
	await page.setViewportSize( viewport );
	await page.goto( base + LONG_PAGE + ANCHOR, { waitUntil: 'networkidle' } );
	// Web fonts can reflow the page after the first fragment scroll; scroll again once they have settled.
	await page.evaluate( async ( hash ) => {
		await document.fonts.ready;
		document.querySelector( hash ).scrollIntoView();
	}, ANCHOR );
	const gap = await page.evaluate( ( [ sel, hash ] ) => document.querySelector( hash ).getBoundingClientRect().top - document.querySelector( sel ).getBoundingClientRect().bottom, [ HEADER, ANCHOR ] );
	return gap >= ANCHOR_CLEARANCE_PX ? [] : [ `${ viewport.width }px: ${ ANCHOR } sits ${ Math.round( gap ) }px below the header, expected >= ${ ANCHOR_CLEARANCE_PX }px` ];
}

/**
 * Walks focus backwards from the last control of a long page and flags any focused control the bar covers.
 *
 * @param {import('playwright-core').Page} page
 * @param {{width: number, height: number}} viewport
 * @returns {Promise<string[]>}
 */
async function obscuredFocus( page, viewport ) {
	await page.setViewportSize( viewport );
	await page.goto( base + LONG_PAGE, { waitUntil: 'networkidle' } );
	await page.evaluate( () => {
		const controls = [ ...document.querySelectorAll( 'main a[href], main button, footer a[href], footer button' ) ].filter( ( el ) => el.getClientRects().length > 0 );
		controls.at( -1 ).focus();
	} );
	const problems = [];
	let walked = 0;
	for ( ; walked < MAX_TAB_STOPS; walked++ ) {
		await page.keyboard.press( 'Shift+Tab' );
		const focus = await page.evaluate( ( sel ) => {
			const el = document.activeElement;
			const header = document.querySelector( sel );
			if ( ! el || el === document.body || header.contains( el ) ) {
				return null;
			}
			const box = el.getBoundingClientRect();
			const covered = box.top < header.getBoundingClientRect().bottom;
			return { covered, label: `${ el.tagName.toLowerCase() } "${ ( el.textContent || el.getAttribute( 'aria-label' ) || '' ).trim().slice( 0, 30 ) }"` };
		}, HEADER );
		if ( focus === null ) {
			break;
		}
		if ( focus.covered ) {
			problems.push( `${ viewport.width }px: focused ${ focus.label } is under the header` );
		}
	}
	return walked === 0 ? [ `${ viewport.width }px: no focus stop below the header, nothing was tested` ] : problems;
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} The no-script sheet is wired in the head but never applies while scripts run.
 */
async function scriptedSheetProblems( page ) {
	await page.goto( base + '/', { waitUntil: 'networkidle' } );
	const sheet = await page.evaluate( ( name ) => ( {
		wired: [ ...document.querySelectorAll( 'head noscript' ) ].some( ( n ) => n.textContent.includes( name ) ),
		applied: [ ...document.styleSheets ].some( ( s ) => s.href?.includes( name ) ),
	} ), NO_SCRIPT_SHEET );
	return [
		...( sheet.wired ? [] : [ `no <noscript> link to ${ NO_SCRIPT_SHEET } in the head` ] ),
		...( sheet.applied ? [ `${ NO_SCRIPT_SHEET } applies while scripts run` ] : [] ),
	];
}

/**
 * @param {import('playwright-core').Browser} browser
 * @returns {Promise<string[]>} A sticky header on a landscape phone.
 */
async function shortViewportProblems( browser ) {
	const page = await browser.newPage( { viewport: { width: 844, height: 390 } } );
	await page.goto( base + LONG_PAGE, { waitUntil: 'networkidle' } );
	const position = await page.evaluate( ( sel ) => getComputedStyle( document.querySelector( sel ) ).position, HEADER );
	await page.close();
	return position === 'static' ? [] : [ `844x390: header is ${ position }, expected static` ];
}

/**
 * Without scripts: every header link shows inline and takes focus, the MENU button and the toggle are gone,
 * and the page still reflows at 320px.
 *
 * @param {import('playwright-core').Browser} browser
 * @param {{width: number, height: number}} viewport
 * @returns {Promise<string[]>}
 */
async function noScriptProblems( browser, viewport ) {
	const context = await browser.newContext( { viewport, javaScriptEnabled: false } );
	const page = await context.newPage();
	await page.goto( base + '/', { waitUntil: 'networkidle' } );
	const hidden = await page.evaluate( ( [ sel, links ] ) => {
		const header = document.querySelector( sel );
		// The overlay repeats the menu and Adhérer inside the header; core hides that copy until a script opens it.
		const shown = ( link ) => {
			const box = link.getBoundingClientRect();
			const hit = box.width > 0 ? document.elementFromPoint( box.left + box.width / 2, box.top + box.height / 2 ) : null;
			return Boolean( hit ) && link.contains( hit );
		};
		return links.filter( ( path ) => ! [ ...header.querySelectorAll( 'a[href]' ) ].some( ( a ) => new URL( a.href ).pathname === path && shown( a ) ) );
	}, [ HEADER, HEADER_LINKS ] );
	const focused = new Set();
	for ( let stop = 0; stop < HEADER_LINKS.length + 4; stop++ ) {
		await page.keyboard.press( 'Tab' );
		focused.add( await page.evaluate( ( sel ) => {
			const el = document.activeElement;
			return el?.href && document.querySelector( sel ).contains( el ) ? new URL( el.href ).pathname : '';
		}, HEADER ) );
	}
	const button = await boxOf( page, OPEN_BUTTON );
	const toggle = await boxOf( page, '.cm-contrast-toggle' );
	await page.setViewportSize( { width: 320, height: viewport.height } );
	const overflow = await page.evaluate( () => document.documentElement.scrollWidth - document.documentElement.clientWidth );
	await context.close();
	return [
		...hidden.map( ( path ) => `link to ${ path } not visible` ),
		...HEADER_LINKS.filter( ( path ) => ! focused.has( path ) ).map( ( path ) => `link to ${ path } not reached by Tab` ),
		...( button.shown ? [ 'MENU button shown' ] : [] ),
		...( toggle.shown ? [ 'contrast toggle shown' ] : [] ),
		...( overflow > 0 ? [ `${ overflow }px horizontal overflow at 320px` ] : [] ),
	].map( ( problem ) => `no script, ${ viewport.width }px: ${ problem }` );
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
const page = await browser.newPage();
let failures = 0;
failures += await report( 'no-script sheet stays inert with scripts', () => scriptedSheetProblems( page ) );
failures += await report( 'one row at every width', () => rowsProblems( page ) );
failures += await report( `fragment ${ ANCHOR } clears the bar`, async () => [ ...await anchorProblems( page, { width: 1440, height: 900 } ), ...await anchorProblems( page, { width: 390, height: 844 } ) ] );
failures += await report( 'Shift+Tab focus stays clear of the bar', async () => [ ...await obscuredFocus( page, { width: 1440, height: 900 } ), ...await obscuredFocus( page, { width: 390, height: 844 } ) ] );
failures += await report( 'static on short viewports', () => shortViewportProblems( browser ) );
for ( const viewport of NO_SCRIPT_VIEWPORTS ) {
	failures += await report( `no-script fallback at ${ viewport.width }px`, () => noScriptProblems( browser, viewport ) );
}
await browser.close();
console.log( failures === 0 ? 'header gate passed' : `${ failures } header failures` );
process.exitCode = failures === 0 ? 0 : 1;
