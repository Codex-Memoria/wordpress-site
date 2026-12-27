import json
import socket
import threading
import unittest
import urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Callable

from site_deploy.wp_client import WpApiError, WpClient

Responder = Callable[[BaseHTTPRequestHandler], None]


class LocalServer:
    """HTTP server on a free local port, answering with the given responder and recording requests."""

    def __init__(self, responder: Responder) -> None:
        self.requests: list[dict[str, str | None]] = []
        server = self

        class Handler(BaseHTTPRequestHandler):
            def _handle(self) -> None:
                length = int(self.headers.get("Content-Length") or 0)
                body = self.rfile.read(length).decode() if length else ""
                server.requests.append({"method": self.command, "path": self.path, "auth": self.headers.get("Authorization"), "body": body})
                responder(self)

            do_GET = do_POST = do_DELETE = _handle

            def log_message(self, *args: object) -> None:
                pass

        self._httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self._httpd.server_address[1]}"
        self._thread = threading.Thread(target=self._httpd.serve_forever, daemon=True)

    def __enter__(self) -> "LocalServer":
        self._thread.start()
        return self

    def __exit__(self, *exc: object) -> None:
        self._httpd.shutdown()
        self._httpd.server_close()


def json_reply(status: int, payload: object) -> Responder:
    def respond(handler: BaseHTTPRequestHandler) -> None:
        data = json.dumps(payload).encode()
        handler.send_response(status)
        handler.send_header("Content-Type", "application/json")
        handler.send_header("Content-Length", str(len(data)))
        handler.end_headers()
        handler.wfile.write(data)

    return respond


def raw_reply(status: int, body: bytes, headers: dict[str, str]) -> Responder:
    def respond(handler: BaseHTTPRequestHandler) -> None:
        handler.send_response(status)
        for name, value in headers.items():
            handler.send_header(name, value)
        handler.send_header("Content-Length", str(len(body)))
        handler.end_headers()
        handler.wfile.write(body)

    return respond


AUTH = "Basic c2VjcmV0OnB3"


