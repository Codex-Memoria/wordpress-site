/**
 * Folio gate, in light, dark and high-contrast modes. Every folio (pages, a post, search, 404, news indexes) sets its
 * text from the gutter. From 782px the 35rem measure starts 72px in, the margin rule 20px before it and every section
 * mark hanging in the gutter; card grids and wide sections run from the same edge to the 53rem folio wide size, the
 * grids as plates of the page colour that hide the rule, the only blocks crossing it; from 1280px margin notes sit
 * right of the measure and the contents list right of the wide size, both flush with the container. Header, footer
 * and folio share the 1200px container. Below 782px the column runs from the 17px gutter with the marks above their
 * headings. No page scrolls sideways from 320px up, at 200% zoom included. Exits 1 on any failure.
 *
 * Usage: npm run folio -- [base URL, default http://localhost:8089]
 */
import { chromium } from 'playwright-core';

import { COLOR_MODES } from '../lib/modes.js';
import { innerPagePaths, pagePath, readManifest } from '../lib/site-pages.js';

const manifest = await readManifest();

const [ base = 'http://localhost:8089' ] = process.argv.slice( 2 );
// 640 and 720 are 1280 and 1440 screens at 200% zoom (WCAG 1.4.10).
const WIDTHS = [ 320, 390, 640, 720, 820, 1024, 1280, 1440 ];
// Core's 782px breakpoint, where style.css hangs the gutter (--cm-gutter 72px, rule at 52px; 17px and 0 below).
const DESKTOP_MIN_PX = 782;
const GUTTER_PX = { desktop: 72, phone: 17 };
const RULE_PX = { desktop: 52, phone: 0 };
// theme.json contentSize (35rem) and style.css --cm-folio-wide (53rem), at the 16px root size.
const MEASURE_PX = 560;
const WIDE_PX = 848;
const CONTAINER_PX = 1200;
// style.css shows the margin column from this width; 2em of the 18px body text separate it from the text.
const MARGIN_NOTE_MIN_PX = 1280;
const MARGIN_NOTE_GAP_PX = 36;
// A hanging mark shares the heading's first line; a mark above it pushes the text down by its own line and gap.
const HANGING_MAX_PX = 8;
const FEATURE_COLUMNS = { 390: 1, 820: 2, 1024: 2, 1440: 2 };
const TOLERANCE_PX = 0.5;
const SCORIFY = pagePath( manifest.pages, 'scorify' );
const INDEXES = [ pagePath( manifest.pages, manifest.posts_page ), `/category/${ manifest.default_category.slug }/` ];

/**
 * @param {import('playwright-core').Browser} browser
 * @returns {Promise<string[]>} The reading sheets: every manifest page but the front and posts pages, the newest post,
 *   a search and a 404.
 */
async function sheetPaths( browser ) {
	const page = await browser.newPage();
	await page.goto( base + INDEXES[ 0 ], { waitUntil: 'networkidle' } );
	const link = await page.$( 'main .cm-rows .wp-block-post-title a' );
	const post = link ? new URL( await link.evaluate( ( anchor ) => anchor.href ) ).pathname : null;
	await page.close();
	console.log( post ? `ok   ${ INDEXES[ 0 ] } lists ${ post }: the post is audited` : `skip ${ INDEXES[ 0 ] } lists no post: no post is audited` );
	const pages = innerPagePaths( manifest ).filter( ( path ) => path !== INDEXES[ 0 ] );
	return [ ...pages, ...( post ? [ post ] : [] ), '/?s=libre', '/page-introuvable/' ];
}

/**
 * @typedef {object} Edges
 * @property {number} left - Viewport x of the left border edge.
 * @property {number} right - Viewport x of the right border edge.
 * @property {number} width - Border-box width.
 * @property {number} top - Viewport y of the top border edge.
 */

