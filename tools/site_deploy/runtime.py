"""Shared wiring of the command-line tools: JSON logs on stderr and a REST client built from the environment."""

from __future__ import annotations

import base64
import json
import logging
import os
import sys

from .content import site_root
from .wp_client import WpClient

_TIMEOUT_S = 30.0


class _JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        return json.dumps({"level": record.levelname.lower(), "msg": record.getMessage(), **getattr(record, "payload", {})}, ensure_ascii=False)


def build_logger() -> logging.Logger:
    """Returns the logger that writes one JSON object per line on stderr."""
    handler = logging.StreamHandler(sys.stderr)
    handler.setFormatter(_JsonFormatter())
    log = logging.getLogger("site_deploy")
    log.addHandler(handler)
    log.setLevel(logging.INFO)
    return log


def client_from_environment() -> WpClient:
    """Builds the REST client from WP_API_URL, WP_API_USERNAME and WP_API_PASSWORD (bin/lib/load-wp-env.sh).

    Raises:
        KeyError: A variable is missing.
        ValueError: WP_API_URL is not a REST URL, or is plain HTTP on a remote host.
    """
    token = base64.b64encode(f"{os.environ['WP_API_USERNAME']}:{os.environ['WP_API_PASSWORD']}".encode()).decode()
    return WpClient(site_root(os.environ["WP_API_URL"]), f"Basic {token}", _TIMEOUT_S)
