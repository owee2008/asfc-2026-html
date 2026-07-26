"""航空知识专业版 OSS 预签名服务。

浏览器只取得 5 分钟有效的固定对象 GET/PUT URL，AccessKey Secret 始终留在服务器。
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
from dataclasses import dataclass
from datetime import timedelta
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import alibabacloud_oss_v2 as oss


@dataclass(frozen=True)
class ServiceConfig:
    """从 systemd 环境文件读取服务配置，避免凭据进入代码或 Git。"""

    bucket: str
    region: str
    endpoint: str
    access_key_id: str
    access_key_secret: str
    sync_token_sha256: str
    object_key: str = "aviation-quiz/records.json"
    expires_seconds: int = 300
    listen_host: str = "127.0.0.1"
    listen_port: int = 8765

    @classmethod
    def from_env(cls) -> "ServiceConfig":
        required = {
            "bucket": "OSS_BUCKET",
            "region": "OSS_REGION",
            "endpoint": "OSS_ENDPOINT",
            "access_key_id": "OSS_ACCESS_KEY_ID",
            "access_key_secret": "OSS_ACCESS_KEY_SECRET",
            "sync_token_sha256": "AVIATION_SYNC_TOKEN_SHA256",
        }
        values: dict[str, str] = {}
        missing: list[str] = []
        for field_name, env_name in required.items():
            value = os.environ.get(env_name, "").strip()
            if value:
                values[field_name] = value
            else:
                missing.append(env_name)
        if missing:
            raise ValueError(f"缺少环境变量：{', '.join(missing)}")

        digest = values["sync_token_sha256"].lower()
        if len(digest) != 64 or any(char not in "0123456789abcdef" for char in digest):
            raise ValueError("AVIATION_SYNC_TOKEN_SHA256 必须是 64 位十六进制 SHA-256")

        expires_seconds = int(os.environ.get("AVIATION_SIGNED_URL_TTL", "300"))
        listen_host = os.environ.get("AVIATION_LISTEN_HOST", "127.0.0.1")
        listen_port = int(os.environ.get("AVIATION_LISTEN_PORT", "8765"))
        if not 60 <= expires_seconds <= 900:
            raise ValueError("AVIATION_SIGNED_URL_TTL 必须在 60～900 秒之间")
        if listen_host not in {"127.0.0.1", "::1"}:
            raise ValueError("AVIATION_LISTEN_HOST 只能使用回环地址")
        if not 1 <= listen_port <= 65_535:
            raise ValueError("AVIATION_LISTEN_PORT 必须是有效端口")

        return cls(
            **values,
            expires_seconds=expires_seconds,
            listen_host=listen_host,
            listen_port=listen_port,
        )


class TicketService:
    """校验共享口令并为唯一允许的记录对象生成签名。"""

    def __init__(self, config: ServiceConfig) -> None:
        self.config = config
        credentials = oss.credentials.StaticCredentialsProvider(
            access_key_id=config.access_key_id,
            access_key_secret=config.access_key_secret,
        )
        sdk_config = oss.config.load_default()
        sdk_config.credentials_provider = credentials
        sdk_config.region = config.region
        sdk_config.endpoint = config.endpoint
        self.client = oss.Client(sdk_config)

    def is_authorized(self, authorization: str | None) -> bool:
        prefix = "Bearer "
        if not authorization or not authorization.startswith(prefix):
            return False
        token = authorization[len(prefix) :]
        actual = hashlib.sha256(token.encode("utf-8")).hexdigest()
        return hmac.compare_digest(actual, self.config.sync_token_sha256)

    def create_ticket(self) -> dict[str, Any]:
        expires = timedelta(seconds=self.config.expires_seconds)
        get_result = self.client.presign(
            oss.GetObjectRequest(
                bucket=self.config.bucket,
                key=self.config.object_key,
            ),
            expires=expires,
        )
        put_result = self.client.presign(
            oss.PutObjectRequest(
                bucket=self.config.bucket,
                key=self.config.object_key,
                content_type="application/json",
            ),
            expires=expires,
        )
        return {
            "objectKey": self.config.object_key,
            "downloadUrl": get_result.url,
            "uploadUrl": put_result.url,
            "uploadHeaders": dict(put_result.signed_headers or {}),
            "expiresAt": put_result.expiration.isoformat(),
        }


class SyncRequestHandler(BaseHTTPRequestHandler):
    """仅暴露健康检查和同步票据两个固定路由。"""

    ticket_service: TicketService
    server_version = "AviationOssSync/1.0"
    sys_version = ""

    def _write_json(self, status: HTTPStatus, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def _reject_body(self) -> bool:
        """签名接口不接收参数，防止客户端借请求体指定其他 Bucket 或对象。

        例如请求带 ``{"objectKey":"other/private.json"}`` 时返回 400，
        服务端不会解析或使用该字段。
        """

        raw_length = self.headers.get("Content-Length", "0")
        try:
            content_length = int(raw_length)
        except ValueError:
            self._write_json(HTTPStatus.BAD_REQUEST, {"error": "invalid_content_length"})
            return True
        if content_length > 0:
            self.rfile.read(min(content_length, 65_536))
            self._write_json(HTTPStatus.BAD_REQUEST, {"error": "request_body_not_allowed"})
            return True
        return False

    def do_GET(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler 固定方法名
        if self.path == "/api/aviation-quiz/health":
            self._write_json(HTTPStatus.OK, {"status": "ok"})
            return
        self._write_json(HTTPStatus.NOT_FOUND, {"error": "not_found"})

    def do_POST(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler 固定方法名
        if self.path != "/api/aviation-quiz/sync-ticket":
            self._write_json(HTTPStatus.NOT_FOUND, {"error": "not_found"})
            return
        if self._reject_body():
            return
        if not self.ticket_service.is_authorized(self.headers.get("Authorization")):
            self._write_json(HTTPStatus.UNAUTHORIZED, {"error": "unauthorized"})
            return
        try:
            ticket = self.ticket_service.create_ticket()
        except Exception as error:
            # OSS SDK 的异常详情可能包含 endpoint、RequestId 等内部信息，只写服务端日志，
            # 对浏览器统一返回固定错误，避免页面或代理日志泄漏配置。
            self.log_error("failed to create OSS presigned ticket: %s", type(error).__name__)
            self._write_json(HTTPStatus.BAD_GATEWAY, {"error": "ticket_unavailable"})
            return
        self._write_json(HTTPStatus.OK, ticket)

    def do_OPTIONS(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler 固定方法名
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Allow", "GET, POST, OPTIONS")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, format_string: str, *args: Any) -> None:
        """沿用标准访问日志，但请求头和口令从不进入日志格式。"""

        super().log_message(format_string, *args)


def build_handler(ticket_service: TicketService) -> type[SyncRequestHandler]:
    """为标准库 HTTPServer 绑定依赖，测试时可注入假的签名服务。"""

    return type(
        "ConfiguredSyncRequestHandler",
        (SyncRequestHandler,),
        {"ticket_service": ticket_service},
    )


def run(config: ServiceConfig | None = None) -> None:
    active_config = config or ServiceConfig.from_env()
    ticket_service = TicketService(active_config)
    server = ThreadingHTTPServer(
        (active_config.listen_host, active_config.listen_port),
        build_handler(ticket_service),
    )
    print(
        f"航空知识 OSS 签名服务监听 "
        f"http://{active_config.listen_host}:{active_config.listen_port}",
        flush=True,
    )
    server.serve_forever()


if __name__ == "__main__":
    run()