/**
 * @typedef {object} Geometry
 * @property {number} width - Viewport width, scrollbar excluded.
 * @property {number} scrollWidth - Document scroll width.
 * @property {string[]} past - Up to three elements ending past the viewport's right edge.
 * @property {Edges | null} folio - The folio, null on a page without one.
 * @property {number | null} rule - Viewport x of the margin rule, null without a folio.
 * @property {Array<Edges & { label: string }>} measured - Shown flow blocks the constrained layouts cap at the measure.
 * @property {Array<Edges & { label: string }>} crossing - Shown elements left of the rule, the post content, its wide
 *   sections and the plates aside.
 * @property {Edges | null} content - The post content, null on a sheet without one.
 * @property {Array<Edges & { label: string, plate: boolean, fill: string }>} wide - Shown wide blocks of the post
 *   content; a plate is one that is not a constrained section.
 * @property {string} base - Computed background colour of the body.
 * @property {Array<{ label: string, drop: number }>} marks - Numbered headings, with the drop of their text below
 *   their top edge.
 * @property {Array<Edges & { shown: boolean }>} notes - Margin notes.
 * @property {string[]} cramped - Card texts wrapping short of their card.
 * @property {number[]} columns - Column count of each feature grid.
 * @property {Edges | null} contents - The « Sur cette page » list, null on a sheet without one.
 * @property {number} entries - Links of the contents list.
 * @property {number} counted - Headings the § counter numbers, those in cards included.
 * @property {Edges | null} header - The header bar.
 * @property {Edges | null} footer - The footer grid.
 */

/**
 * Reads the folio as laid out at the current viewport.
 *
 * @param {import('playwright-core').Page} page
 * @returns {Promise<Geometry>} The layout at the current viewport.
 */
