import logging
import tempfile
import unittest
from pathlib import Path
from typing import Any, Mapping

from site_deploy.content import UnknownPageError
from site_deploy.deployer import Deployer, Failure
from site_deploy.wp_client import WpApiError


class FakeWp:
    """In-memory site exposing the deployer's REST port."""

    def __init__(self, pages: list[dict[str, Any]], navigation: list[dict[str, Any]]) -> None:
        self.pages = {page["id"]: dict(page) for page in pages}
        self.posts = {1: {"id": 1, "slug": "hello-world", "status": "publish"}}
        self.navigation = {menu["id"]: dict(menu) for menu in navigation}
        self.media: dict[int, dict[str, Any]] = {}
        self.categories = {1: {"id": 1, "name": "Uncategorized", "slug": "uncategorized"}}
        self.settings: dict[str, Any] = {"default_category": 1, "language": "en_US", "codex_memoria_association": {"email": "", "forge_url": ""}}
        self.plugins: dict[str, dict[str, Any]] = {"hello": {"plugin": "hello", "status": "active"}}
        self.installed_languages = {"en_US", "fr_FR"}
        # Raised by the next settings write, as a revoked password or a server fault would.
        self.settings_error: WpApiError | None = None
        self.taken_slugs: set[str] = set()
        self._next_id = 100

    def get(self, path: str, params: Mapping[str, str]) -> Any:
        if path == "/wp/v2/settings":
            return self.settings
        if path.startswith("/wp/v2/plugins/"):
            return self._plugin(path)
        items = [item for item in self._store(path).values() if item.get("status") != "trash"]
        if "slug" in params:
            wanted = set(params["slug"].split(","))
            items = [item for item in items if item.get("slug") in wanted]
        return items

    def post(self, path: str, body: Mapping[str, Any]) -> Any:
        if path == "/wp/v2/settings":
            if self.settings_error is not None:
                raise self.settings_error
            if "language" in body and body["language"] not in self.installed_languages:
                raise WpApiError("POST", path, 400, "rest_invalid_param: language")
            self.settings.update(body)
            return self.settings
        if path.startswith("/wp/v2/plugins/"):
            self._plugin(path).update(body)
            return self._plugin(path)
        store = self._store(path)
        item_id = self._id_in(path) or self._new_id()
        item = store.setdefault(item_id, {"id": item_id})
        item.update(body)
        if item.get("slug") in self.taken_slugs:
            item["slug"] = f"{item['slug']}-2"
        return item

    def delete(self, path: str) -> Any:
        if path.startswith("/wp/v2/plugins/"):
            if self._plugin(path)["status"] == "active":
                raise WpApiError("DELETE", path, 400, "rest_cannot_delete_active_plugin")
            return self.plugins.pop(path.removeprefix("/wp/v2/plugins/"))
        item = self._store(path)[self._id_in(path)]
        item["status"] = "trash"
        return item

    def upload(self, path: str, filename: str, data: bytes, mime: str) -> Any:
        item_id = self._new_id()
        self.media[item_id] = {"id": item_id, "slug": Path(filename).stem, "mime": mime, "source_url": f"https://codex-memoria.fr/wp-content/uploads/{filename}"}
        return self.media[item_id]

    def _store(self, path: str) -> dict[int, dict[str, Any]]:
        kind = path.split("/")[3]
        stores = {"pages": self.pages, "posts": self.posts, "navigation": self.navigation, "media": self.media, "categories": self.categories}
        return stores[kind]

    def _plugin(self, path: str) -> dict[str, Any]:
        plugin = path.removeprefix("/wp/v2/plugins/")
        if plugin not in self.plugins:
            raise WpApiError("GET", path, 404, "rest_plugin_not_found")
        return self.plugins[plugin]

    @staticmethod
    def _id_in(path: str) -> int | None:
        parts = path.split("/")
        return int(parts[4]) if len(parts) > 4 else None

    def _new_id(self) -> int:
        self._next_id += 1
        return self._next_id


