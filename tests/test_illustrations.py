import re
import unittest
from pathlib import Path
from xml.etree import ElementTree

from block_markup import Block, blocks_of, class_names, every_block, parse_blocks, pattern_header

ROOT = Path(__file__).parents[1]
THEME = ROOT / "theme" / "codex-memoria"
ASSETS = THEME / "assets" / "images" / "illustrations"
PATTERNS = THEME / "patterns"
PAGES = ROOT / "content" / "pages"
SVG_NS = "{http://www.w3.org/2000/svg}"
FIGCAPTION = re.compile(r"<figcaption>(?P<body>.*?)</figcaption>", re.S)
TAG = re.compile(r"<[^>]*>")
# Each slot of the art direction, and whether its drawing is decoration or a figure its caption describes.
SLOTS = {
    "home-hero-codex": "decorative",
    "home-association-model": "captioned",
    "funding-flow": "captioned",
    "contribute-margin": "decorative",
    "not-found-missing-leaf": "decorative",
    "journal-empty": "decorative",
}
# The art direction's vocabulary: style.css maps each class to a palette preset of the active colour mode.
PAINT_CLASSES = {"ink", "soft", "line", "brand", "action", "base"}
MAX_BYTES = 12 * 1024
GRID_PX = 8
# Drawings are hand-written geometry: no text, raster, effect, script or reference to another resource.
FORBIDDEN_ELEMENTS = {"text", "image", "use", "linearGradient", "radialGradient", "pattern", "filter", "mask", "style", "script", "foreignObject"}
# Decorative asides float beside the text column, so each opens the flow it sits in.
ASIDES = ("home-hero-codex", "contribute-margin", "not-found-missing-leaf")


def asset(slot: str) -> ElementTree.Element:
    return ElementTree.fromstring((ASSETS / f"{slot}.svg").read_text(encoding="utf-8"))


def pattern_slug(slot: str) -> str:
    return f"codex-memoria/illustration-{slot}"


def pattern_file(slot: str) -> Path:
    return PATTERNS / f"illustration-{slot}.php"


def pattern_markup(slot: str) -> str:
    return pattern_file(slot).read_text(encoding="utf-8")


def caption_text(slot: str) -> str:
    (caption,) = FIGCAPTION.findall(pattern_markup(slot))
    return " ".join(TAG.sub(" ", caption).split())


def spoken(text: str) -> str:
    """The text as a screen reader voices it: French no-break spaces and line breaks read as plain spaces."""
    return " ".join(text.replace(" ", " ").replace(" ", " ").replace("&nbsp;", " ").replace("&#8239;", " ").split())


def is_pattern(block: Block, slot: str) -> bool:
    return block.name == "core/pattern" and block.attrs.get("slug") == pattern_slug(slot)


def hero_gutter() -> Block:
    return next(block for block in every_block(PAGES / "accueil.html") if "is-style-gutter" in class_names(block))


def ink_band_grid() -> Block:
    band = next(block for block in blocks_of(PAGES / "accueil.html") if block.attrs.get("backgroundColor") == "contrast")
    (grid,) = band.children
    return grid


def block_after(blocks: list[Block], anchor: Block) -> Block:
    return blocks[blocks.index(anchor) + 1]


