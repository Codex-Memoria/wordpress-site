import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).parents[1]
THEME = ROOT / "theme" / "codex-memoria"
FAVICON = THEME / "assets" / "images" / "favicon.svg"
DARK_SCHEME = "@media (prefers-color-scheme:dark)"


def light_palette() -> dict[str, str]:
    theme = json.loads((THEME / "theme.json").read_text(encoding="utf-8"))
    return {preset["slug"]: preset["color"].upper() for preset in theme["settings"]["color"]["palette"]}


def dark_palette() -> dict[str, str]:
    css = (THEME / "style.css").read_text(encoding="utf-8")
    block = css[css.index("@media (prefers-color-scheme: dark)") :]
    block = block[: block.index("}")]
    return {slug: color.upper() for slug, color in re.findall(r"--wp--preset--color--([\w-]+):\s*(#[0-9A-Fa-f]{6})", block)}


def fills(css: str) -> dict[str, str]:
    return {name: color.upper() for name, color in re.findall(r"\.(\w)\{fill:(#[0-9A-Fa-f]{6})", css)}


def favicon_styles() -> tuple[dict[str, str], dict[str, str]]:
    style = re.search(r"<style>(.*?)</style>", FAVICON.read_text(encoding="utf-8"), re.S).group(1)
    light, dark = style.split(DARK_SCHEME)
    return fills(light), fills(dark)


class FaviconFileTest(unittest.TestCase):
    def test_weighs_under_three_kilobytes(self) -> None:
        self.assertLess(FAVICON.stat().st_size, 3 * 1024)

    def test_loads_nothing_from_elsewhere(self) -> None:
        # Browsers render a favicon as an image, so any external reference would stay blank or leak a request.
        svg = FAVICON.read_text(encoding="utf-8")

        self.assertIsNone(re.search(r"href|url\(|@import|<image|<script|<foreignObject", svg))

    def test_paints_an_ink_tile_with_a_paper_mark_in_light_mode(self) -> None:
        light, _ = favicon_styles()
        palette = light_palette()

        self.assertEqual(light, {"t": palette["contrast"], "m": palette["base"]})

    def test_inverts_the_tile_in_dark_mode(self) -> None:
        _, dark = favicon_styles()
        palette = dark_palette()

        self.assertEqual(dark, {"t": palette["contrast"], "m": palette["base"]})


class ThemeColorTest(unittest.TestCase):
    def test_tints_the_browser_chrome_with_each_scheme_background(self) -> None:
        php = (THEME / "functions.php").read_text(encoding="utf-8")

        metas = re.findall(r'name="theme-color" content="(#[0-9A-Fa-f]{6})" media="\(prefers-color-scheme: (\w+)\)"', php)

        self.assertEqual(
            {scheme: color.upper() for color, scheme in metas},
            {"light": light_palette()["base"], "dark": dark_palette()["base"]},
        )


if __name__ == "__main__":
    unittest.main()
