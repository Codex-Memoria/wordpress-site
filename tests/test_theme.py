import json
import re
import unittest
from pathlib import Path
from typing import Any, Iterator

from block_markup import every_block

ROOT = Path(__file__).parents[1]
THEME = ROOT / "theme" / "codex-memoria"
DISPLAY_SIZE = re.compile(r'"fontSize":"display"|has-display-font-size')
PARTS = THEME / "parts"
CSS_COMMENT = re.compile(r"/\*.*?\*/", re.S)
NO_SHADOW = re.compile(r"box-shadow: ?none")
# The preset and attribute spellings catch a theme.json or block style that paints a shadow or gradient without CSS.
DEPTH = re.compile(r'box-shadow|text-shadow|drop-shadow|gradient\(|preset--(?:shadow|gradient)|preset\|(?:shadow|gradient)\||"(?:shadow|gradient)": ?"')


def theme_json() -> dict[str, Any]:
    return json.loads((THEME / "theme.json").read_text(encoding="utf-8"))


def rem(size: str) -> float:
    return float(size.removesuffix("rem"))


class LicenceTest(unittest.TestCase):
    def test_declares_the_gnu_agpl_v3_in_the_stylesheet_header(self) -> None:
        header = dict(re.findall(r"^(License|License URI): (.+)$", (THEME / "style.css").read_text(encoding="utf-8"), re.M))

        self.assertEqual(header, {"License": "GNU Affero General Public License v3", "License URI": "https://www.gnu.org/licenses/agpl-3.0.html"})

    def test_ships_the_licence_text_with_the_theme(self) -> None:
        # bin/package-theme zips the theme directory, so the text travels with every copy.
        self.assertTrue((THEME / "LICENSE").read_text(encoding="utf-8").lstrip().startswith("GNU AFFERO GENERAL PUBLIC LICENSE\n                       Version 3, 19 November 2007"))


class DisplaySizeTest(unittest.TestCase):
    def test_is_reserved_for_the_home_manifesto(self) -> None:
        markup = [*(ROOT / "content").rglob("*.html"), *THEME.rglob("*.html"), *THEME.rglob("*.php")]

        users = [path for path in markup if DISPLAY_SIZE.search(path.read_text(encoding="utf-8"))]

        self.assertEqual([str(path.relative_to(ROOT)) for path in users], ["content/pages/accueil.html"])

    def test_sets_the_home_heading_only(self) -> None:
        home = (ROOT / "content" / "pages" / "accueil.html").read_text(encoding="utf-8")

        self.assertEqual(re.findall(r'<(\w+)[^>]*has-display-font-size', home), ["h1"])

    def test_leaves_page_titles_one_step_smaller(self) -> None:
        self.assertEqual(theme_json()["styles"]["elements"]["h1"]["typography"]["fontSize"], "var:preset|font-size|xxx-large")


class FontScaleTest(unittest.TestCase):
    def test_lists_sizes_from_smallest_to_largest(self) -> None:
        sizes = [rem(preset["size"]) for preset in theme_json()["settings"]["typography"]["fontSizes"]]

        self.assertEqual(sizes, sorted(set(sizes)))

    def test_caps_fluid_sizes_at_their_nominal_size(self) -> None:
        for preset in theme_json()["settings"]["typography"]["fontSizes"]:
            if isinstance(preset["fluid"], dict):
                with self.subTest(preset["slug"]):
                    self.assertEqual(preset["fluid"]["max"], preset["size"])
                    self.assertLess(rem(preset["fluid"]["min"]), rem(preset["size"]))


class QuoteTest(unittest.TestCase):
    def test_sets_heading_quotes_upright_when_no_italic_face_ships(self) -> None:
        theme = theme_json()
        heading = next(family for family in theme["settings"]["typography"]["fontFamilies"] if family["slug"] == "heading")
        if any(face["fontStyle"] == "italic" for face in heading["fontFace"]):
            self.skipTest("the heading family ships an italic face")

        for block in ("core/quote", "core/pullquote"):
            with self.subTest(block):
                typography = theme["styles"]["blocks"][block]["typography"]
                self.assertEqual(typography["fontFamily"], "var:preset|font-family|heading")
                self.assertEqual(typography["fontStyle"], "normal")


class BreadcrumbsTest(unittest.TestCase):
    def test_keeps_wrapped_rows_tall_enough_for_wcag_target_size(self) -> None:
        # Core styles each breadcrumb link as a flex item, so its height is the line box; WCAG 2.5.8 asks 24px.
        typography = theme_json()["styles"]["blocks"]["core/breadcrumbs"]["typography"]

        row_px = rem(typography["fontSize"]) * float(typography["lineHeight"]) * 16

        self.assertGreaterEqual(row_px, 24)


