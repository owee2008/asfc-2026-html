# 专业版 OSS 同步部署说明

## 1. 创建 OSS 资源

在阿里云北京地域创建私有 Bucket：

- 首选名称：`asfc2026-aviation-quiz-records`
- 名称占用：`asfc2026-aviation-quiz-records-<账号ID末6位>`
- 地域：`cn-beijing`
- 存储类型：标准存储、本地冗余
- 版本控制：开启

创建独立 RAM 程序用户，把 `oss-ram-policy.json` 中的 `__OSS_BUCKET__`
替换成实际 Bucket 后授权。不得授予 `AliyunOSSFullAccess`。

在 Bucket CORS 中应用 `oss-cors.xml`。浏览器只能从
`http://62.234.154.198` 对预签名 URL 发出 GET、PUT、HEAD。

## 2. 准备共享口令

不要把口令写进聊天、Git 或 shell 历史。可在服务器 root 会话中生成一次：

```bash
umask 077
openssl rand -base64 32 | tr -d '\n' > /root/aviation-sync-token.once
sha256sum /root/aviation-sync-token.once
```

把明文保存进个人密码管理器，把 SHA-256 摘要填入 `service.env`。确认保存后删除
`/root/aviation-sync-token.once`。例如摘要必须是 64 位十六进制，不包含文件名。

## 3. 安装后端

将仓库中的 `server/` 与 `deploy/` 上传到服务器临时发布目录，然后：

```bash
sudo bash deploy/install-backend.sh /tmp/aviation-oss-release
```

首次执行会以退出码 2 停止，因为尚无凭据文件。复制
`aviation-oss-sync.env.example` 为 `/etc/aviation-quiz-sync/service.env`，
填入专用 RAM AccessKey、实际 Bucket 和口令摘要，设置：

```bash
sudo chown root:root /etc/aviation-quiz-sync/service.env
sudo chmod 0600 /etc/aviation-quiz-sync/service.env
```

再次运行安装脚本。成功证据包括：

```text
{"status":"ok"}
```

## 4. 接入 Nginx

安装脚本会写入：

- `/etc/nginx/conf.d/aviation-quiz-sync-rate.conf`
- `/etc/nginx/snippets/aviation-quiz-sync-location.conf`

备份当前站点配置后，在提供 `index-pro.html` 的同一个 `server` 块中加入：

```nginx
include /etc/nginx/snippets/aviation-quiz-sync-location.conf;
```

如果现有 `server` 块用下列规则全局限制方法：

```nginx
if ($request_method !~ ^(GET|HEAD)$) {
    return 405;
}
```

必须把它替换为：

```nginx
if ($aviation_quiz_method_blocked) {
    return 405;
}
```

`nginx-rate-limit.conf` 中的 `map` 仍会拒绝所有其他 POST，仅允许
`POST /api/aviation-quiz/sync-ticket`。不要直接删除原有方法限制。

必须先验证再 reload：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

接口验证：

```bash
curl -fsS http://62.234.154.198/api/aviation-quiz/health
curl -i -X POST http://62.234.154.198/api/aviation-quiz/sync-ticket
```

第二条不带口令必须返回 `401`。真实口令测试应在不会记录命令历史的安全终端中进行。

## 5. 发布专业版

只发布 `artifacts/index-pro.html`，不得顺带发布基础版或 `answer-images.js`。
发布必须遵守仓库 `AGENTS.md`：

1. 计算本地 SHA-256。
2. 备份线上 `/var/www/static-site/index-pro.html` 到独立备份目录。
3. 上传 `/tmp` 后校验哈希。
4. 使用 `sudo install -o root -g root -m 0644` 替换。
5. 再次校验线上哈希并删除暂存文件。
6. `curl` 验证 `http://62.234.154.198/index-pro.html`。
7. 任一步失败且已替换线上文件时，立即用本批次备份回滚。

## 6. 回滚

- 专业版页面：按 `AGENTS.md` 恢复本次时间戳备份。
- Nginx：恢复修改前的站点配置，执行 `nginx -t` 后 reload。
- 后端：从 `/var/backups/aviation-quiz-sync/<时间戳>/` 恢复对应文件并重启服务。
- OSS 数据：从 Bucket 版本列表中恢复 `aviation-quiz/records.json` 的上一版本。