def manifest() -> dict[str, Any]:
    return {
        "settings": {"title": "Codex Memoria"},
        "language": "fr_FR",
        "pages": [
            # Listed before its parent: the deployer still creates the parent first.
            {"slug": "scorify", "title": "Scorify", "file": "pages/scorify.html", "menu_order": 0, "parent": "projets", "excerpt": "Compte les points."},
            {"slug": "projets", "title": "Projets", "file": "pages/projets.html", "menu_order": 1},
            {"slug": "accueil", "title": "Accueil", "file": "pages/accueil.html", "menu_order": 0},
            {"slug": "actualites", "title": "Actualités", "file": "pages/actualites.html", "menu_order": 2},
            {"slug": "confidentialite", "title": "Confidentialité", "file": "pages/confidentialite.html", "menu_order": 3},
        ],
        "front_page": "accueil",
        "posts_page": "actualites",
        "menu": ["projets", "actualites"],
        "site_icon": "media/site-icon.png",
        "adopt": [{"type": "pages", "from": "privacy-policy", "to": "confidentialite"}],
        "trash": [{"type": "posts", "slug": "hello-world"}],
        "default_category": {"name": "Vie de l'association", "slug": "vie-associative"},
        "posts": [{"slug": "naissance", "title": "Codex Memoria est née", "file": "posts/naissance.html", "excerpt": "Déclarée."}],
        "association": {"email": "contact@codex-memoria.fr", "forge_url": "https://github.com/Codex-Memoria"},
        "remove_plugins": ["hello", "akismet/akismet"],
        "documents": [{"file": "documents/joafe.pdf", "value": "gazette_url"}],
    }


