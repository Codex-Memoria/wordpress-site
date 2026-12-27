import json
import re
import unittest
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlsplit

from block_markup import Block, blocks_of, class_names, every_block, pattern_header
from site_deploy.content import CyclicPagesError, UnknownPageError, navigation_markup, parents_first, placeholder_links, render_tokens, site_root

ROOT = Path(__file__).parents[1]
THEME = ROOT / "theme" / "codex-memoria"
PAGES = ROOT / "content" / "pages"
FRAGMENT_HREF = re.compile(r'href="#([^"]+)"')
ID_ATTRIBUTE = re.compile(r'\sid="([^"]+)"')
PAGE_FRAGMENT_HREF = re.compile(r'href="/([a-z0-9-]+)/#([^"]+)"')
HREF = re.compile(r'href="([^"]+)"')
# None of the shipped woff2 files covers U+2192 or U+2190, so a typed arrow falls back to a system font.
ARROW_GLYPHS = ("\u2192", "\u2190")
# Beside a donation, a bare « reçu » reads as a tax receipt too.
TAX_RECEIPT = re.compile(r"\breçus?\b|défiscalis|réduction d'impôt", re.IGNORECASE)
# The licence version the user chose; whether later versions apply (-only, -or-later) is not decided.
LICENCE_SUFFIX = re.compile(r"AGPL-3\.0-(?:only|or-later)")
# The association was declared on 6 October 2026: nothing is published yet, so publication is a commitment.
PUBLISHED_ACCOUNTS = re.compile(r"(?:comptes|dons)\b[^.]*\b(?:sont|est) (?:publics?|publiés?)|publiés en toute transparence", re.IGNORECASE)
# Scorify's repository stays private until its first version: the copy promises public code, it does not claim it.
PUBLIC_CODE = re.compile(r"code(?: source)? (?:est )?public\b", re.IGNORECASE)


def site_markup() -> list[Path]:
    """Returns the content pages and posts and the theme markup a visitor reads."""
    return [
        *sorted(PAGES.glob("*.html")),
        *sorted((ROOT / "content" / "posts").glob("*.html")),
        *sorted(THEME.glob("parts/*.html")),
        *sorted(THEME.glob("templates/*.html")),
        *sorted(THEME.glob("patterns/*.php")),
    ]


class SiteRootTest(unittest.TestCase):
    def test_strips_the_rest_path(self) -> None:
        self.assertEqual(
            site_root("https://example.org/wp-json/mcp/mcp-adapter-default-server"),
            "https://example.org",
        )

    def test_rejects_a_url_outside_the_rest_api(self) -> None:
        with self.assertRaises(ValueError):
            site_root("https://example.org/wp-admin/")

    def test_rejects_plain_http_on_a_remote_host(self) -> None:
        with self.assertRaises(ValueError):
            site_root("http://example.org/wp-json/x")

    def test_accepts_plain_http_on_localhost(self) -> None:
        self.assertEqual(site_root("http://localhost:8089/wp-json/x"), "http://localhost:8089")


class RenderTokensTest(unittest.TestCase):
    def test_replaces_page_tokens_with_ids(self) -> None:
        markup = '{"parents":[{{page:projets}}]}'

        self.assertEqual(render_tokens(markup, {"projets": 12}), '{"parents":[12]}')

    def test_leaves_markup_without_tokens_untouched(self) -> None:
        self.assertEqual(render_tokens("<p>{{ not a token }}</p>", {}), "<p>{{ not a token }}</p>")

    def test_rejects_an_unknown_page(self) -> None:
        with self.assertRaises(UnknownPageError):
            render_tokens("{{page:missing}}", {"projets": 12})


class PlaceholderLinksTest(unittest.TestCase):
    def test_finds_bracketed_hrefs(self) -> None:
        markup = '<a href="[LIEN DE DON]">x</a><a href="mailto:[ADRESSE]?subject=Don">y</a>'

        self.assertEqual(placeholder_links(markup), ["[LIEN DE DON]", "mailto:[ADRESSE]?subject=Don"])

    def test_ignores_placeholders_in_text(self) -> None:
        self.assertEqual(placeholder_links('<p>[MONTANT] €</p><a href="/adherer/#don">d</a>'), [])

    def test_ignores_page_tokens_already_rendered(self) -> None:
        self.assertEqual(placeholder_links('<a href="/projets/">'), [])


