"""Pure transformations of the content manifest into REST payloads."""

from __future__ import annotations

import json
import re
import urllib.parse
from typing import Any, Mapping, Sequence, TypeVar

_PAGE_TOKEN = re.compile(r"\{\{page:([a-z0-9-]+)\}\}")
# Unknown targets are written as bracketed placeholders in content, as in href="[URL]".
_PLACEHOLDER_HREF = re.compile(r'href="([^"]*\[[^"]*)"')
# Plain HTTP is only acceptable for a lab on this machine.
_LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})


_Spec = TypeVar("_Spec", bound=Mapping[str, Any])


class UnknownPageError(KeyError):
    """A token, menu entry or parent names a page slug absent from the manifest."""


class CyclicPagesError(ValueError):
    """Pages of the manifest name each other as parents, so none of them can be created first."""


class UnreadableOptionError(ValueError):
    """The site holds association values that its settings route does not return."""


def site_root(api_url: str) -> str:
    """Returns the site root of a REST endpoint URL.

    Args:
        api_url: Any URL under the site's /wp-json/ prefix.

    Raises:
        ValueError: The URL is not a REST URL, or sends credentials in clear text to a remote host.
    """
    root, separator, _ = api_url.partition("/wp-json/")
    if not separator:
        raise ValueError(f"not a WordPress REST URL: {api_url!r}")
    parsed = urllib.parse.urlsplit(root)
    if parsed.scheme != "https" and parsed.hostname not in _LOCAL_HOSTS:
        raise ValueError(f"refusing to send credentials over {parsed.scheme}: {root!r}")
    return root


def parents_first(specs: Sequence[_Spec]) -> list[_Spec]:
    """Orders page specs so each one follows its parent, keeping the manifest order otherwise.

    Args:
        specs: Page specs; "parent", when present, is the slug of another spec.

    Raises:
        UnknownPageError: A parent is missing from specs.
        CyclicPagesError: A page is its own ancestor.
    """
    by_slug = {spec["slug"]: spec for spec in specs}
    ordered: list[_Spec] = []
    placed: set[str] = set()
    for spec in specs:
        # Walks up to the first ancestor already placed, then places the branch from the top down.
        branch: list[_Spec] = []
        current: _Spec | None = spec
        while current is not None and current["slug"] not in placed:
            if any(item["slug"] == current["slug"] for item in branch):
                raise CyclicPagesError(f"page {current['slug']!r} is its own ancestor")
            branch.append(current)
            current = _parent_of(current, by_slug)
        ordered.extend(reversed(branch))
        placed.update(item["slug"] for item in branch)
    return ordered


def _parent_of(spec: _Spec, by_slug: Mapping[str, _Spec]) -> _Spec | None:
    parent = spec.get("parent")
    if parent is None:
        return None
    if parent not in by_slug:
        raise UnknownPageError(f"page {spec['slug']!r} names unknown parent {parent!r}")
    return by_slug[parent]


def render_tokens(markup: str, page_ids: Mapping[str, int]) -> str:
    """Replaces {{page:<slug>}} tokens with the page IDs.

    Raises:
        UnknownPageError: A token names a slug missing from page_ids.
    """

    def replace(match: re.Match[str]) -> str:
        slug = match.group(1)
        if slug not in page_ids:
            raise UnknownPageError(f"token names unknown page {slug!r}")
        return str(page_ids[slug])

    return _PAGE_TOKEN.sub(replace, markup)


def placeholder_links(markup: str) -> list[str]:
    """Returns the href values that still contain a [PLACEHOLDER], in document order."""
    return _PLACEHOLDER_HREF.findall(markup)


def navigation_markup(slugs: Sequence[str], pages: Mapping[str, tuple[int, str]]) -> str:
    """Builds the navigation block content for the given page slugs.

    Args:
        slugs: Menu entries, in display order.
        pages: Page ID and title by slug.

    Raises:
        UnknownPageError: An entry names a slug missing from pages.
    """
    links = []
    for slug in slugs:
        if slug not in pages:
            raise UnknownPageError(f"menu names unknown page {slug!r}")
        page_id, title = pages[slug]
        attributes = (
            f'{{"label":{_json_string(title)},"type":"page","id":{page_id},'
            f'"url":"/{slug}/","kind":"post-type"}}'
        )
        links.append(f"<!-- wp:navigation-link {attributes} /-->")
    return "\n".join(links)


def _json_string(value: str) -> str:
    # Block attributes live inside an HTML comment: "--", "<" and ">" must not appear raw.
    encoded = json.dumps(value, ensure_ascii=False)
    return encoded.replace("-", "\\u002d").replace("<", "\\u003c").replace(">", "\\u003e")


def option_values(option: object) -> dict[str, Any]:
    """Reads the association option from the settings route; PHP encodes an empty array as a JSON list.

    Raises:
        UnreadableOptionError: The route answers null, as WordPress does when the stored values break the option's
            schema: a field removed from the plugin is enough. Reading them as empty would overwrite them.
    """
    if isinstance(option, Mapping):
        return dict(option)
    if option == []:
        return {}
    raise UnreadableOptionError("the site does not return its association values: save Réglages › Association once in the admin")


def missing_values(held: Mapping[str, Any], wanted: Mapping[str, str]) -> dict[str, str]:
    """Returns the wanted values the site holds empty, leaving every value set on the site as it is."""
    return {key: value for key, value in wanted.items() if not held.get(key)}
