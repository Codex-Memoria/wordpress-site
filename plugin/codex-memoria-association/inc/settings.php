<?php
/**
 * Settings › Association: one form for the values fields.json declares, stored as a single option.
 *
 * @package CodexMemoria\Association
 */

namespace CodexMemoria\Association;

defined( 'ABSPATH' ) || exit;

const OPTION = 'codex_memoria_association';
const PAGE   = 'codex-memoria-association';

/**
 * Reads fields.json once per request.
 *
 * @returns The decoded definition.
 * @throws \JsonException When fields.json is not valid JSON.
 */
function definition(): array {
	static $definition = null;
	$definition ??= json_decode( file_get_contents( dirname( __DIR__ ) . '/fields.json' ), true, 8, JSON_THROW_ON_ERROR );
	return $definition;
}

/**
 * Returns the stored values.
 *
 * @returns Values by key; an option never saved reads as no value.
 */
function stored_values(): array {
	$values = get_option( OPTION );
	return is_array( $values ) ? $values : array();
}

/**
 * Cleans a submitted form: addresses keep the http, https and mailto protocols only, so a value can sit in an href.
 *
 * @param input - Submitted values.
 * @returns Clean values by key.
 */
function sanitize( $input ): array {
	$cleaners = array(
		'email' => static fn( string $value ): string => sanitize_email( $value ),
		'url'   => static fn( string $value ): string => esc_url_raw( $value, array( 'http', 'https', 'mailto' ) ),
		'text'  => static fn( string $value ): string => sanitize_text_field( $value ),
	);
	return clean( is_array( $input ) ? $input : array(), fields_by_key( definition() ), $cleaners );
}

/**
 * Registers the option, on every request: the REST settings route reads it outside the admin.
 */
function register_option(): void {
	register_setting(
		PAGE,
		OPTION,
		array(
			'type'              => 'object',
			'sanitize_callback' => __NAMESPACE__ . '\sanitize',
			'default'           => array(),
			// Settings routes need manage_options: the deploy tool fills empty values, the form stays the authority.
			'show_in_rest'      => array( 'schema' => rest_schema( fields_by_key( definition() ) ) ),
		)
	);
}

/**
 * Registers the form sections and fields; their API only exists in the admin.
 */
function register_form(): void {
	foreach ( definition()['sections'] as $section ) {
		add_settings_section(
			$section['id'],
			$section['title'],
			static function () use ( $section ): void {
				if ( isset( $section['description'] ) ) {
					printf( '<p>%s</p>', esc_html( $section['description'] ) );
				}
			},
			PAGE
		);

		foreach ( $section['fields'] as $field ) {
			add_settings_field( $field['key'], $field['label'], __NAMESPACE__ . '\render_field', PAGE, $section['id'], array( 'label_for' => $field['key'], 'field' => $field ) );
		}
	}
}

/**
 * Prints one input of the form.
 *
 * @param args - Settings API arguments, with the field definition.
 */
function render_field( array $args ): void {
	$field = $args['field'];
	$types = array( 'email' => 'email', 'url' => 'url', 'text' => 'text' );
	printf(
		'<input type="%s" id="%s" name="%s[%s]" value="%s" class="regular-text"%s>',
		esc_attr( $types[ $field['type'] ] ),
		esc_attr( $field['key'] ),
		esc_attr( OPTION ),
		esc_attr( $field['key'] ),
		esc_attr( stored_values()[ $field['key'] ] ?? '' ),
		isset( $field['help'] ) ? sprintf( ' aria-describedby="%s-help"', esc_attr( $field['key'] ) ) : ''
	);
	if ( isset( $field['help'] ) ) {
		printf( '<p class="description" id="%s-help">%s</p>', esc_attr( $field['key'] ), esc_html( $field['help'] ) );
	}
}

/**
 * Adds Settings › Association.
 */
function add_page(): void {
	add_options_page( 'Association', 'Association', 'manage_options', PAGE, __NAMESPACE__ . '\render_page' );
}

/**
 * Prints the settings page.
 */
function render_page(): void {
	echo '<div class="wrap"><h1>' . esc_html( get_admin_page_title() ) . '</h1>';
	echo '<p>Ces informations s\'affichent sur le site là où les pages les citent. Une information laissée vide masque le lien ou la ligne qui l\'utilise.</p>';
	echo '<form action="options.php" method="post">';
	settings_fields( PAGE );
	do_settings_sections( PAGE );
	submit_button();
	echo '</form></div>';
}
