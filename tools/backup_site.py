"""Composition root: reads credentials from the environment and snapshots the site into backups/ (see Backup).

Usage: bin/backup-site
"""

from __future__ import annotations

import sys
from pathlib import Path

from site_deploy.backup import Backup
from site_deploy.runtime import build_logger, client_from_environment

_TARGET = Path(__file__).resolve().parent.parent / "backups"


def main() -> int:
    Backup(client_from_environment(), _TARGET, build_logger()).run()
    return 0


if __name__ == "__main__":
    sys.exit(main())
