import unittest
from pathlib import Path

from block_markup import Block, blocks_of, class_names, every_block

ROOT = Path(__file__).parents[1]
THEME = ROOT / "theme" / "codex-memoria"
PAGES = ROOT / "content" / "pages"
MARKUP = [*sorted(PAGES.glob("*.html")), *sorted((THEME / "patterns").glob("*.php"))]


def list_after(path: Path, heading: str) -> Block:
    blocks = blocks_of(path)
    position = next(index for index, block in enumerate(blocks) if block.name == "core/heading" and block.text == heading)
    return next(block for block in blocks[position + 1 :] if block.name == "core/list")


class OrderedRowsTest(unittest.TestCase):
    def test_numbers_the_principles_of_the_association(self) -> None:
        principles = list_after(PAGES / "association.html", "Nos principes")

        self.assertTrue(principles.attrs.get("ordered"))
        self.assertIn("is-style-rows", class_names(principles))

    def test_numbers_the_first_steps_of_a_contribution(self) -> None:
        steps = list_after(PAGES / "contribuer.html", "Par où commencer")

        self.assertTrue(steps.attrs.get("ordered"))
        self.assertIn("is-style-rows", class_names(steps))


class ListMarkupTest(unittest.TestCase):
    def test_saves_the_wrapper_the_block_attributes_describe(self) -> None:
        # The editor flags a list as invalid when its saved tag or class list disagrees with its attributes.
        for path in MARKUP:
            with self.subTest(path.name):
                for block in (block for block in every_block(path) if block.name == "core/list"):
                    self.assertEqual(block.tag, "ol" if block.attrs.get("ordered") else "ul", block.text)
                    self.assertLessEqual({"wp-block-list", *class_names(block)}, block.classes, block.text)


class LinkRowsTest(unittest.TestCase):
    def test_opens_every_link_row_with_its_link(self) -> None:
        # The row overlay hangs on li > a:first-child; leading text would leave the row without a target.
        for path in MARKUP:
            with self.subTest(path.name):
                for block in every_block(path):
                    if block.name == "core/list" and "is-style-links" in class_names(block):
                        for item in block.children:
                            self.assertRegex(item.html, r"^\s*<li[^>]*>\s*<a\s", item.text)


class SocialTextTest(unittest.TestCase):
    def test_shows_labels_wherever_social_links_are_set_as_text(self) -> None:
        # The text style hides icons only beside visible labels; without them a link would read as an icon alone.
        for path in [*MARKUP, *sorted(THEME.glob("parts/*.html")), *sorted(THEME.glob("templates/*.html"))]:
            with self.subTest(path.name):
                for block in every_block(path):
                    if block.name == "core/social-links" and "is-style-text" in class_names(block):
                        self.assertTrue(block.attrs.get("showLabels"), block.text)
                        self.assertIn("has-visible-labels", block.classes)


if __name__ == "__main__":
    unittest.main()