class IllustrationAssetTest(unittest.TestCase):
    def test_weighs_under_12_kb(self) -> None:
        for slot in SLOTS:
            with self.subTest(slot):
                self.assertLess((ASSETS / f"{slot}.svg").stat().st_size, MAX_BYTES)

    def test_aligns_the_view_box_on_the_8px_grid(self) -> None:
        for slot in SLOTS:
            with self.subTest(slot):
                box = [float(value) for value in asset(slot).get("viewBox").split()]

                self.assertEqual([value % GRID_PX for value in box], [0, 0, 0, 0])

    def test_leaves_the_size_to_the_stylesheet(self) -> None:
        # A width or height attribute would fix the drawing's size before the stylesheet scales it to its column.
        for slot in SLOTS:
            with self.subTest(slot):
                self.assertEqual({"width", "height"} & set(asset(slot).attrib), set())

    def test_paints_every_shape_from_a_palette_class(self) -> None:
        for slot in SLOTS:
            with self.subTest(slot):
                for shape in asset(slot).iter(f"{SVG_NS}path"):
                    self.assertIn(shape.get("class"), PAINT_CLASSES)
                    self.assertLessEqual({shape.get("fill", "none"), shape.get("stroke", "none")}, {"none", "currentColor"})

    def test_draws_with_geometry_only(self) -> None:
        for slot in SLOTS:
            with self.subTest(slot):
                tags = {element.tag.removeprefix(SVG_NS) for element in asset(slot).iter()}

                self.assertEqual(tags & FORBIDDEN_ELEMENTS, set())
                self.assertNotIn("style", {name for element in asset(slot).iter() for name in element.attrib})

    def test_hides_every_drawing_from_assistive_technology(self) -> None:
        # A figure's caption is its text alternative: a label on the drawing would make a screen reader repeat it.
        for slot in SLOTS:
            with self.subTest(slot):
                root = asset(slot)

                self.assertEqual((root.get("aria-hidden"), root.get("focusable")), ("true", "false"))
                self.assertEqual({"role", "aria-label"} & set(root.attrib), set())


class IllustrationPatternTest(unittest.TestCase):
    def test_keeps_the_illustrations_out_of_the_inserter(self) -> None:
        for slot in SLOTS:
            with self.subTest(slot):
                header = pattern_header(pattern_file(slot))

                self.assertEqual((header["Slug"], header["Categories"], header["Inserter"]), (pattern_slug(slot), "codex-memoria", "no"))

    def test_inlines_its_asset_in_one_html_block(self) -> None:
        # Inline SVG, never <img>: an image document cannot take its colours from the page's stylesheet.
        for slot in SLOTS:
            with self.subTest(slot):
                markup = pattern_markup(slot)
                blocks = parse_blocks(markup)

                self.assertEqual([block.name for block in blocks], ["core/html"])
                self.assertIn(f"/assets/images/illustrations/{slot}.svg", markup)
                self.assertNotIn("<img", blocks[0].html)

    def test_sets_captioned_drawings_in_a_figure_and_decorative_ones_in_a_plain_box(self) -> None:
        for slot, role in SLOTS.items():
            with self.subTest(slot):
                (block,) = parse_blocks(pattern_markup(slot))

                self.assertEqual(block.tag, "figure" if role == "captioned" else "div")
                self.assertIn("cm-illustration", block.classes)

    def test_describes_each_aside_from_the_width_it_shows_at(self) -> None:
        (shown_from,) = re.findall(r"@media \(min-width: (\d+)px\) \{\s*\.cm-illustration--aside \{\s*display: block;", (THEME / "style.css").read_text(encoding="utf-8"))
        for slot in ASIDES:
            with self.subTest(slot):
                self.assertIn(f" from {shown_from}px. ", pattern_header(pattern_file(slot))["Description"] + " ")

    def test_floats_the_asides_beside_the_text(self) -> None:
        for slot in ASIDES:
            with self.subTest(slot):
                (block,) = parse_blocks(pattern_markup(slot))

                self.assertLessEqual({"cm-illustration--aside", "alignright"}, block.classes)

    def test_describes_each_captioned_drawing_in_its_caption(self) -> None:
        for slot in (slot for slot, role in SLOTS.items() if role == "captioned"):
            with self.subTest(slot):
                self.assertTrue(caption_text(slot).strip())

    def test_types_french_spacing_in_the_captions(self) -> None:
        # The typography filter skips HTML blocks, so the caption carries its no-break spaces and curly apostrophes itself.
        for slot in (slot for slot, role in SLOTS.items() if role == "captioned"):
            with self.subTest(slot):
                caption = caption_text(slot)

                self.assertNotIn("'", caption)
                self.assertIsNone(re.search(r" [:;!?]", caption), caption)

    def test_lists_the_funded_items_in_drawing_order(self) -> None:
        (caption,) = FIGCAPTION.findall(pattern_markup("funding-flow"))
        items = [" ".join(TAG.sub("", item).split()) for item in re.findall(r"<li>(.*?)</li>", caption, re.S)]

        self.assertEqual(
            [spoken(item) for item in items],
            ["l’hébergement ;", "les comptes développeur des magasins d’applications ;", "les outils de développement."],
        )


