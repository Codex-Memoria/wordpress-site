/**
 * Colour modes the browser gates emulate: the light and dark schemes, and the high-contrast request, from the OS.
 */

/** @typedef {{ name: string, colorScheme: 'light' | 'dark', contrast: 'no-preference' | 'more' }} ColorMode */

/** @type {readonly ColorMode[]} */
export const COLOR_MODES = Object.freeze( [
	{ name: 'light', colorScheme: 'light', contrast: 'no-preference' },
	{ name: 'dark', colorScheme: 'dark', contrast: 'no-preference' },
	{ name: 'contrast', colorScheme: 'light', contrast: 'more' },
] );
