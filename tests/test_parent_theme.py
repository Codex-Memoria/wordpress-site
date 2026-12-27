"""How the child theme composes with Twenty Twenty-Five 1.5, the parent the lab and the site run."""

import json
import subprocess
import unittest
from pathlib import Path
from typing import Any

ROOT = Path(__file__).parents[1]
THEME = ROOT / "theme" / "codex-memoria"
PARENT_STYLE_HANDLE = "twentytwentyfive-style"
# Twenty Twenty-Five's templateParts, in its theme.json order.
PARENT_TEMPLATE_PARTS = [
    {"area": "header", "name": "header", "title": "Header"},
    {"area": "header", "name": "vertical-header", "title": "Vertical site header"},
    {"area": "header", "name": "header-large-title", "title": "Header with large title"},
    {"area": "footer", "name": "footer", "title": "Footer"},
    {"area": "footer", "name": "footer-columns", "title": "Footer Columns"},
    {"area": "footer", "name": "footer-newsletter", "title": "Footer Newsletter"},
    {"area": "uncategorized", "name": "sidebar", "title": "Sidebar"},
]
# Twenty Twenty-Five's customTemplates; templates/page-no-title.html is its only custom template file.
PARENT_CUSTOM_TEMPLATES = [{"name": "page-no-title", "postTypes": ["page"], "title": "Page No Title"}]
PARENT_SEPARATOR_BORDER = {"color": "currentColor", "style": "solid", "width": "0 0 1px 0"}
# Twenty Twenty-Five's theme-scope variations (no blockTypes): palettes with fonts, palettes alone, font pairs.
PARENT_STYLE_VARIATIONS = [
    *(f"{name}.json" for name in ("01-evening", "02-noon", "03-dusk", "04-afternoon", "05-twilight", "06-morning", "07-sunrise", "08-midnight")),
    *(f"colors/{name}.json" for name in ("01-evening", "02-noon", "03-dusk", "04-afternoon", "05-twilight", "06-morning", "07-sunrise", "08-midnight")),
    *(f"typography/typography-preset-{index}.json" for index in range(1, 8)),
]
# Loads functions.php with the WordPress functions it calls at load time and when it enqueues the stylesheet.
ENQUEUED_STYLES_PHP = """<?php
namespace {
	define( 'ABSPATH', __DIR__ );
	$enqueued = array();
	function add_action( ...$args ) {}
	function add_filter( ...$args ) {}
	function get_stylesheet_directory() { return dirname( $GLOBALS['argv'][1] ); }
	function get_stylesheet_uri() { return 'https://example.test/style.css'; }
	function wp_enqueue_style( $handle, $src, $deps, $ver ) { $GLOBALS['enqueued'][ $handle ] = $deps; }
	require $argv[1];
	\\CodexMemoria\\enqueue_styles();
	echo json_encode( $enqueued );
}
"""


def theme_json() -> dict[str, Any]:
    return json.loads((THEME / "theme.json").read_text(encoding="utf-8"))


