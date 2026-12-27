import json
import logging
import tempfile
import unittest
from pathlib import Path
from typing import Any, Mapping

from site_deploy.backup import Backup, BackupError, pick, upload_path
from site_deploy.content import UnreadableOptionError
from site_deploy.wp_client import WpApiError

SITE = "https://codex-memoria.fr"


def entry(item_id: int, slug: str) -> dict[str, Any]:
    return {
        "id": item_id,
        "slug": slug,
        "status": "publish",
        "author": 1,
        "title": {"raw": slug.title(), "rendered": f"<b>{slug}</b>"},
        "content": {"raw": f"<!-- wp:paragraph --><p>{slug}</p><!-- /wp:paragraph -->", "rendered": "x"},
        "excerpt": {"raw": "", "rendered": ""},
    }


class FakeSite:
    """Read-only REST site with one page per collection, unless a test fills more."""

    def __init__(self) -> None:
        self.collections: dict[str, list[dict[str, Any]]] = {
            "/wp/v2/pages": [entry(2, "accueil")],
            "/wp/v2/posts": [entry(9, "codex-memoria-est-nee")],
            "/wp/v2/navigation": [{"id": 4, "slug": "nav", "status": "publish", "title": {"raw": "Menu"}, "content": {"raw": "<!-- wp:navigation-link /-->"}}],
            "/wp/v2/categories": [{"id": 1, "name": "Vie de l'association", "slug": "vie-associative", "count": 1}],
            "/wp/v2/media": [{"id": 35, "slug": "icon", "author": 1, "title": {"raw": "Icône"}, "mime_type": "image/png", "source_url": f"{SITE}/wp-content/uploads/2026/10/icon.png"}],
        }
        self.settings = {"title": "Codex Memoria", "email": "admin@example.org", "codex_memoria_association": {"email": "contact@codex-memoria.fr"}}
        self.files = {f"{SITE}/wp-content/uploads/2026/10/icon.png": b"png"}
        self.requests: list[tuple[str, Mapping[str, str]]] = []

    def get(self, path: str, params: Mapping[str, str]) -> Any:
        self.requests.append((path, params))
        if path == "/wp/v2/settings":
            return self.settings
        if path == "/wp/v2/plugins":
            return [{"plugin": "mcp-adapter/mcp-adapter", "name": "MCP Adapter", "version": "0.7.0", "status": "active", "author": "WordPress"}]
        if path == "/wp/v2/themes":
            return [{"stylesheet": "codex-memoria", "version": "1.0.0", "status": "active"}]
        page, per_page = int(params["page"]), int(params["per_page"])
        items = self.collections[path][(page - 1) * per_page : page * per_page]
        if page > 1 and not items:
            raise WpApiError("GET", path, 400, "rest_post_invalid_page_number")
        return items

    def download(self, url: str) -> bytes:
        return self.files[url]


class PickTest(unittest.TestCase):
    def test_keeps_listed_fields_and_follows_nested_paths(self) -> None:
        self.assertEqual(pick({"id": 1, "title": {"raw": "A"}, "author": 3}, {"id": ("id",), "title": ("title", "raw")}), {"id": 1, "title": "A"})

    def test_leaves_out_a_field_the_item_lacks(self) -> None:
        self.assertEqual(pick({"id": 1}, {"id": ("id",), "title": ("title", "raw")}), {"id": 1})


class UploadPathTest(unittest.TestCase):
    def test_keeps_the_month_folders_of_an_upload(self) -> None:
        self.assertEqual(str(upload_path(f"{SITE}/wp-content/uploads/2026/10/statuts.pdf?ver=2")), "2026/10/statuts.pdf")

    def test_rejects_a_path_climbing_out_of_the_uploads(self) -> None:
        for url in (f"{SITE}/wp-content/uploads/../wp-config.php", f"{SITE}/wp-content/uploads/", f"{SITE}/icon.png"):
            with self.subTest(url), self.assertRaises(BackupError):
                upload_path(url)


class BackupTest(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.target = Path(self._tmp.name) / "backups"
        self.log = logging.getLogger("test-backup")
        self.log.addHandler(logging.NullHandler())
        self.log.propagate = False

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def read(self, relative: str) -> Any:
        return json.loads((self.target / relative).read_text(encoding="utf-8"))

    def test_writes_raw_content_without_authors(self) -> None:
        Backup(FakeSite(), self.target, self.log).run()

        page = self.read("pages/accueil.json")
        self.assertEqual(page["content"], "<!-- wp:paragraph --><p>accueil</p><!-- /wp:paragraph -->")
        self.assertEqual(page["title"], "Accueil")
        self.assertNotIn("author", page)
        self.assertEqual(self.read("posts/codex-memoria-est-nee.json")["id"], 9)
        self.assertEqual(self.read("navigation/4.json")["title"], "Menu")

    def test_keeps_the_association_values_and_leaves_out_the_admin_email(self) -> None:
        Backup(FakeSite(), self.target, self.log).run()

        self.assertEqual(self.read("settings.json"), {"title": "Codex Memoria", "codex_memoria_association": {"email": "contact@codex-memoria.fr"}})

    def test_refuses_association_values_it_cannot_read(self) -> None:
        # WordPress answers null for a stored option its schema refuses; the snapshot would lose every value.
        site = FakeSite()
        site.settings["codex_memoria_association"] = None

        with self.assertRaisesRegex(UnreadableOptionError, "save Réglages › Association"):
            Backup(site, self.target, self.log).run()

        self.assertFalse(self.target.exists())

    def test_downloads_every_upload_next_to_its_record(self) -> None:
        Backup(FakeSite(), self.target, self.log).run()

        self.assertEqual((self.target / "media" / "2026" / "10" / "icon.png").read_bytes(), b"png")
        self.assertEqual(self.read("media.json")[0]["file"], "media/2026/10/icon.png")
        self.assertNotIn("author", self.read("media.json")[0])

    def test_lists_plugins_and_themes(self) -> None:
        Backup(FakeSite(), self.target, self.log).run()

        self.assertEqual(self.read("plugins.json"), [{"plugin": "mcp-adapter/mcp-adapter", "name": "MCP Adapter", "version": "0.7.0", "status": "active"}])
        self.assertEqual(self.read("themes.json")[0]["stylesheet"], "codex-memoria")

    def test_reads_every_page_of_a_collection(self) -> None:
        site = FakeSite()
        site.collections["/wp/v2/pages"] = [entry(index, f"page-{index}") for index in range(1, 201)]

        Backup(site, self.target, self.log).run()

        self.assertEqual(len(list((self.target / "pages").iterdir())), 200)
        self.assertEqual([params["page"] for path, params in site.requests if path == "/wp/v2/pages"], ["1", "2", "3"])

    def test_drops_the_files_of_content_deleted_since_the_last_snapshot(self) -> None:
        site = FakeSite()
        Backup(site, self.target, self.log).run()
        site.collections["/wp/v2/posts"] = []

        Backup(site, self.target, self.log).run()

        self.assertFalse((self.target / "posts").exists())

    def test_keeps_the_previous_snapshot_when_a_run_fails(self) -> None:
        site = FakeSite()
        Backup(site, self.target, self.log).run()
        site.files = {}

        with self.assertRaises(KeyError):
            Backup(site, self.target, self.log).run()

        self.assertEqual((self.target / "media" / "2026" / "10" / "icon.png").read_bytes(), b"png")
        self.assertEqual([path.name for path in self.target.parent.iterdir()], ["backups"])


if __name__ == "__main__":
    unittest.main()