function geometry( page ) {
	return page.evaluate( () => {
		const edges = ( node ) => {
			const rect = node.getBoundingClientRect();
			return { left: rect.left, right: rect.right, width: rect.width, top: rect.top };
		};
		const label = ( node ) => `${ node.localName }.${ [ ...node.classList ].slice( 0, 2 ).join( '.' ) } "${ node.textContent.replace( /\s+/g, ' ' ).trim().slice( 0, 24 ) }"`;
		const shown = ( node ) => node.getClientRects().length > 0 && node.getBoundingClientRect().width > 1;
		const base = getComputedStyle( document.body ).backgroundColor;
		const width = document.documentElement.clientWidth;
		const folio = document.querySelector( 'main .cm-folio' );
		const content = folio?.querySelector( '.wp-block-post-content' );
		// Blocks a constrained flow caps at the measure: the folio's, and those of the sections in it, cards aside.
		const flows = folio ? [ folio, ...folio.querySelectorAll( '.is-layout-constrained' ) ].filter( ( flow ) => ! flow.closest( '.is-style-card' ) ) : [];
		const measured = flows.flatMap( ( flow ) => [ ...flow.children ] )
			.filter( ( node ) => shown( node ) && ! node.matches( '.alignwide, .alignfull, .alignleft, .alignright, .screen-reader-text, .cm-contents' ) )
			.map( ( node ) => ( { label: label( node ), ...edges( node ) } ) );
		const rule = folio ? folio.getBoundingClientRect().left + parseFloat( getComputedStyle( folio, '::before' ).left ) : null;
		// The post content and its wide sections are transparent wrappers; the plates in them hide the rule.
		const crossing = folio ? [ ...folio.querySelectorAll( '*' ) ]
			.filter( ( node ) => shown( node ) && node.getBoundingClientRect().left < rule - 0.5 )
			.filter( ( node ) => ! node.matches( '.wp-block-post-content, .wp-block-post-content .alignwide.is-layout-constrained' ) )
			.filter( ( node ) => ! node.closest( '.wp-block-post-content .alignwide:not(.is-layout-constrained), .screen-reader-text' ) )
			.map( ( node ) => ( { label: label( node ), ...edges( node ) } ) ) : [];
		const sections = content ? content.querySelectorAll( ':scope > h2, :scope > .wp-block-group:not(.is-style-card) > h2.is-style-section' ) : [];
		const marks = [ ...sections ].filter( shown ).map( ( heading ) => {
			const range = document.createRange();
			range.selectNodeContents( heading );
			return { label: label( heading ), drop: range.getClientRects()[ 0 ].top - heading.getBoundingClientRect().top };
		} );
		const cards = content ? [ ...content.querySelectorAll( '.is-layout-grid > .is-style-card' ) ] : [];
		const cramped = cards.flatMap( ( card ) => {
			const style = getComputedStyle( card );
			const inner = card.clientWidth - parseFloat( style.paddingLeft ) - parseFloat( style.paddingRight );
			return [ ...card.querySelectorAll( ':scope > :is(p, h2, h3)' ) ].filter( ( text ) => {
				const range = document.createRange();
				range.selectNodeContents( text );
				const lines = new Set( [ ...range.getClientRects() ].map( ( rect ) => Math.round( rect.top ) ) ).size;
				return lines > 1 && text.getBoundingClientRect().width < inner - 0.5;
			} ).map( label );
		} );
		const features = [ ...( content?.querySelectorAll( '.alignwide.is-layout-constrained > .is-layout-grid' ) ?? [] ) ];
		const past = [ ...document.body.querySelectorAll( '*' ) ]
			.filter( ( node ) => shown( node ) && node.getBoundingClientRect().right > width + 0.5 && ! node.closest( '.screen-reader-text' ) )
			.slice( 0, 3 )
			.map( ( node ) => `${ label( node ) } ends at ${ Math.round( node.getBoundingClientRect().right ) }px` );
		const edgesOf = ( selector ) => {
			const node = document.querySelector( selector );
			return node ? edges( node ) : null;
		};
		return {
			width,
			scrollWidth: document.documentElement.scrollWidth,
			past,
			folio: folio ? edges( folio ) : null,
			rule,
			measured,
			crossing,
			content: content ? edges( content ) : null,
			wide: [ ...( content?.querySelectorAll( '.alignwide' ) ?? [] ) ].filter( shown ).map( ( node ) => ( {
				label: label( node ),
				...edges( node ),
				plate: node.matches( '.alignwide:not(.is-layout-constrained)' ),
				fill: getComputedStyle( node ).backgroundColor,
			} ) ),
			base,
			marks,
			notes: [ ...( folio?.querySelectorAll( '.cm-illustration--aside' ) ?? [] ) ].map( ( note ) => ( { shown: shown( note ), ...edges( note ) } ) ),
			cramped,
			columns: features.map( ( grid ) => new Set( [ ...grid.children ].map( ( card ) => Math.round( card.getBoundingClientRect().left ) ) ).size ),
			contents: folio?.querySelector( ':scope > .cm-contents' ) ? edges( folio.querySelector( ':scope > .cm-contents' ) ) : null,
			entries: folio?.querySelectorAll( ':scope > .cm-contents a' ).length ?? 0,
			counted: content?.querySelectorAll( ':scope > h2, h2.is-style-section' ).length ?? 0,
			header: edgesOf( '.cm-header__bar' ),
			footer: edgesOf( '.cm-footer__grid' ),
		};
	} );
}

/**
 * @param {number} actual - Measured value.
 * @param {number} expected - Expected value.
 * @returns {boolean} Whether they match to the half pixel.
 */
function near( actual, expected ) {
	return Math.abs( actual - expected ) <= TOLERANCE_PX;
}

/**
 * @param {Geometry} found - A geometry() record.
 * @returns {string[]} A page wider than the viewport, or elements past its right edge.
 */
function overflowProblems( found ) {
	return [
		...( found.scrollWidth <= found.width ? [] : [ `scrolls sideways: ${ found.scrollWidth }px for ${ found.width }px` ] ),
		...found.past,
	];
}

/**
 * @param {Geometry} found - A geometry() record of a reading sheet from 782px.
 * @returns {string[]} Flow blocks off the gutter, breakouts off the wide size, plates letting the rule through, marks
 *   above their heading, misplaced margin notes or contents list, a container not shared.
 */
