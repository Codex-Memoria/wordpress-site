import unittest
from pathlib import Path

from block_markup import Block, descendants, parse_blocks

HEADER = Path(__file__).parents[1] / "theme" / "codex-memoria" / "parts" / "header.html"


def header_blocks() -> list[Block]:
    root = parse_blocks(HEADER.read_text(encoding="utf-8"))[0]
    return [root, *descendants(root)]


def block_named(name: str) -> Block:
    return next(block for block in header_blocks() if block.name == name)


def bar() -> Block:
    return next(block for block in header_blocks() if "cm-header__bar" in block.attrs.get("className", "").split())


class HeaderRowTest(unittest.TestCase):
    def test_keeps_the_bar_and_its_actions_on_one_row(self) -> None:
        # The sticky bar's height is a token (--cm-header-bar), so a wrapped row would overflow it.
        actions = next(block for block in bar().children if block.name == "core/group")

        for block in (bar(), actions, block_named("core/navigation")):
            with self.subTest(block.name, classes=sorted(block.classes)):
                self.assertEqual(block.attrs["layout"]["flexWrap"], "nowrap")

    def test_saves_the_wrapper_the_block_attributes_describe(self) -> None:
        # The editor flags a block as invalid when its saved wrapper disagrees with its attributes.
        self.assertEqual(bar().classes, {"wp-block-group", "alignwide", "cm-header__bar"})
        self.assertEqual(block_named("core/buttons").classes, {"wp-block-buttons", "cm-header__cta"})


class MenuLandmarkTest(unittest.TestCase):
    def test_names_the_main_menu_landmark(self) -> None:
        # Without a ref, core finds no menu title to name it by, and the breadcrumbs beside it are named.
        self.assertEqual(block_named("core/navigation").attrs.get("ariaLabel"), "Menu principal")


class MenuButtonTest(unittest.TestCase):
    def test_labels_the_overlay_button_with_text(self) -> None:
        navigation = block_named("core/navigation")

        self.assertEqual(navigation.attrs["overlayMenu"], "mobile")
        self.assertIs(navigation.attrs["hasIcon"], False)

    def test_paints_the_overlay_from_the_palette(self) -> None:
        # Without these, core paints the overlay white with black text, whatever the colour mode.
        navigation = block_named("core/navigation")

        self.assertEqual((navigation.attrs["overlayBackgroundColor"], navigation.attrs["overlayTextColor"]), ("base", "contrast"))


if __name__ == "__main__":
    unittest.main()