class NavigationMarkupTest(unittest.TestCase):
    def test_lists_links_in_menu_order(self) -> None:
        markup = navigation_markup(["contact", "projets"], {"projets": (3, "Projets"), "contact": (7, "Contact")})

        lines = markup.splitlines()
        self.assertIn('"id":7', lines[0])
        self.assertIn('"url":"/projets/"', lines[1])

    def test_escapes_titles_for_the_block_comment(self) -> None:
        markup = navigation_markup(["a"], {"a": (1, 'L\'asso "<b>" -- ok')})

        self.assertNotIn("--", markup.removeprefix("<!--").removesuffix("-->"))
        self.assertNotIn("<b>", markup)
        self.assertIn("L'asso", markup)

    def test_rejects_an_unknown_page(self) -> None:
        with self.assertRaises(UnknownPageError):
            navigation_markup(["missing"], {})


class ParentsFirstTest(unittest.TestCase):
    def test_places_each_page_after_its_parent(self) -> None:
        specs = [{"slug": "scorify", "parent": "projets"}, {"slug": "accueil"}, {"slug": "projets"}]

        self.assertEqual([spec["slug"] for spec in parents_first(specs)], ["projets", "scorify", "accueil"])

    def test_places_a_grandchild_after_its_whole_branch(self) -> None:
        specs = [{"slug": "notes", "parent": "scorify"}, {"slug": "scorify", "parent": "projets"}, {"slug": "projets"}]

        self.assertEqual([spec["slug"] for spec in parents_first(specs)], ["projets", "scorify", "notes"])

    def test_keeps_the_manifest_order_of_top_level_pages(self) -> None:
        specs = [{"slug": "projets"}, {"slug": "accueil"}]

        self.assertEqual([spec["slug"] for spec in parents_first(specs)], ["projets", "accueil"])

    def test_rejects_a_parent_missing_from_the_manifest(self) -> None:
        with self.assertRaises(UnknownPageError):
            parents_first([{"slug": "scorify", "parent": "projets"}])

    def test_rejects_pages_that_are_their_own_ancestors(self) -> None:
        with self.assertRaises(CyclicPagesError):
            parents_first([{"slug": "a", "parent": "b"}, {"slug": "b", "parent": "a"}])


class ManifestTest(unittest.TestCase):
    def test_describes_every_page_for_search_engines_and_link_previews(self) -> None:
        # The theme prints the excerpt as the page description; without one every page would share the tagline.
        manifest = json.loads((ROOT / "content" / "site.json").read_text(encoding="utf-8"))

        for page in manifest["pages"]:
            with self.subTest(page["slug"]):
                self.assertGreaterEqual(len(page.get("excerpt", "")), 50)
                self.assertLessEqual(len(page.get("excerpt", "")), 160)

    def test_sets_the_french_locale(self) -> None:
        manifest = json.loads((ROOT / "content" / "site.json").read_text(encoding="utf-8"))

        self.assertEqual(manifest["language"], "fr_FR")

    def test_files_scorify_under_the_projects_page(self) -> None:
        manifest = json.loads((ROOT / "content" / "site.json").read_text(encoding="utf-8"))
        scorify = next(spec for spec in parents_first(manifest["pages"]) if spec["slug"] == "scorify")

        self.assertEqual(scorify["parent"], "projets")
        self.assertTrue(scorify["excerpt"].strip())


class InPageLinkTest(unittest.TestCase):
    def test_points_every_fragment_link_to_an_anchor_of_its_page(self) -> None:
        for path in [*sorted(PAGES.glob("*.html")), *sorted(THEME.glob("patterns/*.php"))]:
            with self.subTest(path.name):
                markup = path.read_text(encoding="utf-8")

                self.assertLessEqual(set(FRAGMENT_HREF.findall(markup)), set(ID_ATTRIBUTE.findall(markup)))


class PageFragmentLinkTest(unittest.TestCase):
    def test_points_every_page_fragment_link_to_an_anchor_of_that_page(self) -> None:
        manifest = json.loads((ROOT / "content" / "site.json").read_text(encoding="utf-8"))
        anchors = {
            page["slug"]: set(ID_ATTRIBUTE.findall((ROOT / "content" / page["file"]).read_text(encoding="utf-8")))
            for page in manifest["pages"]
        }
        broken = [
            f"{path.relative_to(ROOT)}: /{slug}/#{fragment}"
            for path in site_markup()
            for slug, fragment in PAGE_FRAGMENT_HREF.findall(path.read_text(encoding="utf-8"))
            if fragment not in anchors.get(slug, set())
        ]

        self.assertEqual(broken, [])


