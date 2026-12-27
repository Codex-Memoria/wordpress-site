"""Applies the content manifest to a site through a small REST port."""

from __future__ import annotations

import hashlib
import logging
import mimetypes
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Mapping, Protocol, Sequence

from .content import missing_values, navigation_markup, option_values, parents_first, placeholder_links, render_tokens
from .wp_client import WpApiError

# Every status a page can hold outside the trash: a page in any of them owns its slug.
_LIVE_STATUSES = "publish,future,draft,pending,private"
# Option of the Codex Memoria association plugin, exposed by the settings route.
_ASSOCIATION_OPTION = "codex_memoria_association"


class WpApi(Protocol):
    """REST operations the deployer needs."""

    def get(self, path: str, params: Mapping[str, str]) -> Any: ...

    def post(self, path: str, body: Mapping[str, Any]) -> Any: ...

    def delete(self, path: str) -> Any: ...

    def upload(self, path: str, filename: str, data: bytes, mime: str) -> Any: ...


class DeployError(RuntimeError):
    """A manifest item cannot be applied as described."""


@dataclass(frozen=True)
class Failure:
    """One item that could not be applied; the run continues with the others."""

    step: str
    item: str
    error: Exception


@dataclass(frozen=True)
class PageRef:
    page_id: int
    title: str
    needs_content: bool