def hover_states(node: Any, path: str) -> Iterator[tuple[str, dict[str, Any], dict[str, Any]]]:
    if not isinstance(node, dict):
        return
    if ":hover" in node:
        yield path, node, node[":hover"]
    for key, child in node.items():
        if key != ":hover":
            yield from hover_states(child, f"{path}.{key}")


class HoverStateTest(unittest.TestCase):
    def test_keeps_content_links_underlined_on_hover(self) -> None:
        self.assertEqual(theme_json()["styles"]["elements"]["link"][":hover"]["typography"]["textDecoration"], "underline")

    def test_restates_the_resting_style_in_every_hover(self) -> None:
        # Global styles print :hover outside any (hover: hover) query, so a change there would stick after a tap.
        states = list(hover_states(theme_json()["styles"], "styles"))

        self.assertTrue(states)
        for path, rest, hover in states:
            with self.subTest(path):
                for group, values in hover.items():
                    self.assertEqual(values, {key: rest.get(group, {}).get(key) for key in values})

    def test_holds_the_parent_title_underline_for_pointer_devices(self) -> None:
        # Twenty Twenty-Five underlines post titles on :hover; style.css draws it behind (hover: hover).
        title = theme_json()["styles"]["blocks"]["core/post-title"]["elements"]["link"]

        self.assertEqual(title[":hover"]["typography"]["textDecoration"], "none")

    def test_drops_the_parent_tint_on_outline_buttons(self) -> None:
        # Twenty Twenty-Five tints outline buttons on :hover through this custom CSS; style.css draws the ink fill.
        outline = theme_json()["styles"]["blocks"]["core/button"]["variations"]["outline"]

        self.assertEqual(outline.get("css"), "")


class CiteTest(unittest.TestCase):
    def test_declares_a_weight_the_mono_family_ships(self) -> None:
        theme = theme_json()
        mono = next(family for family in theme["settings"]["typography"]["fontFamilies"] if family["slug"] == "mono")
        cite = theme["styles"]["blocks"]["core/quote"]["elements"]["cite"]["typography"]

        self.assertIn(cite.get("fontWeight"), {face["fontWeight"] for face in mono["fontFace"]})


class SearchFieldTest(unittest.TestCase):
    def test_rounds_the_search_field_like_the_buttons(self) -> None:
        # Twenty Twenty-Five rounds the field and its button into pills (3.125rem).
        theme = theme_json()
        search = theme["styles"]["blocks"]["core/search"]
        radius = theme["styles"]["elements"]["button"]["border"]["radius"]

        self.assertEqual((search["border"]["radius"], search["elements"]["button"]["border"]["radius"]), (radius, radius))


def depth_effects(path: Path) -> list[str]:
    text = " ".join(CSS_COMMENT.sub("", path.read_text(encoding="utf-8")).split())

    return DEPTH.findall(NO_SHADOW.sub("", text))


class IdentityCssTest(unittest.TestCase):
    def test_theme_has_no_shadow_or_gradient(self) -> None:
        # Identity rule: flat surfaces and hairlines. Markup and PHP count too, since block attributes print inline styles.
        sources = [path for path in sorted(THEME.rglob("*")) if path.suffix in {".css", ".html", ".js", ".json", ".php"}]

        self.assertTrue(sources)
        for path in sources:
            with self.subTest(str(path.relative_to(THEME))):
                self.assertEqual(depth_effects(path), [])


def part_areas() -> dict[str, str]:
    """Maps each part file to its area; core reads parts from files and takes each area from the theme.json entry of that name."""
    declared = {part["name"]: part["area"] for part in theme_json()["templateParts"]}

    return {path.stem: declared[path.stem] for path in PARTS.glob("*.html") if path.stem in declared}


def part_references(attribute: str, block_name: str) -> set[str]:
    markup = [*sorted((THEME / "templates").glob("*.html")), *sorted(PARTS.glob("*.html"))]

    return {block.attrs[attribute] for path in markup for block in every_block(path) if block.name == block_name and attribute in block.attrs}


class TemplatePartWiringTest(unittest.TestCase):
    def test_every_referenced_part_exists_and_is_declared(self) -> None:
        references = part_references("slug", "core/template-part") | part_references("overlay", "core/navigation")

        self.assertTrue(references)
        for slug in sorted(references):
            with self.subTest(slug):
                self.assertIn(slug, part_areas())

    def test_overlay_parts_use_the_overlay_area(self) -> None:
        # The area makes a part selectable as an overlay in the editor.
        overlays = part_references("overlay", "core/navigation")

        self.assertTrue(overlays)
        for slug in sorted(overlays):
            with self.subTest(slug):
                self.assertEqual(part_areas().get(slug), "navigation-overlay")


if __name__ == "__main__":
    unittest.main()
