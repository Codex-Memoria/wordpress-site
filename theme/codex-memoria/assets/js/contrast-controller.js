/**
 * Shared state of every contrast toggle on the page, kept in step with other tabs and the OS setting.
 *
 * @typedef {import('./contrast-state.js').ContrastChoice} ContrastChoice
 *
 * @typedef {object} ChoiceStore
 * @property {() => string | null} read - Raw saved choice, null when absent or unreadable.
 * @property {(choice: ContrastChoice) => void} write - Saves the choice, or keeps it for the page only.
 *
 * @typedef {object} MediaQueryPort
 * @property {boolean} matches - Whether the OS currently requests more contrast.
 * @property {(type: 'change', listener: () => void) => void} addEventListener - Subscribes to OS setting changes.
 *
 * @typedef {object} RootPort
 * @property {DOMStringMap} dataset - Data attributes of the html element; contrast drives the colour mode.
 *
 * @typedef {object} TogglePort
 * @property {(name: 'aria-pressed', value: string) => void} setAttribute - Reflects the effective mode.
 * @property {(type: 'click', listener: () => void) => void} addEventListener - Subscribes to presses.
 */
import { isContrastActive, nextChoice, parseChoice } from './contrast-state.js';

/**
 * Wires the toggles to the html element and the saved choice.
 *
 * @param {object} ports - Collaborators built by the composition root.
 * @param {RootPort} ports.root - The html element.
 * @param {readonly TogglePort[]} ports.toggles - Every contrast toggle on the page.
 * @param {ChoiceStore} ports.store - Persistence of the visitor's choice.
 * @param {MediaQueryPort} ports.systemQuery - The prefers-contrast: more query.
 * @param {(update: () => void) => void} ports.transition - Runs a visual change, animated or not.
 * @param {(listener: (raw: string | null) => void) => void} ports.onExternalChange - Subscribes to choices saved by other tabs.
 * @returns {void}
 */
export function startContrastController( { root, toggles, store, systemQuery, transition, onExternalChange } ) {
	let stored = parseChoice( store.read() );

	const render = () => {
		const active = String( isContrastActive( stored, systemQuery.matches ) );
		toggles.forEach( ( toggle ) => toggle.setAttribute( 'aria-pressed', active ) );
	};

	/** @param {ContrastChoice | null} choice - Choice to apply, null to follow the OS. */
	const apply = ( choice ) => {
		stored = choice;
		if ( choice === null ) {
			delete root.dataset.contrast;
		} else {
			root.dataset.contrast = choice;
		}
		render();
	};

	toggles.forEach( ( toggle ) => {
		toggle.addEventListener( 'click', () => {
			const choice = nextChoice( isContrastActive( stored, systemQuery.matches ) );
			// The view transition draws a frame later; a second press in between must decide from this choice.
			stored = choice;
			store.write( choice );
			transition( () => apply( choice ) );
		} );
	} );
	onExternalChange( ( raw ) => apply( parseChoice( raw ) ) );
	systemQuery.addEventListener( 'change', render );
	render();
}
