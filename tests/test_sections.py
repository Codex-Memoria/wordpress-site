import json
import subprocess
import unittest
from pathlib import Path

from block_markup import Block, blocks_of, class_names, descendants, every_block

ROOT = Path(__file__).parents[1]
THEME = ROOT / "theme" / "codex-memoria"
PAGES = ROOT / "content" / "pages"
FRONT_PAGE = PAGES / "accueil.html"
PROJECT_PAGE = THEME / "patterns" / "project-page.php"
SECTION_STYLE = "is-style-section"
# Styles core registers itself; every other is-style-* class must come from the theme.
CORE_STYLES = {
    ("core/button", "outline"),
    ("core/button", "fill"),
    ("core/separator", "wide"),
    ("core/social-links", "logos-only"),
}
# Loads functions.php with the four WordPress functions it calls at load and registration time.
REGISTERED_STYLES_PHP = """<?php
namespace {
	define( 'ABSPATH', __DIR__ );
	$registered = array();
	function add_action( ...$args ) {}
	function add_filter( ...$args ) {}
	function __( $text, $domain ) { return $text; }
	function register_block_style( $block, $style ) { $GLOBALS['registered'][] = array( $block, $style['name'] ); }
	require $argv[1];
	\\CodexMemoria\\register_block_styles();
	echo json_encode( $registered );
}
"""


def is_h2(block: Block) -> bool:
    return block.name == "core/heading" and block.attrs.get("level", 2) == 2


def numbered_sections(blocks: list[Block]) -> list[str]:
    """Mirrors the counters in style.css: every flow h2 of the post content, and nested h2s with the section style."""
    return [
        candidate.text
        for top in blocks
        for candidate in (top, *descendants(top))
        if is_h2(candidate) and (candidate is top or SECTION_STYLE in class_names(candidate))
    ]


def registered_block_styles() -> set[tuple[str, str]]:
    result = subprocess.run(
        ["php", "--", str(THEME / "functions.php")],
        input=REGISTERED_STYLES_PHP,
        capture_output=True,
        text=True,
        check=True,
    )
    return {(block, name) for block, name in json.loads(result.stdout)}


class SectionMarkTest(unittest.TestCase):
    def test_numbers_the_membership_cards_before_the_money_section(self) -> None:
        sections = numbered_sections(blocks_of(PAGES / "adherer.html"))

        self.assertEqual(sections, ["Devenir membre", "Faire un don", "Où va votre argent"])

    def test_numbers_the_three_sections_of_a_project_page(self) -> None:
        sections = numbered_sections(blocks_of(PROJECT_PAGE))

        self.assertEqual(sections, ["Fonctionnalités", "Télécharger", "Code et communauté"])

    def test_numbers_the_documents_and_partners_of_the_association(self) -> None:
        sections = numbered_sections(blocks_of(PAGES / "association.html"))

        self.assertEqual(
            sections,
            [
                "Notre mission",
                "Nos principes",
                "Financement et transparence",
                "Gouvernance",
                "Documents officiels",
                "Partenaires et mécènes",
            ],
        )

    def test_leaves_the_front_page_to_its_typed_rubrics(self) -> None:
        self.assertEqual(numbered_sections(blocks_of(FRONT_PAGE)), [])

    def test_leaves_no_typed_section_number_where_the_theme_numbers_sections(self) -> None:
        for path in [*sorted(PAGES.glob("*.html")), PROJECT_PAGE]:
            if path == FRONT_PAGE:
                continue
            with self.subTest(path.name):
                typed = [block.text for block in every_block(path) if block.name == "core/paragraph" and "§" in block.text]

                self.assertEqual(typed, [])

    def test_saves_the_classes_each_heading_declares(self) -> None:
        # The editor flags a heading as invalid when its saved class list misses its className.
        for path in [*sorted(PAGES.glob("*.html")), PROJECT_PAGE]:
            with self.subTest(path.name):
                for heading in (block for block in every_block(path) if block.name == "core/heading"):
                    self.assertLessEqual(set(class_names(heading)), heading.classes, heading.text)


def feature_section(path: Path) -> Block:
    return next(top for top in blocks_of(path) if any(is_h2(child) and child.text == "Fonctionnalités" for child in top.children))


class FeatureSectionTest(unittest.TestCase):
    # Only prose keeps the measure: the section breaks out to the folio's wide size, its heading stays on the measure.
    def test_spreads_the_feature_cards_over_the_folio_wide_size(self) -> None:
        for path in (PROJECT_PAGE, PAGES / "scorify.html"):
            with self.subTest(path.name):
                section = feature_section(path)
                heading, grid = section.children

                self.assertEqual((section.attrs.get("align"), section.attrs["layout"]), ("wide", {"type": "constrained", "justifyContent": "left"}))
                self.assertIn("alignwide", section.classes)
                self.assertTrue(is_h2(heading))
                self.assertEqual(grid.attrs.get("align"), "wide")
                self.assertIn("alignwide", grid.classes)

    def test_sets_the_feature_cards_two_up_down_to_one(self) -> None:
        # Three columns of the 53rem wide size leave 193px of text per card at 1440px: titles break, lines hold 3 words.
        for path in (PROJECT_PAGE, PAGES / "scorify.html"):
            with self.subTest(path.name):
                _, grid = feature_section(path).children

                self.assertEqual(grid.attrs["layout"], {"type": "grid", "columnCount": 2, "minimumColumnWidth": "18rem"})


class BlockStyleRegistrationTest(unittest.TestCase):
    def test_offers_the_section_style_on_headings(self) -> None:
        self.assertIn(("core/heading", "section"), registered_block_styles())

    def test_offers_the_label_voice_on_paragraphs(self) -> None:
        self.assertIn(("core/paragraph", "label"), registered_block_styles())

    def test_offers_link_rows_on_lists(self) -> None:
        self.assertIn(("core/list", "links"), registered_block_styles())

    def test_offers_text_labels_on_social_links(self) -> None:
        self.assertIn(("core/social-links", "text"), registered_block_styles())

    def test_registers_every_style_the_content_uses(self) -> None:
        markup = [*PAGES.glob("*.html"), *THEME.rglob("*.html"), *THEME.glob("patterns/*.php")]
        used = {
            (block.name, name.removeprefix("is-style-"))
            for path in markup
            for block in every_block(path)
            for name in class_names(block)
            if name.startswith("is-style-")
        }

        self.assertLessEqual(used - CORE_STYLES, registered_block_styles())


if __name__ == "__main__":
    unittest.main()