def enqueued_style_dependencies() -> dict[str, list[str]]:
    result = subprocess.run(
        ["php", "--", str(THEME / "functions.php")],
        input=ENQUEUED_STYLES_PHP,
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(result.stdout)


def merged_by_index(parent: list[dict[str, str]], child: list[dict[str, str]]) -> list[dict[str, str]]:
    """Mirrors the array_replace_recursive that WP_Theme_JSON::merge applies to lists such as templateParts."""
    merged = [dict(entry) for entry in parent]
    for index, entry in enumerate(child):
        if index < len(merged):
            merged[index].update(entry)
        else:
            merged.append(dict(entry))
    return merged


def resolved_parts(entries: list[dict[str, str]]) -> dict[str, tuple[str, str]]:
    """Mirrors WP_Theme_JSON::get_template_parts: the last entry of a name wins."""
    return {entry["name"]: (entry["title"], entry["area"]) for entry in entries}


def drawn_sides(width: str) -> list[str]:
    """Expands a border-width shorthand to top, right, bottom, left and keeps the sides that draw."""
    values = width.split()
    top, right, bottom, left = {1: values * 4, 2: values * 2, 3: [*values, values[1]], 4: values}[len(values)]

    return [side for side in (top, right, bottom, left) if side not in {"0", "0px"}]


def theme_scope_variations(parent_paths: list[str]) -> list[str]:
    """Mirrors WP_Theme_JSON_Resolver::get_style_variations('theme'): a child file shadows every parent file of its basename."""
    child = {path.name: path for path in (THEME / "styles").rglob("*.json")}
    parent = [path for path in parent_paths if Path(path).name not in child]
    own = [str(path.relative_to(THEME)) for path in child.values() if "blockTypes" not in json.loads(path.read_text(encoding="utf-8"))]

    return sorted([*parent, *own])


class StylesheetOrderTest(unittest.TestCase):
    def test_queues_the_child_stylesheet_after_the_parent(self) -> None:
        # Equal-specificity rules of the parent (link underline offset, heading text-wrap) would win otherwise.
        self.assertIn(PARENT_STYLE_HANDLE, enqueued_style_dependencies()["codex-memoria"])


class TemplatePartTitleTest(unittest.TestCase):
    def test_titles_the_header_and_footer_in_french(self) -> None:
        parts = resolved_parts(merged_by_index(PARENT_TEMPLATE_PARTS, theme_json()["templateParts"]))

        self.assertEqual((parts["header"], parts["footer"]), (("En-tête", "header"), ("Pied de page", "footer")))

    def test_keeps_the_parent_parts_with_their_titles_and_areas(self) -> None:
        parts = resolved_parts(merged_by_index(PARENT_TEMPLATE_PARTS, theme_json()["templateParts"]))

        for entry in (entry for entry in PARENT_TEMPLATE_PARTS if entry["name"] not in {"header", "footer"}):
            with self.subTest(entry["name"]):
                self.assertEqual(parts[entry["name"]], (entry["title"], entry["area"]))

    def test_declares_the_overlay_part(self) -> None:
        parts = resolved_parts(merged_by_index(PARENT_TEMPLATE_PARTS, theme_json()["templateParts"]))

        self.assertEqual(parts["navigation-overlay"], ("Menu mobile", "navigation-overlay"))


class CustomTemplateTest(unittest.TestCase):
    def test_titles_the_parent_custom_template_in_french(self) -> None:
        templates = merged_by_index(PARENT_CUSTOM_TEMPLATES, theme_json()["customTemplates"])

        self.assertEqual(templates, [{"name": "page-no-title", "postTypes": ["page"], "title": "Page sans titre affiché"}])

    def test_overrides_each_parent_custom_template(self) -> None:
        # The parent's file is a bare main without folio or h1; core lists it unless the child ships its own.
        for template in PARENT_CUSTOM_TEMPLATES:
            with self.subTest(template["name"]):
                self.assertTrue((THEME / "templates" / f"{template['name']}.html").is_file())


class SeparatorTest(unittest.TestCase):
    def test_draws_a_single_hairline(self) -> None:
        border = {**PARENT_SEPARATOR_BORDER, **theme_json()["styles"]["blocks"]["core/separator"].get("border", {})}

        self.assertEqual(drawn_sides(border["width"]), ["1px"])


class StyleVariationTest(unittest.TestCase):
    def test_offers_no_variation_that_replaces_the_palette_or_fonts(self) -> None:
        self.assertEqual(theme_scope_variations(PARENT_STYLE_VARIATIONS), [])

    def test_shadow_files_register_no_block_style(self) -> None:
        # Core registers a partial as a block style only when it lists block types and styles.
        shadows = sorted((THEME / "styles").rglob("*.json"))

        self.assertTrue(shadows)
        for path in shadows:
            with self.subTest(str(path.relative_to(THEME))):
                partial = json.loads(path.read_text(encoding="utf-8"))
                self.assertEqual((partial.get("blockTypes"), partial.get("styles")), ([], None))


if __name__ == "__main__":
    unittest.main()
