"""本机浏览器验收服务器：模拟签名接口和 OSS 固定对象。

仅用于测试，不读取 RAM 凭据。示例口令固定为 ``integration-test-token``，
所有记录只保存在进程内存，服务停止后自动清空。
"""

from __future__ import annotations

import json
import mimetypes
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit


PROJECT_ROOT = Path(__file__).resolve().parent.parent
TEST_TOKEN = "integration-test-token"
MAX_RECORD_BYTES = 4 * 1024 * 1024


class MockSyncHandler(BaseHTTPRequestHandler):
    cloud_records: dict[str, Any] | None = None

    def _write_json(self, status: HTTPStatus, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _serve_file(self, relative_path: str) -> None:
        target = (PROJECT_ROOT / relative_path).resolve()
        if PROJECT_ROOT not in target.parents or not target.is_file():
            self._write_json(HTTPStatus.NOT_FOUND, {"error": "not_found"})
            return
        body = target.read_bytes()
        content_type = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", f"{content_type}; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802
        path = urlsplit(self.path).path
        if path == "/artifacts/index-pro.html":
            self._serve_file("artifacts/index-pro.html")
            return
        if path == "/artifacts/answer-images.js":
            self._serve_file("artifacts/answer-images.js")
            return
        if path == "/mock/records":
            if self.cloud_records is None:
                self._write_json(HTTPStatus.NOT_FOUND, {"error": "object_not_found"})
            else:
                self._write_json(HTTPStatus.OK, self.cloud_records)
            return
        if path == "/mock/state":
            self._write_json(
                HTTPStatus.OK,
                {"hasRecords": self.cloud_records is not None, "records": self.cloud_records},
            )
            return
        self._write_json(HTTPStatus.NOT_FOUND, {"error": "not_found"})

    def do_POST(self) -> None:  # noqa: N802
        if urlsplit(self.path).path != "/api/aviation-quiz/sync-ticket":
            self._write_json(HTTPStatus.NOT_FOUND, {"error": "not_found"})
            return
        if self.headers.get("Authorization") != f"Bearer {TEST_TOKEN}":
            self._write_json(HTTPStatus.UNAUTHORIZED, {"error": "unauthorized"})
            return
        host = self.headers.get("Host", "127.0.0.1:8010")
        base_url = f"http://{host}"
        self._write_json(
            HTTPStatus.OK,
            {
                "objectKey": "aviation-quiz/records.json",
                "downloadUrl": f"{base_url}/mock/records",
                "uploadUrl": f"{base_url}/mock/records",
                "uploadHeaders": {"Content-Type": "application/json"},
                "expiresAt": "2099-01-01T00:00:00+00:00",
            },
        )

    def do_PUT(self) -> None:  # noqa: N802
        if urlsplit(self.path).path != "/mock/records":
            self._write_json(HTTPStatus.NOT_FOUND, {"error": "not_found"})
            return
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._write_json(HTTPStatus.BAD_REQUEST, {"error": "invalid_length"})
            return
        if content_length <= 0 or content_length > MAX_RECORD_BYTES:
            self._write_json(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, {"error": "invalid_length"})
            return
        try:
            payload = json.loads(self.rfile.read(content_length))
        except (UnicodeDecodeError, json.JSONDecodeError):
            self._write_json(HTTPStatus.BAD_REQUEST, {"error": "invalid_json"})
            return
        if not isinstance(payload, dict):
            self._write_json(HTTPStatus.BAD_REQUEST, {"error": "invalid_records"})
            return
        type(self).cloud_records = payload
        self.send_response(HTTPStatus.OK)
        self.send_header("ETag", '"mock-records-etag"')
        self.send_header("Content-Length", "0")
        self.end_headers()


def run(port: int = 8010) -> None:
    server = ThreadingHTTPServer(("127.0.0.1", port), MockSyncHandler)
    print(f"本机同步验收服务：http://127.0.0.1:{port}/artifacts/index-pro.html", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    run()
