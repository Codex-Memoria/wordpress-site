import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { innerPagePaths, pagePath } from './lib/site-pages.js';

describe( 'pagePath', () => {
	it( 'serves a top-level page under its slug', () => {
		assert.equal( pagePath( [ { slug: 'projets' } ], 'projets' ), '/projets/' );
	} );

	it( 'nests a child page under the slug of each of its ancestors', () => {
		const pages = [ { slug: 'notes', parent: 'scorify' }, { slug: 'scorify', parent: 'projets' }, { slug: 'projets' } ];

		assert.equal( pagePath( pages, 'notes' ), '/projets/scorify/notes/' );
	} );

	it( 'rejects a parent missing from the manifest', () => {
		assert.throws( () => pagePath( [ { slug: 'scorify', parent: 'projets' } ], 'scorify' ), /unknown page "projets"/ );
	} );

	it( 'rejects pages that are their own ancestors', () => {
		const pages = [ { slug: 'a', parent: 'b' }, { slug: 'b', parent: 'a' } ];

		assert.throws( () => pagePath( pages, 'a' ), /its own ancestor/ );
	} );
} );

describe( 'innerPagePaths', () => {
	it( 'lists every page but the front page, in manifest order', () => {
		const manifest = { front_page: 'accueil', pages: [ { slug: 'projets' }, { slug: 'accueil' }, { slug: 'scorify', parent: 'projets' } ] };

		assert.deepEqual( innerPagePaths( manifest ), [ '/projets/', '/projets/scorify/' ] );
	} );
} );
