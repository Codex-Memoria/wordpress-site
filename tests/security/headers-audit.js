/**
 * Security headers gate: every public page answers with the headers the association plugin sends and without the
 * PHP version. Needs no browser. Exits 1 on any failure.
 *
 * Usage: npm run headers -- [base URL, default http://localhost:8089]
 */
import { innerPagePaths, readManifest } from '../lib/site-pages.js';

const [ base = 'http://localhost:8089' ] = process.argv.slice( 2 );
// Mirrors SECURITY_HEADERS in plugin/codex-memoria-association/inc/headers.php.
const EXPECTED = {
	'x-content-type-options': 'nosniff',
	'referrer-policy': 'strict-origin-when-cross-origin',
	'x-frame-options': 'SAMEORIGIN',
	'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

/**
 * @param {Headers} headers - Response headers of one page.
 * @returns {string[]} Missing or different security headers, and a disclosed PHP version.
 */
function headerProblems( headers ) {
	return [
		...Object.entries( EXPECTED )
			.filter( ( [ name, value ] ) => headers.get( name ) !== value )
			.map( ( [ name, value ] ) => `${ name }: ${ headers.get( name ) }, expected ${ value }` ),
		...( headers.has( 'x-powered-by' ) ? [ `x-powered-by: ${ headers.get( 'x-powered-by' ) }` ] : [] ),
	];
}

const paths = [ '/', ...innerPagePaths( await readManifest() ), '/page-introuvable/' ];
let failures = 0;
for ( const path of paths ) {
	const response = await fetch( base + path, { redirect: 'manual' } );
	// An unread body keeps its connection open, and the process alive, until the server times it out.
	await response.body?.cancel();
	const problems = headerProblems( response.headers );
	failures += problems.length;
	console.log( problems.length === 0 ? `ok   ${ path }` : `FAIL ${ path }\n     ${ problems.join( '\n     ' ) }` );
}
console.log( failures === 0 ? 'headers gate passed' : `${ failures } header failures` );
process.exitCode = failures === 0 ? 0 : 1;
