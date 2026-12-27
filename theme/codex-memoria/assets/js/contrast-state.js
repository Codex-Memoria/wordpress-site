/**
 * Pure decisions for the high-contrast toggle.
 *
 * @typedef {'more' | 'normal'} ContrastChoice
 */

/**
 * Tells whether high contrast is in effect.
 *
 * @param {ContrastChoice | null} stored - Visitor's saved choice, null when they never chose.
 * @param {boolean} systemPrefersMore - Whether the OS requests more contrast.
 * @returns {boolean}
 */
export function isContrastActive( stored, systemPrefersMore ) {
	return stored === null ? systemPrefersMore : stored === 'more';
}

/**
 * Choice to store when the visitor presses the toggle.
 *
 * @param {boolean} active - Whether high contrast is currently in effect.
 * @returns {ContrastChoice}
 */
export function nextChoice( active ) {
	return active ? 'normal' : 'more';
}

/**
 * Narrows a raw storage value to a known choice.
 *
 * @param {string | null} raw - Value read from storage.
 * @returns {ContrastChoice | null}
 */
export function parseChoice( raw ) {
	return raw === 'more' || raw === 'normal' ? raw : null;
}
