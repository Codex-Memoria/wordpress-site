/**
 * WCAG colour math and page probes shared by the browser gates.
 *
 * Every function here is self-contained, so installProbes() can ship its source to the page as is.
 */

/**
 * @param {string} css - A computed colour: rgb(), rgba() or color(srgb …), the form color-mix() computes to.
 * @returns {number} Its relative luminance (WCAG 2.2), alpha ignored.
 * @throws {Error} When css is not one of those forms.
 */
export function relativeLuminance( css ) {
	const match = /^(?:rgba?\((?<rgb>[^)]+)\)|color\(srgb (?<srgb>[^)]+)\))$/.exec( css );
	if ( ! match ) {
		throw new Error( `not a computed colour: "${ css }"` );
	}
	const channels = ( match.groups.rgb ?? match.groups.srgb ).split( /[\s,/]+/ ).slice( 0, 3 ).map( Number );
	const [ r, g, b ] = channels
		.map( ( value ) => ( match.groups.rgb ? value / 255 : value ) )
		.map( ( value ) => ( value <= 0.04045 ? value / 12.92 : ( ( value + 0.055 ) / 1.055 ) ** 2.4 ) );
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * @param {string} a - Computed colour.
 * @param {string} b - Computed colour.
 * @returns {number} Their contrast ratio, from 1 to 21.
 */
export function contrastRatio( a, b ) {
	const [ light, dark ] = [ relativeLuminance( a ), relativeLuminance( b ) ].sort( ( x, y ) => y - x );
	return ( light + 0.05 ) / ( dark + 0.05 );
}

/**
 * Runs in the page.
 *
 * @param {string} slug - Palette preset slug, such as contrast.
 * @returns {string} The preset's computed colour in the page's current mode.
 */
export function presetColor( slug ) {
	const probe = document.body.appendChild( document.createElement( 'span' ) );
	probe.style.color = `var(--wp--preset--color--${ slug })`;
	const color = getComputedStyle( probe ).color;
	probe.remove();
	return color;
}

/**
 * @param {import('playwright-core').Page} page
 * @param {string} slug - Palette preset slug.
 * @returns {Promise<string>} The preset's computed colour in the page's current mode.
 */
export function readPreset( page, slug ) {
	return page.evaluate( presetColor, slug );
}

/**
 * Runs in the page. A fill at half opacity or less is skipped: what shows through it dominates.
 *
 * @param {Element | null} element - Where the walk starts.
 * @returns {string} The first mostly opaque background from element up, white past the root.
 */
export function backgroundBehind( element ) {
	for ( let node = element; node; node = node.parentElement ) {
		const fill = getComputedStyle( node ).backgroundColor;
		const alpha = /^rgba\(.*,\s*([\d.]+)\)$/.exec( fill )?.[ 1 ];
		if ( fill !== 'transparent' && ( alpha === undefined || Number( alpha ) > 0.5 ) ) {
			return fill;
		}
	}
	return 'rgb(255, 255, 255)';
}

/**
 * Exposes the helpers above to the page as window.cmColor, for checks that walk the DOM in one evaluate().
 *
 * @param {import('playwright-core').Page} page
 * @returns {Promise<void>}
 */
export async function installProbes( page ) {
	const helpers = [ relativeLuminance, contrastRatio, presetColor, backgroundBehind ];
	await page.addScriptTag( {
		content: `window.cmColor = ( () => { ${ helpers.join( '\n' ) } return { ${ helpers.map( ( helper ) => helper.name ).join( ', ' ) } }; } )();`,
	} );
}
