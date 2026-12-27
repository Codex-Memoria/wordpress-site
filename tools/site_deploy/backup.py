"""Read-only snapshot of a site through its REST API, written as plain files for a public repository.

Only listed fields leave the site: no account, author or admin email is ever written.
"""

from __future__ import annotations

import json
import logging
import shutil
import tempfile
import urllib.parse
from pathlib import Path, PurePosixPath
from typing import Any, Mapping, Protocol, Sequence

from .content import option_values
from .wp_client import WpApiError

_LIVE_STATUSES = "publish,future,draft,pending,private"
_PER_PAGE = 100
# 100 pages of 100 items: far above this site, low enough that a server looping on pages cannot run forever.
_MAX_PAGES = 100

# Output key -> path into the REST item; title, content and excerpt are kept raw, as the editor stores them.
_ENTRY_FIELDS: Mapping[str, Sequence[str]] = {
    "id": ("id",),
    "slug": ("slug",),
    "status": ("status",),
    "date": ("date",),
    "modified": ("modified",),
    "title": ("title", "raw"),
    "excerpt": ("excerpt", "raw"),
    "content": ("content", "raw"),
    "parent": ("parent",),
    "menu_order": ("menu_order",),
    "template": ("template",),
    "categories": ("categories",),
}
_NAVIGATION_FIELDS: Mapping[str, Sequence[str]] = {
    "id": ("id",),
    "slug": ("slug",),
    "status": ("status",),
    "title": ("title", "raw"),
    "content": ("content", "raw"),
}
_MEDIA_FIELDS: Mapping[str, Sequence[str]] = {
    "id": ("id",),
    "slug": ("slug",),
    "date": ("date",),
    "title": ("title", "raw"),
    "alt_text": ("alt_text",),
    "mime_type": ("mime_type",),
    "source_url": ("source_url",),
}
_CATEGORY_FIELDS: Mapping[str, Sequence[str]] = {"id": ("id",), "name": ("name",), "slug": ("slug",), "description": ("description",), "parent": ("parent",)}
_PLUGIN_FIELDS: Mapping[str, Sequence[str]] = {"plugin": ("plugin",), "name": ("name",), "version": ("version",), "status": ("status",)}
_THEME_FIELDS: Mapping[str, Sequence[str]] = {"stylesheet": ("stylesheet",), "version": ("version",), "status": ("status",)}
_ASSOCIATION_OPTION = "codex_memoria_association"
# The settings route also returns the admin email, which a public snapshot must not carry.
_SETTINGS_KEPT = (
    "title",
    "description",
    "url",
    "timezone",
    "date_format",
    "time_format",
    "start_of_week",
    "language",
    "default_category",
    "posts_per_page",
    "show_on_front",
    "page_on_front",
    "page_for_posts",
    "default_comment_status",
    "default_ping_status",
    "site_icon",
    "site_logo",
    _ASSOCIATION_OPTION,
)


class ReadApi(Protocol):
    """Read-only REST operations the backup needs."""

    def get(self, path: str, params: Mapping[str, str]) -> Any: ...

    def download(self, url: str) -> bytes: ...


class BackupError(RuntimeError):
    """The snapshot could not be completed; the previous one is left in place."""


def pick(item: Mapping[str, Any], fields: Mapping[str, Sequence[str]]) -> dict[str, Any]:
    """Keeps the listed fields of a REST item; a field the item lacks is left out."""
    picked: dict[str, Any] = {}
    for key, path in fields.items():
        value: Any = item
        for step in path:
            if not isinstance(value, Mapping) or step not in value:
                break
            value = value[step]
        else:
            picked[key] = value
    return picked


def upload_path(source_url: str) -> PurePosixPath:
    """Returns where an upload sits under wp-content/uploads, such as 2026/10/statuts.pdf, so same-named files from
    different months stay apart.

    Raises:
        BackupError: The URL is outside the uploads, or its path climbs out of them.
    """
    _, marker, relative = urllib.parse.urlsplit(source_url).path.partition("/wp-content/uploads/")
    path = PurePosixPath(relative)
    if not marker or not path.parts or any(part in ("", ".", "..") for part in path.parts):
        raise BackupError(f"not a plain upload URL: {source_url!r}")
    return path


