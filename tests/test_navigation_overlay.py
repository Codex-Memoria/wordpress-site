import json
import unittest
from pathlib import Path

from block_markup import Block, descendants, parse_blocks

THEME = Path(__file__).parents[1] / "theme" / "codex-memoria"
OVERLAY = THEME / "parts" / "navigation-overlay.html"
HEADER = THEME / "parts" / "header.html"


def blocks_in(path: Path) -> list[Block]:
    return [block for top in parse_blocks(path.read_text(encoding="utf-8")) for block in (top, *descendants(top))]


def overlay_root() -> Block:
    return parse_blocks(OVERLAY.read_text(encoding="utf-8"))[0]


def overlay_block(class_name: str) -> Block:
    return next(block for block in blocks_in(OVERLAY) if class_name in block.attrs.get("className", "").split())


def overlay_named(name: str) -> Block:
    return next(block for block in blocks_in(OVERLAY) if block.name == name)


def focus_order(block: Block) -> list[str]:
    """Names the controls of the overlay in document order, which is the Tab order inside the dialog."""
    if block.name == "core/pattern":
        return [block.attrs["slug"]]
    if block.name == "core/button":
        return [block.text]
    if block.name in ("core/navigation-overlay-close", "core/navigation"):
        return [block.name]
    return [name for child in block.children for name in focus_order(child)]


class OverlayRegistrationTest(unittest.TestCase):
    def test_declares_the_part_in_the_navigation_overlay_area(self) -> None:
        # The area makes the part selectable as an overlay in the editor; core resolves it by slug at render.
        parts = json.loads((THEME / "theme.json").read_text(encoding="utf-8"))["templateParts"]

        self.assertIn({"area": "navigation-overlay", "name": "navigation-overlay", "title": "Menu mobile"}, parts)

    def test_opens_from_the_header_menu_button(self) -> None:
        navigation = next(block for block in blocks_in(HEADER) if block.name == "core/navigation")

        self.assertEqual(navigation.attrs["overlay"], "navigation-overlay")


class OverlayContentTest(unittest.TestCase):
    def test_walks_the_keyboard_from_the_bar_to_the_actions(self) -> None:
        self.assertEqual(
            focus_order(overlay_root()),
            [
                "codex-memoria/logo",
                "core/navigation-overlay-close",
                "codex-memoria/contrast-toggle",
                "core/navigation",
                "Adhérer",
                "Faire un don",
            ],
        )

    def test_names_the_close_button_with_visible_text(self) -> None:
        close = overlay_named("core/navigation-overlay-close")

        self.assertEqual((close.attrs["displayMode"], close.attrs["text"]), ("text", "Fermer"))

    def test_lists_the_header_menu_without_a_nested_overlay(self) -> None:
        # Without a ref the nested block renders the same fallback menu as the header.
        navigation = overlay_named("core/navigation")

        self.assertNotIn("ref", navigation.attrs)
        self.assertEqual(navigation.attrs["overlayMenu"], "never")

    def test_keeps_the_dialog_free_of_a_nested_landmark(self) -> None:
        # The overlay renders inside the header's named navigation, which already holds the « Menu » dialog.
        body = overlay_block("cm-overlay__body")

        self.assertEqual((body.attrs.get("tagName", "div"), body.attrs.get("ariaLabel"), body.tag), ("div", None, "div"))

    def test_leaves_the_nested_navigation_unnamed(self) -> None:
        # ARIA 1.2 prohibits aria-label on the generic div core renders it as.
        self.assertNotIn("ariaLabel", overlay_named("core/navigation").attrs)

    def test_links_the_actions_to_the_membership_page(self) -> None:
        links = [(button.text, button.html.split('href="')[1].split('"')[0]) for button in blocks_in(OVERLAY) if button.name == "core/button"]

        self.assertEqual(links, [("Adhérer", "/adherer/"), ("Faire un don", "/adherer/#don")])

    def test_paints_the_page_from_the_palette(self) -> None:
        # Core leaves a custom overlay unpainted, so the part carries the mode's background and text colours.
        root = overlay_root()

        self.assertEqual((root.attrs["backgroundColor"], root.attrs["textColor"]), ("base", "contrast"))

    def test_saves_the_wrapper_the_block_attributes_describe(self) -> None:
        # The editor flags a block as invalid when its saved wrapper disagrees with its attributes.
        self.assertEqual(
            overlay_root().classes,
            {"wp-block-group", "cm-overlay", "has-contrast-color", "has-base-background-color", "has-text-color", "has-background"},
        )
        for class_name in ("cm-overlay__bar", "cm-overlay__body"):
            with self.subTest(class_name):
                self.assertEqual(overlay_block(class_name).classes, {"wp-block-group", class_name})
        self.assertEqual(overlay_block("cm-overlay__actions").classes, {"wp-block-buttons", "cm-overlay__actions"})


if __name__ == "__main__":
    unittest.main()