def contact_rows() -> list[Block]:
    lists = [block for block in blocks_of(PAGES / "contact.html") if block.name == "core/list"]
    return [item for block in lists if "is-style-links" in class_names(block) for item in block.children]


def mail_rows() -> list[tuple[Block, str]]:
    rows = [(row, HREF.search(row.html)[1]) for row in contact_rows()]
    return [(row, href) for row, href in rows if href.startswith("mailto:")]


class ContactPageTest(unittest.TestCase):
    def test_routes_each_intent_to_a_deep_linkable_row(self) -> None:
        # Other pages link to these fragments; the editor rebuilds the anchor attribute from the saved id.
        rows = contact_rows()

        self.assertEqual(
            [ID_ATTRIBUTE.search(row.html)[1] for row in rows],
            ["soutien", "bug", "contribuer", "idee", "partenariats", "donnees"],
        )
        for row in rows:
            self.assertEqual(row.attrs.get("anchor"), ID_ATTRIBUTE.search(row.html)[1])

    def test_prefills_a_percent_encoded_utf8_subject_on_every_mail_row(self) -> None:
        for row, href in mail_rows():
            with self.subTest(row.text):
                query = urlsplit(href).query
                subject = query.removeprefix("subject=")

                self.assertEqual(list(parse_qs(query)), ["subject"])
                self.assertEqual(quote(unquote(subject, errors="strict"), safe=""), subject)

    def test_tells_the_visitor_the_mail_client_opens(self) -> None:
        for row, _ in mail_rows():
            with self.subTest(row.text):
                description = re.sub(r"<[^>]*>", "", row.html.split("<br>", 1)[1]).strip()

                self.assertTrue(description.startswith("Par courriel · "), description)

    def test_leads_the_last_row_to_the_privacy_policy(self) -> None:
        self.assertIn("/confidentialite/", HREF.findall(contact_rows()[-1].html)[1:])


class MembershipPageTest(unittest.TestCase):
    def test_sets_the_button_of_each_support_card_at_its_foot(self) -> None:
        # The grid stretches both cards to the taller one; the shorter would leave its empty fill under its button.
        cards = [block for block in every_block(PAGES / "adherer.html") if block.attrs.get("anchor") in ("adhesion", "don")]

        self.assertEqual(len(cards), 2)
        for card in cards:
            with self.subTest(card.attrs["anchor"]):
                buttons = card.children[-1]
                self.assertEqual((buttons.name, buttons.attrs.get("style", {}).get("spacing", {}).get("margin")), ("core/buttons", {"top": "auto"}))


class AssociationPageTest(unittest.TestCase):
    def test_closes_on_the_membership_and_contact_buttons(self) -> None:
        # No support band follows the page content, so these buttons are the page's only way forward.
        closing = blocks_of(PAGES / "association.html")[-1]

        self.assertEqual(closing.name, "core/buttons")
        self.assertEqual(re.findall(r'href="([^"]+)"', closing.html), ["/adherer/", "/contact/"])


class PatternReferenceTest(unittest.TestCase):
    def test_points_every_pattern_block_to_a_theme_pattern(self) -> None:
        # Core renders a pattern block whose slug is not registered as nothing, without any notice.
        declared = {pattern_header(path)["Slug"] for path in THEME.glob("patterns/*.php")}
        dangling = {
            f"{path.relative_to(ROOT)}: {block.attrs.get('slug')}"
            for path in site_markup()
            for block in every_block(path)
            if block.name == "core/pattern" and block.attrs.get("slug") not in declared
        }

        self.assertEqual(dangling, set())


class ArrowGlyphTest(unittest.TestCase):
    def test_content_and_theme_markup_have_no_arrow_glyph(self) -> None:
        typed = [
            f"{path.relative_to(ROOT)}:{number}: {line.strip()}"
            for path in site_markup()
            for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1)
            if any(glyph in line for glyph in ARROW_GLYPHS)
        ]

        self.assertEqual(typed, [], "typed arrows render from a system font; use the arrow block style")


