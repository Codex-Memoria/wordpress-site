import unittest
from pathlib import Path

from block_markup import Block, blocks_of, class_names, descendants, parse_blocks

THEME = Path(__file__).parents[1] / "theme" / "codex-memoria"
TEMPLATES = THEME / "templates"
PAGES = Path(__file__).parents[1] / "content" / "pages"
READING_TEMPLATES = ("page", "page-no-title", "single", "home", "archive", "search", "404")
# Every folio sets its text from the gutter; the news indexes run their rows across the whole folio.
SHEET_TEMPLATES = ("page", "page-no-title", "single", "search", "404")
INDEX_TEMPLATES = ("home", "archive")
# Core defaults: query-title renders an h1, heading and post-title an h2.
DEFAULT_LEVELS = {"core/heading": 2, "core/post-title": 2, "core/query-title": 1}


def main_of(template: str) -> Block:
    blocks = parse_blocks((TEMPLATES / f"{template}.html").read_text(encoding="utf-8"))
    return next(block for block in blocks if block.attrs.get("tagName") == "main")


def folio_of(template: str) -> Block:
    return main_of(template).children[0]


def blocks_in(template: str) -> list[Block]:
    return [main_of(template), *descendants(main_of(template))]


def named(template: str, name: str) -> Block:
    return next(block for block in blocks_in(template) if block.name == name)


def page_titles(template: str) -> list[Block]:
    return [block for block in blocks_in(template) if block.attrs.get("level", DEFAULT_LEVELS.get(block.name)) == 1]


class PageTitleTest(unittest.TestCase):
    def test_titles_every_reading_template_with_one_h1(self) -> None:
        for template in READING_TEMPLATES:
            with self.subTest(template):
                self.assertEqual(len(page_titles(template)), 1)


class FolioTest(unittest.TestCase):
    def test_wraps_the_main_content_of_every_reading_template_in_one_folio(self) -> None:
        for template in READING_TEMPLATES:
            with self.subTest(template):
                main = main_of(template)

                self.assertEqual(len(main.children), 1)
                folio = main.children[0]
                self.assertEqual(folio.name, "core/group")
                self.assertIn("cm-folio", folio.attrs["className"].split())
                self.assertEqual(folio.attrs["align"], "wide")

    def test_sets_every_reading_sheet_from_the_gutter(self) -> None:
        for template in SHEET_TEMPLATES:
            with self.subTest(template):
                self.assertEqual(folio_of(template).attrs["layout"], {"type": "constrained", "justifyContent": "left"})

    def test_runs_the_news_indexes_from_the_gutter(self) -> None:
        for template in INDEX_TEMPLATES:
            with self.subTest(template):
                self.assertEqual(folio_of(template).attrs["layout"], {"type": "constrained", "contentSize": "", "justifyContent": "left"})

    def test_saves_the_wrapper_the_block_attributes_describe(self) -> None:
        # The editor flags a block as invalid when its saved wrapper disagrees with its attributes.
        for template in READING_TEMPLATES:
            with self.subTest(template):
                folio = folio_of(template)

                self.assertEqual(folio.tag, folio.attrs.get("tagName", "div"))
                self.assertEqual(folio.classes, {"wp-block-group", "alignwide", "cm-folio"})

    def test_opens_pages_and_posts_with_breadcrumbs(self) -> None:
        for template in ("page", "page-no-title", "single"):
            with self.subTest(template):
                self.assertEqual(folio_of(template).children[0].name, "core/breadcrumbs")

    def test_lets_post_content_reach_the_wide_size(self) -> None:
        # The folio caps non-wide children at contentSize, which would shrink the card grids to the measure.
        for template in ("page", "page-no-title", "single"):
            with self.subTest(template):
                content = named(template, "core/post-content")

                self.assertEqual(content.attrs["align"], "wide")
                self.assertEqual(content.attrs["layout"], {"type": "constrained", "justifyContent": "left"})

    def test_sets_the_title_on_the_measure(self) -> None:
        for template in ("page", "single"):
            with self.subTest(template):
                self.assertNotIn("align", named(template, "core/post-title").attrs)

    def test_keeps_the_title_of_a_page_without_displayed_title_for_screen_readers(self) -> None:
        title = named("page-no-title", "core/post-title")

        self.assertEqual((title.attrs["level"], title.attrs["className"]), (1, "screen-reader-text"))

    def test_closes_a_post_with_a_separator_on_the_measure(self) -> None:
        # The parent's wide style would stretch it across the margin rule of the folio.
        separator = named("single", "core/separator")

        self.assertNotIn("align", separator.attrs)
        self.assertNotIn("is-style-wide", separator.classes)

    def test_lets_the_news_list_reach_the_wide_size(self) -> None:
        for template in ("home", "archive"):
            with self.subTest(template):
                query = next(block for block in folio_of(template).children if block.name == "core/query")

                self.assertEqual(query.attrs["align"], "wide")
                self.assertIn("alignwide", query.classes)

    def test_reads_a_post_from_breadcrumbs_to_its_neighbours(self) -> None:
        names = [block.name for block in folio_of("single").children]

        self.assertEqual(
            names,
            [
                "core/breadcrumbs",
                "core/post-title",
                "core/group",
                "core/post-featured-image",
                "core/post-content",
                "core/separator",
                "core/post-navigation-link",
                "core/post-navigation-link",
            ],
        )

    def test_names_the_direction_inside_each_neighbour_link(self) -> None:
        # Without linkLabel, core 7.1 writes the label outside the link, then the arrow format drops it.
        links = [block.attrs for block in folio_of("single").children if block.name == "core/post-navigation-link"]

        self.assertEqual(
            [(link.get("type", "next"), link["label"], link.get("showTitle"), link.get("linkLabel")) for link in links],
            [("previous", "Actualité précédente", True, True), ("next", "Actualité suivante", True, True)],
        )

    def test_keeps_the_rubric_amber_off_the_post_meta(self) -> None:
        # Amber is reserved for the § marks.
        meta = next(block for block in folio_of("single").children if block.attrs.get("className") == "cm-folio__meta")

        self.assertEqual([block.name for block in meta.children], ["core/post-date", "core/post-terms"])
        self.assertNotIn("rubric", [block.attrs.get("textColor") for block in (meta, *descendants(meta))])


