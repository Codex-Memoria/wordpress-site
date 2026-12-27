import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from site_deploy.content import render_tokens

ROOT = Path(__file__).parents[1]
BLOCK_COMMENT = re.compile(
    r"<!--\s+(?P<closer>/)?wp:(?P<name>[a-z][a-z0-9/-]*)\s+(?:(?P<attrs>\{.*?\})\s+)?(?P<void>/)?-->", re.S
)
OPENING_TAG = re.compile(r"\s*<(?P<tag>[a-z][a-z0-9]*)(?P<attributes>[^>]*)>")
CLASS_ATTRIBUTE = re.compile(r'\sclass="(?P<classes>[^"]*)"')
MARKUP_TAG = re.compile(r"<[^>]*>")
PATTERN_HEADER_FIELD = re.compile(r"^ \* (?P<key>[A-Z][A-Za-z ]+): (?P<value>.+)$", re.M)


@dataclass
class Block:
    name: str
    attrs: dict[str, Any]
    tag: str = ""
    classes: frozenset[str] = frozenset()
    html: str = ""
    children: list["Block"] = field(default_factory=list)

    @property
    def text(self) -> str:
        return " ".join(MARKUP_TAG.sub(" ", self.html).split())


def parse_blocks(markup: str) -> list[Block]:
    """Builds the block tree from the delimiter comments, keeping each block's saved wrapper tag, classes and inner markup."""
    root = Block("root", {})
    stack = [(root, 0)]
    for match in BLOCK_COMMENT.finditer(markup):
        if match["closer"]:
            block, start = stack.pop()
            block.html = markup[start : match.start()]
            continue
        name = match["name"] if "/" in match["name"] else f"core/{match['name']}"
        block = Block(name, json.loads(match["attrs"] or "{}"))
        wrapper = None if match["void"] else OPENING_TAG.match(markup, match.end())
        if wrapper:
            classes = CLASS_ATTRIBUTE.search(wrapper["attributes"])
            block.tag = wrapper["tag"]
            block.classes = frozenset(classes["classes"].split() if classes else ())
        stack[-1][0].children.append(block)
        if not match["void"]:
            stack.append((block, match.end()))
    return root.children


def descendants(block: Block) -> list[Block]:
    return [child for direct in block.children for child in (direct, *descendants(direct))]


def placeholder_page_ids() -> dict[str, int]:
    manifest = json.loads((ROOT / "content" / "site.json").read_text(encoding="utf-8"))
    return {page["slug"]: index for index, page in enumerate(manifest["pages"], start=1)}


def blocks_of(path: Path) -> list[Block]:
    # Page contents hold {{page:slug}} tokens inside block attributes until the deploy tool renders them.
    return parse_blocks(render_tokens(path.read_text(encoding="utf-8"), placeholder_page_ids()))


def every_block(path: Path) -> list[Block]:
    return [block for top in blocks_of(path) for block in (top, *descendants(top))]


def class_names(block: Block) -> list[str]:
    return block.attrs.get("className", "").split()


def pattern_header(path: Path) -> dict[str, str]:
    """Reads the header fields WordPress registers a theme pattern from: Title, Slug, Categories, Description..."""
    return dict(PATTERN_HEADER_FIELD.findall(path.read_text(encoding="utf-8")))
