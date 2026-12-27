import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { contrastRatio, relativeLuminance } from './lib/color.js';

describe( 'relativeLuminance', () => {
	it( 'spans 0 for black to 1 for white', () => {
		assert.equal( relativeLuminance( 'rgb(0, 0, 0)' ), 0 );
		assert.equal( relativeLuminance( 'rgb(255, 255, 255)' ), 1 );
	} );

	it( 'reads the srgb channels color-mix() computes to', () => {
		assert.equal( relativeLuminance( 'color(srgb 1 1 1)' ), relativeLuminance( 'rgb(255, 255, 255)' ) );
		assert.equal( relativeLuminance( 'color(srgb 0.5 0.5 0.5)' ), relativeLuminance( 'rgb(127.5, 127.5, 127.5)' ) );
	} );

	it( 'ignores the alpha channel', () => {
		assert.equal( relativeLuminance( 'rgba(19, 40, 58, 0.5)' ), relativeLuminance( 'rgb(19, 40, 58)' ) );
	} );

	it( 'rejects a value that is not a computed colour', () => {
		assert.throws( () => relativeLuminance( 'currentcolor' ), /not a computed colour: "currentcolor"/ );
	} );
} );

describe( 'contrastRatio', () => {
	it( 'gives 21:1 for black on white, in either order', () => {
		assert.equal( contrastRatio( 'rgb(0, 0, 0)', 'rgb(255, 255, 255)' ), 21 );
		assert.equal( contrastRatio( 'rgb(255, 255, 255)', 'rgb(0, 0, 0)' ), 21 );
	} );

	it( 'gives 1:1 for a colour on itself', () => {
		assert.equal( contrastRatio( 'rgb(21, 112, 111)', 'rgb(21, 112, 111)' ), 1 );
	} );

	it( 'rates the light palette ink on its base at 13.89:1', () => {
		// #13283A on #F3F6F7, the light palette of theme.json.
		assert.equal( contrastRatio( 'rgb(19, 40, 58)', 'rgb(243, 246, 247)' ).toFixed( 2 ), '13.89' );
	} );
} );
