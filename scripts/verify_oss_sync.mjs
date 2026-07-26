#!/usr/bin/env node

import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const proPath = new URL("../artifacts/index-pro.html", import.meta.url);
const basePath = new URL("../artifacts/index.html", import.meta.url);
const pro = fs.readFileSync(proPath, "utf8");
const base = fs.readFileSync(basePath, "utf8");

function extractInlineScripts(html) {
  return Array.from(html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g), (match) => match[1]);
}

function extractFunction(source, name) {
  const functionStart = source.indexOf(`function ${name}(`);
  assert.notEqual(functionStart, -1, `缺少函数 ${name}`);
  // async function 需要连同 async 一起提取，否则函数体内 await 会变成语法错误。
  const start = source.slice(functionStart - 6, functionStart) === "async "
    ? functionStart - 6
    : functionStart;
  const openingBrace = source.indexOf("{", start);
  assert.notEqual(openingBrace, -1, `函数 ${name} 缺少函数体`);

  let depth = 0;
  let quote = "";
  let escaped = false;
  let lineComment = false;
  let blockComment = false;
  for (let index = openingBrace; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];

    if (lineComment) {
      if (char === "\n") lineComment = false;
      continue;
    }
    if (blockComment) {
      if (char === "*" && next === "/") {
        blockComment = false;
        index += 1;
      }
      continue;
    }
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        quote = "";
      }
      continue;
    }
    if (char === "/" && next === "/") {
      lineComment = true;
      index += 1;
      continue;
    }
    if (char === "/" && next === "*") {
      blockComment = true;
      index += 1;
      continue;
    }
    if (char === "'" || char === '"' || char === "`") {
      quote = char;
      continue;
    }
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  throw new Error(`函数 ${name} 未正确闭合`);
}

const proScripts = extractInlineScripts(pro);
assert.equal(proScripts.length, 3, "专业版应包含主题、答案图片、主逻辑三个脚本块");
proScripts.forEach((script, index) => {
  new vm.Script(script, { filename: `index-pro-inline-${index + 1}.js` });
});

const baseScripts = extractInlineScripts(base);
baseScripts.forEach((script, index) => {
  new vm.Script(script, { filename: `index-base-inline-${index + 1}.js` });
});

[
  'const PAGE_EDITION = "advanced"',
  'const SYNC_OBJECT_KEY = "aviation-quiz/records.json"',
  'const SYNC_TICKET_PATH = "/api/aviation-quiz/sync-ticket"',
  'const SYNC_TOKEN_KEY = "aviationQuizOssSyncToken"',
  'const SYNC_PROMPT_DISMISSED_KEY = "aviationQuizOssSyncPromptDismissed"',
  "async function syncRecordsToCloud",
  "void syncRecordsToCloud(savedRecords)",
  'type="password" id="syncTokenInput"',
].forEach((required) => assert.ok(pro.includes(required), `专业版缺少：${required}`));

[
  "aviationQuizOssSyncToken",
  "/api/aviation-quiz/sync-ticket",
  "syncRecordsToCloud",
  "设置同步口令",
].forEach((forbidden) => assert.ok(!base.includes(forbidden), `基础版不应包含：${forbidden}`));

assert.equal(
  (pro.match(/void syncRecordsToCloud\(savedRecords\)/g) || []).length,
  1,
  "每次正式交卷只能触发一次云端同步",
);

const mainScript = proScripts[2];
assert.ok(
  mainScript.includes("if (!hasDismissedSyncPrompt())"),
  "未设置口令时只能在用户尚未关闭过提醒的情况下自动弹窗",
);
assert.ok(
  mainScript.includes('cancelSyncTokenBtn.addEventListener("click", dismissSyncTokenDialog)'),
  "取消自动口令弹层后必须记住用户选择",
);
assert.ok(!mainScript.includes("交卷时会重新提示"), "清除口令后不应承诺每次交卷重新提示");

const promptContext = {
  localStorage: {
    values: new Map(),
    getItem(key) {
      return this.values.get(key) ?? null;
    },
    setItem(key, value) {
      this.values.set(key, String(value));
    },
  },
  result: null,
};
vm.createContext(promptContext);
vm.runInContext(
  `
  const SYNC_PROMPT_DISMISSED_KEY = "aviationQuizOssSyncPromptDismissed";
  ${extractFunction(mainScript, "hasDismissedSyncPrompt")}
  ${extractFunction(mainScript, "markSyncPromptDismissed")}
  result = [hasDismissedSyncPrompt()];
  markSyncPromptDismissed();
  result.push(hasDismissedSyncPrompt());
  `,
  promptContext,
);
assert.deepEqual(
  Array.from(promptContext.result),
  [false, true],
  "关闭首次提醒后必须在 localStorage 中持久抑制后续自动弹窗",
);

