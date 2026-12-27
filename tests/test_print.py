import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).parents[1]
THEME = ROOT / "theme" / "codex-memoria"
PRINT = "@media print {"
PRINT_ROOT = "html:root[lang] {"
PRESET = re.compile(r"--wp--preset--color--([\w-]+):\s*(#[0-9A-Fa-f]{6})")


def stylesheet() -> str:
    return (THEME / "style.css").read_text(encoding="utf-8")


def print_block() -> str:
    css = stylesheet()
    return css[css.index(PRINT) :]


def print_block_end(css: str) -> int:
    depth = 0
    for index in range(css.index(PRINT), len(css)):
        depth += {"{": 1, "}": -1}.get(css[index], 0)
        if depth == 0 and css[index] == "}":
            return index + 1
    raise ValueError("unclosed @media print block")


def print_palette() -> dict[str, str]:
    block = print_block()
    root = block[block.index(PRINT_ROOT) :]
    root = root[: root.index("}")]
    return {slug: color.upper() for slug, color in PRESET.findall(root)}


def palette_slugs() -> list[str]:
    theme = json.loads((THEME / "theme.json").read_text(encoding="utf-8"))
    return [preset["slug"] for preset in theme["settings"]["color"]["palette"]]


def is_grey(color: str) -> bool:
    return color[1:3] == color[3:5] == color[5:7]


class PrintEditionTest(unittest.TestCase):
    def test_closes_the_stylesheet_so_it_wins_ties_with_the_colour_modes(self) -> None:
        css = stylesheet()

        self.assertEqual(css.count(PRINT), 1)
        self.assertEqual(css[print_block_end(css) :].strip(), "")

    def test_matches_the_specificity_of_the_contrast_mode_root(self) -> None:
        # html:root[data-contrast="more"] weighs (0,2,1); the print root must weigh as much to win by order.
        self.assertIn(PRINT_ROOT, print_block())

    def test_prints_every_palette_preset_in_grey(self) -> None:
        palette = print_palette()

        self.assertEqual(sorted(palette), sorted(palette_slugs()))
        self.assertEqual([slug for slug, color in palette.items() if not is_grey(color)], [])

    def test_prints_ink_on_white_paper(self) -> None:
        palette = print_palette()

        self.assertEqual((palette["base"], palette["surface"], palette["contrast"]), ("#FFFFFF", "#FFFFFF", "#000000"))

    def test_spells_out_external_and_mail_link_targets(self) -> None:
        self.assertRegex(print_block(), r'a:is\(\[href\^="http"\], \[href\^="mailto:"\]\)::after \{[^}]*content: " \(" attr\(href\) "\)";')


if __name__ == "__main__":
    unittest.main()
