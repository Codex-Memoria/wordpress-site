/**
 * Accounts gate: no public URL reveals an account's login. The users REST routes, the users sitemap and the author
 * archives answer 404 to a visitor, and the feed and oEmbed sign content with the site name. Needs no browser.
 * Exits 1 on any failure.
 *
 * Usage: npm run accounts -- [base URL, default http://localhost:8089]
 */
const [ base = 'http://localhost:8089' ] = process.argv.slice( 2 );
const HIDDEN = [ '/wp-json/wp/v2/users', '/wp-json/wp/v2/users/1', '/wp-sitemap-users-1.xml', '/?author=1' ];

/**
 * @param {string} path - Path on the site.
 * @returns {Promise<Response>} The answer, redirects not followed so a redirect to /author/<login>/ shows.
 */
async function get( path ) {
	return fetch( base + path, { redirect: 'manual' } );
}

const problems = [];
for ( const path of HIDDEN ) {
	const response = await get( path );
	await response.body?.cancel();
	if ( response.status !== 404 ) {
		problems.push( `${ path } answers ${ response.status }${ response.headers.get( 'location' ) ? ` to ${ response.headers.get( 'location' ) }` : '' }, expected 404` );
	}
}

const sitemap = await ( await get( '/wp-sitemap.xml' ) ).text();
const site = await ( await get( '/wp-json/' ) ).json();
const feed = await ( await get( '/feed/' ) ).text();
const creators = [ ...new Set( [ ...feed.matchAll( /<dc:creator><!\[CDATA\[(.*?)\]\]><\/dc:creator>/g ) ].map( ( match ) => match[ 1 ] ) ) ];
problems.push(
	...( sitemap.includes( 'wp-sitemap-users' ) ? [ 'the sitemap index lists the users sitemap' ] : [] ),
	...creators.filter( ( creator ) => creator !== site.name ).map( ( creator ) => `the feed signs posts "${ creator }", expected "${ site.name }"` ),
);
const post = feed.match( /<link>([^<]+)<\/link>\s*<dc:creator>/ )?.[ 1 ];
if ( post ) {
	const embed = await ( await get( `/wp-json/oembed/1.0/embed?url=${ encodeURIComponent( post ) }` ) ).json();
	problems.push( ...( embed.author_name === site.name ? [] : [ `oEmbed names the author "${ embed.author_name }", expected "${ site.name }"` ] ) );
}

console.log( problems.length === 0 ? 'ok   account names stay private' : `FAIL account names\n     ${ problems.join( '\n     ' ) }` );
console.log( problems.length === 0 ? 'accounts gate passed' : `${ problems.length } account failures` );
process.exitCode = problems.length === 0 ? 0 : 1;