assert.ok(
  !base.includes("sortRelatedQuestionsByWeight"),
  "基础版没有相关题入口，不应包含专业版相关题排序逻辑",
);

const relatedSortContext = { result: null };
vm.createContext(relatedSortContext);
vm.runInContext(
  `
  const BASE_QUESTION_WEIGHT = 1;
  ${extractFunction(mainScript, "sortRelatedQuestionsByWeight")}
  const questions = [{id: "same-a"}, {id: "high"}, {id: "same-b"}, {id: "medium"}, {id: "new"}];
  result = {
    sortedIds: sortRelatedQuestionsByWeight(
      questions,
      {high: 3.4, "same-a": 2.6, "same-b": 2.6, medium: 1.8}
    ).map((question) => question.id),
    originalIds: questions.map((question) => question.id)
  };
  `,
  relatedSortContext,
);
assert.deepEqual(
  Array.from(relatedSortContext.result.sortedIds),
  ["high", "same-a", "same-b", "medium", "new"],
  "相关题应按错误权重降序排列，同权重保留题组原顺序，无历史题使用基础权重",
);
assert.deepEqual(
  Array.from(relatedSortContext.result.originalIds),
  ["same-a", "high", "same-b", "medium", "new"],
  "相关题排序不应修改原题组数组",
);

const mergeSource = [
  extractFunction(mainScript, "defaultRecords"),
  extractFunction(mainScript, "normalizeRecords"),
  extractFunction(mainScript, "mergeRecords"),
].join("\n");
const context = { result: null };
vm.createContext(context);
vm.runInContext(
  `${mergeSource}
  result = mergeRecords(
    {
      version: 1,
      wrongCounts: {"61-1": 1},
      exams: [{
        id: "exam-a",
        completedAt: "2026-07-26T08:00:00Z",
        questions: [{id: "61-1", isCorrect: false}]
      }],
      relatedAttempts: []
    },
    {
      version: 1,
      wrongCounts: {"61-1": 1},
      exams: [{
        id: "exam-b",
        completedAt: "2026-07-26T09:00:00Z",
        questions: [{id: "61-1", isCorrect: false}]
      }],
      relatedAttempts: []
    }
  );`,
  context,
);

assert.equal(context.result.exams.length, 2, "跨设备考试应按 ID 合并");
assert.equal(context.result.wrongCounts["61-1"], 2, "跨设备同题错误次数应按事件重算");
assert.deepEqual(
  Array.from(context.result.exams, (exam) => exam.id),
  ["exam-a", "exam-b"],
  "合并结果应按完成时间排序",
);

const networkContext = {
  URL,
  Set,
  location: { protocol: "http:", hostname: "62.234.154.198" },
  fetch: null,
};
vm.createContext(networkContext);
vm.runInContext(
  `
  const SYNC_OBJECT_KEY = "aviation-quiz/records.json";
  const SYNC_TICKET_PATH = "/api/aviation-quiz/sync-ticket";
  ${extractFunction(mainScript, "defaultRecords")}
  ${extractFunction(mainScript, "normalizeRecords")}
  ${extractFunction(mainScript, "syncTicketEndpoint")}
  ${extractFunction(mainScript, "validateSyncTicket")}
  ${extractFunction(mainScript, "requestSyncTicket")}
  ${extractFunction(mainScript, "downloadCloudRecords")}
  ${extractFunction(mainScript, "uploadCloudRecords")}
  `,
  networkContext,
);

networkContext.fetch = async () => ({ status: 401, ok: false });
await assert.rejects(
  vm.runInContext('requestSyncTicket("wrong-token")', networkContext),
  (error) => error.code === "SYNC_TOKEN_REJECTED",
  "401 必须被识别为口令失效",
);

networkContext.fetch = async () => ({ status: 404, ok: false });
const firstCloudRecords = await vm.runInContext(
  'downloadCloudRecords("https://bucket.example/records.json")',
  networkContext,
);
assert.equal(firstCloudRecords.version, 1, "云端404应按首次同步创建空记录");
assert.equal(firstCloudRecords.exams.length, 0, "首次同步不应伪造考试");

networkContext.fetch = async () => ({
  status: 200,
  ok: true,
  async json() {
    throw new SyntaxError("damaged cloud JSON");
  },
});
await assert.rejects(
  vm.runInContext('downloadCloudRecords("https://bucket.example/records.json")', networkContext),
  SyntaxError,
  "损坏的云端 JSON 必须中止合并",
);

networkContext.fetch = async () => ({ status: 503, ok: false });
await assert.rejects(
  vm.runInContext(
    'uploadCloudRecords("https://bucket.example/records.json", {}, defaultRecords())',
    networkContext,
  ),
  /sync_upload_http_503/,
  "PUT失败必须返回可识别错误",
);

console.log("OSS 同步静态检查与跨设备合并测试通过");