class IllustrationPlacementTest(unittest.TestCase):
    def test_opens_the_home_hero_with_the_open_codex(self) -> None:
        self.assertTrue(is_pattern(hero_gutter().children[0], "home-hero-codex"))

    def test_follows_the_ink_band_text_with_the_association_model(self) -> None:
        # Third in source order: under the title on two columns, after the text on one (style.css).
        title, text, figure = ink_band_grid().children

        self.assertEqual([child.name for child in title.children], ["core/paragraph", "core/heading"])
        self.assertIn("cm-why__text", class_names(text))
        self.assertIn("cm-why__text", text.classes)
        self.assertTrue(is_pattern(figure, "home-association-model"))

    def test_answers_where_the_money_goes_with_the_funding_flow(self) -> None:
        blocks = blocks_of(PAGES / "adherer.html")
        heading = next(block for block in blocks if block.name == "core/heading" and block.text == "Où va votre argent")

        self.assertTrue(is_pattern(block_after(blocks, heading), "funding-flow"))

    def test_follows_the_funding_paragraph_of_the_association_page_with_the_same_flow(self) -> None:
        blocks = blocks_of(PAGES / "association.html")
        heading = next(block for block in blocks if block.attrs.get("anchor") == "financement")
        paragraph = block_after(blocks, heading)

        self.assertIn("adhésions et des dons", paragraph.text)
        self.assertTrue(is_pattern(block_after(blocks, paragraph), "funding-flow"))

    def test_opens_the_contribute_page_with_the_annotated_margin(self) -> None:
        self.assertTrue(is_pattern(blocks_of(PAGES / "contribuer.html")[0], "contribute-margin"))

    def test_opens_the_404_folio_with_the_missing_leaf(self) -> None:
        main = next(block for block in parse_blocks((THEME / "templates" / "404.html").read_text(encoding="utf-8")) if block.attrs.get("tagName") == "main")

        self.assertTrue(is_pattern(main.children[0].children[0], "not-found-missing-leaf"))

    def test_sets_the_empty_journal_under_the_news_empty_state(self) -> None:
        (empty,) = [block for block in every_block(THEME / "templates" / "home.html") if block.name == "core/query-no-results"]

        self.assertEqual([child.attrs.get("slug") for child in empty.children], ["codex-memoria/empty-news", pattern_slug("journal-empty")])

    def test_places_the_illustrations_only_where_the_art_direction_puts_them(self) -> None:
        markup = [*sorted(PAGES.glob("*.html")), *sorted((THEME / "templates").glob("*.html"))]
        uses = {
            (path.name, block.attrs["slug"])
            for path in markup
            for block in every_block(path)
            if block.name == "core/pattern" and block.attrs.get("slug", "").startswith("codex-memoria/illustration-")
        }

        self.assertEqual(
            uses,
            {
                ("accueil.html", pattern_slug("home-hero-codex")),
                ("accueil.html", pattern_slug("home-association-model")),
                ("adherer.html", pattern_slug("funding-flow")),
                ("association.html", pattern_slug("funding-flow")),
                ("contribuer.html", pattern_slug("contribute-margin")),
                ("404.html", pattern_slug("not-found-missing-leaf")),
                ("home.html", pattern_slug("journal-empty")),
            },
        )


if __name__ == "__main__":
    unittest.main()
