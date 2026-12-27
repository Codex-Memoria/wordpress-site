/**
 * Escape dismissal of the contrast toggle labels, which double as tooltips (WCAG 1.4.13 dismissible).
 *
 * @typedef {object} KeyTarget
 * @property {(type: 'keydown', listener: (event: { readonly key: string }) => void) => void} addEventListener - Subscribes to every key press on the page.
 *
 * @typedef {object} TooltipTogglePort
 * @property {DOMStringMap} dataset - Data attributes; tip="hidden" hides the label through the stylesheet.
 * @property {(selectors: string) => boolean} matches - Tests the toggle against CSS selectors.
 * @property {(type: 'pointerleave' | 'blur', listener: () => void) => void} addEventListener - Subscribes to the end of hover or focus.
 */

/**
 * Hides the tooltip of the hovered or focused toggle on Escape, until the pointer leaves or focus moves.
 *
 * @param {object} ports - Collaborators built by the composition root.
 * @param {KeyTarget} ports.keyTarget - The document: a hover-opened tooltip must close while focus is elsewhere.
 * @param {readonly TooltipTogglePort[]} ports.toggles - Every contrast toggle on the page.
 * @returns {void}
 */
export function startTooltipDismissal( { keyTarget, toggles } ) {
	keyTarget.addEventListener( 'keydown', ( event ) => {
		if ( event.key !== 'Escape' ) {
			return;
		}
		// An idle toggle keeps no flag: only pointerleave or blur clear it, so its next hover would show nothing.
		toggles
			.filter( ( toggle ) => toggle.matches( ':hover, :focus' ) )
			.forEach( ( toggle ) => {
				toggle.dataset.tip = 'hidden';
			} );
	} );

	toggles.forEach( ( toggle ) => {
		const reset = () => {
			delete toggle.dataset.tip;
		};
		toggle.addEventListener( 'pointerleave', reset );
		toggle.addEventListener( 'blur', reset );
	} );
}
