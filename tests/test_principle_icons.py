import re
import unittest
from pathlib import Path

from block_markup import Block, every_block, parse_blocks, pattern_header

ROOT = Path(__file__).parents[1]
PATTERNS = ROOT / "theme" / "codex-memoria" / "patterns"
HOME = ROOT / "content" / "pages" / "accueil.html"
SVG = re.compile(r"<svg\b(?P<attributes>[^>]*)>(?P<body>.*?)</svg>", re.S)
ATTRIBUTE = re.compile(r'([\w:-]+)="([^"]*)"')
SHAPE = re.compile(r"<(?P<tag>[a-z]+)\b(?P<attributes>[^>]*?)/?>")
# Each principle of the home band, in reading order, with the icon pattern set above its heading.
PRINCIPLE_ICONS = {
    "Libre": "codex-memoria/icon-libre",
    "Privé": "codex-memoria/icon-prive",
    "Sans publicité": "codex-memoria/icon-sans-pub",
}
# The 32px line icons of the band: 1.5 stroke on a 24 grid, painted in the text colour of each colour mode.
ICON_ROOT = {
    "width": "32",
    "height": "32",
    "viewBox": "0 0 24 24",
    "fill": "none",
    "stroke": "currentColor",
    "stroke-width": "1.5",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
    "focusable": "false",
}
# Shapes carry geometry only, so no fill, stroke or style can override the root's currentColor.
SHAPE_ATTRIBUTES = {"path": {"d"}, "rect": {"x", "y", "width", "height", "rx"}, "circle": {"cx", "cy", "r"}}


def pattern_file(slug: str) -> Path:
    return PATTERNS / f"{slug.removeprefix('codex-memoria/')}.php"


def icon_svg(slug: str) -> re.Match[str]:
    (block,) = parse_blocks(pattern_file(slug).read_text(encoding="utf-8"))
    (svg,) = SVG.finditer(block.html)
    return svg


def principle_columns() -> list[Block]:
    return [
        block
        for block in every_block(HOME)
        if block.name == "core/group" and [child.name for child in block.children][1:] == ["core/heading", "core/paragraph"]
    ]


class PrincipleBandTest(unittest.TestCase):
    def test_heads_each_principle_with_its_icon_pattern(self) -> None:
        icons = {column.children[1].text: column.children[0] for column in principle_columns()}

        self.assertEqual(list(icons), list(PRINCIPLE_ICONS))
        for heading, icon in icons.items():
            with self.subTest(heading):
                self.assertEqual((icon.name, icon.attrs.get("slug")), ("core/pattern", PRINCIPLE_ICONS[heading]))


class IconPatternTest(unittest.TestCase):
    def test_keeps_the_icons_out_of_the_inserter(self) -> None:
        for slug in PRINCIPLE_ICONS.values():
            with self.subTest(slug):
                header = pattern_header(pattern_file(slug))

                self.assertEqual((header["Slug"], header["Categories"], header["Inserter"]), (slug, "codex-memoria", "no"))

    def test_holds_a_single_html_block(self) -> None:
        for slug in PRINCIPLE_ICONS.values():
            with self.subTest(slug):
                blocks = parse_blocks(pattern_file(slug).read_text(encoding="utf-8"))

                self.assertEqual([block.name for block in blocks], ["core/html"])

    def test_draws_a_decorative_32px_line_icon_in_the_text_colour(self) -> None:
        for slug in PRINCIPLE_ICONS.values():
            with self.subTest(slug):
                self.assertEqual(dict(ATTRIBUTE.findall(icon_svg(slug)["attributes"])), ICON_ROOT)

    def test_gives_shapes_geometry_only(self) -> None:
        for slug in PRINCIPLE_ICONS.values():
            with self.subTest(slug):
                body = re.sub(r"</[a-z]+>", "", icon_svg(slug)["body"])
                shapes = list(SHAPE.finditer(body))

                self.assertTrue(shapes)
                self.assertEqual(SHAPE.sub("", body).strip(), "")
                for shape in shapes:
                    names = {name for name, _ in ATTRIBUTE.findall(shape["attributes"])}
                    self.assertLessEqual(names, SHAPE_ATTRIBUTES.get(shape["tag"], set()), shape[0])

    def test_ships_the_phosphor_licence_beside_the_adapted_megaphone(self) -> None:
        # The MIT licence asks for its notice in every copy of a substantial portion of the icons.
        notice = (PATTERNS / "LICENSE-phosphor.txt").read_text(encoding="utf-8")

        self.assertIn("Copyright (c) 2023 Phosphor Icons", notice)
        self.assertIn("LICENSE-phosphor.txt", pattern_file(PRINCIPLE_ICONS["Sans publicité"]).read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
