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

function extractVisibleText(html) {
  return html
    .replace(/<script(?:\s[^>]*)?>[\s\S]*?<\/script>/g, "")
    .replace(/<style(?:\s[^>]*)?>[\s\S]*?<\/style>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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

const commonMenuMarkers = [
  'class="more-button"',
  'class="more-panel"',
  'class="menu-panel-header"',
  'class="menu-close-button"',
  'data-menu-section="training"',
  'data-menu-section="records"',
  'id="questionStrategy"',
  'id="shuffleOptions"',
  'id="recordFileBtn"',
  'id="exportRecordBtn"',
];
commonMenuMarkers.forEach((marker) => {
  assert.ok(pro.includes(marker), `专业版菜单缺少公共结构：${marker}`);
  assert.ok(base.includes(marker), `基础版菜单缺少公共结构：${marker}`);
});
assert.ok(pro.includes('id="questionCountSelect"'), "支持扩展功能的页面菜单应保留题目数量设置");
assert.ok(!base.includes('id="questionCountSelect"'), "基础页面菜单不得显示题目数量设置");
assert.ok(
  base.includes("const questionCount = DEFAULT_QUESTION_COUNT;"),
  "基础页面必须固定使用默认10题，不得读取另一页面保存的题量",
);
[
  ["专业版", pro],
  ["基础版", base],
].forEach(([label, html]) => {
  assert.match(html, /\.more-button\s*\{[\s\S]*?display:\s*inline-flex/, `${label}菜单按钮必须始终显示`);
  assert.ok(html.includes(".actions.more-open .more-panel"), `${label}缺少统一菜单展开样式`);
  assert.ok(html.includes("width: min(340px, calc(100vw - 32px))"), `${label}桌面菜单宽度必须为340px`);
  assert.ok(html.includes("width: min(325px, calc(100vw - 24px))"), `${label}移动菜单宽度必须为325px`);
  assert.match(html, /\.more-panel \.strategy-control,[\s\S]*?min-height:\s*44px/, `${label}菜单操作行必须保持44px`);
  assert.ok(
    html.includes('>航空知识随机<span id="questionCountTitle">10</span>题限时答题</h1>'),
    `${label}标题结构与公共版本不一致`,
  );
});
assert.ok(base.includes('data-menu-variant="compact"'), "基础页面必须使用公共紧凑菜单");
assert.ok(pro.includes('data-menu-variant="feature"'), "支持扩展功能的页面必须使用完整功能菜单");
assert.ok(pro.includes('data-menu-section="tools"'), "专业版菜单缺少显示与工具分组");
const syncSectionMarker = '<section class="menu-section" data-menu-section="sync">';
assert.ok(pro.includes(syncSectionMarker), "专业版菜单缺少同步设置分组");
assert.ok(!base.includes(syncSectionMarker), "基础版不得显示同步设置分组");
assert.ok(!pro.includes('class="theme-menu-backdrop"'), "专业版不应保留重复的隐藏模式弹层");
assert.ok(!base.includes('class="theme-menu-backdrop"'), "基础版不应保留重复的隐藏模式弹层");
assert.ok(!pro.includes("SECRET_THEME_SEQUENCE"), "专业版不应保留秘密点击序列");
assert.ok(!base.includes("SECRET_THEME_SEQUENCE"), "基础版不应保留秘密点击序列");
assert.ok(!/基础版|专业版|高级版/.test(extractVisibleText(pro)), "专业版可见文案不得暴露版本名称");
assert.ok(!/基础版|专业版|高级版/.test(extractVisibleText(base)), "基础版可见文案不得暴露版本名称");
const proVersion = pro.match(/<meta name="aviation-quiz-version" content="(\d+\.\d+\.\d+)">/)?.[1];
assert.ok(proVersion, "专业版必须提供机器可读的语义版本号");
assert.ok(
  pro.includes(`<span class="app-version" aria-label="应用版本 ${proVersion}">v${proVersion}</span>`),
  "专业版菜单展示的版本号必须与元数据一致",
);
assert.ok(!base.includes('name="aviation-quiz-version"'), "基础版不得引入专业版版本号");

[
  'const PAGE_EDITION = "advanced"',
  'const SYNC_OBJECT_KEY = "aviation-quiz/records.json"',
  'const SYNC_TICKET_PATH = "/api/aviation-quiz/sync-ticket"',
  'const SYNC_TOKEN_KEY = "aviationQuizOssSyncToken"',
  'const SYNC_PROMPT_DISMISSED_KEY = "aviationQuizOssSyncPromptDismissed"',
  'const TEST_MODE_KEY = "aviationQuizTestMode"',
  "const SYNC_UI_STATES",
  'class="sync-strip"',
  "function setSyncUiState",
  "async function syncRecordsToCloud",
  "void syncRecordsToCloud(savedRecords)",
  'type="password" id="syncTokenInput"',
  'type="checkbox" id="testModeToggle"',
].forEach((required) => assert.ok(pro.includes(required), `专业版缺少：${required}`));

[
  "aviationQuizOssSyncToken",
  "/api/aviation-quiz/sync-ticket",
  "syncRecordsToCloud",
  "设置同步口令",
  "sync-strip",
  "SYNC_UI_STATES",
].forEach((forbidden) => assert.ok(!base.includes(forbidden), `基础版不应包含：${forbidden}`));

const mainScript = proScripts[2];
[
  'id="saveScoreSnapshotBtn"',
  'id="saveFirstQuestionSnapshotBtn"',
  "function buildPageSnapshotClone",
  "async function inlinePageSnapshotImages",
  "async function renderPageSnapshot",
  "function preparePageSnapshot",
  "function snapshotCanvasToFile",
  "async function saveSnapshotFile",
  'handleSnapshotSave("score"',
  'handleSnapshotSave("first-question"',
].forEach((required) => assert.ok(pro.includes(required), `专业版缺少截图能力：${required}`));
[
  "saveScoreSnapshotBtn",
  "saveFirstQuestionSnapshotBtn",
  "buildPageSnapshotClone",
  "renderPageSnapshot",
  "saveSnapshotFile",
].forEach((forbidden) => assert.ok(!base.includes(forbidden), `基础版不应包含截图能力：${forbidden}`));

const cloneFunction = extractFunction(mainScript, "buildPageSnapshotClone");
assert.ok(cloneFunction.includes('firstCard.querySelector(".review")?.remove()'), "首题截图必须移除答案解析");
assert.ok(cloneFunction.includes('cloneForm.remove()'), "成绩截图必须截止到成绩组件");
assert.ok(cloneFunction.includes('control.toggleAttribute("checked", source.checked)'), "网页截图必须保留实时选择状态");
assert.ok(cloneFunction.includes('firstCard.classList.remove("hidden-by-filter")'), "首题截图必须忽略错题筛选状态");
assert.ok(cloneFunction.includes('firstCard.style.setProperty("display", "block", "important")'), "首题截图克隆必须强制显示第一题");
assert.ok(cloneFunction.includes("animation: none !important"), "网页截图必须禁用重新触发的入场动画");
assert.ok(cloneFunction.includes(".score.show, .question.card-enter"), "网页截图必须固定成绩和题卡的最终可见状态");
assert.ok(cloneFunction.includes("body::before, body::after { content: none !important; }"), "网页截图必须关闭SVG中错位的固定背景伪元素");
assert.ok(cloneFunction.includes("body { background: #fff !important; }"), "网页截图必须使用稳定的不透明纯白背景");
assert.ok(cloneFunction.includes(".score, .sync-strip, .question { box-shadow: none !important; }"), "网页截图必须清除卡片阴影形成的灰色背景块");
assert.ok(cloneFunction.includes("backdrop-filter: none !important"), "网页截图必须清除页头模糊形成的灰色背景过渡");
assert.ok(cloneFunction.includes("-webkit-appearance: none !important"), "网页截图必须避开原生表单控件的SVG错位");
assert.ok(cloneFunction.includes(".option { box-shadow: none !important; }"), "网页截图必须避免选项内阴影错绘成文字分隔线");
assert.ok(cloneFunction.includes('.option input[type="radio"]:checked'), "网页截图必须重绘单选题选中圆点");
assert.ok(cloneFunction.includes('.option input[type="checkbox"]:checked'), "网页截图必须重绘多选题选中勾");
const renderSnapshotFunction = extractFunction(mainScript, "renderPageSnapshot");
assert.ok(renderSnapshotFunction.includes('new XMLSerializer().serializeToString(clone)'), "截图必须序列化真实网页 DOM");
assert.ok(renderSnapshotFunction.includes("<foreignObject"), "截图必须复用浏览器的 HTML/CSS 渲染");
assert.ok(renderSnapshotFunction.includes("canvas.width = 1080"), "网页截图输出宽度必须为1080像素");
assert.ok(renderSnapshotFunction.includes("Math.ceil(cssHeight * scale)"), "网页截图高度必须按真实内容比例计算");
const measureSnapshotFunction = extractFunction(mainScript, "measurePageSnapshotHeight");
assert.ok(measureSnapshotFunction.includes('target.style.setProperty("display", "block", "important")'), "首题截图测量必须覆盖错题筛选隐藏状态");
assert.ok(measureSnapshotFunction.includes('target.setAttribute("style", originalTargetStyle)'), "首题截图测量后必须恢复题卡行内样式");
assert.ok(!pro.includes("function drawScoreSnapshot"), "专业版不得保留与网页不一致的手绘成绩卡");
const handleSnapshotFunction = extractFunction(mainScript, "handleSnapshotSave");
assert.ok(handleSnapshotFunction.includes("await preparePageSnapshot(preset, examRecord)"), "保存按钮必须使用真实网页截图");
assert.ok(
  extractFunction(mainScript, "saveSnapshotFile").includes("navigator.canShare({ files: [file] })")
    && extractFunction(mainScript, "saveSnapshotFile").includes("navigator.share({ files: [file]"),
  "截图必须优先调用系统文件分享能力",
);

assert.equal(
  (pro.match(/void syncRecordsToCloud\(savedRecords\)/g) || []).length,
  1,
  "每次正式交卷只能触发一次云端同步",
);

assert.ok(
  mainScript.includes("if (!hasDismissedSyncPrompt())"),
  "未设置口令时只能在用户尚未关闭过提醒的情况下自动弹窗",
);
assert.ok(
  mainScript.includes('cancelSyncTokenBtn.addEventListener("click", dismissSyncTokenDialog)'),
  "取消自动口令弹层后必须记住用户选择",
);
assert.ok(!mainScript.includes("交卷时会重新提示"), "清除口令后不应承诺每次交卷重新提示");
assert.match(
  pro,
  /\.sync-strip\s*\{[\s\S]*?position:\s*fixed;[\s\S]*?right:\s*24px;[\s\S]*?bottom:\s*24px;/,
  "同步状态必须使用右下角悬浮弹窗",
);
assert.ok(pro.includes("width: calc(100vw - 28px)"), "移动端同步弹窗必须保留14px安全边距");
const setSyncUiStateStart = mainScript.indexOf("function setSyncUiState");
const setSyncUiStateEnd = mainScript.indexOf("function getSyncToken", setSyncUiStateStart);
const setSyncUiStateFunction = mainScript.slice(setSyncUiStateStart, setSyncUiStateEnd);
assert.ok(
  !setSyncUiStateFunction.includes('state !== "local-saved"')
    && !setSyncUiStateFunction.includes('state !== "syncing"'),
  "已同步和未同步等所有状态都必须自动消失",
);
assert.ok(
  setSyncUiStateFunction.includes("}, 3000)"),
  "同步弹窗必须在最后一次状态更新3秒后自动消失",
);

const syncFunction = extractFunction(mainScript, "syncRecordsToCloud");
assert.ok(
  syncFunction.indexOf("if (testModeToggle.checked)") >= 0
    && syncFunction.indexOf("if (testModeToggle.checked)") < syncFunction.indexOf("requestSyncTicket(token)"),
  "测试模式必须在申请同步凭证前终止云端流程",
);
const submitStart = mainScript.indexOf("async function submitQuiz");
const submitTestBranch = mainScript.indexOf("if (testModeToggle.checked)", submitStart);
const submitSaveBranch = mainScript.indexOf("const savedRecords = saveRecords(records)", submitStart);
assert.ok(
  submitTestBranch > submitStart && submitSaveBranch > submitTestBranch,
  "测试模式必须与正式记录落盘分支互斥",
);
assert.ok(
  mainScript.indexOf('setSyncUiState("test-mode")', submitTestBranch) < submitSaveBranch,
  "测试交卷后必须明确提示成绩未保存且未上传",
);
const syncSequence = [
  'setSyncUiState("local-saved")',
  "requestSyncTicket(token)",
  'stage: 2',
  "downloadCloudRecords(ticket.downloadUrl)",
  'stage: 3',
  "mergeRecords(cloudRecords, localRecords)",
  'stage: 4',
  "uploadCloudRecords",
  'setSyncUiState("success")',
];
let previousSyncStep = -1;
syncSequence.forEach((step) => {
  const position = syncFunction.indexOf(step);
  assert.ok(position > previousSyncStep, `同步动画阶段顺序错误或缺少：${step}`);
  previousSyncStep = position;
});
[
  'setSyncUiState("need-token")',
  'setSyncUiState("offline")',
  'setSyncUiState("token-invalid")',
  'setSyncUiState(navigator.onLine === false ? "offline" : "retry")',
].forEach((stateCall) => assert.ok(syncFunction.includes(stateCall), `同步异常状态缺少：${stateCall}`));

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

assert.ok(pro.includes('<option value="wrong-only">只出错题</option>'), "专业版缺少“只出错题”策略");
assert.ok(!base.includes('value="wrong-only"'), "基础版不应包含“只出错题”策略");
assert.ok(pro.includes('<option value="practice">刷题模式</option>'), "专业版缺少“刷题模式”策略");
assert.ok(!base.includes('value="practice"'), "基础版不应包含“刷题模式”策略");
assert.ok(pro.includes('practice: "刷题模式"'), "刷题模式必须进入策略名称与本地记忆流程");

const wrongOnlyContext = { result: null };
vm.createContext(wrongOnlyContext);
vm.runInContext(
  `
  const BASE_QUESTION_WEIGHT = 1;
  ${extractFunction(mainScript, "selectWrongOnlyQuestions")}
  const questions = [{id: "same-a"}, {id: "never-wrong"}, {id: "high"}, {id: "same-b"}];
  result = {
    selected: selectWrongOnlyQuestions(
      questions,
      {"same-a": 2, "never-wrong": 0, high: 1, "same-b": 3},
      {"same-a": 2.6, high: 4.2, "same-b": 2.6},
      10
    ).map((question) => question.id),
    limited: selectWrongOnlyQuestions(
      questions,
      {"same-a": 2, high: 1, "same-b": 3},
      {"same-a": 2.6, high: 4.2, "same-b": 2.6},
      2
    ).map((question) => question.id),
    original: questions.map((question) => question.id)
  };
  `,
  wrongOnlyContext,
);
assert.deepEqual(
  Array.from(wrongOnlyContext.result.selected),
  ["high", "same-a", "same-b"],
  "只出错题应排除未错题、按权重倒序，并在错题不足时返回实际数量",
);
assert.deepEqual(Array.from(wrongOnlyContext.result.limited), ["high", "same-a"], "只出错题应遵守题量上限");
assert.deepEqual(
  Array.from(wrongOnlyContext.result.original),
  ["same-a", "never-wrong", "high", "same-b"],
  "只出错题不应修改原题库数组",
);
assert.ok(pro.includes('"暂无错题，请切换其他出题策略。"'), "无错题时应显示明确空状态");
assert.ok(pro.includes("submitBtn.disabled = currentQuestions.length === 0"), "空试卷必须禁用交卷");
assert.ok(pro.includes('confirmButton.textContent = "确认错题"'), "专业版错题卡缺少逐题确认按钮");
assert.ok(pro.includes("submitted && !guardUnconfirmedWrongQuestions()"), "专业版未拦截未确认错题后的重新出题");
assert.ok(pro.includes("hasUnconfirmedWrongQuestions() || (!submitted && hasAnySelection())"), "专业版浏览器刷新未覆盖未确认错题");
assert.ok(!base.includes("wrong-confirm-btn"), "基础版不应包含专业版的错题确认功能");
assert.ok(pro.includes("return saved === null || saved === \"1\""), "专业版首次访问必须默认启用选项乱序");
assert.ok(pro.includes("shuffleOptions.checked = readShuffleOptionsEnabled()"), "专业版乱序默认值必须同时用于初始化和取消操作恢复");

const shuffleDefaultContext = { result: null };
vm.createContext(shuffleDefaultContext);
vm.runInContext(
  `
  const SHUFFLE_OPTIONS_KEY = "aviationQuizShuffleOptions";
  ${extractFunction(mainScript, "readShuffleOptionsEnabled")}
  const values = [null, "0", "1"];
  result = values.map((value) => {
    globalThis.localStorage = { getItem: () => value };
    return readShuffleOptionsEnabled();
  });
  `,
  shuffleDefaultContext,
);
assert.deepEqual(Array.from(shuffleDefaultContext.result), [true, false, true], "专业版乱序默认值或用户保存值恢复错误");

const actualTimeContext = { result: null };
vm.createContext(actualTimeContext);
vm.runInContext(
  `const currentQuestions = [{}, {}, {}]; const SECONDS_PER_QUESTION = 30;
  ${extractFunction(mainScript, "currentTimeLimitSeconds")}
  result = currentTimeLimitSeconds();`,
  actualTimeContext,
);
assert.equal(actualTimeContext.result, 90, "错题不足设置题量时应按实际3题计算90秒限时");

const practiceContext = { result: null };
vm.createContext(practiceContext);
vm.runInContext(
  `
  const BASE_QUESTION_WEIGHT = 1;
  ${extractFunction(mainScript, "shuffle")}
  ${extractFunction(mainScript, "selectPracticeQuestions")}
  const questions = ["new-a", "wrong-low", "mastered-a", "wrong-high", "wrong-count-only", "new-b", "related-mastered"]
    .map((id) => ({id}));
  const records = {
    wrongCounts: {"wrong-low": 2, "wrong-high": 1, "wrong-count-only": 3},
    exams: [{questions: [{id: "mastered-a"}, {id: "wrong-low"}], wrongQuestions: [{id: "wrong-high"}]}],
    relatedAttempts: [{questionId: "related-mastered", isCorrect: true}]
  };
  result = {
    newOnly: selectPracticeQuestions(questions, records, {"wrong-low": 2.6, "wrong-high": 4.2}, 2, () => 0)
      .map((question) => question.id),
    filled: selectPracticeQuestions(questions, records, {"wrong-low": 2.6, "wrong-high": 4.2, "wrong-count-only": 4.2}, 7, () => 0)
      .map((question) => question.id),
    counts: [10, 20, 30, 40, 50].map((count) => selectPracticeQuestions(
      Array.from({length: 60}, (_, index) => ({id: "fresh-" + index})),
      {wrongCounts: {}, exams: [], relatedAttempts: []}, {}, count, () => 0.5
    ).length),
    original: questions.map((question) => question.id)
  };
  `,
  practiceContext,
);
assert.deepEqual(Array.from(practiceContext.result.newOnly), ["new-b", "new-a"], "新题充足时只应随机抽取新题");
assert.deepEqual(
  Array.from(practiceContext.result.filled),
  ["new-b", "new-a", "wrong-high", "wrong-count-only", "wrong-low", "related-mastered", "mastered-a"],
  "刷题模式应依次使用新题、高权重错题和已掌握题补满",
);
assert.deepEqual(Array.from(practiceContext.result.counts), [10, 20, 30, 40, 50], "刷题模式应支持全部题量档位");
assert.equal(new Set(practiceContext.result.filled).size, 7, "刷题模式不得生成重复题目");
assert.deepEqual(
  Array.from(practiceContext.result.original),
  ["new-a", "wrong-low", "mastered-a", "wrong-high", "wrong-count-only", "new-b", "related-mastered"],
  "刷题模式不得修改原题库数组",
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