class Backup:
    """Writes the site's content, settings and uploads under one directory, replacing the previous snapshot."""

    def __init__(self, api: ReadApi, target: Path, log: logging.Logger) -> None:
        self._api = api
        self._target = target
        self._log = log

    def run(self) -> None:
        """Builds the snapshot aside, then swaps it in, so a failed run never leaves a partial one.

        Raises:
            BackupError: A response is not what the REST API returns, or an upload has no file name.
            WpApiError: A request failed.
        """
        self._target.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=self._target.parent) as staging:
            snapshot = Path(staging) / "snapshot"
            self._write(snapshot)
            if self._target.exists():
                shutil.rmtree(self._target)
            snapshot.rename(self._target)
        self._log.info("backup written", extra={"payload": {"target": str(self._target)}})

    def _write(self, snapshot: Path) -> None:
        for kind in ("pages", "posts"):
            for entry in self._all(f"/wp/v2/{kind}", {"status": _LIVE_STATUSES}):
                _write_json(snapshot / kind / f"{entry['slug'] or entry['id']}.json", pick(entry, _ENTRY_FIELDS))
        for menu in self._all("/wp/v2/navigation", {"status": _LIVE_STATUSES}):
            _write_json(snapshot / "navigation" / f"{menu['id']}.json", pick(menu, _NAVIGATION_FIELDS))
        _write_json(snapshot / "categories.json", [pick(category, _CATEGORY_FIELDS) for category in self._all("/wp/v2/categories", {})])
        _write_json(snapshot / "plugins.json", [pick(plugin, _PLUGIN_FIELDS) for plugin in self._api.get("/wp/v2/plugins", {"context": "edit"})])
        _write_json(snapshot / "themes.json", [pick(theme, _THEME_FIELDS) for theme in self._api.get("/wp/v2/themes", {"context": "edit"})])
        settings = self._api.get("/wp/v2/settings", {})
        kept = {key: settings[key] for key in _SETTINGS_KEPT if key in settings}
        if _ASSOCIATION_OPTION in kept:
            kept[_ASSOCIATION_OPTION] = option_values(kept[_ASSOCIATION_OPTION])
        _write_json(snapshot / "settings.json", kept)
        self._write_media(snapshot)

    def _write_media(self, snapshot: Path) -> None:
        records = []
        for item in self._all("/wp/v2/media", {}):
            record = pick(item, _MEDIA_FIELDS)
            relative = PurePosixPath("media") / upload_path(record["source_url"])
            (snapshot / relative).parent.mkdir(parents=True, exist_ok=True)
            (snapshot / relative).write_bytes(self._api.download(record["source_url"]))
            records.append(record | {"file": str(relative)})
        _write_json(snapshot / "media.json", records)

    def _all(self, path: str, params: Mapping[str, str]) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        for page in range(1, _MAX_PAGES + 1):
            try:
                batch = self._api.get(path, {**params, "context": "edit", "per_page": str(_PER_PAGE), "page": str(page)})
            except WpApiError as error:
                # A full last page leads to one more request, which WordPress answers 400 rest_*_invalid_page_number.
                if page > 1 and error.status == 400 and "invalid_page_number" in str(error):
                    return items
                raise
            if not isinstance(batch, list):
                raise BackupError(f"{path} page {page} is not a list")
            items.extend(batch)
            if len(batch) < _PER_PAGE:
                return items
        raise BackupError(f"{path} still has items after {_MAX_PAGES} pages")


def _write_json(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    # Sorted keys and a final newline keep each snapshot's diff limited to what changed on the site.
    path.write_text(json.dumps(data, ensure_ascii=False, indent="\t", sort_keys=True) + "\n", encoding="utf-8")
