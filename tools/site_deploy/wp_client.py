"""Minimal WordPress REST client over urllib (no third-party dependency)."""

from __future__ import annotations

import http.client
import json
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Mapping, NoReturn


class WpApiError(RuntimeError):
    """A REST call failed; carries the request and the server's answer."""

    def __init__(self, method: str, path: str, status: int | None, detail: str) -> None:
        super().__init__(f"{method} {path} failed ({status}): {detail}")
        self.method = method
        self.path = path
        self.status = status


class _RefuseRedirects(urllib.request.HTTPRedirectHandler):
    # urllib would replay the Authorization header to the new host and turn a POST into a body-less GET.
    def redirect_request(self, req: urllib.request.Request, fp: Any, code: int, msg: str, headers: Any, newurl: str) -> NoReturn:
        raise urllib.error.HTTPError(req.full_url, code, f"unexpected redirect to {newurl}", headers, fp)


class WpClient:
    """Sends authenticated JSON requests to one site's REST API."""

    def __init__(self, site_url: str, authorization: str, timeout_s: float) -> None:
        """
        Args:
            site_url: Site root, without trailing slash.
            authorization: Full Authorization header value; never logged.
            timeout_s: Per-request timeout.
        """
        self._site = urllib.parse.urlsplit(site_url)
        self._base = f"{site_url}/wp-json"
        self._authorization = authorization
        self._timeout_s = timeout_s
        self._opener = urllib.request.build_opener(_RefuseRedirects)

    def get(self, path: str, params: Mapping[str, str]) -> Any:
        query = urllib.parse.urlencode(params)
        return self._send("GET", f"{path}?{query}" if query else path, None, {})

    def post(self, path: str, body: Mapping[str, Any]) -> Any:
        data = json.dumps(body).encode()
        return self._send("POST", path, data, {"Content-Type": "application/json"})

    def delete(self, path: str) -> Any:
        return self._send("DELETE", path, None, {})

    def upload(self, path: str, filename: str, data: bytes, mime: str) -> Any:
        headers = {
            "Content-Type": mime,
            "Content-Disposition": f'attachment; filename="{filename}"',
        }
        return self._send("POST", path, data, headers)

    def download(self, url: str) -> bytes:
        """Fetches one public file of the site, such as an upload, without credentials.

        Raises:
            ValueError: The URL points outside the site.
            WpApiError: The server refused or did not answer.
        """
        target = urllib.parse.urlsplit(url)
        if (target.scheme, target.netloc) != (self._site.scheme, self._site.netloc):
            raise ValueError(f"refusing to download from outside the site: {url!r}")
        try:
            with self._opener.open(urllib.request.Request(url, method="GET"), timeout=self._timeout_s) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            with error:
                raise WpApiError("GET", target.path, error.code, error.msg) from error
        except (urllib.error.URLError, TimeoutError, http.client.HTTPException) as error:
            raise WpApiError("GET", target.path, None, f"{type(error).__name__}: {error}") from error

    def _send(self, method: str, path: str, data: bytes | None, headers: Mapping[str, str]) -> Any:
        request = urllib.request.Request(
            f"{self._base}{path}",
            data=data,
            method=method,
            headers={**headers, "Authorization": self._authorization, "Accept": "application/json"},
        )
        try:
            with self._opener.open(request, timeout=self._timeout_s) as response:
                status, body = response.status, response.read()
        except urllib.error.HTTPError as error:
            # The error holds the open response; unclosed, its socket lives until the garbage collector reaches it.
            with error:
                detail = error.msg if 300 <= error.code < 400 else error.read(500).decode(errors="replace")
            raise WpApiError(method, path, error.code, detail) from error
        except urllib.error.URLError as error:
            raise WpApiError(method, path, None, str(error.reason)) from error
        except (TimeoutError, http.client.HTTPException) as error:
            raise WpApiError(method, path, None, f"{type(error).__name__}: {error}") from error
        return self._decode(method, path, status, body)

    @staticmethod
    def _decode(method: str, path: str, status: int, body: bytes) -> Any:
        # Every endpoint used here answers with a JSON document; anything else is a proxy or PHP error page.
        try:
            return json.loads(body)
        except json.JSONDecodeError as error:
            raise WpApiError(method, path, status, f"expected JSON, got {body[:120]!r}") from error
