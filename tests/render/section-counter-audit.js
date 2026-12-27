/**
 * Section counter gate: every § mark a page shows counts on the post's single counter.
 * Style containment, which core's grid layout brings with `container-type: inline-size`, scopes CSS counters
 * to its subtree, so a section heading below a contained element would restart at § 01. Exits 1 on any failure.
 *
 * Usage: npm run sections -- [base URL, default http://localhost:8089] [extra paths...]
 */
import { chromium } from 'playwright-core';

import { innerPagePaths, readManifest } from '../lib/site-pages.js';

const manifest = await readManifest();

const [ base = 'http://localhost:8089', ...extraPaths ] = process.argv.slice( 2 );
const paths = [ ...innerPagePaths( manifest ), ...extraPaths ];

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Section headings cut off from the post counter, with the element that contains them.
 */
async function isolatedSections( page ) {
	return page.evaluate( () => {
		// CSS Containment 2 §3.3: size and inline-size containers, and contain: style, content or strict, scope counters.
		const containsStyle = ( style ) => style.containerType !== 'normal' || /\b(style|content|strict)\b/.test( style.contain );
		return [ ...document.querySelectorAll( '.wp-block-post-content h2.is-style-section' ) ].flatMap( ( heading ) => {
			for ( let node = heading.parentElement; node && ! node.matches( '.wp-block-post-content' ); node = node.parentElement ) {
				if ( containsStyle( getComputedStyle( node ) ) ) {
					return [ `"${ heading.textContent.trim() }" sits in contained ${ node.tagName.toLowerCase() }.${ [ ...node.classList ].join( '.' ) }` ];
				}
			}
			return [];
		} );
	} );
}

const browser = await chromium.launch();
const page = await browser.newPage( { viewport: { width: 1440, height: 900 } } );
let failures = 0;
for ( const path of paths ) {
	await page.goto( base + path, { waitUntil: 'networkidle' } );
	const problems = await isolatedSections( page );
	if ( problems.length === 0 ) {
		console.log( `ok   ${ path }` );
		continue;
	}
	failures += problems.length;
	console.log( `FAIL ${ path }\n     ${ problems.join( '\n     ' ) }` );
}
await browser.close();
console.log( failures === 0 ? 'section counter gate passed' : `${ failures } section counter failures` );
process.exitCode = failures === 0 ? 0 : 1;
