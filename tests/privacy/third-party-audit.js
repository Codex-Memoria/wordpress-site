/**
 * Privacy gate: no page makes the visitor's browser contact another host, set a cookie or write local storage,
 * as the privacy policy promises: only a press on the contrast toggle stores anything.
 * Each page gets an emoji probe, since core's emoji loader fetches its images from s.w.org only when one is shown.
 * Off-site requests are aborted, so the gate needs no network beyond the site. Exits 1 on any failure.
 *
 * Usage: npm run privacy -- [base URL, default http://localhost:8089] [extra paths...]
 */
import { chromium } from 'playwright-core';

import { innerPagePaths, readManifest } from '../lib/site-pages.js';

const manifest = await readManifest();

const [ base = 'http://localhost:8089', ...extraPaths ] = process.argv.slice( 2 );
const paths = [ '/', ...innerPagePaths( manifest ), ...extraPaths ];
const origin = new URL( base ).origin;
const EMOJI = '🇫🇷';
const PROBE_ID = 'third-party-probe';

const browser = await chromium.launch();
const page = await browser.newPage();
// Runs before any page script, so the probe is in place when the loader parses the page on DOMContentLoaded.
await page.addInitScript( ( { text, id } ) => {
	// A cached "unsupported" verdict (wp-emoji-loader.js session key) forces the twemoji path whatever the host's fonts.
	sessionStorage.setItem( 'wpEmojiSettingsSupports', JSON.stringify( { timestamp: Date.now(), supportTests: { flag: false, emoji: false } } ) );
	document.addEventListener( 'DOMContentLoaded', () => document.body.append( Object.assign( document.createElement( 'p' ), { id, textContent: text } ) ) );
}, { text: EMOJI, id: PROBE_ID } );
let offsite = [];
await page.route( '**/*', ( route ) => {
	const url = route.request().url();
	if ( new URL( url ).origin === origin || url.startsWith( 'data:' ) ) {
		return route.continue();
	}
	offsite.push( url );
	return route.abort();
} );

/**
 * Runs in the page: lists the local storage keys, then empties the storage for the next page.
 *
 * @returns {string[]} The local storage keys the page wrote.
 */
function takeStorageKeys() {
	const keys = Object.keys( localStorage );
	localStorage.clear();
	return keys;
}

let failedPaths = 0;
for ( const path of paths ) {
	offsite = [];
	// Each page starts with no cookie and no storage, so a failure names the page that wrote it.
	await page.context().clearCookies();
	const response = await page.goto( base + path, { waitUntil: 'networkidle' } );
	const problems = [
		...new Set( offsite ),
		...( await page.context().cookies( base ) ).map( ( cookie ) => `cookie set: ${ cookie.name }` ),
		...( await page.evaluate( takeStorageKeys ) ).map( ( key ) => `local storage written: ${ key }` ),
	];
	if ( ! response?.ok() ) {
		problems.unshift( `HTTP ${ response?.status() ?? 'no response' }: nothing was tested` );
	}
	if ( await page.locator( `#${ PROBE_ID }` ).count() === 0 ) {
		problems.unshift( 'emoji probe missing: nothing was tested' );
	}
	if ( problems.length === 0 ) {
		console.log( `ok   ${ path }` );
		continue;
	}
	failedPaths++;
	console.log( `FAIL ${ path }\n     ${ problems.join( '\n     ' ) }` );
}
await browser.close();
console.log( failedPaths === 0 ? 'privacy gate passed' : `${ failedPaths } pages failed the privacy gate` );
process.exitCode = failedPaths === 0 ? 0 : 1;
