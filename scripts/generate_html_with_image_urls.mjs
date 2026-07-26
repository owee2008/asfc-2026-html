#!/usr/bin/env node

import { readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import process from "node:process";

const QUESTION_BANK_PREFIX = "const QUESTION_BANK = ";
const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function parseArguments(argv) {
  const options = {
    // 默认路径全部锚定项目根目录。例如从 /tmp 执行脚本时，仍会读取 html 目录中的
    // 图片图床地址.json，并原地更新 html/artifacts/index.html。
    input: resolve(PROJECT_ROOT, "html/artifacts/index.html"),
    output: resolve(PROJECT_ROOT, "html/artifacts/index.html"),
    images: resolve(PROJECT_ROOT, "html/图片图床地址.json"),
    skipRemoteCheck: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const name = argv[index];
    if (name === "--skip-remote-check") {
      options.skipRemoteCheck = true;
      continue;
    }
    if (!["--input", "--output", "--images"].includes(name)) {
      throw new Error(`不支持的参数：${name}`);
    }
    const value = argv[index + 1];
    if (!value) {
      throw new Error(`参数 ${name} 缺少文件路径`);
    }
    options[name.slice(2)] = value;
    index += 1;
  }
  return options;
}

function readQuestionBank(html) {
  const valueStart = html.indexOf(QUESTION_BANK_PREFIX);
  if (valueStart < 0) {
    throw new Error("输入 HTML 中没有找到 QUESTION_BANK");
  }

  const jsonStart = valueStart + QUESTION_BANK_PREFIX.length;
  const jsonEnd = html.indexOf("];", jsonStart);
  if (jsonEnd < 0) {
    throw new Error("QUESTION_BANK 数组没有正常结束");
  }

  const literal = html.slice(jsonStart, jsonEnd + 1);
  let questions;
  try {
    questions = JSON.parse(literal);
  } catch (error) {
    throw new Error(`QUESTION_BANK 不是有效 JSON：${error.message}`);
  }
  return { questions, jsonStart, jsonEnd: jsonEnd + 1 };
}

function validateAndApplyImages(questions, imageMap) {
  if (!imageMap || Array.isArray(imageMap) || typeof imageMap !== "object") {
    throw new Error("图片地址文件的顶层必须是“题号 -> URL 数组”的 JSON 对象");
  }

  const questionById = new Map(questions.map((question) => [question.id, question]));
  const requiredIds = questions
    .filter((question) => Array.isArray(question.images) && question.images.length > 0)
    .map((question) => question.id);
  const errors = [];
  const usedUrls = new Map();

  for (const id of requiredIds) {
    if (!(id in imageMap)) {
      errors.push(`题目 ${id} 原来包含图片，但地址文件中没有该题号`);
    }
  }

  for (const [id, urls] of Object.entries(imageMap)) {
    const question = questionById.get(id);
    if (!question) {
      errors.push(`图片地址文件包含不存在的题号 ${id}`);
      continue;
    }
    if (!Array.isArray(urls) || urls.length === 0) {
      errors.push(`题目 ${id} 至少需要填写 1 个图片 URL`);
      continue;
    }

    // 数据示例：一张题图写成 ["https://img.example.com/61-17.png"]。
    urls.forEach((url, imageIndex) => {
      const position = `${id} 第 ${imageIndex + 1} 张图`;
      if (typeof url !== "string" || !url.trim()) {
        errors.push(`${position}不是非空字符串`);
        return;
      }
      let parsed;
      try {
        parsed = new URL(url);
      } catch {
        errors.push(`${position}不是有效 URL：${url}`);
        return;
      }
      if (parsed.protocol !== "https:") {
        errors.push(`${position}必须使用 HTTPS 图床地址：${url}`);
      }
      if (url.startsWith("data:")) {
        errors.push(`${position}仍是 Base64，必须改为图床地址`);
      }
      if (usedUrls.has(url)) {
        errors.push(`${position}与 ${usedUrls.get(url)} 重复使用同一地址：${url}`);
      } else {
        usedUrls.set(url, position);
      }
    });

    if (question.images.length > 0 && question.images.length !== urls.length) {
      errors.push(
        `题目 ${id} 原有 ${question.images.length} 张图，地址文件却填写了 ${urls.length} 个 URL`,
      );
    }
  }

  if (errors.length > 0) {
    throw new Error(`图片地址校验失败（${errors.length} 项）：\n- ${errors.join("\n- ")}`);
  }

  for (const [id, urls] of Object.entries(imageMap)) {
    questionById.get(id).images = urls.map((url) => url.trim());
  }
}

async function validateRemoteImages(imageMap) {
  const entries = Object.entries(imageMap).flatMap(([id, urls]) =>
    urls.map((url, index) => ({ id, url, index })),
  );
  const failures = [];

  await Promise.all(
    entries.map(async ({ id, url, index }) => {
      try {
        // HEAD 不下载图片正文；10 秒仍未响应就按坏链处理，避免生成任务无限等待。
        const response = await fetch(url, {
          method: "HEAD",
          redirect: "follow",
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) {
          failures.push(`题目 ${id} 第 ${index + 1} 张图返回 HTTP ${response.status}：${url}`);
        }
      } catch (error) {
        failures.push(`题目 ${id} 第 ${index + 1} 张图无法访问：${url}（${error.message}）`);
      }
    }),
  );

  if (failures.length > 0) {
    throw new Error(`图床可访问性校验失败（${failures.length} 项）：\n- ${failures.join("\n- ")}`);
  }
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const inputPath = resolve(options.input);
  const outputPath = resolve(options.output);
  const imagePath = resolve(options.images);
  const [html, imageText] = await Promise.all([
    readFile(inputPath, "utf8"),
    readFile(imagePath, "utf8"),
  ]);

  let imageMap;
  try {
    imageMap = JSON.parse(imageText);
  } catch (error) {
    throw new Error(`图片地址文件不是有效 JSON：${error.message}`);
  }

  const { questions, jsonStart, jsonEnd } = readQuestionBank(html);
  validateAndApplyImages(questions, imageMap);
  if (!options.skipRemoteCheck) {
    await validateRemoteImages(imageMap);
  }
  const generated = `${html.slice(0, jsonStart)}${JSON.stringify(questions)}${html.slice(jsonEnd)}`;

  // 先写同目录临时文件再替换，避免生成过程中断后留下半个 HTML。
  const temporaryPath = resolve(dirname(outputPath), `.${outputPath.split("/").at(-1)}.tmp`);
  await writeFile(temporaryPath, generated, "utf8");
  await rename(temporaryPath, outputPath);
  console.log(`已生成 ${outputPath}：${questions.length} 题，使用 ${Object.keys(imageMap).length} 题图床配置`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
