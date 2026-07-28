# HTML 站点脚本与成果物

本目录只保存 HTML 生成脚本、可部署页面、图床地址映射及其配套说明。项目根目录中的
TSV、TXT、XLSX、DOCX 和 PDF 是既有题目数据来源，整理本目录时不得移动或改写。

目录结构：

```text
html/
├── AGENTS.md   # 静态站点部署规范
├── DESIGN.md   # 页面设计与交互约束
├── 图片图床地址.json  # 题号与 HTTPS 题图地址映射
├── artifacts/  # 可部署页面与 answer-images.js
├── server/     # 专业版 OSS 预签名服务、测试和本机验收服务
├── deploy/     # RAM/CORS、systemd、Nginx 与服务器安装模板
└── scripts/    # HTML 生成及校验脚本
```

## 图片图床地址

`图片图床地址.json` 是 HTML 题图的唯一图床地址清单。键是题号，值是按页面展示顺序排列的 HTTPS URL 数组。

例如，题目 `61-17` 只有一张图：

```json
{
  "61-17": [
    "https://img.example.com/61-17.png"
  ]
}
```

生成基础版和专业版页面：

```bash
node html/scripts/generate_html_with_image_urls.mjs
node html/scripts/generate_html_with_image_urls.mjs \
  --input html/artifacts/index-pro.html \
  --output html/artifacts/index-pro.html
```

第一条命令默认原地更新 `html/artifacts/index.html`，第二条命令原地更新
`html/artifacts/index-pro.html`。题库或图片变化时必须依次生成两版，避免两个独立页面的数据不一致。
也可以先生成到临时页面检查：

```bash
node html/scripts/generate_html_with_image_urls.mjs \
  --input html/artifacts/index.html \
  --output /tmp/航空知识-index.html \
  --images html/图片图床地址.json
```

写入 HTML 前会一次性检查：

- 原页面所有带图题目都必须出现在地址清单中；
- 每道题至少填写一个地址，且图片数量与原题一致；
- 地址必须是有效的 HTTPS URL，不接受 Base64；
- 图床地址必须能在 10 秒内返回成功的 HTTP 状态；
- 题号必须真实存在，不允许多个题图误用同一个 URL；
- JSON 或 HTML 题库格式错误时不覆盖输出文件。

仅在离线调试时，可以跳过远程可访问性检查；题号、数量、URL 格式等本地检查仍会执行：

```bash
node html/scripts/generate_html_with_image_urls.mjs --skip-remote-check
```

当前配置已通过本地完整性校验：页面共包含 293 题，图床清单覆盖 7 道带图题。
如果以后新增带图题但未补 URL，生成命令会在覆盖成果物前明确失败。

## 专业版版本号

专业版使用 `.bumpversion.toml` 维护独立的语义版本号，页面源码中的
`aviation-quiz-version` 元数据与菜单内的可见版本号会同步更新。例如发布一个
兼容性修复时执行：

```bash
bump-my-version bump patch
```

可先使用 `bump-my-version bump patch --dry-run -vv` 检查替换结果。版本命令只修改
`artifacts/index-pro.html` 和配置中的当前版本，不修改基础版。

## 专业版 OSS 同步

只有 `artifacts/index-pro.html` 支持交卷后同步完整答题记录。页面先写入
`localStorage`，再用共享口令向 `/api/aviation-quiz/sync-ticket` 申请短期
GET/PUT URL；基础版不会读取口令或调用该接口。

需要验证答题流程但不想污染正式数据时，可在“菜单 → 同步设置”开启测试模式。
测试成绩和相关题尝试只在当前页面展示，不写入正式本地历史，也不会申请同步凭证
或上传云端；关闭测试模式后，后续交卷恢复正常保存与同步。

签名服务测试：

```bash
PYTHONPATH=/tmp/aviation-oss-deps \
PYTHONPYCACHEPREFIX=/tmp/aviation-oss-pycache \
python3 -m unittest discover -s server -p 'test_*.py' -v
```

本机浏览器验收可运行：

```bash
python3 server/mock_sync_server.py
```

然后访问 `http://127.0.0.1:8010/artifacts/index-pro.html`，测试口令固定为
`integration-test-token`。模拟服务只在内存保存记录，不读取真实 RAM 凭据。
生产部署步骤见 `deploy/README.md`。
