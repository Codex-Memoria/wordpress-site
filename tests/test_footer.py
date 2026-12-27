import re
import unittest
from pathlib import Path

from block_markup import Block, class_names, descendants, parse_blocks

FOOTER = Path(__file__).parents[1] / "theme" / "codex-memoria" / "parts" / "footer.html"
HREF = re.compile(r'href="([^"]*)"')
YEAR = re.compile(r"©|\b20\d\d\b")


def footer_root() -> Block:
    return parse_blocks(FOOTER.read_text(encoding="utf-8"))[0]


def footer_blocks() -> list[Block]:
    return [footer_root(), *descendants(footer_root())]


def with_class(class_name: str) -> Block:
    return next(block for block in footer_blocks() if class_name in class_names(block))


def columns() -> list[Block]:
    return with_class("cm-footer__grid").children


def label_of(column: Block) -> str:
    return next(block.text for block in column.children if "is-style-label" in class_names(block))


def link_hrefs(column: Block) -> list[str]:
    return [href for block in column.children if "cm-footer-links" in class_names(block) for href in HREF.findall(block.html)]


class FooterColumnsTest(unittest.TestCase):
    def test_lays_four_columns_that_stack_below_200px_each(self) -> None:
        layout = with_class("cm-footer__grid").attrs["layout"]

        self.assertEqual((layout["type"], layout["columnCount"], layout["minimumColumnWidth"]), ("grid", 4, "200px"))
        self.assertEqual(len(columns()), 4)

    def test_names_the_link_columns_in_the_canvas_order(self) -> None:
        self.assertEqual([label_of(column) for column in columns()[1:]], ["Association", "Suivre", "Légal"])

    def test_links_each_column_to_its_destinations(self) -> None:
        association, follow, legal = columns()[1:]

        self.assertEqual(
            link_hrefs(association),
            [
                "/association/",
                "/association/#principes",
                "/association/#financement",
                "/association/#documents",
                "/contribuer/",
                "/adherer/",
                "/contact/",
            ],
        )
        self.assertEqual(link_hrefs(follow), ["/feed/"])
        self.assertEqual(link_hrefs(legal), ["/mentions-legales/", "/confidentialite/", "/association/#documents"])

    def test_lists_the_social_services_as_text_links(self) -> None:
        social = next(block for block in columns()[2].children if block.name == "core/social-links")

        self.assertIn("is-style-text", class_names(social))
        self.assertEqual(
            [(link.attrs["service"], link.attrs.get("url")) for link in social.children],
            [("github", "https://github.com/Codex-Memoria"), ("mastodon", ""), ("youtube", ""), ("instagram", ""), ("linkedin", "")],
        )

    def test_saves_the_wrapper_the_block_attributes_describe(self) -> None:
        # The editor flags a block as invalid when its saved wrapper disagrees with its attributes.
        self.assertLessEqual({"wp-block-group", "alignfull", "cm-footer"}, footer_root().classes)
        self.assertEqual(with_class("cm-footer__grid").classes, {"wp-block-group", "alignwide", "cm-footer__grid"})
        for block in footer_blocks():
            if block.name == "core/list":
                with self.subTest(block.text):
                    self.assertEqual(block.classes, {"wp-block-list", *class_names(block)})


class FooterBrandTest(unittest.TestCase):
    def test_opens_on_the_horizontal_logo_without_repeating_the_name(self) -> None:
        brand = columns()[0]

        self.assertEqual(brand.children[0].attrs.get("slug"), "codex-memoria/logo")
        self.assertNotIn("Codex Memoria", [block.text for block in brand.children])
        self.assertNotIn("codex-memoria/logo-mark", [block.attrs.get("slug") for block in footer_blocks()])

    def test_prints_the_tagline_as_text_from_the_site_settings(self) -> None:
        self.assertIn("core/site-tagline", [block.name for block in columns()[0].children])

    def test_keeps_the_registered_identity_of_the_association(self) -> None:
        identity = columns()[0].children[-1].text

        self.assertIn("Guignen", identity)
        self.assertIn("W352006669", identity)


class FooterLegalRowTest(unittest.TestCase):
    def test_links_the_source_code_of_the_site(self) -> None:
        self.assertRegex(with_class("cm-footer__legal").html, r'<a href="[^"]+">Code source de ce site</a>')

    def test_gives_the_theme_the_licence_its_stylesheet_declares(self) -> None:
        # Everything the association publishes is under the GNU AGPL-3.0, the site's own theme included.
        self.assertIn("thème sous licence GNU AGPL-3.0", with_class("cm-footer__legal").text)

    def test_names_the_host_as_plain_text(self) -> None:
        # No link: a short inline link in this x-small row would fall under the 44px target; the legal notice links it.
        host = next(block for block in with_class("cm-footer__legal").children if "Kaz" in block.text)

        self.assertEqual(host.text, "Hébergé par Kaz, membre du collectif CHATONS")
        self.assertNotIn("<a ", host.html)

    def test_prints_no_year_that_would_go_stale(self) -> None:
        self.assertIsNone(YEAR.search(with_class("cm-footer__legal").text))


if __name__ == "__main__":
    unittest.main()
