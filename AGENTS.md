# HTML 航空知识静态站点部署规范

## 部署目标

- 服务器地址：`62.234.154.198`
- SSH 用户：`ubuntu`
- SSH 端口：`22`
- 线上目录：`/var/www/static-site`
- 备份目录：`/var/backups/static-site`
- SSH 私钥来源：Vault KV v2 路径 `secret/tencent/sshkey/198` 的 `privatekey` 字段
- 本项目是静态 HTML 站点，部署使用 SSH/SCP，不使用 `tccli scf`

## 允许部署的文件

仅允许上传和覆盖以下文件：

- `index.html`
- `index-pro.html`
- `answer-images.js`

上述文件的本地可部署成果物统一位于 `html/artifacts/`，上传到远程 `/tmp` 和
`/var/www/static-site` 时仍使用原文件名，不得把本地目录层级带到线上。

不得上传、覆盖或删除其他远程文件，包括但不限于：

- `asfc-50.html`
- `static-site.conf`
- 已有的 `.bak` 文件
- 未经用户明确指定的任何其他文件

用户只指定部署其中一个文件时，只处理该文件，不得顺带部署另一个文件。

## SSH 私钥安全

- 每次部署时从 Vault 动态读取私钥，不得把私钥提交到仓库。
- 私钥只能写入 `mktemp` 创建的临时文件，并立即设置为 `0600` 权限。
- 命令结束时必须通过 `trap` 删除临时私钥和临时 `known_hosts`。
- 日志中不得输出私钥、公钥正文、Vault Token 或其他凭据。
- SSH 必须启用 `BatchMode=yes` 和 `IdentitiesOnly=yes`，不得回退到密码登录。

## 强制备份规则

每次上传前，必须先备份本次将被覆盖的线上文件。即使本地文件与线上文件内容相同，也不得跳过备份。

- 备份必须存放在独立目录 `/var/backups/static-site`，不得存入线上目录。
- 备份文件名格式：`原文件名.YYYYMMDDHHMMSS`。
- 时间戳为年月日时分秒，共 14 位，例如：
  - `index.html.20260726153045`
  - `index-pro.html.20260726153045`
  - `answer-images.js.20260726153045`
- 同一部署批次的文件必须使用同一个时间戳。
- 只备份本次准备上传的文件。
- 必须确认线上源文件存在、备份命令成功且备份文件非空。
- 任一备份失败时，必须立即终止部署，不得继续执行 SCP 或覆盖操作。

## 部署顺序

必须严格按以下顺序执行：

1. 确认本地待部署文件存在，并计算 SHA-256。
2. 通过 `ubuntu@62.234.154.198` 检查目标目录可访问。
3. 在 `/var/backups/static-site` 创建本次文件备份并验证备份成功。
4. 备份成功后，才可将文件上传至远程 `/tmp` 暂存路径。
5. 比较本地文件与远程暂存文件的 SHA-256，必须完全一致。
6. 使用 `sudo install -o root -g root -m 0644` 将暂存文件写入线上目录。
7. 再次核对线上文件 SHA-256 与本地文件一致。
8. 删除远程暂存文件。
9. 使用 `curl` 拉取对应网页，验证网页端可用。
10. 输出备份文件路径、部署文件哈希和 HTTP 验证结果。

不得直接使用 SCP 覆盖 `/var/www/static-site` 中的线上文件。

## HTTP 验证

每次部署后都必须使用 `curl` 实际拉取公网页面：

- 部署 `index.html` 时验证：`http://62.234.154.198/`
- 部署 `index-pro.html` 时验证：`http://62.234.154.198/index-pro.html`
- 部署 `answer-images.js` 时验证：`http://62.234.154.198/answer-images.js`

参考命令：

```bash
curl -fsS --max-time 20 \
  -o /dev/null \
  -w 'http_status=%{http_code}\n' \
  http://62.234.154.198/
```

只有 `curl` 成功拉取页面且 HTTP 状态为成功状态时，才能报告部署完成。不得只根据 SSH、SCP 或远程文件存在判断网页可用。

## 失败与回滚

- 上传、哈希校验、文件替换或 HTTP 验证任一步失败，都必须将部署标记为失败。
- 如果线上文件已经被替换，必须使用本次部署生成的时间戳备份立即回滚。
- 回滚后应再次使用 `curl` 拉取页面，确认旧版本恢复可用。
- 回滚只恢复本次部署涉及的文件，不得影响其他线上文件。
- 无论成功或失败，都必须清理 `/tmp` 中的上传暂存文件和本地临时私钥。

## Nginx 边界

- 仅替换 `index.html`、`index-pro.html` 或 `answer-images.js` 时，不需要重启或重新加载 Nginx。
- 不得在普通 HTML 部署中修改 `static-site.conf`。
- 除非用户明确要求部署 Nginx 配置，否则不得执行配置覆盖或 `systemctl reload nginx`。
