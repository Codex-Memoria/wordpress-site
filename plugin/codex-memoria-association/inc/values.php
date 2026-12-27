<?php
/**
 * Association values: the fields of fields.json, cleaned on save and written into block markup on render.
 *
 * @package CodexMemoria\Association
 */

namespace CodexMemoria\Association;

defined( 'ABSPATH' ) || exit;

// Written in content and template parts; the deploy tool's {{page:…}} tokens are filled before WordPress sees them.
const TOKEN = '/\{\{association:([a-z_]+)\}\}/';
// Marks a block that stands in for a missing value, such as a notice in place of a button with no link yet.
const MISSING_MARKER = '/\{\{association-missing:([a-z_]+)\}\}/';

// Containers whose items fill() can leave out, with the markup each of their items carries.
const CONTAINERS = array(
	'core/list'    => '<li',
	'core/buttons' => 'wp-element-button',
);

/**
 * Flattens the sections of fields.json into its fields, keyed by field key.
 *
 * @param definition - Decoded fields.json.
 * @returns Each field definition by key.
 */
function fields_by_key( array $definition ): array {
	$fields = array_merge( ...array_column( $definition['sections'], 'fields' ) );
	return array_column( $fields, null, 'key' );
}

/**
 * Keeps the known fields of a settings form, each cleaned by the cleaner of its type.
 *
 * @param input - Submitted values.
 * @param fields - Field definitions by key.
 * @param cleaners - One cleaner per field type, returning '' for a value it rejects.
 * @returns Clean values by key; a field absent from the form is stored empty.
 */
function clean( array $input, array $fields, array $cleaners ): array {
	$values = array();
	foreach ( $fields as $key => $field ) {
		$raw            = $input[ $key ] ?? '';
		$values[ $key ] = is_string( $raw ) ? $cleaners[ $field['type'] ]( trim( $raw ) ) : '';
	}
	return $values;
}

/**
 * Writes the association values into a block's markup.
 *
 * Values are HTML-escaped for both text and attribute positions; URLs were restricted to safe protocols on save.
 *
 * @param html - Rendered block markup.
 * @param values - Stored values by key.
 * @returns The markup with every token filled, or null when one of them names an empty or unknown value, so the
 *          block can be left out rather than show a dead link or a gap; a block marked {{association-missing:key}}
 *          is left out once that value is set, and shown without its marker until then.
 */
function fill( string $html, array $values ): ?string {
	if ( preg_match_all( MISSING_MARKER, $html, $markers ) > 0 ) {
		$set = array_filter( $markers[1], static fn( string $key ): bool => '' !== ( $values[ $key ] ?? '' ) );
		if ( array() !== $set ) {
			return null;
		}
		$html = preg_replace( MISSING_MARKER, '', $html );
	}

	$missing = false;
	$filled  = preg_replace_callback(
		TOKEN,
		static function ( array $match ) use ( $values, &$missing ): string {
			$value = $values[ $match[1] ] ?? '';
			if ( '' === $value ) {
				$missing = true;
			}
			return htmlspecialchars( $value, ENT_QUOTES | ENT_HTML5, 'UTF-8' );
		},
		$html
	);

	return $missing ? null : $filled;
}

/**
 * Tells whether a list or a button group renders no item, every one of them left out for a missing value.
 *
 * @param block_name - Name of the rendered block.
 * @param html - Its rendered markup, items already filled or left out.
 */
function is_emptied( string $block_name, string $html ): bool {
	return isset( CONTAINERS[ $block_name ] ) && ! str_contains( $html, CONTAINERS[ $block_name ] );
}

/**
 * Describes the option for the REST settings route: one string per field, nothing else.
 *
 * @param fields - Field definitions by key.
 * @returns A JSON schema of the stored object.
 */
function rest_schema( array $fields ): array {
	return array(
		'type'                 => 'object',
		'properties'           => array_map( static fn(): array => array( 'type' => 'string' ), $fields ),
		'additionalProperties' => false,
	);
}
