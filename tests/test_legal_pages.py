import re
import unittest
from pathlib import Path

from block_markup import MARKUP_TAG, Block, blocks_of

ROOT = Path(__file__).parents[1]
PAGES = ROOT / "content" / "pages"
FUNCTIONS = ROOT / "theme" / "codex-memoria" / "functions.php"
STORAGE_KEY = re.compile(r"const CONTRAST_STORAGE_KEY = '([^']+)';")
CODE = re.compile(r"<code>([^<]*)</code>")
LINE_BREAK = re.compile(r"<br\s*/?>")
NAMED_RECIPIENT = re.compile(r"<strong>\s*[^<\s][^<]*</strong>")


def section(page: str, heading: str) -> list[Block]:
    """Returns the blocks between the named h2 and the next one."""
    blocks = blocks_of(PAGES / page)
    start = next(index for index, block in enumerate(blocks) if block.name == "core/heading" and block.text == heading)
    rest = blocks[start + 1 :]
    end = next((index for index, block in enumerate(rest) if block.name == "core/heading"), len(rest))
    return rest[:end]


def section_text(page: str, heading: str) -> str:
    return " ".join(block.text for block in section(page, heading))


def section_lines(page: str, heading: str) -> list[str]:
    """Returns the section's text split on its paragraphs and line breaks, so a label cannot borrow the next line's value."""
    return [
        " ".join(MARKUP_TAG.sub(" ", line).split())
        for block in section(page, heading)
        for line in LINE_BREAK.split(block.html)
    ]


class PublisherTest(unittest.TestCase):
    def test_reaches_the_publisher_by_email_only(self) -> None:
        # The association has no telephone line, so the notice omits the number LCEN art. 1-1 asks of a legal person.
        lines = section_lines("mentions-legales.html", "Éditeur du site")

        self.assertTrue(any(re.match(r"Courriel : \S", line) for line in lines), lines)
        self.assertFalse(any(line.startswith("Téléphone") for line in lines), lines)


class HostTest(unittest.TestCase):
    def test_gives_the_host_name_address_and_contact(self) -> None:
        # LCEN art. 1-1 asks for the host's name, address and telephone; Kaz publishes no number, only its contact form.
        lines = section_lines("mentions-legales.html", "Hébergement")

        self.assertTrue(lines[0].startswith("Kaz, "), lines)
        self.assertTrue(any(re.match(r"Siège social : \S", line) for line in lines), lines)
        self.assertTrue(any(re.match(r"Contact : \S", line) for line in lines), lines)
        self.assertFalse(any(line.startswith("Téléphone") for line in lines), lines)


class PrivacyPolicyTest(unittest.TestCase):
    def test_gives_a_legal_basis_and_a_retention_for_each_processing(self) -> None:
        # RGPD art. 13.1.c and 13.2.a: every processing states why it is lawful and how long it lasts.
        rows = [item for block in section("confidentialite.html", "Ce que nous collectons") for item in block.children]

        self.assertGreaterEqual(len(rows), 4)
        for row in rows:
            with self.subTest(row.text):
                self.assertIn("Base légale :", row.text)
                self.assertRegex(row.text, r"Conservation : \S")

    def test_keeps_accounting_records_ten_years_above_the_tax_minimum(self) -> None:
        # L123-22 binds traders; a non-trading association follows it by choice, above the six years of LPF L102 B.
        self.assertRegex(
            section_text("confidentialite.html", "Ce que nous collectons"),
            r"dix ans, durée de conservation des pièces comptables retenue par l'association .*L123-22 du Code de commerce, appliqué par analogie ; six ans au minimum .*L102 B du Livre des procédures fiscales",
        )

    def test_says_membership_data_must_be_given_and_what_follows_without_it(self) -> None:
        # RGPD art. 13.2.e: data a contract requires come with whether they are mandatory and the effect of withholding them.
        (row,) = [item for block in section("confidentialite.html", "Ce que nous collectons") for item in block.children if item.text.startswith("Adhésions :")]

        self.assertIn("obligatoire pour adhérer : sans elles, l'adhésion ne peut être enregistrée", row.text)

    def test_names_the_recipient_of_each_processor_role(self) -> None:
        # RGPD art. 13.1.e: the host and the payment platform receive personal data, so each one is named.
        rows = [item for block in section("confidentialite.html", "Destinataires") for item in block.children]

        for role in ("héberge le site", "encaisse les cotisations et les dons"):
            with self.subTest(role):
                self.assertTrue(any(role in row.text and NAMED_RECIPIENT.search(row.html) for row in rows))

    def test_tells_whether_data_leaves_the_union(self) -> None:
        # RGPD art. 13.1.f: any transfer to a third country is stated, even to say there is none.
        self.assertIn("Transferts hors de l'Union européenne :", section_text("confidentialite.html", "Destinataires"))

    def test_lists_portability_and_post_mortem_directives_among_the_rights(self) -> None:
        rights = section_text("confidentialite.html", "Vos droits")

        self.assertIn("portabilité", rights)
        self.assertIn("après votre décès", rights)

    def test_names_the_contrast_storage_key_the_theme_writes(self) -> None:
        key = STORAGE_KEY.search(FUNCTIONS.read_text(encoding="utf-8"))[1]
        storage = section("confidentialite.html", "Cookies et stockage local")

        self.assertEqual([name for block in storage for name in CODE.findall(block.html)], [key])

    def test_tells_that_turning_the_contrast_off_is_stored_too(self) -> None:
        self.assertIn("renforcé ou normal", section_text("confidentialite.html", "Cookies et stockage local"))


if __name__ == "__main__":
    unittest.main()