class Deployer:
    """Seeds pages, posts, menu, site icon, settings, official documents and association values, renames the default
    category, trashes sample content and deletes unused plugins.

    Published pages and posts belong to their editors: their content is only rewritten with overwrite=True. Association
    values set in Réglages › Association are never rewritten.
    """

    def __init__(self, api: WpApi, content_dir: Path, log: logging.Logger) -> None:
        self._api = api
        self._content_dir = content_dir
        self._log = log
        self._failures: list[Failure] = []

    def run(self, manifest: Mapping[str, Any], overwrite: bool) -> list[Failure]:
        """Applies the manifest and returns the items that failed.

        Args:
            manifest: Parsed content/site.json.
            overwrite: Rewrite the content of pages that are already published.

        Raises:
            UnknownPageError: A page names a parent absent from the manifest; nothing is written.
            CyclicPagesError: Pages name each other as parents; nothing is written.
        """
        specs = parents_first(manifest["pages"])
        for adoption in manifest["adopt"]:
            self._attempt("adopt", adoption["from"], lambda adoption=adoption: self._adopt(adoption))

        pages = self._ensure_pages(specs)
        page_ids = {slug: ref.page_id for slug, ref in pages.items()}
        for spec in specs:
            ref = pages.get(spec["slug"])
            if ref is not None and (ref.needs_content or overwrite):
                self._attempt("page content", spec["slug"], lambda spec=spec, ref=ref: self._write_page(spec, ref, page_ids))

        for post in manifest["posts"]:
            self._attempt("post", post["slug"], lambda post=post: self._ensure_post(post, page_ids, overwrite))

        for target in manifest["trash"]:
            self._attempt("trash", target["slug"], lambda target=target: self._trash(target["type"], target["slug"]))

        category = manifest["default_category"]
        self._attempt("default category", category["slug"], lambda: self._rename_default_category(category))
        self._attempt("navigation", "header", lambda: self._write_navigation(manifest["menu"], pages))
        icon = self._attempt("site icon", manifest["site_icon"], lambda: self._ensure_media(manifest["site_icon"]))
        icon_id = None if icon is None else icon["id"]
        self._attempt("site settings", "site", lambda: self._write_site_settings(manifest["settings"], icon_id))
        self._attempt("reading settings", manifest["front_page"], lambda: self._write_reading_settings(manifest, page_ids))
        self._attempt("language", manifest["language"], lambda: self._write_language(manifest["language"]))
        documents: dict[str, str] = {}
        for document in manifest["documents"]:
            media = self._attempt("document", document["file"], lambda document=document: self._ensure_media(document["file"]))
            if media is not None:
                documents[document["value"]] = media["source_url"]
        values = {**manifest["association"], **documents}
        self._attempt("association values", _ASSOCIATION_OPTION, lambda: self._fill_association(values))
        for plugin in manifest["remove_plugins"]:
            self._attempt("plugin removal", plugin, lambda plugin=plugin: self._remove_plugin(plugin))
        return self._failures

    def _attempt(self, step: str, item: str, action: Callable[[], Any]) -> Any:
        try:
            return action()
        except Exception as error:  # Isolates one item; every failure is reported by run().
            cause = {"cause": str(error.__cause__)} if error.__cause__ is not None else {}
            self._log.error("deploy item failed", extra={"payload": {"step": step, "item": item, "error": str(error), **cause}})
            self._failures.append(Failure(step, item, error))
            return None

    def _adopt(self, adoption: Mapping[str, str]) -> None:
        for item in self._api.get(f"/wp/v2/{adoption['type']}", {"slug": adoption["from"], "status": _LIVE_STATUSES, "context": "edit"}):
            self._api.post(f"/wp/v2/{adoption['type']}/{item['id']}", {"slug": adoption["to"]})
            self._log.info("content adopted", extra={"payload": {"id": item["id"], "from": adoption["from"], "to": adoption["to"]}})

    def _ensure_pages(self, specs: Sequence[Mapping[str, Any]]) -> dict[str, PageRef]:
        slugs = [spec["slug"] for spec in specs]
        params = {"slug": ",".join(slugs), "per_page": str(len(slugs)), "status": _LIVE_STATUSES, "context": "edit", "_fields": "id,slug,status"}
        existing = {page["slug"]: page for page in self._api.get("/wp/v2/pages", params)}
        pages: dict[str, PageRef] = {}
        # Specs come parents first, so a parent's ID is known by the time its children are created.
        page_ids: dict[str, int] = {}
        for spec in specs:
            slug = spec["slug"]
            if slug in existing:
                pages[slug] = PageRef(existing[slug]["id"], spec["title"], needs_content=existing[slug]["status"] != "publish")
            else:
                created = self._attempt("page create", slug, lambda spec=spec: self._create_page(spec, page_ids))
                if created is None:
                    continue
                pages[slug] = PageRef(created, spec["title"], needs_content=True)
            page_ids[slug] = pages[slug].page_id
        return pages

    def _create_page(self, spec: Mapping[str, Any], page_ids: Mapping[str, int]) -> int:
        # Draft until its content is written, so a failed write never leaves an empty public page.
        body = {
            "slug": spec["slug"],
            "title": spec["title"],
            "status": "draft",
            "menu_order": spec["menu_order"],
            "parent": _parent_id(spec, page_ids),
            "comment_status": "closed",
        }
        page = self._api.post("/wp/v2/pages", body)
        if page["slug"] != spec["slug"]:
            raise DeployError(f"slug {spec['slug']!r} is taken: WordPress created page {page['id']} as {page['slug']!r}")
        self._log.info("page created", extra={"payload": {"slug": spec["slug"], "id": page["id"]}})
        return page["id"]

    def _write_page(self, spec: Mapping[str, Any], ref: PageRef, page_ids: Mapping[str, int]) -> None:
        markup = (self._content_dir / spec["file"]).read_text(encoding="utf-8")
        content = render_tokens(markup, page_ids)
        links = placeholder_links(content)
        if links:
            # Lab content ships with placeholders by design: the page is still written, the gap is reported.
            self._log.warning("placeholder links remain", extra={"payload": {"slug": spec["slug"], "links": links}})
        body = {"title": spec["title"], "content": content, "menu_order": spec["menu_order"], "parent": _parent_id(spec, page_ids), "status": "publish"}
        if "excerpt" in spec:
            body["excerpt"] = spec["excerpt"]
        self._api.post(f"/wp/v2/pages/{ref.page_id}", body)
        self._log.info("page content written", extra={"payload": {"slug": spec["slug"], "id": ref.page_id}})

    def _ensure_post(self, spec: Mapping[str, Any], page_ids: Mapping[str, int], overwrite: bool) -> None:
        found = self._api.get("/wp/v2/posts", {"slug": spec["slug"], "status": _LIVE_STATUSES, "context": "edit", "_fields": "id,slug,status"})
        if found and found[0]["status"] == "publish" and not overwrite:
            return
        post_id = found[0]["id"] if found else self._create_post(spec)
        content = render_tokens((self._content_dir / spec["file"]).read_text(encoding="utf-8"), page_ids)
        self._api.post(f"/wp/v2/posts/{post_id}", {"title": spec["title"], "content": content, "excerpt": spec["excerpt"], "status": "publish"})
        self._log.info("post content written", extra={"payload": {"slug": spec["slug"], "id": post_id}})

    def _create_post(self, spec: Mapping[str, Any]) -> int:
        # Draft until its content is written, as pages are; WordPress dates the post when it is published.
        post = self._api.post("/wp/v2/posts", {"slug": spec["slug"], "title": spec["title"], "status": "draft", "comment_status": "closed"})
        if post["slug"] != spec["slug"]:
            raise DeployError(f"slug {spec['slug']!r} is taken: WordPress created post {post['id']} as {post['slug']!r}")
        self._log.info("post created", extra={"payload": {"slug": spec["slug"], "id": post["id"]}})
        return post["id"]

    def _fill_association(self, values: Mapping[str, str]) -> None:
        settings = self._api.get("/wp/v2/settings", {})
        if _ASSOCIATION_OPTION not in settings:
            raise DeployError("the association plugin is not active: install it and check Réglages › Association")
        held = option_values(settings[_ASSOCIATION_OPTION])
        missing = missing_values(held, values)
        if not missing:
            return
        self._api.post("/wp/v2/settings", {_ASSOCIATION_OPTION: {**held, **missing}})
        self._log.info("association values filled", extra={"payload": {"keys": sorted(missing)}})

    def _remove_plugin(self, plugin: str) -> None:
        path = f"/wp/v2/plugins/{plugin}"
        try:
            found = self._api.get(path, {"context": "edit"})
        except WpApiError as error:
            # 404 is the plugin already gone, which is the state the manifest asks for.
            if error.status == 404:
                return
            raise
        if found["status"] == "active":
            self._api.post(path, {"status": "inactive"})
        self._api.delete(path)
        self._log.info("plugin deleted", extra={"payload": {"plugin": plugin}})

    def _trash(self, post_type: str, slug: str) -> None:
        matches = self._api.get(f"/wp/v2/{post_type}", {"slug": slug, "status": _LIVE_STATUSES, "context": "edit"})
        for item in matches:
            self._api.delete(f"/wp/v2/{post_type}/{item['id']}")
            # Moved to the trash, restorable from the admin.
            self._log.info("content trashed", extra={"payload": {"type": post_type, "slug": slug, "id": item["id"]}})

    def _rename_default_category(self, category: Mapping[str, str]) -> None:
        category_id = self._api.get("/wp/v2/settings", {})["default_category"]
        self._api.post(f"/wp/v2/categories/{category_id}", {"name": category["name"], "slug": category["slug"]})
        self._log.info("default category renamed", extra={"payload": {"id": category_id, "slug": category["slug"]}})

    def _write_navigation(self, slugs: Sequence[str], pages: Mapping[str, PageRef]) -> None:
        content = navigation_markup(slugs, {slug: (ref.page_id, ref.title) for slug, ref in pages.items()})
        menus = self._api.get("/wp/v2/navigation", {"status": "publish", "orderby": "date", "order": "desc", "per_page": "1"})
        # The header navigation block falls back to the most recently published menu: update that one.
        body = {"title": "Navigation principale", "content": content, "status": "publish"}
        path = f"/wp/v2/navigation/{menus[0]['id']}" if menus else "/wp/v2/navigation"
        menu = self._api.post(path, body)
        self._log.info("navigation written", extra={"payload": {"id": menu["id"], "items": len(slugs)}})

    def _ensure_media(self, relative_path: str) -> Mapping[str, Any]:
        path = self._content_dir / relative_path
        data = path.read_bytes()
        mime, _ = mimetypes.guess_type(path.name)
        if mime is None:
            raise DeployError(f"unknown media type for {path.name}")
        # The content hash in the file name makes a changed file a new upload, and an unchanged one a reuse.
        slug = f"{path.stem}-{hashlib.sha256(data).hexdigest()[:12]}"
        existing = self._api.get("/wp/v2/media", {"slug": slug})
        if existing:
            return existing[0]
        media = self._api.upload("/wp/v2/media", f"{slug}{path.suffix}", data, mime)
        self._log.info("media uploaded", extra={"payload": {"file": path.name, "slug": slug, "id": media["id"]}})
        return media

    def _write_site_settings(self, settings: Mapping[str, Any], icon_id: int | None) -> None:
        body = dict(settings) if icon_id is None else {**settings, "site_icon": icon_id}
        self._api.post("/wp/v2/settings", body)
        self._log.info("settings written", extra={"payload": {"keys": sorted(body)}})

    def _write_reading_settings(self, manifest: Mapping[str, Any], page_ids: Mapping[str, int]) -> None:
        missing = [manifest[key] for key in ("front_page", "posts_page") if manifest[key] not in page_ids]
        if missing:
            raise DeployError(f"reading pages were not deployed: {', '.join(missing)}")
        body = {"show_on_front": "page", "page_on_front": page_ids[manifest["front_page"]], "page_for_posts": page_ids[manifest["posts_page"]]}
        self._api.post("/wp/v2/settings", body)
        self._log.info("reading settings written", extra={"payload": body})

    def _write_language(self, language: str) -> None:
        try:
            self._api.post("/wp/v2/settings", {"language": language})
        except WpApiError as error:
            # WordPress answers 400 rest_invalid_param for a language with no installed pack; anything else is not that.
            if error.status != 400:
                raise
            raise DeployError(f"language {language!r} rejected: install it first in Réglages > Général") from error
        self._log.info("language written", extra={"payload": {"language": language}})


def _parent_id(spec: Mapping[str, Any], page_ids: Mapping[str, int]) -> int:
    """Returns the ID of the page's parent, or 0, WordPress's top level.

    Raises:
        DeployError: The parent page was not deployed.
    """
    parent = spec.get("parent")
    if parent is None:
        return 0
    if parent not in page_ids:
        raise DeployError(f"parent page {parent!r} was not deployed")
    return page_ids[parent]
