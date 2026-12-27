import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { startContrastController } from '../theme/codex-memoria/assets/js/contrast-controller.js';

function fakeToggle() {
	return {
		attrs: {},
		click: null,
		setAttribute( name, value ) {
			this.attrs[ name ] = value;
		},
		addEventListener( type, listener ) {
			this.click = listener;
		},
	};
}

/**
 * Starts a controller on plain-object ports.
 *
 * @param {{ stored?: string | null, preload?: string, systemPrefersMore?: boolean, transition?: (update: () => void) => void }} [state] - Storage value, preloaded html[data-contrast] and OS preference at page load, and how updates run.
 */
function start( { stored = null, preload, systemPrefersMore = false, transition = ( update ) => update() } = {} ) {
	const page = {
		toggles: [ fakeToggle(), fakeToggle() ],
		root: { dataset: preload === undefined ? {} : { contrast: preload } },
		store: {
			value: stored,
			read() {
				return this.value;
			},
			write( choice ) {
				this.value = choice;
			},
		},
		systemQuery: {
			matches: systemPrefersMore,
			listener: null,
			addEventListener( type, listener ) {
				this.listener = listener;
			},
		},
		external: null,
	};

	startContrastController( {
		root: page.root,
		toggles: page.toggles,
		store: page.store,
		systemQuery: page.systemQuery,
		transition,
		onExternalChange: ( listener ) => {
			page.external = listener;
		},
	} );
	return page;
}

const pressed = ( page ) => page.toggles.map( ( toggle ) => toggle.attrs[ 'aria-pressed' ] );

describe( 'startContrastController', () => {
	it( 'starts in the state the preload script applied', () => {
		const page = start( { stored: 'more', preload: 'more' } );

		assert.deepEqual( pressed( page ), [ 'true', 'true' ] );
		assert.equal( page.root.dataset.contrast, 'more' );
	} );

	it( 'presses every toggle when one is clicked', () => {
		const page = start();

		page.toggles[ 0 ].click();

		assert.deepEqual( pressed( page ), [ 'true', 'true' ] );
	} );

	it( 'stores the choice and sets html data-contrast', () => {
		const page = start( { systemPrefersMore: true } );

		page.toggles[ 1 ].click();

		assert.equal( page.store.value, 'normal' );
		assert.equal( page.root.dataset.contrast, 'normal' );
		assert.deepEqual( pressed( page ), [ 'false', 'false' ] );
	} );

	it( 'toggles back when pressed again before the transition draws', () => {
		// A view transition runs its update a frame later, after a fast second press.
		const pending = [];
		const page = start( { transition: ( update ) => pending.push( update ) } );

		page.toggles[ 0 ].click();
		page.toggles[ 0 ].click();
		pending.forEach( ( update ) => update() );

		assert.equal( page.store.value, 'normal' );
		assert.equal( page.root.dataset.contrast, 'normal' );
		assert.deepEqual( pressed( page ), [ 'false', 'false' ] );
	} );

	it( 'follows a choice made in another tab', () => {
		const page = start();

		page.external( 'more' );

		assert.equal( page.root.dataset.contrast, 'more' );
		assert.deepEqual( pressed( page ), [ 'true', 'true' ] );
	} );

	it( 'clears data-contrast when another tab removes the choice', () => {
		const page = start( { stored: 'more', preload: 'more' } );

		page.external( null );

		assert.equal( 'contrast' in page.root.dataset, false );
		assert.deepEqual( pressed( page ), [ 'false', 'false' ] );
	} );

	it( 'reflects a system contrast change while the visitor never chose', () => {
		const page = start();

		page.systemQuery.matches = true;
		page.systemQuery.listener();

		assert.deepEqual( pressed( page ), [ 'true', 'true' ] );
		assert.equal( 'contrast' in page.root.dataset, false );
	} );
} );
