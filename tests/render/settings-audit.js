/**
 * Settings gate: Réglages › Association shows every section and field of fields.json, each input named by its label
 * and tied to its help, and the save rejects a javascript: address and strips markup from text. The values found
 * before the check are saved back after it. Exits 1 on any failure.
 *
 * Needs an administrator account: WP_ADMIN_USER and WP_ADMIN_PASSWORD, read from the environment.
 *
 * Usage: WP_ADMIN_USER=… WP_ADMIN_PASSWORD=… npm run settings -- [base URL, default http://localhost:8089]
 */
import { readFile } from 'node:fs/promises';

import { chromium } from 'playwright-core';

const [ base = 'http://localhost:8089' ] = process.argv.slice( 2 );
const { WP_ADMIN_USER: user, WP_ADMIN_PASSWORD: password } = process.env;
const SETTINGS_PATH = '/wp-admin/options-general.php?page=codex-memoria-association';
const definition = JSON.parse( await readFile( new URL( '../../plugin/codex-memoria-association/fields.json', import.meta.url ), 'utf8' ) );
const UNSAFE = { forge_url: 'javascript:alert(1)', next_meeting: '  <b>samedi</b> 13 mars  ' };
const CLEANED = { forge_url: '', next_meeting: 'samedi 13 mars' };

if ( ! user || ! password ) {
	console.log( 'FAIL WP_ADMIN_USER and WP_ADMIN_PASSWORD must name an administrator account' );
	process.exit( 1 );
}

/**
 * @param {import('playwright-core').Page} page
 * @returns {Promise<string[]>} Missing sections, fields without a label or with a dangling help reference.
 */
async function formProblems( page ) {
	const titles = await page.$$eval( '.wrap h2', ( headings ) => headings.map( ( heading ) => heading.textContent.trim() ) );
	const fields = definition.sections.flatMap( ( section ) => section.fields );
	const inputs = await page.evaluate( ( keys ) => keys.map( ( key ) => {
		const input = document.getElementById( key );
		const help = input?.getAttribute( 'aria-describedby' );
		return { key, label: input?.labels?.[ 0 ]?.textContent.trim() ?? null, help, helpFound: help ? document.getElementById( help ) !== null : true };
	} ), fields.map( ( field ) => field.key ) );
	return [
		...definition.sections.filter( ( section ) => ! titles.includes( section.title ) ).map( ( section ) => `section "${ section.title }" missing` ),
		...inputs.filter( ( input ) => input.label !== fields.find( ( field ) => field.key === input.key ).label ).map( ( input ) => `${ input.key } labelled ${ JSON.stringify( input.label ) }` ),
		...inputs.filter( ( input ) => ! input.helpFound ).map( ( input ) => `${ input.key } describedby ${ input.help }, not found` ),
	];
}

/**
 * Fills the given inputs and saves the form.
 *
 * @param {import('playwright-core').Page} page
 * @param {Record<string, string>} values - Input values by field key.
 * @returns {Promise<boolean>} Whether WordPress confirmed the save.
 */
async function save( page, values ) {
	for ( const [ key, value ] of Object.entries( values ) ) {
		await page.fill( `#${ key }`, value );
	}
	await Promise.all( [ page.waitForURL( /settings-updated=true/ ), page.click( '#submit' ) ] );
	return page.isVisible( '#setting-error-settings_updated' );
}

/**
 * @param {import('playwright-core').Page} page
 * @param {readonly string[]} keys - Field keys to read.
 * @returns {Promise<Record<string, string>>} The input values by key.
 */
async function valuesOf( page, keys ) {
	return Object.fromEntries( await Promise.all( keys.map( async ( key ) => [ key, await page.inputValue( `#${ key }` ) ] ) ) );
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto( `${ base }/wp-login.php` );
await page.fill( '#user_login', user );
await page.fill( '#user_pass', password );
await Promise.all( [ page.waitForURL( /\/wp-admin\// ), page.click( '#wp-submit' ) ] );
await page.goto( base + SETTINGS_PATH );

const problems = await formProblems( page );
const original = await valuesOf( page, Object.keys( UNSAFE ) );
const saved = await save( page, UNSAFE );
const cleaned = await valuesOf( page, Object.keys( UNSAFE ) );
const restored = await save( page, original );
problems.push(
	...( saved && restored ? [] : [ 'the save was not confirmed' ] ),
	...Object.entries( CLEANED ).filter( ( [ key, value ] ) => cleaned[ key ] !== value ).map( ( [ key, value ] ) => `${ key } saved as ${ JSON.stringify( cleaned[ key ] ) }, expected ${ JSON.stringify( value ) }` ),
);
await browser.close();

console.log( problems.length === 0 ? 'ok   Réglages › Association' : `FAIL Réglages › Association\n     ${ problems.join( '\n     ' ) }` );
console.log( problems.length === 0 ? 'settings gate passed' : `${ problems.length } settings failures` );
process.exitCode = problems.length === 0 ? 0 : 1;
