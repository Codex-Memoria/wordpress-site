import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { startTooltipDismissal } from '../theme/codex-memoria/assets/js/contrast-tooltip.js';

/**
 * Plain-object stand-in for an EventTarget: keeps one listener per event type.
 *
 * @returns {{ listeners: Record<string, (event?: { key: string }) => void>, addEventListener: (type: string, listener: (event?: { key: string }) => void) => void }}
 */
function fakeTarget() {
	return {
		listeners: {},
		addEventListener( type, listener ) {
			this.listeners[ type ] = listener;
		},
	};
}

/**
 * @param {readonly string[]} [states] - Pseudo-classes the toggle currently matches, such as ':hover'.
 */
function fakeToggle( states = [] ) {
	return {
		...fakeTarget(),
		dataset: {},
		states: new Set( states ),
		matches( selectors ) {
			return selectors.split( ',' ).some( ( selector ) => this.states.has( selector.trim() ) );
		},
	};
}

/**
 * @param {readonly (readonly string[])[]} toggleStates - Pseudo-classes matched by each toggle.
 */
function start( toggleStates ) {
	const page = { document: fakeTarget(), toggles: toggleStates.map( fakeToggle ) };
	startTooltipDismissal( { keyTarget: page.document, toggles: page.toggles } );
	return page;
}

const press = ( page, key ) => page.document.listeners.keydown( { key } );

describe( 'startTooltipDismissal', () => {
	it( 'hides the tooltip of a hovered toggle on Escape while focus is elsewhere', () => {
		const page = start( [ [ ':hover' ] ] );

		press( page, 'Escape' );

		assert.equal( page.toggles[ 0 ].dataset.tip, 'hidden' );
	} );

	it( 'hides the tooltip of a focused toggle on Escape', () => {
		const page = start( [ [ ':focus' ] ] );

		press( page, 'Escape' );

		assert.equal( page.toggles[ 0 ].dataset.tip, 'hidden' );
	} );

	it( 'leaves a toggle that is neither hovered nor focused ready to show its tooltip', () => {
		const page = start( [ [ ':hover' ], [] ] );

		press( page, 'Escape' );

		assert.equal( 'tip' in page.toggles[ 1 ].dataset, false );
	} );

	it( 'keeps the tooltip on other keys', () => {
		const page = start( [ [ ':hover', ':focus' ] ] );

		press( page, 'Enter' );

		assert.equal( 'tip' in page.toggles[ 0 ].dataset, false );
	} );

	for ( const event of [ 'pointerleave', 'blur' ] ) {
		it( `shows the tooltip again after ${ event }`, () => {
			const page = start( [ [ ':hover', ':focus' ] ] );
			press( page, 'Escape' );

			page.toggles[ 0 ].listeners[ event ]();

			assert.equal( 'tip' in page.toggles[ 0 ].dataset, false );
		} );
	}
} );