class WpClientTest(unittest.TestCase):
    def test_sends_json_with_the_authorization_header(self) -> None:
        with LocalServer(json_reply(200, {"id": 7})) as site:
            result = WpClient(site.url, AUTH, 5.0).post("/wp/v2/pages", {"title": "Accueil"})

        self.assertEqual(result, {"id": 7})
        self.assertEqual(site.requests[0]["path"], "/wp-json/wp/v2/pages")
        self.assertEqual(site.requests[0]["auth"], AUTH)
        self.assertEqual(json.loads(site.requests[0]["body"] or ""), {"title": "Accueil"})

    def test_encodes_query_parameters(self) -> None:
        with LocalServer(json_reply(200, [])) as site:
            WpClient(site.url, AUTH, 5.0).get("/wp/v2/pages", {"slug": "a,b", "status": "publish"})

        self.assertEqual(site.requests[0]["path"], "/wp-json/wp/v2/pages?slug=a%2Cb&status=publish")

    def test_refuses_redirects_and_keeps_credentials_on_the_site(self) -> None:
        with LocalServer(json_reply(200, {"stolen": True})) as other:
            with LocalServer(raw_reply(301, b"", {"Location": f"{other.url}/x"})) as site:
                for call in (lambda c: c.get("/wp/v2/settings", {}), lambda c: c.post("/wp/v2/settings", {"title": "x"})):
                    with self.assertRaises(WpApiError) as raised:
                        call(WpClient(site.url, AUTH, 5.0))
                    self.assertEqual(raised.exception.status, 301)
                    self.assertIn("redirect", str(raised.exception))

        self.assertEqual(other.requests, [])

    def test_downloads_a_site_file_without_credentials(self) -> None:
        with LocalServer(raw_reply(200, b"%PDF", {"Content-Type": "application/pdf"})) as site:
            data = WpClient(site.url, AUTH, 5.0).download(f"{site.url}/wp-content/uploads/statuts.pdf")

        self.assertEqual(data, b"%PDF")
        self.assertEqual((site.requests[0]["path"], site.requests[0]["auth"]), ("/wp-content/uploads/statuts.pdf", None))

    def test_refuses_to_download_from_another_host(self) -> None:
        with LocalServer(raw_reply(200, b"x", {})) as other:
            with self.assertRaises(ValueError):
                WpClient("https://codex-memoria.fr", AUTH, 5.0).download(f"{other.url}/file.pdf")

        self.assertEqual(other.requests, [])

    def test_reports_a_missing_file(self) -> None:
        with LocalServer(raw_reply(404, b"", {})) as site:
            with self.assertRaises(WpApiError) as raised:
                WpClient(site.url, AUTH, 5.0).download(f"{site.url}/wp-content/uploads/gone.pdf")

        self.assertEqual(raised.exception.status, 404)

    def test_closes_the_connection_of_a_failed_answer(self) -> None:
        # The error body outgrows the 500 bytes kept in the message, so reading it does not drain the connection.
        replies = {"redirect": raw_reply(301, b"", {"Location": "/elsewhere"}), "error": raw_reply(500, b"x" * 2000, {})}
        for name, reply in replies.items():
            with self.subTest(name), LocalServer(reply) as site:
                with self.assertRaises(WpApiError) as raised:
                    WpClient(site.url, AUTH, 5.0).get("/wp/v2/pages", {})

                answer = raised.exception.__cause__
                self.assertIsInstance(answer, urllib.error.HTTPError)
                self.assertTrue(answer.closed)

    def test_reports_http_errors_with_method_path_and_body(self) -> None:
        with LocalServer(json_reply(400, {"code": "rest_invalid_param"})) as site:
            with self.assertRaises(WpApiError) as raised:
                WpClient(site.url, AUTH, 5.0).post("/wp/v2/settings", {"language": "xx"})

        message = str(raised.exception)
        self.assertIn("POST /wp/v2/settings", message)
        self.assertIn("rest_invalid_param", message)
        self.assertIsNotNone(raised.exception.__cause__)

    def test_reports_a_non_json_body(self) -> None:
        with LocalServer(raw_reply(200, b"<html>maintenance</html>", {"Content-Type": "text/html"})) as site:
            with self.assertRaises(WpApiError) as raised:
                WpClient(site.url, AUTH, 5.0).get("/wp/v2/pages", {})

        self.assertIn("GET /wp/v2/pages", str(raised.exception))
        self.assertIsNotNone(raised.exception.__cause__)

    def test_reports_an_empty_body(self) -> None:
        with LocalServer(raw_reply(200, b"", {})) as site:
            with self.assertRaises(WpApiError):
                WpClient(site.url, AUTH, 5.0).delete("/wp/v2/pages/3")

    def test_reports_an_unreachable_site(self) -> None:
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            closed_port = probe.getsockname()[1]

        with self.assertRaises(WpApiError) as raised:
            WpClient(f"http://127.0.0.1:{closed_port}", AUTH, 5.0).get("/wp/v2/pages", {})

        self.assertIsNone(raised.exception.status)
        self.assertIsNotNone(raised.exception.__cause__)

    def test_reports_a_timeout(self) -> None:
        # A listening socket that never answers: the client gives up after timeout_s.
        with socket.socket() as silent:
            silent.bind(("127.0.0.1", 0))
            silent.listen()
            url = f"http://127.0.0.1:{silent.getsockname()[1]}"

            with self.assertRaises(WpApiError) as raised:
                WpClient(url, AUTH, 0.2).get("/wp/v2/pages", {})

        self.assertIn("GET /wp/v2/pages", str(raised.exception))
        self.assertIsNotNone(raised.exception.__cause__)


if __name__ == "__main__":
    unittest.main()