function sheetProblems( found ) {
	const start = found.folio.left + GUTTER_PX.desktop;
	const textRight = start + MEASURE_PX;
	const wide = Math.min( WIDE_PX, found.content?.width ?? WIDE_PX );
	const marginShown = found.width >= MARGIN_NOTE_MIN_PX;
	return [
		...gutterProblems( found, 'desktop' ),
		...found.wide
			.filter( ( block ) => ! near( block.width, wide ) || ! near( block.left, start ) )
			.map( ( block ) => `${ block.label } ${ Math.round( block.width ) }px at x ${ Math.round( block.left ) }, expected ${ wide }px from ${ start }` ),
		...found.wide.filter( ( block ) => block.plate && block.fill !== found.base ).map( ( block ) => `${ block.label } filled ${ block.fill }, not the page ${ found.base }` ),
		...found.marks.filter( ( mark ) => mark.drop >= HANGING_MAX_PX ).map( ( mark ) => `§ mark above ${ mark.label }, not hanging` ),
		...found.notes.filter( ( note ) => note.shown !== marginShown ).map( () => `margin note ${ marginShown ? 'hidden' : 'shown' } at ${ found.width }px` ),
		...found.notes.filter( ( note ) => note.shown && ( ! near( note.right, found.folio.right ) || note.left < textRight + MARGIN_NOTE_GAP_PX - TOLERANCE_PX ) )
			.map( ( note ) => `margin note at x ${ Math.round( note.left ) }-${ Math.round( note.right ) }, expected right of ${ textRight + MARGIN_NOTE_GAP_PX } up to ${ found.folio.right }` ),
		...contentsProblems( found, start, marginShown ),
		...sharedContainerProblems( found ),
	];
}

/**
 * @param {Geometry} found - A geometry() record of a reading sheet from 782px.
 * @param {number} start - Viewport x where the text starts.
 * @param {boolean} marginShown - Whether the margin column is shown at this width.
 * @returns {string[]} A contents list missing a section, off the margin column right of the wide size, or off the text
 *   start below it.
 */
function contentsProblems( found, start, marginShown ) {
	// inc/page-contents.php lists three sections or more; a section left out has no anchor in the content.
	const listed = found.counted < 3 ? 0 : found.counted;
	if ( found.entries !== listed ) {
		return [ `contents list has ${ found.entries } entries for ${ found.counted } sections` ];
	}
	if ( ! found.contents ) {
		return [];
	}
	const { left, right, top } = found.contents;
	if ( ! marginShown ) {
		return near( left, start ) ? [] : [ `contents list at x ${ Math.round( left ) }, text starts at ${ start }` ];
	}
	const room = start + WIDE_PX + MARGIN_NOTE_GAP_PX;
	return near( right, found.folio.right ) && left >= room - TOLERANCE_PX && near( top, found.folio.top )
		? []
		: [ `contents list at x ${ Math.round( left ) }-${ Math.round( right ) } y ${ Math.round( top ) }, expected right of ${ room } up to ${ found.folio.right }, level with the folio top ${ Math.round( found.folio.top ) }` ];
}

/**
 * @param {Geometry} found - A geometry() record from 782px.
 * @returns {string[]} Header, footer or folio off the 1200px container the header draws.
 */
function sharedContainerProblems( found ) {
	if ( found.width < CONTAINER_PX ) {
		return [];
	}
	return [ [ 'footer', found.footer ], [ 'folio', found.folio ] ]
		.filter( ( [ , box ] ) => ! box || ! near( box.left, found.header.left ) || ! near( box.right, found.header.right ) )
		.map( ( [ name, box ] ) => `${ name } at x ${ Math.round( box?.left ) }-${ Math.round( box?.right ) }, header at ${ Math.round( found.header.left ) }-${ Math.round( found.header.right ) }` );
}

/**
 * @param {Geometry} found - A geometry() record of a page with a folio.
 * @returns {string[]} Elements drawn across the margin rule, which only the post-content plates may cover.
 */
