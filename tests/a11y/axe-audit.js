/**
 * Accessibility gate, on every page, in light, dark and high-contrast modes, at desktop and phone widths:
 * axe-core (WCAG 2.2 A/AA + best practices), French page language, 320px reflow, and the identity's stricter rules
 * that axe does not cover: 44px targets on controls, a keyboard walk measuring every focus ring
 * (>= 2px, >= 3:1 against what surrounds it), no ring after a mouse click, and a skip link shown on top of the page.
 * Exits 1 on any failure.
 *
 * Usage: npm run a11y -- [base URL, default http://localhost:8089] [extra paths...]
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

import { chromium } from 'playwright-core';

import { installProbes } from '../lib/color.js';
import { COLOR_MODES } from '../lib/modes.js';
import { innerPagePaths, readManifest } from '../lib/site-pages.js';

const require = createRequire( import.meta.url );
const axeSource = await readFile( require.resolve( 'axe-core/axe.min.js' ), 'utf8' );
const manifest = await readManifest();

const [ base = 'http://localhost:8089', ...extraPaths ] = process.argv.slice( 2 );
// The default category archive renders archive.html even before any post exists.
const fallbackPaths = [ `/category/${ manifest.default_category.slug }/`, '/?s=logiciel', '/page-inexistante/' ];
const paths = [ '/', ...innerPagePaths( manifest ), ...fallbackPaths, ...extraPaths ];

const VIEWPORTS = [
	{ name: 'desktop', width: 1440, height: 900 },
	{ name: 'phone', width: 390, height: 844 },
];
const TAGS = [ 'wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice' ];
const MIN_TARGET_PX = 44;
const MAX_TAB_STOPS = 80;
const MAX_CLICKED_CONTROLS = 80;
// Controls held to the 44px rule; links inside running text are exempt (WCAG 2.5.8 inline exception).
const CONTROL_SELECTOR = 'button, input:not([type=hidden]), select, textarea, .wp-element-button, nav a, footer a, .wp-block-post-terms a, .wp-block-social-link-anchor';

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<Array<{id: string, impact: string, help: string, targets: string[]}>>}
 */
async function axeViolations( page ) {
	await page.addScriptTag( { content: axeSource } );
	const result = await page.evaluate( ( tags ) => window.axe.run( document, { runOnly: { type: 'tag', values: tags }, resultTypes: [ 'violations' ] } ), TAGS );
	return result.violations.map( ( v ) => ( { id: v.id, impact: v.impact, help: v.help, targets: v.nodes.slice( 0, 5 ).map( ( n ) => n.target.join( ' ' ) ) } ) );
}

/**
 * WCAG 1.4.10: content reflows at 320 CSS px without horizontal scrolling.
 *
 * @param {import('playwright-core').Page} page
 * @returns {Promise<number>} Horizontal overflow in px.
 */
