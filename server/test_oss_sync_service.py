"""OSS 预签名服务的无网络回归测试。"""

from __future__ import annotations

import hashlib
import http.client
import os
import threading
import unittest
from http.server import ThreadingHTTPServer
from unittest.mock import patch

from oss_sync_service import ServiceConfig, TicketService, build_handler


VALID_ENV = {
    "OSS_BUCKET": "asfc2026-aviation-quiz-records",
    "OSS_REGION": "cn-beijing",
    "OSS_ENDPOINT": "oss-cn-beijing.aliyuncs.com",
    "OSS_ACCESS_KEY_ID": "test-access-key-id",
    "OSS_ACCESS_KEY_SECRET": "test-access-key-secret",
    "AVIATION_SYNC_TOKEN_SHA256": hashlib.sha256(b"correct-token").hexdigest(),
}


class FakeTicketService:
    """模拟签名结果，例如前端应收到固定 records.json，而不是客户端传入的路径。"""

    def __init__(self) -> None:
        self.create_count = 0

    def is_authorized(self, authorization: str | None) -> bool:
        return authorization == "Bearer correct-token"

    def create_ticket(self) -> dict[str, object]:
        self.create_count += 1
        return {
            "objectKey": "aviation-quiz/records.json",
            "downloadUrl": "https://example.test/download",
            "uploadUrl": "https://example.test/upload",
            "uploadHeaders": {"Content-Type": "application/json"},
            "expiresAt": "2026-07-26T15:10:00+08:00",
        }


class ServiceConfigTests(unittest.TestCase):
    def test_loads_valid_environment(self) -> None:
        with patch.dict(os.environ, VALID_ENV, clear=True):
            config = ServiceConfig.from_env()
        self.assertEqual("cn-beijing", config.region)
        self.assertEqual("aviation-quiz/records.json", config.object_key)
        self.assertEqual(300, config.expires_seconds)

    def test_reports_all_missing_required_values(self) -> None:
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(ValueError, "OSS_BUCKET.*OSS_REGION"):
                ServiceConfig.from_env()

    def test_rejects_non_sha256_digest(self) -> None:
        invalid = {**VALID_ENV, "AVIATION_SYNC_TOKEN_SHA256": "not-a-digest"}
        with patch.dict(os.environ, invalid, clear=True):
            with self.assertRaisesRegex(ValueError, "64 位十六进制"):
                ServiceConfig.from_env()

    def test_rejects_public_bind_and_excessive_ticket_lifetime(self) -> None:
        public_bind = {**VALID_ENV, "AVIATION_LISTEN_HOST": "0.0.0.0"}
        with patch.dict(os.environ, public_bind, clear=True):
            with self.assertRaisesRegex(ValueError, "回环地址"):
                ServiceConfig.from_env()

        excessive_ttl = {**VALID_ENV, "AVIATION_SIGNED_URL_TTL": "3600"}
        with patch.dict(os.environ, excessive_ttl, clear=True):
            with self.assertRaisesRegex(ValueError, "60～900"):
                ServiceConfig.from_env()

    def test_uses_constant_digest_comparison_result(self) -> None:
        config = ServiceConfig(
            bucket="bucket",
            region="cn-beijing",
            endpoint="oss-cn-beijing.aliyuncs.com",
            access_key_id="id",
            access_key_secret="secret",
            sync_token_sha256=hashlib.sha256(b"correct-token").hexdigest(),
        )
        service = TicketService.__new__(TicketService)
        service.config = config
        self.assertTrue(service.is_authorized("Bearer correct-token"))
        self.assertFalse(service.is_authorized("Bearer wrong-token"))
        self.assertFalse(service.is_authorized(None))

    def test_real_sdk_generates_fixed_get_and_put_ticket_without_network(self) -> None:
        """预签名只执行本地加密，例如测试不会向 cn-beijing 发出真实请求。"""

        config = ServiceConfig(
            bucket="asfc2026-aviation-quiz-records",
            region="cn-beijing",
            endpoint="oss-cn-beijing.aliyuncs.com",
            access_key_id="test-access-key-id",
            access_key_secret="test-access-key-secret",
            sync_token_sha256=hashlib.sha256(b"correct-token").hexdigest(),
        )
        ticket = TicketService(config).create_ticket()
        self.assertEqual("aviation-quiz/records.json", ticket["objectKey"])
        self.assertTrue(str(ticket["downloadUrl"]).startswith("https://"))
        self.assertTrue(str(ticket["uploadUrl"]).startswith("https://"))
        self.assertIn("x-oss-signature", str(ticket["downloadUrl"]))
        signed_headers = {name.lower(): value for name, value in ticket["uploadHeaders"].items()}
        self.assertEqual("application/json", signed_headers["content-type"])
        self.assertIn("+00:00", str(ticket["expiresAt"]))


class HttpHandlerTests(unittest.TestCase):
    def setUp(self) -> None:
        self.ticket_service = FakeTicketService()
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), build_handler(self.ticket_service))
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)

    def request(
        self,
        method: str,
        path: str,
        *,
        body: str | None = None,
        token: str | None = None,
    ) -> tuple[int, str]:
        connection = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=2)
        headers = {}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        connection.request(method, path, body=body, headers=headers)
        response = connection.getresponse()
        payload = response.read().decode("utf-8")
        connection.close()
        return response.status, payload

    def test_health_is_public_and_minimal(self) -> None:
        status, payload = self.request("GET", "/api/aviation-quiz/health")
        self.assertEqual(200, status)
        self.assertEqual('{"status":"ok"}', payload)

    def test_ticket_requires_correct_bearer_token(self) -> None:
        self.assertEqual(401, self.request("POST", "/api/aviation-quiz/sync-ticket")[0])
        self.assertEqual(
            401,
            self.request("POST", "/api/aviation-quiz/sync-ticket", token="wrong-token")[0],
        )
        self.assertEqual(
            200,
            self.request("POST", "/api/aviation-quiz/sync-ticket", token="correct-token")[0],
        )
        self.assertEqual(1, self.ticket_service.create_count)

    def test_ticket_rejects_request_body(self) -> None:
        status, payload = self.request(
            "POST",
            "/api/aviation-quiz/sync-ticket",
            body='{"objectKey":"other/private.json"}',
            token="correct-token",
        )
        self.assertEqual(400, status)
        self.assertIn("request_body_not_allowed", payload)
        self.assertEqual(0, self.ticket_service.create_count)

    def test_unknown_route_returns_json_404(self) -> None:
        status, payload = self.request("GET", "/api/aviation-quiz/unknown")
        self.assertEqual(404, status)
        self.assertEqual('{"error":"not_found"}', payload)


if __name__ == "__main__":
    unittest.main()
