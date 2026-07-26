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