class DeployerTest(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.content = Path(self._tmp.name)
        (self.content / "pages").mkdir()
        (self.content / "media").mkdir()
        (self.content / "pages" / "projets.html").write_text("<p>projets</p>")
        (self.content / "pages" / "scorify.html").write_text("<p>scorify</p>")
        (self.content / "pages" / "accueil.html").write_text('{"parents":[{{page:projets}}]}')
        (self.content / "pages" / "actualites.html").write_text("")
        (self.content / "pages" / "confidentialite.html").write_text("<p>rgpd</p>")
        (self.content / "media" / "site-icon.png").write_bytes(b"png")
        (self.content / "documents").mkdir()
        (self.content / "documents" / "joafe.pdf").write_bytes(b"%PDF joafe")
        (self.content / "posts").mkdir()
        (self.content / "posts" / "naissance.html").write_text('<p><a href="/?page_id={{page:projets}}">projets</a></p>')
        self.log = logging.getLogger("test")
        self.log.addHandler(logging.NullHandler())
        self.log.propagate = False

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def deploy(self, wp: FakeWp, overwrite: bool = False) -> list[tuple[str, str]]:
        return [(failure.step, failure.item) for failure in self.failures(wp, overwrite)]

    def failures(self, wp: FakeWp, overwrite: bool = False) -> list[Failure]:
        return Deployer(wp, self.content, self.log).run(manifest(), overwrite)

    @staticmethod
    def page(wp: FakeWp, slug: str) -> dict[str, Any]:
        return next(page for page in wp.pages.values() if page.get("slug") == slug and page.get("status") != "trash")

    @staticmethod
    def post(wp: FakeWp, slug: str) -> dict[str, Any]:
        return next(post for post in wp.posts.values() if post.get("slug") == slug and post.get("status") != "trash")

    def test_publishes_a_post_with_its_excerpt_and_resolved_tokens(self) -> None:
        wp = FakeWp(pages=[], navigation=[])

        self.assertEqual(self.deploy(wp), [])

        post = self.post(wp, "naissance")
        self.assertEqual((post["title"], post["excerpt"], post["status"]), ("Codex Memoria est née", "Déclarée.", "publish"))
        self.assertIn(f"page_id={self.page(wp, 'projets')['id']}", post["content"])

    def test_keeps_a_published_post_without_overwrite(self) -> None:
        wp = FakeWp(pages=[], navigation=[])
        self.deploy(wp)
        self.post(wp, "naissance")["content"] = "edited"

        self.deploy(wp)

        self.assertEqual(self.post(wp, "naissance")["content"], "edited")

    def test_rewrites_a_published_post_with_overwrite(self) -> None:
        wp = FakeWp(pages=[], navigation=[])
        self.deploy(wp)
        self.post(wp, "naissance")["content"] = "edited"

        self.deploy(wp, overwrite=True)

        self.assertNotEqual(self.post(wp, "naissance")["content"], "edited")
        self.assertEqual(len([post for post in wp.posts.values() if post.get("slug") == "naissance"]), 1)

    def test_fills_only_the_empty_association_values(self) -> None:
        wp = FakeWp(pages=[], navigation=[])
        wp.settings["codex_memoria_association"]["forge_url"] = "https://github.com/set-in-admin"

        self.deploy(wp, overwrite=True)

        self.assertEqual(wp.settings["codex_memoria_association"]["forge_url"], "https://github.com/set-in-admin")
        self.assertEqual(wp.settings["codex_memoria_association"]["email"], "contact@codex-memoria.fr")

    def test_reads_an_option_never_saved_as_empty(self) -> None:
        # PHP encodes the option's empty array default as a JSON list.
        wp = FakeWp(pages=[], navigation=[])
        wp.settings["codex_memoria_association"] = []

        self.deploy(wp)

        self.assertEqual(wp.settings["codex_memoria_association"]["email"], "contact@codex-memoria.fr")

    def test_leaves_association_values_it_cannot_read(self) -> None:
        # WordPress answers null for a stored option its schema refuses, such as one holding a field since removed.
        wp = FakeWp(pages=[], navigation=[])
        wp.settings["codex_memoria_association"] = None

        failures = self.failures(wp)

        self.assertIsNone(wp.settings["codex_memoria_association"])
        self.assertEqual([(f.step, f.item) for f in failures], [("association values", "codex_memoria_association")])
        self.assertIn("save Réglages › Association", str(failures[0].error))

    def test_reports_a_missing_association_plugin(self) -> None:
        wp = FakeWp(pages=[], navigation=[])
        del wp.settings["codex_memoria_association"]

        failures = self.failures(wp)

        self.assertEqual([(f.step, f.item) for f in failures], [("association values", "codex_memoria_association")])
        self.assertIn("Réglages › Association", str(failures[0].error))

    def test_deactivates_then_deletes_a_listed_plugin(self) -> None:
        wp = FakeWp(pages=[], navigation=[])

        self.assertEqual(self.deploy(wp), [])

        self.assertNotIn("hello", wp.plugins)

    def test_skips_a_plugin_already_removed(self) -> None:
        wp = FakeWp(pages=[], navigation=[])
        wp.plugins = {}

        self.assertEqual(self.deploy(wp), [])

    def test_publishes_a_document_and_fills_its_association_value(self) -> None:
        wp = FakeWp(pages=[], navigation=[])

        self.assertEqual(self.deploy(wp), [])

        document = next(item for item in wp.media.values() if item["mime"] == "application/pdf")
        self.assertEqual(wp.settings["codex_memoria_association"]["gazette_url"], document["source_url"])

    def test_keeps_a_document_address_set_in_the_admin(self) -> None:
        wp = FakeWp(pages=[], navigation=[])
        wp.settings["codex_memoria_association"]["gazette_url"] = "https://codex-memoria.fr/wp-content/uploads/chosen.pdf"

        self.deploy(wp)

        self.assertEqual(wp.settings["codex_memoria_association"]["gazette_url"], "https://codex-memoria.fr/wp-content/uploads/chosen.pdf")

    def test_creates_published_pages_with_resolved_tokens(self) -> None:
        wp = FakeWp(pages=[], navigation=[])

        self.assertEqual(self.deploy(wp), [])

        projets = self.page(wp, "projets")
        accueil = self.page(wp, "accueil")
        self.assertEqual(accueil["content"], f'{{"parents":[{projets["id"]}]}}')
        self.assertEqual(accueil["status"], "publish")

    def test_publishes_a_child_page_under_its_parent_with_its_excerpt(self) -> None:
        wp = FakeWp(pages=[], navigation=[])

        self.assertEqual(self.deploy(wp), [])

        scorify = self.page(wp, "scorify")
        self.assertEqual(scorify["parent"], self.page(wp, "projets")["id"])
        self.assertEqual(scorify["excerpt"], "Compte les points.")
        self.assertEqual(scorify["status"], "publish")

    def test_creates_a_child_page_under_its_parent_even_when_its_content_fails(self) -> None:
        (self.content / "pages" / "scorify.html").unlink()
        wp = FakeWp(pages=[], navigation=[])

        self.assertEqual(self.deploy(wp), [("page content", "scorify")])

        scorify = self.page(wp, "scorify")
        self.assertEqual((scorify["status"], scorify["parent"]), ("draft", self.page(wp, "projets")["id"]))

    def test_reports_a_child_page_whose_parent_was_not_created(self) -> None:
        wp = FakeWp(pages=[], navigation=[])
        wp.taken_slugs.add("projets")

        failures = self.deploy(wp)

        self.assertIn(("page create", "scorify"), failures)
        self.assertNotIn("scorify", [page.get("slug") for page in wp.pages.values()])

    def test_files_an_existing_page_under_its_parent_when_writing_its_content(self) -> None:
        wp = FakeWp(pages=[{"id": 5, "slug": "projets", "status": "publish"}, {"id": 6, "slug": "scorify", "status": "publish", "parent": 0}], navigation=[])

        self.deploy(wp, overwrite=True)

        self.assertEqual(wp.pages[6]["parent"], 5)

    def test_rejects_a_parent_missing_from_the_manifest_before_writing(self) -> None:
        wp = FakeWp(pages=[], navigation=[])
        site = manifest() | {"pages": [spec for spec in manifest()["pages"] if spec["slug"] != "projets"]}

        with self.assertRaises(UnknownPageError):
            Deployer(wp, self.content, self.log).run(site, overwrite=False)

        self.assertEqual(wp.pages, {})

    def test_warns_about_placeholder_links_and_still_publishes_the_page(self) -> None:
        (self.content / "pages" / "projets.html").write_text('<a href="[URL]">Code source</a>')
        wp = FakeWp(pages=[], navigation=[])

        with self.assertLogs(self.log, level=logging.WARNING) as logs:
            self.deploy(wp)

        warnings = [record for record in logs.records if record.getMessage() == "placeholder links remain"]
        self.assertEqual([record.payload for record in warnings], [{"slug": "projets", "links": ["[URL]"]}])
        self.assertEqual(self.page(wp, "projets")["status"], "publish")

    def test_sets_reading_settings_language_and_site_icon(self) -> None:
        wp = FakeWp(pages=[], navigation=[])

        self.deploy(wp)

        self.assertEqual(wp.settings["show_on_front"], "page")
        self.assertEqual(wp.settings["page_on_front"], self.page(wp, "accueil")["id"])
        self.assertEqual(wp.settings["page_for_posts"], self.page(wp, "actualites")["id"])
        self.assertEqual(wp.settings["site_icon"], next(iter(wp.media)))
        self.assertEqual(wp.settings["title"], "Codex Memoria")
        self.assertEqual(wp.settings["language"], "fr_FR")

    def test_reports_a_missing_language_pack_and_applies_the_other_settings(self) -> None:
        wp = FakeWp(pages=[], navigation=[])
        wp.installed_languages.discard("fr_FR")

        self.assertEqual(self.deploy(wp), [("language", "fr_FR")])
        self.assertEqual(wp.settings["title"], "Codex Memoria")
        self.assertEqual(wp.settings["show_on_front"], "page")

    def test_points_a_rejected_language_to_its_installation(self) -> None:
        wp = FakeWp(pages=[], navigation=[])
        wp.installed_languages.discard("fr_FR")

        with self.assertLogs(self.log, logging.ERROR) as logs:
            (failure,) = self.failures(wp)

        self.assertIn("install it first", str(failure.error))
        self.assertEqual(logs.records[0].payload["cause"], "POST /wp/v2/settings failed (400): rest_invalid_param: language")

    def test_reports_any_other_language_failure_as_the_server_gave_it(self) -> None:
        wp = FakeWp(pages=[], navigation=[])
        wp.settings_error = WpApiError("POST", "/wp/v2/settings", 401, "rest_cannot_edit")

        language = [failure for failure in self.failures(wp) if failure.step == "language"]

        self.assertEqual([str(failure.error) for failure in language], ["POST /wp/v2/settings failed (401): rest_cannot_edit"])

    def test_keeps_published_page_content_without_overwrite(self) -> None:
        wp = FakeWp(pages=[{"id": 5, "slug": "projets", "status": "publish", "content": "edited in admin"}], navigation=[])

        self.deploy(wp)

        self.assertEqual(wp.pages[5]["content"], "edited in admin")

    def test_rewrites_published_page_content_with_overwrite(self) -> None:
        wp = FakeWp(pages=[{"id": 5, "slug": "projets", "status": "publish", "content": "edited in admin"}], navigation=[])

        self.deploy(wp, overwrite=True)

        self.assertEqual(wp.pages[5]["content"], "<p>projets</p>")

    def test_completes_a_page_left_in_draft_by_a_failed_run(self) -> None:
        missing = self.content / "pages" / "projets.html"
        missing.rename(self.content / "projets.bak")
        wp = FakeWp(pages=[], navigation=[])

        self.assertIn(("page content", "projets"), self.deploy(wp))
        self.assertEqual(self.page(wp, "projets")["status"], "draft")

        (self.content / "projets.bak").rename(missing)
        self.assertEqual(self.deploy(wp), [])
        self.assertEqual(self.page(wp, "projets")["status"], "publish")
        self.assertEqual(self.page(wp, "projets")["content"], "<p>projets</p>")

    def test_second_run_changes_nothing(self) -> None:
        wp = FakeWp(pages=[], navigation=[])
        self.deploy(wp)
        before = (len(wp.pages), len(wp.navigation), len(wp.media), dict(wp.settings))

        self.assertEqual(self.deploy(wp), [])

        self.assertEqual((len(wp.pages), len(wp.navigation), len(wp.media), wp.settings), before)

    def test_adopts_the_core_privacy_page_instead_of_creating_one(self) -> None:
        wp = FakeWp(pages=[{"id": 3, "slug": "privacy-policy", "status": "draft", "content": "core text"}], navigation=[])

        self.deploy(wp)

        self.assertEqual(wp.pages[3]["slug"], "confidentialite")
        self.assertEqual(wp.pages[3]["status"], "publish")
        self.assertEqual(wp.pages[3]["content"], "<p>rgpd</p>")
        self.assertEqual(sum(1 for page in wp.pages.values() if page["slug"] == "confidentialite"), 1)

    def test_reports_a_slug_taken_by_another_page(self) -> None:
        wp = FakeWp(pages=[], navigation=[])
        wp.taken_slugs.add("contact")
        spec = {"slug": "contact", "title": "Contact", "file": "pages/projets.html", "menu_order": 9}
        site = manifest() | {"pages": manifest()["pages"] + [spec]}

        failures = Deployer(wp, self.content, self.log).run(site, overwrite=False)

        self.assertIn(("page create", "contact"), [(f.step, f.item) for f in failures])

    def test_updates_the_existing_menu_instead_of_adding_one(self) -> None:
        wp = FakeWp(pages=[], navigation=[{"id": 4, "status": "publish", "content": ""}])

        self.deploy(wp)

        self.assertEqual(list(wp.navigation), [4])
        self.assertIn('"url":"/projets/"', wp.navigation[4]["content"])

    def test_trashes_sample_content(self) -> None:
        wp = FakeWp(pages=[], navigation=[])

        self.deploy(wp)

        self.assertEqual(wp.posts[1]["status"], "trash")

    def test_reuses_an_icon_with_the_same_content(self) -> None:
        wp = FakeWp(pages=[], navigation=[])
        self.deploy(wp)
        icon_id = wp.settings["site_icon"]

        self.deploy(wp)

        self.assertEqual([item_id for item_id, item in wp.media.items() if item["mime"] == "image/png"], [icon_id])

    def test_uploads_a_changed_icon(self) -> None:
        wp = FakeWp(pages=[], navigation=[])
        self.deploy(wp)
        first = wp.settings["site_icon"]
        (self.content / "media" / "site-icon.png").write_bytes(b"new png")

        self.deploy(wp)

        self.assertNotEqual(wp.settings["site_icon"], first)

    def test_renames_the_default_category(self) -> None:
        wp = FakeWp(pages=[], navigation=[])

        self.deploy(wp)

        self.assertEqual(wp.categories[1]["name"], "Vie de l'association")
        self.assertEqual(wp.categories[1]["slug"], "vie-associative")

    def test_names_the_missing_front_page_and_keeps_site_settings(self) -> None:
        wp = FakeWp(pages=[], navigation=[])
        site = manifest() | {"pages": [spec for spec in manifest()["pages"] if spec["slug"] != "accueil"], "menu": ["projets"]}

        failures = Deployer(wp, self.content, self.log).run(site, overwrite=False)

        reading = [f for f in failures if f.step == "reading settings"]
        self.assertEqual(len(reading), 1)
        self.assertIn("accueil", str(reading[0].error))
        self.assertEqual(wp.settings["title"], "Codex Memoria")


if __name__ == "__main__":
    unittest.main()