def heading_levels(blocks: list[Block]) -> list[int]:
    """Heading levels in document order, with each referenced theme pattern expanded where it is used."""
    levels: list[int] = []
    for block in blocks:
        if block.name == "core/pattern":
            pattern = THEME / "patterns" / f"{block.attrs['slug'].removeprefix('codex-memoria/')}.php"
            levels += heading_levels(parse_blocks(pattern.read_text(encoding="utf-8")))
            continue
        if block.name in DEFAULT_LEVELS:
            levels.append(block.attrs.get("level", DEFAULT_LEVELS[block.name]))
        levels += heading_levels(block.children)
    return levels


def level_jumps(levels: list[int]) -> list[tuple[int, int]]:
    return [(before, after) for before, after in zip(levels, levels[1:]) if after > before + 1]


class HeadingOutlineTest(unittest.TestCase):
    # The listing patterns title their items at h3 for the home sections; a listing page must open an h2 above them.
    def test_never_skips_a_level_in_the_listing_templates(self) -> None:
        for template in ("home", "archive", "search"):
            with self.subTest(template):
                self.assertEqual(level_jumps(heading_levels([main_of(template)])), [])

    def test_never_skips_a_level_below_the_page_title(self) -> None:
        # page.html titles every page with an h1 above its content.
        for page in sorted(PAGES.glob("*.html")):
            with self.subTest(page.stem):
                self.assertEqual(level_jumps([1, *heading_levels(blocks_of(page))]), [])


class NewsTemplateTest(unittest.TestCase):
    def test_sets_the_feed_link_beside_the_journal_title(self) -> None:
        header = folio_of("home").children[0]
        title, feed = header.children

        self.assertEqual((header.attrs["layout"]["type"], header.attrs["layout"]["justifyContent"]), ("flex", "space-between"))
        self.assertEqual([block.name for block in title.children], ["core/paragraph", "core/heading"])
        self.assertIn("is-style-arrow", class_names(feed))
        self.assertIn('href="/feed/"', feed.html)

    def test_titles_archives_with_the_bare_term_name(self) -> None:
        title = named("archive", "core/query-title")

        self.assertEqual(title.attrs, {"type": "archive", "showPrefix": False, "level": 1})

    def test_describes_the_term_in_the_soft_ink(self) -> None:
        self.assertEqual(named("archive", "core/term-description").attrs.get("textColor"), "soft")


class NotFoundTemplateTest(unittest.TestCase):
    def test_leads_from_the_error_to_a_search_and_the_site_destinations(self) -> None:
        illustration, rubric, title, lead, search, destinations = folio_of("404").children

        self.assertEqual(illustration.attrs, {"slug": "codex-memoria/illustration-not-found-missing-leaf"})
        self.assertEqual(rubric.text, "§ 404 · Ligne introuvable")
        self.assertEqual(title.name, "core/heading")
        self.assertIn("prenez l'une de ces pistes", lead.text)
        self.assertEqual(search.attrs, {"label": "Rechercher sur le site", "buttonText": "Rechercher"})
        self.assertEqual(destinations.attrs, {"slug": "codex-memoria/destinations"})

    def test_drops_the_home_button_the_destinations_replace(self) -> None:
        self.assertNotIn("core/buttons", [block.name for block in blocks_in("404")])


class SearchTemplateTest(unittest.TestCase):
    def test_titles_the_page_with_the_searched_terms_above_the_search_field(self) -> None:
        names = [block.name for block in folio_of("search").children]

        self.assertEqual(names, ["core/paragraph", "core/query-title", "core/search", "core/query"])
        self.assertEqual(named("search", "core/query-title").attrs["type"], "search")

    def test_lists_results_from_the_main_query_as_rows(self) -> None:
        query = named("search", "core/query")

        self.assertTrue(query.attrs["query"]["inherit"])
        self.assertIn("cm-rows", class_names(named("search", "core/post-template")))

    def test_shows_an_excerpt_never_the_full_content(self) -> None:
        names = [block.name for block in blocks_in("search")]

        self.assertIn("core/post-excerpt", names)
        self.assertNotIn("core/post-content", names)

    def test_offers_the_destinations_when_nothing_matches(self) -> None:
        empty = named("search", "core/query-no-results")

        self.assertEqual([block.name for block in empty.children], ["core/paragraph", "core/pattern"])
        self.assertEqual(empty.children[1].attrs, {"slug": "codex-memoria/destinations"})

    def test_labels_the_pagination_by_rank_not_by_date(self) -> None:
        # WordPress orders search results by relevance before date, so « Plus récents » would misdescribe the pages.
        self.assertEqual(named("search", "core/query-pagination-previous").attrs["label"], "Résultats précédents")
        self.assertEqual(named("search", "core/query-pagination-next").attrs["label"], "Résultats suivants")


if __name__ == "__main__":
    unittest.main()
