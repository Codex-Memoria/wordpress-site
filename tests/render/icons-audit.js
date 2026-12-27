/**
 * Icons gate: the home page lists the SVG favicon once, after the PNG site icons, served as SVG; in each colour
 * scheme the favicon tile takes the text colour and the theme-color meta matches the page background. In light,
 * dark and high-contrast modes, the principle icons render at 32px, hidden from assistive technology, in the colour
 * of the heading below them. Exits 1 on any failure.
 *
 * Usage: npm run icons -- [base URL, default http://localhost:8089]
 */
import { chromium } from 'playwright-core';

import { COLOR_MODES } from '../lib/modes.js';

const [ base = 'http://localhost:8089' ] = process.argv.slice( 2 );
const SCHEMES = [ 'light', 'dark' ];
const PRINCIPLE_ICONS = 3;
const ICON_PX = 32;

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Favicon links that are missing, repeated, placed before a PNG icon or served under another type.
 */
async function linkProblems( page ) {
	const icons = await page.evaluate( () => [ ...document.querySelectorAll( 'link[rel="icon"]' ) ].map( ( link ) => ( { href: link.href, type: link.type } ) ) );
	const svg = icons.filter( ( icon ) => icon.type === 'image/svg+xml' );
	if ( svg.length !== 1 ) {
		return [ `${ svg.length } SVG favicon links` ];
	}
	const problems = icons.at( -1 ) === svg[ 0 ] ? [] : [ 'SVG favicon is not the last icon link' ];
	const response = await page.request.get( svg[ 0 ].href );
	const type = response.headers()[ 'content-type' ];
	return response.ok() && type?.startsWith( 'image/svg+xml' ) ? problems : [ ...problems, `${ svg[ 0 ].href }: ${ response.status() } ${ type }` ];
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} A theme-color or a favicon tile that differs from the scheme's background or text colour.
 */
async function colourProblems( page ) {
	const found = await page.evaluate( async () => {
		const toHex = ( rgb ) => '#' + rgb.slice( 0, 3 ).map( ( value ) => value.toString( 16 ).padStart( 2, '0' ) ).join( '' ).toUpperCase();
		const parse = ( css ) => toHex( css.match( /\d+/g ).map( Number ) );
		const meta = [ ...document.querySelectorAll( 'meta[name="theme-color"]' ) ].find( ( tag ) => matchMedia( tag.media ).matches );
		const image = new Image();
		image.src = document.querySelector( 'link[rel="icon"][type="image/svg+xml"]' ).href;
		await image.decode();
		const canvas = Object.assign( document.createElement( 'canvas' ), { width: 64, height: 64 } );
		const context = canvas.getContext( '2d' );
		context.drawImage( image, 0, 0, 64, 64 );
		// A tile pixel clear of the rounded corner and of the mark.
		const tile = toHex( [ ...context.getImageData( 4, 32, 1, 1 ).data ] );
		return {
			meta: meta?.content.toUpperCase(),
			background: parse( getComputedStyle( document.body ).backgroundColor ),
			text: parse( getComputedStyle( document.body ).color ),
			tile,
		};
	} );
	return [
		...( found.meta === found.background ? [] : [ `theme-color ${ found.meta }, page background ${ found.background }` ] ),
		...( found.tile === found.text ? [] : [ `favicon tile ${ found.tile }, page text ${ found.text }` ] ),
	];
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Principle icons missing, sized off 32px, exposed to assistive technology or stroked in another colour than their heading.
 */
async function principleIconProblems( page ) {
	const icons = await page.evaluate( () => [ ...document.querySelectorAll( 'main svg' ) ]
		.filter( ( svg ) => svg.nextElementSibling?.matches( 'h2' ) )
		.map( ( svg ) => {
			const box = svg.getBoundingClientRect();
			return {
				heading: svg.nextElementSibling.textContent.trim(),
				size: [ box.width, box.height ],
				hidden: [ svg.getAttribute( 'aria-hidden' ), svg.getAttribute( 'focusable' ) ],
				strokes: [ ...new Set( [ ...svg.querySelectorAll( '*' ) ].map( ( shape ) => getComputedStyle( shape ).stroke ) ) ],
				text: getComputedStyle( svg.nextElementSibling ).color,
			};
		} ) );
	if ( icons.length !== PRINCIPLE_ICONS ) {
		return [ `${ icons.length } principle icons` ];
	}
	return icons.flatMap( ( icon ) => [
		...( icon.size.every( ( px ) => px === ICON_PX ) ? [] : [ `${ icon.heading }: ${ icon.size.join( 'x' ) }px` ] ),
		...( icon.hidden.join() === 'true,false' ? [] : [ `${ icon.heading }: aria-hidden/focusable ${ icon.hidden.join( '/' ) }` ] ),
		...( icon.strokes.join() === icon.text ? [] : [ `${ icon.heading }: stroke ${ icon.strokes.join( ', ' ) }, heading ${ icon.text }` ] ),
	] );
}

const browser = await chromium.launch();
let failures = 0;
for ( const scheme of SCHEMES ) {
	const page = await browser.newPage( { colorScheme: scheme, viewport: { width: 390, height: 844 } } );
	await page.goto( `${ base }/`, { waitUntil: 'networkidle' } );
	const problems = [ ...await linkProblems( page ), ...await colourProblems( page ) ];
	await page.close();
	if ( problems.length === 0 ) {
		console.log( `ok   ${ scheme }` );
		continue;
	}
	failures += problems.length;
	console.log( `FAIL ${ scheme }\n     ${ problems.join( '\n     ' ) }` );
}
for ( const mode of COLOR_MODES ) {
	const page = await browser.newPage( { colorScheme: mode.colorScheme, contrast: mode.contrast, viewport: { width: 1440, height: 900 } } );
	await page.goto( `${ base }/`, { waitUntil: 'networkidle' } );
	const problems = await principleIconProblems( page );
	await page.close();
	if ( problems.length === 0 ) {
		console.log( `ok   principle icons, ${ mode.name }` );
		continue;
	}
	failures += problems.length;
	console.log( `FAIL principle icons, ${ mode.name }\n     ${ problems.join( '\n     ' ) }` );
}
await browser.close();
console.log( failures === 0 ? 'icons gate passed' : `${ failures } icons failures` );
process.exitCode = failures === 0 ? 0 : 1;
