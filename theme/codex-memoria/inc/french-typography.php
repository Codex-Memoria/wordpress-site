<?php
/**
 * French typography for rendered text: no-break spaces, curly apostrophes and guillemets.
 *
 * @package CodexMemoria
 */

namespace CodexMemoria\Typography;

defined( 'ABSPATH' ) || exit;

const NBSP  = "\u{00A0}";
const NNBSP = "\u{202F}";

// Their text is literal: commands, snippets and sample output keep their ASCII punctuation.
const LITERAL_TAGS = array( 'CODE', 'PRE', 'KBD', 'SAMP' );

/**
 * Applies French typographic spacing to one decoded text node.
 *
 * The colon and high punctuation rules need a following space or the end of the node,
 * so times (12:30), schemes (https://) and query strings (?s=) stay untouched.
 *
 * @param text - Plain text of an HTML text node, in UTF-8.
 * @returns The text with French spacing; applying it twice changes nothing.
 * @throws \UnexpectedValueException When the text is not valid UTF-8.
 */
function french_spacing( string $text ): string {
	$space = '[ \x{00A0}\x{202F}]';
	$rules = array(
		"/(?<=\\p{L})'(?=\\p{L})/u"                                     => '’',
		'/"([^"\s][^"]*?)"/u'                                           => '«' . NBSP . '$1' . NBSP . '»',
		"/«{$space}*/u"                                                 => '«' . NBSP,
		"/{$space}*»/u"                                                 => NBSP . '»',
		"/(?<=[\\p{L}\\p{N}»)\\]]){$space}*([;!?]+)(?=\\s|$|[»)\\]])/u" => NNBSP . '$1',
		"/(?<=[\\p{L}\\p{N}»)\\]]){$space}*:(?=\\s|$)/u"                => NBSP . ':',
		"/(?<=\\d) (?=\\d{3}(?!\\d))/u"                                 => NNBSP,
		"/(?<=[\\d\\]]) ([€%])/u"                                       => NBSP . '$1',
		"/(§|n°) (?=[\\d\\[])/u"                                        => '$1' . NBSP,
	);

	$spaced = preg_replace( array_keys( $rules ), array_values( $rules ), $text );
	if ( null === $spaced ) {
		// preg_last_error_msg() needs PHP 8.0; the theme supports 7.4 (style.css Requires PHP).
		throw new \UnexpectedValueException( sprintf( 'french spacing failed: pcre error %d', preg_last_error() ) );
	}

	return $spaced;
}

/**
 * Applies french_spacing() to the text nodes of rendered block markup, outside literal elements.
 *
 * Attributes are never rewritten, so URLs and labels read by tools keep their exact text.
 *
 * @param html - Rendered block markup.
 * @returns The markup with French spacing in its text nodes.
 */
function apply_to_html( string $html ): string {
	$processor     = new \WP_HTML_Tag_Processor( $html );
	$literal_depth = 0;

	while ( $processor->next_token() ) {
		$token = $processor->get_token_name();
		if ( in_array( $token, LITERAL_TAGS, true ) ) {
			$literal_depth += $processor->is_tag_closer() ? -1 : 1;
			continue;
		}
		if ( '#text' !== $token || $literal_depth > 0 ) {
			continue;
		}

		$text = $processor->get_modifiable_text();
		// The rules match Unicode classes; text with invalid UTF-8 bytes is left exactly as authored.
		if ( ! preg_match( '//u', $text ) ) {
			continue;
		}

		$spaced = french_spacing( $text );
		if ( $spaced !== $text ) {
			// The processor re-encodes ' as &apos;, which wptexturize does not curl: french_spacing() curls it first.
			$processor->set_modifiable_text( $spaced );
		}
	}

	return $processor->get_updated_html();
}
