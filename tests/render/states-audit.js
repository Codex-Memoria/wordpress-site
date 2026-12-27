/**
 * Interaction state gate: hover thickens a link or fills a button with ink, the current menu item is a 2px teal
 * underline, a pressed button sinks 1px, and query cards and news rows are single targets. On touch screens no hover
 * state sticks after a tap; with reduced motion nothing transitions; in forced colours every button keeps a border.
 * Exits 1 on any failure.
 *
 * Usage: npm run states -- [base URL, default http://localhost:8089]
 */
import { chromium, errors } from 'playwright-core';

import { readPreset } from '../lib/color.js';

const [ base = 'http://localhost:8089' ] = process.argv.slice( 2 );
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const MENU_PAGE = '/association/';
const CARDS_PAGE = '/projets/';
const ROWS_PAGE = '/actualites/';
const BUTTONS_PAGE = '/';
// The inline header menu; the overlay repeats the same links inside .cm-overlay.
const HEADER_LINKS = '.cm-header .wp-block-navigation-item__content:not(.cm-overlay *)';
const CARD = '.wp-block-group.is-style-card:has(.wp-block-post-title a)';
const ROW = '.cm-rows > li:has(.wp-block-post-terms a)';
const FILLED_BUTTON = 'main .wp-block-button:not(.is-style-outline) > .wp-element-button';
const OUTLINE_BUTTON = 'main .wp-block-button.is-style-outline > .wp-element-button';
const TAPPED = [
	[ CARDS_PAGE, CARD ],
	[ CARDS_PAGE, `${ CARD } .wp-block-post-title a` ],
	[ BUTTONS_PAGE, FILLED_BUTTON ],
	[ BUTTONS_PAGE, OUTLINE_BUTTON ],
	[ MENU_PAGE, 'footer p a[href]' ],
	[ MENU_PAGE, '.wp-block-breadcrumbs a[href]' ],
];
const TRANSITIONED = [ '.cm-header__cta .wp-element-button', '.cm-contrast-toggle', CARD ];
const TRANSITION_S = '0.12s';
const MAX_TAB_STOPS = 60;
const NAVIGATION_TIMEOUT_MS = 5000;
const STATE_PROPS = [ 'backgroundColor', 'border', 'color', 'textDecorationLine', 'textDecorationThickness', 'translate' ];

/**
 * Cancels every click before a handler runs, so pointer checks leave the page and the contrast mode in place.
 *
 * @param {import('playwright-core').Page} page
 * @returns {Promise<void>}
 */
function holdClicks( page ) {
	return page.evaluate( () => window.addEventListener( 'click', ( event ) => {
		event.preventDefault();
		event.stopImmediatePropagation();
	}, true ) );
}

/**
 * @param {import('playwright-core').Locator} target
 * @returns {Promise<{line: string, thickness: string, color: string, ink: string}>}
 */
function decorationOf( target ) {
	return target.evaluate( ( el ) => {
		const style = getComputedStyle( el );
		return { line: style.textDecorationLine, thickness: style.textDecorationThickness, color: style.textDecorationColor, ink: style.color };
	} );
}

/**
 * @param {import('playwright-core').Locator} target
 * @returns {Promise<{x: number, y: number}>} The centre of the element, scrolled into view.
 */
