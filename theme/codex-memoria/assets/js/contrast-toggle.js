/**
 * Composition root of the high-contrast toggles: binds the controller to the DOM, localStorage and the view transition.
 * Storage may be unavailable (private browsing, blocked site data); the toggle then works for the page only.
 */
import { startContrastController } from './contrast-controller.js';
import { parseChoice } from './contrast-state.js';
import { startTooltipDismissal } from './contrast-tooltip.js';

/**
 * @param {string} key - Storage key.
 * @returns {import('./contrast-state.js').ContrastChoice | null}
 */
function readChoice( key ) {
	try {
		return parseChoice( window.localStorage.getItem( key ) );
	} catch {
		return null;
	}
}

/**
 * @param {string} key - Storage key.
 * @param {import('./contrast-state.js').ContrastChoice} choice - Choice to remember.
 */
function writeChoice( key, choice ) {
	try {
		window.localStorage.setItem( key, choice );
	} catch {
		// Not persisted: the choice still applies to the current page.
	}
}

const toggles = [ ...document.querySelectorAll( 'button.cm-contrast-toggle' ) ];

if ( toggles.length > 0 ) {
	const key = toggles[ 0 ].dataset.storageKey;
	const reducedMotion = window.matchMedia( '(prefers-reduced-motion: reduce)' );

	startContrastController( {
		root: document.documentElement,
		toggles,
		store: { read: () => readChoice( key ), write: ( choice ) => writeChoice( key, choice ) },
		systemQuery: window.matchMedia( '(prefers-contrast: more)' ),
		transition: ( update ) => {
			if ( typeof document.startViewTransition !== 'function' || reducedMotion.matches ) {
				update();
				return;
			}
			document.startViewTransition( update );
		},
		// The storage event fires only in the other tabs of the origin, so a press is never applied twice.
		onExternalChange: ( listener ) => {
			window.addEventListener( 'storage', ( event ) => {
				if ( event.key === key ) {
					listener( event.newValue );
				}
			} );
		},
	} );
	startTooltipDismissal( { keyTarget: document, toggles } );
}