async function reflowOverflow( page ) {
	await page.setViewportSize( { width: 320, height: 800 } );
	return page.evaluate( () => document.documentElement.scrollWidth - document.documentElement.clientWidth );
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Controls smaller than MIN_TARGET_PX in either dimension.
 */
async function smallTargets( page ) {
	return page.evaluate( ( [ selector, min ] ) => [ ...document.querySelectorAll( selector ) ]
		.filter( ( el ) => el.offsetParent !== null || el.getClientRects().length > 0 )
		.map( ( el ) => ( { el, box: el.getBoundingClientRect() } ) )
		.filter( ( { box } ) => box.width > 0 && ( box.width < min || box.height < min ) )
		.map( ( { el, box } ) => `${ el.tagName.toLowerCase() }${ el.className ? '.' + String( el.className ).trim().split( /\s+/ ).join( '.' ) : '' } "${ ( el.textContent || el.getAttribute( 'aria-label' ) || '' ).trim().slice( 0, 30 ) }" ${ Math.round( box.width ) }x${ Math.round( box.height ) }` ), [ CONTROL_SELECTOR, MIN_TARGET_PX ] );
}

/**
 * Tabs through the page and checks each focus ring: visible, >= 2px, >= 3:1 against the background it sits on.
 *
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Focus stops whose ring fails.
 */
async function weakFocusRings( page ) {
	const problems = [];
	await page.evaluate( () => document.activeElement?.blur() );
	for ( let stop = 0; stop < MAX_TAB_STOPS; stop++ ) {
		await page.keyboard.press( 'Tab' );
		const ring = await page.evaluate( () => {
			const el = document.activeElement;
			if ( ! el || el === document.body ) {
				return null;
			}
			const { contrastRatio, backgroundBehind } = window.cmColor;
			// A whole-row link (link rows) draws its ring on the ::after overlay stretched over the row.
			const own = getComputedStyle( el );
			const style = own.outlineStyle === 'none' ? getComputedStyle( el, '::after' ) : own;
			const label = `${ el.tagName.toLowerCase() } "${ ( el.textContent || el.getAttribute( 'aria-label' ) || '' ).trim().slice( 0, 30 ) }"`;
			const width = parseFloat( style.outlineWidth );
			if ( style.outlineStyle === 'none' || width < 2 ) {
				return { label, problem: `no 2px outline (${ style.outlineStyle } ${ style.outlineWidth })` };
			}
			// An offset ring sits on the parent's background; a flush one on the element's own.
			const behind = parseFloat( style.outlineOffset ) > 0 ? backgroundBehind( el.parentElement ) : backgroundBehind( el );
			const contrast = contrastRatio( style.outlineColor, behind );
			return contrast < 3 ? { label, problem: `ring contrast ${ contrast.toFixed( 2 ) }:1` } : { label, problem: null };
		} );
		if ( ring === null ) {
			break;
		}
		if ( ring.problem ) {
			problems.push( `${ ring.label }: ${ ring.problem }` );
		}
	}
	return [ ...new Set( problems ) ];
}

/**
 * A mouse click focuses links and buttons without a ring: :focus-visible stays off, and no :focus rule may draw one.
 * Clicks are cancelled before any handler runs, so nothing navigates and the contrast toggle keeps its state.
 * Core's speculation rules prefetch a link on pointerdown: removing them keeps the walk from rendering every target.
 *
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Controls that show an outline once clicked.
 */
async function mouseRings( page ) {
	await page.evaluate( () => {
		document.querySelectorAll( 'script[type="speculationrules"]' ).forEach( ( rules ) => rules.remove() );
		window.addEventListener( 'click', ( event ) => {
			event.preventDefault();
			event.stopImmediatePropagation();
		}, true );
	} );
	const controls = page.locator( 'a[href], button, summary' );
	const count = Math.min( await controls.count(), MAX_CLICKED_CONTROLS );
	const problems = [];
	for ( let index = 0; index < count; index++ ) {
		const control = controls.nth( index );
		// Only controls a pointer can reach: hidden menus and covered links are skipped.
		const point = await control.evaluate( ( el ) => {
			el.scrollIntoView( { block: 'center' } );
			const box = el.getBoundingClientRect();
			const x = box.left + box.width / 2;
			const y = box.top + box.height / 2;
			const hit = box.width > 0 && box.height > 0 ? document.elementFromPoint( x, y ) : null;
			return hit && ( el === hit || el.contains( hit ) ) ? { x, y } : null;
		} );
		if ( point === null ) {
			continue;
		}
		await page.mouse.click( point.x, point.y );
		const ring = await page.evaluate( () => {
			const el = document.activeElement;
			const style = getComputedStyle( el );
			const overlay = getComputedStyle( el, '::after' );
			const drawn = [ style, overlay ].find( ( s ) => s.outlineStyle !== 'none' && parseFloat( s.outlineWidth ) > 0 );
			return drawn ? `${ el.tagName.toLowerCase() } "${ ( el.textContent || el.getAttribute( 'aria-label' ) || '' ).trim().slice( 0, 30 ) }": ${ drawn.outlineStyle } ${ drawn.outlineWidth }` : null;
		} );
		if ( ring !== null ) {
			problems.push( `outline after a mouse click on ${ ring }` );
		}
	}
	return [ ...new Set( problems ) ];
}

/**
 * WCAG 2.4.1 and 2.4.11: the first Tab stop is the skip link, inside the viewport, above every other layer,
 * a 44px target, its text at >= 4.5:1 on its own background.
 *
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>}
 */
async function skipLinkProblems( page ) {
	await page.evaluate( () => {
		document.activeElement?.blur();
		window.scrollTo( 0, 0 );
	} );
	await page.keyboard.press( 'Tab' );
	return page.evaluate( ( min ) => {
		const el = document.activeElement;
		if ( ! el?.matches( '.skip-link' ) ) {
			return [ `first Tab stop is ${ el?.tagName.toLowerCase() }, not the skip link` ];
		}
		const { contrastRatio } = window.cmColor;
		const box = el.getBoundingClientRect();
		const hit = document.elementFromPoint( box.left + box.width / 2, box.top + box.height / 2 );
		const style = getComputedStyle( el );
		const contrast = contrastRatio( style.color, style.backgroundColor );
		return [
			...( box.top >= 0 && box.left >= 0 && box.bottom <= innerHeight && box.right <= innerWidth ? [] : [ 'skip link outside the viewport' ] ),
			...( hit === el || el.contains( hit ) ? [] : [ `skip link covered by ${ hit?.tagName.toLowerCase() }.${ [ ...( hit?.classList ?? [] ) ].join( '.' ) }` ] ),
			...( box.height >= min ? [] : [ `skip link ${ Math.round( box.height ) }px tall` ] ),
			...( contrast >= 4.5 ? [] : [ `skip link text contrast ${ contrast.toFixed( 2 ) }:1` ] ),
		];
	}, MIN_TARGET_PX );
}

const browser = await chromium.launch();
let failures = 0;
for ( const mode of COLOR_MODES ) {
	for ( const viewport of VIEWPORTS ) {
		const context = await browser.newContext( { viewport, colorScheme: mode.colorScheme, contrast: mode.contrast } );
		const page = await context.newPage();
		for ( const path of paths ) {
			await page.goto( base + path, { waitUntil: 'networkidle' } );
			const violations = await axeViolations( page );
			await installProbes( page );
			const lang = await page.evaluate( () => document.documentElement.lang );
			const targets = await smallTargets( page );
			const skipLink = await skipLinkProblems( page );
			const rings = await weakFocusRings( page );
			const clicked = await mouseRings( page );
			const overflow = viewport.name === 'phone' ? await reflowOverflow( page ) : 0;
			if ( viewport.name === 'phone' ) {
				await page.setViewportSize( viewport );
			}
			const label = `${ mode.name.padEnd( 8 ) } ${ viewport.name.padEnd( 7 ) } ${ path }`;
			const problems = [
				...violations.map( ( v ) => `[${ v.impact }] ${ v.id }: ${ v.help }\n       ${ v.targets.join( '\n       ' ) }` ),
				...( lang.startsWith( 'fr' ) ? [] : [ `page language is "${ lang }", expected fr` ] ),
				...targets.map( ( t ) => `target under ${ MIN_TARGET_PX }px: ${ t }` ),
				...skipLink,
				...rings.map( ( r ) => `focus ring: ${ r }` ),
				...clicked,
				...( overflow > 0 ? [ `reflow: ${ overflow }px horizontal overflow at 320px` ] : [] ),
			];
			if ( problems.length === 0 ) {
				console.log( `ok   ${ label }` );
				continue;
			}
			failures += problems.length;
			console.log( `FAIL ${ label }\n     ${ problems.join( '\n     ' ) }` );
		}
		await context.close();
	}
}
await browser.close();
console.log( failures === 0 ? 'accessibility gate passed' : `${ failures } accessibility failures` );
process.exitCode = failures === 0 ? 0 : 1;