async function centreOf( target ) {
	await target.scrollIntoViewIfNeeded();
	const box = await target.boundingBox();
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * @param {import('playwright-core').Page} page
 * @param {{x: number, y: number}} point
 * @param {string} href
 * @returns {Promise<boolean>} Whether a click at that point navigates to href.
 */
async function opens( page, point, href ) {
	await page.mouse.click( point.x, point.y );
	try {
		await page.waitForURL( href, { timeout: NAVIGATION_TIMEOUT_MS } );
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
 * @returns {Promise<string[]>} The hovered menu item (1px ink) and the current one (2px teal) look different.
 */
async function menuProblems( page ) {
	await page.goto( base + MENU_PAGE, { waitUntil: 'networkidle' } );
	const current = page.locator( `${ HEADER_LINKS }[aria-current="page"]` ).first();
	const other = page.locator( `${ HEADER_LINKS }:not([aria-current])` ).first();
	const rest = await decorationOf( other );
	await other.hover();
	const hovered = await decorationOf( other );
	const marked = await decorationOf( current );
	const teal = await readPreset( page, 'primary' );
	return [
		...( rest.line === 'none' ? [] : [ `resting item underlined (${ rest.line })` ] ),
		...( hovered.line === 'underline' && hovered.thickness === '1px' && hovered.color === hovered.ink ? [] : [ `hovered item: ${ JSON.stringify( hovered ) }, expected a 1px underline in its ink` ] ),
		...( marked.line === 'underline' && marked.thickness === '2px' && marked.color === teal ? [] : [ `current item: ${ JSON.stringify( marked ) }, expected a 2px ${ teal } underline` ] ),
	];
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} A content link keeps its underline on hover and thickens it to 2px.
 */
async function contentLinkProblems( page ) {
	await page.goto( base + MENU_PAGE, { waitUntil: 'networkidle' } );
	const links = page.locator( ':is(main, footer) a[href]:not(.wp-element-button, .cm-logo)' );
	const index = await links.evaluateAll( ( els ) => els.findIndex( ( el ) => getComputedStyle( el ).textDecorationLine === 'underline' && el.getClientRects().length > 0 ) );
	if ( index < 0 ) {
		return [ 'no underlined content link, nothing was tested' ];
	}
	const link = links.nth( index );
	await link.hover();
	const hovered = await decorationOf( link );
	return hovered.line === 'underline' && hovered.thickness === '2px' ? [] : [ `hovered link: ${ JSON.stringify( hovered ) }, expected a 2px underline` ];
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Filled buttons fill with ink on hover; outline buttons fill with the ink of their band.
 */
async function buttonHoverProblems( page ) {
	await page.goto( base + BUTTONS_PAGE, { waitUntil: 'networkidle' } );
	const [ ink, paper ] = [ await readPreset( page, 'contrast' ), await readPreset( page, 'base' ) ];
	const problems = [];
	for ( const selector of [ FILLED_BUTTON, OUTLINE_BUTTON ] ) {
		const buttons = page.locator( selector );
		for ( let index = 0; index < await buttons.count(); index++ ) {
			const button = buttons.nth( index );
			const onInk = await button.evaluate( ( el ) => Boolean( el.closest( '.has-contrast-background-color' ) ) );
			const [ fill, text ] = onInk ? [ paper, ink ] : [ ink, paper ];
			await button.hover();
			const style = await button.evaluate( ( el ) => {
				const s = getComputedStyle( el );
				return { background: s.backgroundColor, border: s.borderTopColor, color: s.color, width: s.borderTopWidth };
			} );
			// A transparent border shows the fill under it; it only draws in forced colours.
			const bordered = style.width === '0px' || style.border === fill || style.border === 'rgba(0, 0, 0, 0)';
			if ( style.background !== fill || style.color !== text || ! bordered ) {
				problems.push( `${ await button.textContent() }: ${ JSON.stringify( style ) }, expected ${ text } on ${ fill }` );
			}
		}
	}
	return problems;
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} A pressed button and the contrast toggle sink by 1px.
 */
async function activeProblems( page ) {
	await page.goto( base + BUTTONS_PAGE, { waitUntil: 'networkidle' } );
	await holdClicks( page );
	const problems = [];
	for ( const selector of [ FILLED_BUTTON, '.cm-contrast-toggle' ] ) {
		// The overlay repeats the toggle, hidden until the menu opens.
		const control = page.locator( selector ).filter( { visible: true } ).first();
		const point = await centreOf( control );
		await page.mouse.move( point.x, point.y );
		await page.mouse.down();
		const translate = await control.evaluate( ( el ) => getComputedStyle( el ).translate );
		await page.mouse.up();
		if ( translate !== '0px 1px' ) {
			problems.push( `${ selector } pressed: translate ${ translate }, expected 0px 1px` );
		}
	}
	return problems;
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} A card turns its border teal under the pointer, opens its page from any point,
 * and takes one Tab stop whose ring is drawn around the card.
 */
async function cardProblems( page ) {
	await page.goto( base + CARDS_PAGE, { waitUntil: 'networkidle' } );
	const card = page.locator( CARD ).first();
	if ( await card.count() === 0 ) {
		return [ `no project card on ${ CARDS_PAGE }, nothing was tested` ];
	}
	const title = card.locator( '.wp-block-post-title a' );
	const href = await title.evaluate( ( el ) => el.href );
	const ring = await focusRing( page, card, title );
	const excerpt = await centreOf( card.locator( '.wp-block-post-excerpt' ) );
	await page.mouse.move( excerpt.x, excerpt.y );
	const border = await card.evaluate( ( el ) => getComputedStyle( el ).borderTopColor );
	const teal = await readPreset( page, 'primary' );
	return [
		...ring,
		...( border === teal ? [] : [ `hovered card border ${ border }, expected ${ teal }` ] ),
		...( await opens( page, excerpt, href ) ? [] : [ `a click on the excerpt does not open ${ href }` ] ),
	];
}

/**
 * Tabs to the title link and checks the ring: one Tab stop in the card, the link's own outline off, and a 2px
 * outline on its ::after overlay, whose containing block is the card.
 *
 * @param {import('playwright-core').Page} page
 * @param {import('playwright-core').Locator} card
 * @param {import('playwright-core').Locator} title
 * @returns {Promise<string[]>}
 */
async function focusRing( page, card, title ) {
	const stops = await card.evaluate( ( el ) => el.querySelectorAll( 'a[href], button, [tabindex]:not([tabindex="-1"])' ).length );
	await page.evaluate( () => document.activeElement?.blur() );
	for ( let stop = 0; stop < MAX_TAB_STOPS && ! await title.evaluate( ( el ) => el === document.activeElement ); stop++ ) {
		await page.keyboard.press( 'Tab' );
	}
	const ring = await title.evaluate( ( el ) => ( {
		focused: el === document.activeElement,
		own: getComputedStyle( el ).outlineStyle,
		overlay: `${ getComputedStyle( el, '::after' ).outlineStyle } ${ getComputedStyle( el, '::after' ).outlineWidth }`,
		inset: getComputedStyle( el, '::after' ).inset,
		aroundCard: el.offsetParent === el.closest( '.is-style-card' ),
	} ) );
	if ( ! ring.focused ) {
		return [ `Tab never reached the card title within ${ MAX_TAB_STOPS } stops` ];
	}
	return [
		...( stops === 1 ? [] : [ `${ stops } Tab stops in the card, expected 1` ] ),
		...( ring.own === 'none' ? [] : [ `the title link draws its own ${ ring.own } ring as well` ] ),
		...( ring.overlay === 'solid 2px' && ring.inset === '0px' && ring.aroundCard ? [] : [ `card ring: ${ JSON.stringify( ring ) }, expected a 2px outline on an overlay covering the card` ] ),
	];
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} A click anywhere on a news row opens the post; the category link still opens the category.
 */
async function rowProblems( page ) {
	await page.goto( base + ROWS_PAGE, { waitUntil: 'networkidle' } );
	const row = page.locator( ROW ).first();
	if ( await row.count() === 0 ) {
		return [ `no news row with a category on ${ ROWS_PAGE }, nothing was tested` ];
	}
	const post = await row.locator( '.wp-block-post-title a' ).evaluate( ( el ) => el.href );
	const term = row.locator( '.wp-block-post-terms a' ).first();
	const category = await term.evaluate( ( el ) => el.href );
	const date = await centreOf( row.locator( '.wp-block-post-date' ) );
	const opensPost = await opens( page, date, post );
	await page.goto( base + ROWS_PAGE, { waitUntil: 'networkidle' } );
	const opensCategory = await opens( page, await centreOf( term ), category );
	return [
		...( opensPost ? [] : [ `a click on the date does not open ${ post }` ] ),
		...( opensCategory ? [] : [ `a click on the category does not open ${ category }` ] ),
	];
}

/**
 * Taps each control with navigation held, then compares its state with the one before the tap.
 * Reduced motion keeps a transition from blurring the comparison.
 *
 * @param {import('playwright-core').Browser} browser
 * @returns {Promise<string[]>}
 */
async function touchProblems( browser ) {
	const context = await browser.newContext( { viewport: PHONE, hasTouch: true, isMobile: true, reducedMotion: 'reduce' } );
	const page = await context.newPage();
	const problems = [];
	for ( const [ path, selector ] of TAPPED ) {
		await page.goto( base + path, { waitUntil: 'networkidle' } );
		if ( await page.evaluate( () => matchMedia( '(hover: hover)' ).matches ) ) {
			return [ 'touch emulation still reports hover: hover, nothing was tested' ];
		}
		await holdClicks( page );
		const control = page.locator( selector ).first();
		// A borderless button keeps a computed border colour that never shows, so only a drawn border counts.
		const read = () => control.evaluate( ( el, props ) => {
			const style = getComputedStyle( el );
			const border = style.borderTopWidth === '0px' ? 'none' : `${ style.borderTopWidth } ${ style.borderTopColor }`;
			return Object.fromEntries( props.map( ( prop ) => [ prop, prop === 'border' ? border : style[ prop ] ] ) );
		}, STATE_PROPS );
		const before = await read();
		const point = await centreOf( control );
		await page.touchscreen.tap( point.x, point.y );
		// Chromium holds :active for a moment after a tap to show the press; only what outlasts it sticks.
		await control.evaluate( ( el ) => new Promise( ( resolve ) => {
			const settle = () => ( el.matches( ':active' ) ? requestAnimationFrame( settle ) : resolve() );
			settle();
		} ) );
		const after = await read();
		const stuck = STATE_PROPS.filter( ( prop ) => before[ prop ] !== after[ prop ] );
		if ( stuck.length > 0 ) {
			problems.push( `${ path } ${ selector }: ${ stuck.map( ( prop ) => `${ prop } ${ before[ prop ] } -> ${ after[ prop ] }` ).join( ', ' ) }` );
		}
	}
	await context.close();
	return problems;
}

/**
 * @param {import('playwright-core').Browser} browser
 * @param {'reduce' | 'no-preference'} reducedMotion
 * @param {string} expected
 * @returns {Promise<string[]>} Controls whose transition duration differs from the expected one.
 */
async function motionProblems( browser, reducedMotion, expected ) {
	const context = await browser.newContext( { viewport: DESKTOP, reducedMotion } );
	const page = await context.newPage();
	await page.goto( base + CARDS_PAGE, { waitUntil: 'networkidle' } );
	const problems = [];
	for ( const selector of TRANSITIONED ) {
		const duration = await page.locator( selector ).first().evaluate( ( el ) => getComputedStyle( el ).transitionDuration );
		if ( duration !== expected ) {
			problems.push( `${ reducedMotion }: ${ selector } transitions in ${ duration }, expected ${ expected }` );
		}
	}
	await context.close();
	return problems;
}

/**
 * Forced colours replace every fill with Canvas, so only a border keeps a button's box (Windows High Contrast).
 *
 * @param {import('playwright-core').Browser} browser
 * @returns {Promise<string[]>} Buttons of the home page drawn without a visible border in forced colours.
 */
async function forcedColorProblems( browser ) {
	const context = await browser.newContext( { viewport: DESKTOP, forcedColors: 'active' } );
	const page = await context.newPage();
	await page.goto( base + BUTTONS_PAGE, { waitUntil: 'networkidle' } );
	const unboxed = await page.locator( '.wp-element-button' ).evaluateAll( ( buttons ) => buttons
		.filter( ( button ) => button.getClientRects().length > 0 )
		.map( ( button ) => ( { label: button.textContent.trim(), style: getComputedStyle( button ) } ) )
		.filter( ( { style } ) => style.borderTopStyle === 'none' || parseFloat( style.borderTopWidth ) < 1 || style.borderTopColor === style.backgroundColor || /, 0\)$|^transparent$/.test( style.borderTopColor ) )
		.map( ( { label, style } ) => `« ${ label } » border ${ style.borderTopWidth } ${ style.borderTopStyle } ${ style.borderTopColor } on ${ style.backgroundColor }` ) );
	await context.close();
	return unboxed;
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
// Reduced motion reads each state at its end value, not partway through the 120ms transition.
const page = await browser.newPage( { viewport: DESKTOP, reducedMotion: 'reduce' } );
let failures = 0;
failures += await report( 'hovered and current menu items differ', () => menuProblems( page ) );
failures += await report( 'content links thicken on hover', () => contentLinkProblems( page ) );
failures += await report( 'buttons fill with ink on hover', () => buttonHoverProblems( page ) );
failures += await report( 'pressed controls sink 1px', () => activeProblems( page ) );
failures += await report( 'a project card is one target', () => cardProblems( page ) );
failures += await report( 'a news row is one target beside its category', () => rowProblems( page ) );
failures += await report( 'no hover state sticks after a tap', () => touchProblems( browser ) );
failures += await report( 'controls transition without a motion preference', () => motionProblems( browser, 'no-preference', TRANSITION_S ) );
failures += await report( 'nothing transitions with reduced motion', () => motionProblems( browser, 'reduce', '0s' ) );
failures += await report( 'buttons keep their box in forced colours', () => forcedColorProblems( browser ) );
await browser.close();
console.log( failures === 0 ? 'state gate passed' : `${ failures } state failures` );
process.exitCode = failures === 0 ? 0 : 1;
