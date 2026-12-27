"""Composition root: reads credentials from the environment and seeds the site (see Deployer for every step).

Usage: bin/deploy-site [--overwrite]
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from site_deploy.deployer import Deployer
from site_deploy.runtime import build_logger, client_from_environment

_CONTENT_DIR = Path(__file__).resolve().parent.parent / "content"


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed the WordPress site from content/site.json.")
    parser.add_argument("--overwrite", action="store_true", help="rewrite pages that are already published")
    args = parser.parse_args()

    log = build_logger()
    client = client_from_environment()
    manifest = json.loads((_CONTENT_DIR / "site.json").read_text(encoding="utf-8"))
    failures = Deployer(client, _CONTENT_DIR, log).run(manifest, args.overwrite)

    if failures:
        log.error("deploy finished with failures", extra={"payload": {"count": len(failures), "items": [f"{f.step}:{f.item}" for f in failures]}})
        return 1
    log.info("deploy finished", extra={"payload": {}})
    return 0


if __name__ == "__main__":
    sys.exit(main())