class ForgeTest(unittest.TestCase):
    def test_never_sends_contributors_to_codeberg(self) -> None:
        # The association's code lives on GitHub; a Codeberg mention would send contributors to the wrong forge.
        mentions = [str(path.relative_to(ROOT)) for path in site_markup() if "codeberg" in path.read_text(encoding="utf-8").lower()]

        self.assertEqual(mentions, [])


class ManifestTypographyTest(unittest.TestCase):
    def test_types_the_curly_apostrophe_in_the_site_title_and_tagline(self) -> None:
        # WordPress stores them HTML-escaped (&#039;), which wptexturize no longer curls in <title> and the feed.
        settings = json.loads((ROOT / "content" / "site.json").read_text(encoding="utf-8"))["settings"]

        self.assertEqual([key for key in ("title", "description") if "'" in settings[key]], [])


class LicenceWordingTest(unittest.TestCase):
    def test_names_the_agpl_version_without_a_later_versions_clause(self) -> None:
        clauses = [str(path.relative_to(ROOT)) for path in site_markup() if LICENCE_SUFFIX.search(path.read_text(encoding="utf-8"))]

        self.assertEqual(clauses, [])


class PublicCodeTest(unittest.TestCase):
    def test_promises_public_code_rather_than_claiming_it(self) -> None:
        claims = [str(path.relative_to(ROOT)) for path in site_markup() if PUBLIC_CODE.search(path.read_text(encoding="utf-8"))]

        self.assertEqual(claims, [])


class TransparencyWordingTest(unittest.TestCase):
    def test_states_the_publication_of_the_accounts_as_a_commitment(self) -> None:
        claims = [str(path.relative_to(ROOT)) for path in site_markup() if PUBLISHED_ACCOUNTS.search(path.read_text(encoding="utf-8"))]

        self.assertEqual(claims, [])


class SupportWordingTest(unittest.TestCase):
    def test_promises_no_tax_receipt(self) -> None:
        # The association's eligibility to issue tax receipts is not established, so no page may suggest it.
        promises = [str(path.relative_to(ROOT)) for path in site_markup() if TAX_RECEIPT.search(path.read_text(encoding="utf-8"))]

        self.assertEqual(promises, [])


class MailAddressTest(unittest.TestCase):
    def test_spells_out_every_address_the_contact_links_mail(self) -> None:
        # A mailto link does nothing without a mail client set up, as with webmail: the address must be readable.
        markup = (PAGES / "contact.html").read_text(encoding="utf-8")
        text = re.sub(r"<[^>]+>", " ", markup)

        for address in set(re.findall(r'href="mailto:([^"?]+)', markup)):
            with self.subTest(address):
                self.assertIn(address, text)


class AssociationTokenTest(unittest.TestCase):
    def test_names_only_fields_the_association_plugin_declares(self) -> None:
        # The plugin leaves out a block whose token names an unknown field, so a typo would hide it without a trace.
        definition = json.loads((ROOT / "plugin" / "codex-memoria-association" / "fields.json").read_text(encoding="utf-8"))
        declared = {field["key"] for section in definition["sections"] for field in section["fields"]}

        for path in site_markup():
            with self.subTest(path.name):
                self.assertLessEqual(set(re.findall(r"\{\{association(?:-missing)?:([a-z_]+)\}\}", path.read_text(encoding="utf-8"))), declared)

    def test_fills_every_field_in_the_lab_fixture(self) -> None:
        # The browser gates audit the lab with every value set, so no block they check is left out.
        definition = json.loads((ROOT / "plugin" / "codex-memoria-association" / "fields.json").read_text(encoding="utf-8"))
        fixture = json.loads((ROOT / "tests" / "fixtures" / "association-lab.json").read_text(encoding="utf-8"))

        self.assertEqual(set(fixture), {field["key"] for section in definition["sections"] for field in section["fields"]})
        self.assertNotIn("", fixture.values())

class GovernanceTest(unittest.TestCase):
    def test_states_the_two_year_mandate_of_the_statutes(self) -> None:
        # Statutes, article 11, and the founding minutes: the board is elected for two years.
        mandates = {match for path in site_markup() for match in re.findall(r"élu pour (\w+) ans", path.read_text(encoding="utf-8"))}

        self.assertEqual(mandates, {"deux"})

if __name__ == "__main__":
    unittest.main()
