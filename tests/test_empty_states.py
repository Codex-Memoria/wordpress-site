import re
import unittest
from pathlib import Path

from block_markup import Block, class_names, descendants, every_block, parse_blocks, pattern_header

ROOT = Path(__file__).parents[1]
THEME = ROOT / "theme" / "codex-memoria"
PATTERNS = THEME / "patterns"
HREF = re.compile(r'href="([^"]+)"')
# Each query's empty state, in document order: what the visitor can do while the list is empty, then any drawing.
EMPTY_STATES = {
    "content/pages/accueil.html": [["codex-memoria/empty-projects"], ["codex-memoria/empty-news"]],
    "content/pages/projets.html": [["codex-memoria/empty-projects"]],
    "theme/codex-memoria/templates/home.html": [["codex-memoria/empty-news", "codex-memoria/illustration-journal-empty"]],
    "theme/codex-memoria/templates/archive.html": [["codex-memoria/empty-news"]],
}


def pattern_root(slug: str) -> Block:
    (root,) = parse_blocks((PATTERNS / f"{slug}.php").read_text(encoding="utf-8"))
    return root


def link_rows(root: Block) -> list[Block]:
    return [block for block in (root, *descendants(root)) if block.name == "core/list" and "is-style-links" in class_names(block)]


def hrefs(block: Block) -> list[str]:
    return [HREF.findall(item.html)[0] for item in block.children]


class EmptyStateWiringTest(unittest.TestCase):
    def test_hands_every_empty_query_to_its_shared_pattern(self) -> None:
        for path, expected in EMPTY_STATES.items():
            with self.subTest(path):
                empty = [block for block in every_block(ROOT / path) if block.name == "core/query-no-results"]

                self.assertEqual([[child.name for child in block.children] for block in empty], [["core/pattern"] * len(slugs) for slugs in expected])
                self.assertEqual([[child.attrs["slug"] for child in block.children] for block in empty], expected)

    def test_covers_every_query_of_the_site(self) -> None:
        markup = [*sorted((ROOT / "content" / "pages").glob("*.html")), *sorted((THEME / "templates").glob("*.html"))]

        with_empty_state = {
            str(path.relative_to(ROOT))
            for path in markup
            if path.name != "search.html" and any(block.name == "core/query-no-results" for block in every_block(path))
        }

        self.assertEqual(with_empty_state, set(EMPTY_STATES))


class EmptyStatePatternTest(unittest.TestCase):
    def test_keeps_the_empty_states_out_of_the_inserter(self) -> None:
        for slug in ("empty-projects", "empty-news"):
            with self.subTest(slug):
                header = pattern_header(PATTERNS / f"{slug}.php")

                self.assertEqual(header["Slug"], f"codex-memoria/{slug}")
                self.assertEqual(header["Inserter"], "no")

    def test_sets_each_empty_state_as_a_card(self) -> None:
        for slug in ("empty-projects", "empty-news"):
            with self.subTest(slug):
                root = pattern_root(slug)

                self.assertEqual(root.name, "core/group")
                self.assertIn("is-style-card", class_names(root))
                self.assertIn("is-style-card", root.classes)

    def test_leads_from_the_empty_project_list_to_contributing(self) -> None:
        (rows,) = link_rows(pattern_root("empty-projects"))

        self.assertEqual(hrefs(rows), ["/contribuer/", "/contact/#idee", "/feed/"])

    def test_leads_from_the_empty_news_list_to_the_feed_and_principles(self) -> None:
        (rows,) = link_rows(pattern_root("empty-news"))

        self.assertEqual(hrefs(rows), ["/feed/", "/association/#principes"])

    def test_names_no_section_the_post_content_would_number(self) -> None:
        # Every flow h2 of a post gets a § mark (style.css), so a heading here would shift the page's numbering.
        for slug in ("empty-projects", "empty-news"):
            with self.subTest(slug):
                root = pattern_root(slug)

                self.assertNotIn("core/heading", [block.name for block in (root, *descendants(root))])


class DestinationsPatternTest(unittest.TestCase):
    def test_offers_the_destinations_in_the_inserter(self) -> None:
        header = pattern_header(PATTERNS / "destinations.php")

        self.assertEqual((header["Slug"], header["Categories"], header["Inserter"]), ("codex-memoria/destinations", "codex-memoria", "yes"))

    def test_lists_the_main_sections_as_link_rows(self) -> None:
        root = pattern_root("destinations")

        self.assertEqual(link_rows(root), [root])
        self.assertEqual(hrefs(root), ["/projets/", "/actualites/", "/contribuer/", "/contact/"])


if __name__ == "__main__":
    unittest.main()
