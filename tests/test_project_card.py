import unittest
from pathlib import Path

from block_markup import Block, descendants, parse_blocks

PATTERN = Path(__file__).parents[1] / "theme" / "codex-memoria" / "patterns" / "project-card.php"


def card() -> Block:
    (root,) = parse_blocks(PATTERN.read_text(encoding="utf-8"))
    return root


class ProjectCardTest(unittest.TestCase):
    def test_heads_the_card_with_the_icon_slot_beside_the_title(self) -> None:
        # The project page's featured image is its app icon; core renders nothing while none is set.
        header = card().children[0]

        self.assertEqual([block.name for block in header.children], ["core/post-featured-image", "core/group"])
        self.assertEqual([block.name for block in header.children[1].children], ["core/post-title", "core/paragraph"])

    def test_names_the_licence_every_project_is_published_under(self) -> None:
        licence = next(block for block in descendants(card()) if block.name == "core/paragraph")

        self.assertEqual((licence.attrs.get("className"), licence.text), ("is-style-label", "Licence GNU AGPL-3.0"))

    def test_closes_the_card_with_the_excerpt(self) -> None:
        self.assertEqual(card().children[-1].name, "core/post-excerpt")


if __name__ == "__main__":
    unittest.main()
