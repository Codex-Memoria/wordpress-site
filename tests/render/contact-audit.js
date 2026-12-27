/**
 * Contact gate: a deep link to a contact row scrolls it into view below the sticky header, every row takes a click
 * anywhere across its width on its own link, and the privacy policy link inside the last row stays reachable above
 * the row overlay. Exits 1 on any failure.
 *
 * Usage: npm run contact -- [base URL, default http://localhost:8089]
 */
import { chromium } from 'playwright-core';

const [ base = 'http://localhost:8089' ] = process.argv.slice( 2 );
const VIEWPORTS = [
	{ name: 'desktop', width: 1440, height: 900 },
	{ name: 'phone', width: 390, height: 844 },
];
const DEEP_LINKS = [ 'partenariats', 'contribuer' ];
const ROWS = '.wp-block-post-content .is-style-links > li';
// Probes stay this far inside the row's border box, clear of the 1px row borders.
const INSET_PX = 6;

/**
 * @param {import('playwright-core').Page} page
 * @param {string} anchor
 * @returns {Promise<string[]>} A row hidden under the header or left below the fold after loading its fragment.
 */
async function deepLinkProblems( page, anchor ) {
	await page.goto( `${ base }/contact/#${ anchor }`, { waitUntil: 'networkidle' } );
	const found = await page.evaluate( ( id ) => {
		const row = document.getElementById( id )?.getBoundingClientRect();
		const header = document.querySelector( '.wp-site-blocks > header' ).getBoundingClientRect();
		return row ? { top: Math.round( row.top ), headerBottom: Math.round( header.bottom ), height: innerHeight } : null;
	}, anchor );
	if ( ! found ) {
		return [ `#${ anchor }: no such row` ];
	}
	return found.top >= found.headerBottom && found.top < found.height
		? []
		: [ `#${ anchor }: row top at ${ found.top }px, header bottom at ${ found.headerBottom }px, viewport ${ found.height }px` ];
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Points of a row, outside its secondary links, that a click would not send to the row's link.
 */
async function rowTargetProblems( page ) {
	await page.goto( `${ base }/contact/`, { waitUntil: 'networkidle' } );
	if ( await page.locator( ROWS ).count() === 0 ) {
		return [ 'no link rows' ];
	}
	return page.evaluate( ( [ selector, inset ] ) => [ ...document.querySelectorAll( selector ) ].flatMap( ( row ) => {
		row.scrollIntoView( { block: 'center' } );
		const box = row.getBoundingClientRect();
		const link = row.querySelector( ':scope > a:first-child' );
		const points = [
			[ box.left + inset, box.top + inset ],
			[ box.right - inset, box.top + inset ],
			[ box.left + box.width / 2, box.top + box.height / 2 ],
			[ box.left + inset, box.bottom - inset ],
			[ box.right - inset, box.bottom - inset ],
		];
		return points.flatMap( ( [ x, y ] ) => {
			const hit = document.elementFromPoint( x, y )?.closest( 'a' );
			const secondary = hit && hit !== link && row.contains( hit );
			return hit === link || secondary ? [] : [ `#${ row.id } at ${ Math.round( x - box.left ) },${ Math.round( y - box.top ) }: ${ hit ? hit.href : 'no link' }` ];
		} );
	} ), [ ROWS, INSET_PX ] );
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} A privacy link that a click does not follow to the policy.
 */
async function privacyLinkProblems( page ) {
	await page.goto( `${ base }/contact/`, { waitUntil: 'networkidle' } );
	const link = page.locator( `${ ROWS }:last-child > a[href$="/confidentialite/"]` );
	if ( await link.count() !== 1 ) {
		return [ 'no privacy policy link in the last row' ];
	}
	// A click checks that the link itself receives the pointer event, so the row overlay must not cover it.
	await link.click( { timeout: 5000 } );
	await page.waitForURL( '**/confidentialite/', { timeout: 5000 } );
	return [];
}

/**
 * @param {string} label
 * @param {() => Promise<string[]>} check
 * @returns {Promise<number>} Number of failures.
 */
async function report( label, check ) {
	const problems = await check().catch( ( error ) => [ error.message.split( '\n' )[ 0 ] ] );
	console.log( problems.length === 0 ? `ok   ${ label }` : `FAIL ${ label }\n     ${ problems.join( '\n     ' ) }` );
	return problems.length;
}

const browser = await chromium.launch();
let failures = 0;
for ( const viewport of VIEWPORTS ) {
	const page = await browser.newPage( { viewport } );
	for ( const anchor of DEEP_LINKS ) {
		failures += await report( `${ viewport.name }: #${ anchor } lands below the header`, () => deepLinkProblems( page, anchor ) );
	}
	failures += await report( `${ viewport.name }: rows clickable across their width`, () => rowTargetProblems( page ) );
	failures += await report( `${ viewport.name }: privacy link above the row overlay`, () => privacyLinkProblems( page ) );
	await page.close();
}
await browser.close();
console.log( failures === 0 ? 'contact gate passed' : `${ failures } contact failures` );
process.exitCode = failures === 0 ? 0 : 1;
