import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isContrastActive, nextChoice, parseChoice } from '../theme/codex-memoria/assets/js/contrast-state.js';

describe( 'isContrastActive', () => {
	it( 'follows the system when the visitor never chose', () => {
		assert.equal( isContrastActive( null, true ), true );
		assert.equal( isContrastActive( null, false ), false );
	} );

	it( 'lets the visitor choice override the system', () => {
		assert.equal( isContrastActive( 'normal', true ), false );
		assert.equal( isContrastActive( 'more', false ), true );
	} );
} );

describe( 'nextChoice', () => {
	it( 'switches to the opposite of the effective state', () => {
		assert.equal( nextChoice( true ), 'normal' );
		assert.equal( nextChoice( false ), 'more' );
	} );
} );

describe( 'parseChoice', () => {
	it( 'keeps known choices', () => {
		assert.equal( parseChoice( 'more' ), 'more' );
		assert.equal( parseChoice( 'normal' ), 'normal' );
	} );

	it( 'treats missing or tampered values as no choice', () => {
		assert.equal( parseChoice( null ), null );
		assert.equal( parseChoice( 'MORE' ), null );
	} );
} );
