<?php
/**
 * Association values: fields.json flattening, form cleaning and the filling of block markup. Exits 1 on the first
 * failure.
 *
 * Usage: php tests/association-values.test.php
 */

namespace CodexMemoria\Association;

define( 'ABSPATH', __DIR__ );
require dirname( __DIR__ ) . '/plugin/codex-memoria-association/inc/values.php';

/**
 * Prints ok, or the mismatch and exits 1.
 *
 * @param name - Behaviour under test.
 * @param got - Actual value.
 * @param want - Expected value.
 */
function check( string $name, $got, $want ): void {
	if ( $got !== $want ) {
		fwrite( STDERR, sprintf( "not ok - %s\n  want: %s\n  got:  %s\n", $name, var_export( $want, true ), var_export( $got, true ) ) );
		exit( 1 );
	}
	echo "ok - {$name}\n";
}

$definition = json_decode( file_get_contents( dirname( __DIR__ ) . '/plugin/codex-memoria-association/fields.json' ), true, 8, JSON_THROW_ON_ERROR );
$fields     = fields_by_key( $definition );
check( 'keys every field of every section', array_slice( array_keys( $fields ), 0, 3 ), array( 'email', 'membership_url', 'donation_url' ) );
check( 'gives every field a type the form can clean', array_diff( array_unique( array_column( $fields, 'type' ) ), array( 'email', 'url', 'text' ) ), array() );

$cleaners = array(
	'email' => static fn( string $value ): string => str_contains( $value, '@' ) ? $value : '',
	'url'   => static fn( string $value ): string => str_starts_with( $value, 'https://' ) ? $value : '',
	'text'  => static fn( string $value ): string => strip_tags( $value ),
);
$two      = array(
	'email' => array( 'type' => 'email' ),
	'site'  => array( 'type' => 'url' ),
);
check( 'cleans each value with the cleaner of its type', clean( array( 'email' => ' a@b.fr ', 'site' => 'javascript:alert(1)' ), $two, $cleaners ), array( 'email' => 'a@b.fr', 'site' => '' ) );
check( 'drops unknown keys and stores missing fields empty', clean( array( 'other' => 'x' ), $two, $cleaners ), array( 'email' => '', 'site' => '' ) );
check( 'stores a non-string submission empty', clean( array( 'email' => array( 'a@b.fr' ) ), $two, $cleaners )['email'], '' );

$values = array( 'email' => 'contact@codex-memoria.fr', 'meeting' => 'samedi 13 mars <b>2027</b>', 'empty' => '' );
check(
	'fills every token, in attributes and text',
	fill( '<a href="mailto:{{association:email}}?subject=Don">{{association:email}}</a>', $values ),
	'<a href="mailto:contact@codex-memoria.fr?subject=Don">contact@codex-memoria.fr</a>'
);
check( 'escapes the values it writes', fill( '<li>{{association:meeting}}</li>', $values ), '<li>samedi 13 mars &lt;b&gt;2027&lt;/b&gt;</li>' );
check( 'leaves out a block with an empty value', fill( '<li><a href="{{association:empty}}">Statuts</a></li>', $values ), null );
check( 'leaves out a block naming an unknown value', fill( '<li>{{association:nope}}</li>', $values ), null );
check( 'keeps markup without tokens', fill( '<p>Texte</p>', $values ), '<p>Texte</p>' );

check( 'drops a list whose items all went', is_emptied( 'core/list', '<ul class="wp-block-list">\n\t\n</ul>' ), true );
check( 'keeps a list with an item left', is_emptied( 'core/list', '<ul><li>Statuts</li></ul>' ), false );
check( 'drops a button group whose buttons all went', is_emptied( 'core/buttons', '<div class="wp-block-buttons"></div>' ), true );
check( 'leaves other blocks to their own rendering', is_emptied( 'core/group', '<div class="wp-block-group"></div>' ), false );

check(
	'describes the option to the REST route as one string per field',
	rest_schema( $two ),
	array( 'type' => 'object', 'properties' => array( 'email' => array( 'type' => 'string' ), 'site' => array( 'type' => 'string' ) ), 'additionalProperties' => false )
);

check( 'shows a stand-in block without its marker while the value is missing', fill( '<p>Bientôt.{{association-missing:empty}}</p>', $values ), '<p>Bientôt.</p>' );
check( 'leaves out a stand-in block once the value is set', fill( '<p>Bientôt.{{association-missing:email}}</p>', $values ), null );
check( 'fills the other tokens of a stand-in block', fill( '<p>Écrivez à {{association:email}}.{{association-missing:empty}}</p>', $values ), '<p>Écrivez à contact@codex-memoria.fr.</p>' );