function crossingProblems( found ) {
	return found.crossing.map( ( block ) => `${ block.label } at x ${ Math.round( block.left ) }-${ Math.round( block.right ) } crosses the rule at ${ Math.round( found.rule ) }` );
}

/**
 * @param {Geometry} found - A geometry() record of a reading sheet under 782px, or of an index at any width.
 * @param {'desktop' | 'phone'} size - Which gutter the folio hangs.
 * @returns {string[]} Flow blocks not starting at the gutter, a rule off the folio edge, marks hanging on a phone.
 */
function gutterProblems( found, size ) {
	const start = found.folio.left + GUTTER_PX[ size ];
	return [
		...found.measured.filter( ( block ) => ! near( block.left, start ) ).map( ( block ) => `${ block.label } at x ${ Math.round( block.left ) }, gutter ends at ${ start }` ),
		...( near( found.rule, found.folio.left + RULE_PX[ size ] ) ? [] : [ `rule at x ${ Math.round( found.rule ) }, expected ${ found.folio.left + RULE_PX[ size ] }` ] ),
		...( size === 'phone' ? found.marks.filter( ( mark ) => mark.drop < HANGING_MAX_PX ).map( ( mark ) => `§ mark of ${ mark.label } hangs on a phone` ) : [] ),
		...( size === 'phone' ? found.notes.filter( ( note ) => note.shown ).map( () => 'margin note shown on a phone' ) : [] ),
	];
}

/**
 * @param {Geometry} found - A geometry() record.
 * @param {string} path - Page the record comes from.
 * @returns {string[]} Every layout problem of the page at that width.
 */
function layoutProblems( found, path ) {
	const problems = [ ...overflowProblems( found ), ...found.cramped.map( ( text ) => `${ text } wraps short of its card` ) ];
	if ( path === SCORIFY && FEATURE_COLUMNS[ found.width ] ) {
		problems.push( ...( found.columns.length === 1 && found.columns[ 0 ] === FEATURE_COLUMNS[ found.width ] ? [] : [ `feature grids ${ JSON.stringify( found.columns ) } columns, expected [${ FEATURE_COLUMNS[ found.width ] }]` ] ) );
	}
	if ( ! found.folio ) {
		return problems;
	}
	problems.push( ...crossingProblems( found ) );
	const size = found.width >= DESKTOP_MIN_PX ? 'desktop' : 'phone';
	if ( INDEXES.includes( path ) ) {
		return [ ...problems, ...gutterProblems( found, size ), ...( size === 'desktop' ? sharedContainerProblems( found ) : [] ) ];
	}
	return [ ...problems, ...( size === 'desktop' ? sheetProblems( found ) : gutterProblems( found, size ) ) ];
}

const browser = await chromium.launch();
const sheets = await sheetPaths( browser );
let failures = 0;
for ( const mode of COLOR_MODES ) {
	const context = await browser.newContext( { colorScheme: mode.colorScheme, contrast: mode.contrast } );
	const page = await context.newPage();
	for ( const path of [ '/', ...INDEXES, ...sheets ] ) {
		await page.setViewportSize( { width: WIDTHS.at( -1 ), height: 900 } );
		await page.goto( base + path, { waitUntil: 'networkidle' } );
		const problems = [];
		for ( const width of WIDTHS ) {
			await page.setViewportSize( { width, height: 900 } );
			problems.push( ...layoutProblems( await geometry( page ), path ).map( ( problem ) => `${ width }px: ${ problem }` ) );
		}
		failures += problems.length;
		const label = `${ mode.name.padEnd( 8 ) } ${ path }`;
		console.log( problems.length === 0 ? `ok   ${ label }` : `FAIL ${ label }\n     ${ problems.join( '\n     ' ) }` );
	}
	await context.close();
}
await browser.close();
console.log( failures === 0 ? 'folio gate passed' : `${ failures } folio failures` );
process.exitCode = failures === 0 ? 0 : 1;
