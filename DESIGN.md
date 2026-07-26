# HTML 站点设计说明

## Source of truth
- Status: Active
- Last refreshed: 2026-07-26
- Primary product surfaces: `html/artifacts/index-pro.html` 提供专业版随机限时答题；`html/artifacts/index.html` 提供不带相关题连续练习和隐藏模式的基础版；按日期固定编排的“今日20题”学习单页
- Evidence reviewed: `html/artifacts/index-pro.html` 的动态题量、限时答题、记录管理、错题统计与三种出题策略实现；Alienware AlienFX 官方产品页的分区/环境反射设计说明；ROG Aura 官方资料的同步、响应式与集中光源原则

## Brand
- Personality: 清晰、可靠、专注，带有克制的航空训练感，适合小学生独立答题
- Trust signals: 深蓝航空主题头部；开始作答后始终可见的倒计时；明确的选中、交卷、正确、错误和复盘状态；RGB主题不覆盖判分和时间警示语义色
- Avoid: 过度卡通化、高频粒子或大幅旋转动效、低对比文字，以及计时中用次要操作挤占题目空间

## Product goals
- Goals: 快速开始10～50题训练，题量每10题步进并按每题30秒自动设置5～25分钟限时；长页面中持续清楚识别题干、选项和当前状态；计时中聚焦题目与剩余时间；默认使用“出错优先”并记住用户后续选择；通过可升可降的权重渐进复习错题；专业版交卷后把完整记录同步到共享 OSS 档案
- Non-goals: 不改题库、评分、记录格式和计时规则
- Success signals: 首次进入不显示未启动的计时提示；交卷后操作完整可见；开始答题后只常显倒计时和“菜单”；错题权重答错上升、答对下降且不改变累计错题统计

## Personas and jobs
- Primary personas: 使用手机或电脑练习航空知识的学生
- User jobs: 限时完成随机题目，查看成绩与错题，保存练习记录
- Key contexts of use: 以手机窄屏为重点，同时兼容桌面浏览器

## Information architecture
- Primary navigation: 单页，无独立导航
- Core routes/screens: 未开始答题、计时答题、已交卷复盘、全部293题人工检查
- Content hierarchy: 航空训练标题与考试规则 > 题卡中的题干、题型和选项 > 交卷；开始作答后倒计时提升为首要状态，交卷后先展示成绩摘要，再进入逐题复盘
- 今日练习层级: 日期与练习规则 > 5张知识导航卡 > 20道固定题目 > 总分与分模块成绩 > 逐题答案解析

## Design principles
- Principle 1: 计时中只常显完成任务所需的信息，主色用于导航、选中和关键行动
- Principle 2: 每张题卡必须先看见题干，再看题型与历史错题，最后自然进入选项；次要操作保持可达但不与倒计时争抢空间
- Tradeoffs: 计时中多一次点击访问设置，换取更稳定的头部高度和更强专注度；“出错优先”提高错题出现概率，但不设必出配额

## Visual language
- Color: 默认以深海军蓝作为头部与航空识别色；隐藏主题改用近黑机甲背景、冷青交互能量线与紫红尾迹，避免传统全彩跑马灯；绿色和琥珀色仍专门表达判分结果，最后60秒琥珀色优先于隐藏主题背景光晕
- Typography: Arial、Microsoft YaHei；题干 17–18px、较粗字重和 1.65 行高，辅助信息 12–13px
- Spacing/layout rhythm: 以 8px 为基础节奏；题卡内边距桌面 22px、移动端 16–19px；题卡间距 16px
- Shape/radius/elevation: 题卡 18px 圆角、控件 8–12px 圆角；默认使用轻阴影，浮层和成绩摘要使用中等阴影
- Motion: 使用三级节奏——正常计时采用 4.8 秒蓝色全屏背景呼吸，最后 60 秒切换为 1.35 秒更明显的琥珀色呼吸；隐藏主题默认静默，只有鼠标/键盘所在题卡播放 2.2 秒冷青紫红能量线，已选选项以 1.8 秒低幅脉冲保持状态；首次打开立即开始约450ms题卡编队，此后的“再答一组”、检查返回、题量/策略调整及记录导入重新出题统一使用约900ms的“档案箱检索、文件飞出”过场；180～450ms 的选择、菜单、判分和成绩反馈表达即时结果；遵循 `prefers-reduced-motion`
- Imagery/iconography: 不新增图标依赖

## Components
- Existing components to reuse: 倒计时、按钮、选项开关、记录状态
- New/changed components: 航空主题粘性头部；按“航空→随机→答题→倒计时→倒计时”顺序点击开启的隐藏模式菜单；隐藏菜单内提供10/20/30/40/50题选择、可记忆的航空蓝/冷青紫红电竞主题和“检查全部题目”入口；带能量追光的页面进度线；随倒计时改变节奏和颜色的全屏背景呼吸；“航空档案箱检索”刷新过场；默认低亮、悬停或聚焦时激活的题卡；具有独立悬停与持续选中状态的大触控选项；能量渐变主按钮；成绩摘要；“菜单”弹层；专业版“记录与云端同步”菜单和口令弹层；随机、出错优先、只出错题、新题优先四种出题策略；全部293题检查模式、全文搜索、待修标记和仅看待修筛选
- 今日20题组件: 五类知识卡、12px粗答题进度、首次选择启动的10分钟倒计时、固定题号溯源、单选题卡、总分与五类分项成绩、交卷后逐题解析
- Variants and states: 隐藏主题五步序列未开始、5秒计时中、错误/超时重置、完成标题三步后等待倒计时双击、成功打开；题量10/20/30/40/50并记忆上次选择，无有效历史值时默认10题；航空蓝/RGB主题；计时器未作答时隐藏、首次作答后显示、交卷后显示完成状态；菜单关闭、菜单展开；记录子菜单关闭、展开；窄屏菜单全宽贴合操作区；无历史设置时默认“出错优先”，有历史设置时恢复随机/出错优先/只出错题/新题优先；出错优先按 1.0～5.0 权重无放回抽取；只出错题仅选择累计错过的题并按动态权重倒序，题量不足时按实际题数计时，无错题时显示空状态
- Token/component ownership: 继续使用页面内现有 CSS 变量

## Accessibility
- Target standard: 基础 WCAG 2.1 AA 交互要求
- Keyboard/focus behavior: “菜单”可聚焦并用回车/空格打开；隐藏主题菜单提供 Alt/Option+Shift+R 备用入口；菜单打开后聚焦当前主题，切换主题时保持面板打开以便继续进入检查模式，Escape或点击外部关闭并将焦点返回标题；从检查模式返回后焦点回到页面标题
- Review accessibility: 检查模式不创建可误操作的答题单选框；正确答案同时使用绿色边框、加粗文字和“正确”徽标；高级版交卷后仅在存在已确认映射时显示相关题入口，弹窗每次打开按当前错误权重降序排列且同权重保留题组原顺序，基础版不显示该入口；待修按钮使用 `aria-pressed`，搜索结果数量使用 `aria-live`
- Contrast/readability: 正文使用深蓝黑，头部辅助文字使用浅蓝白；选中状态同时使用边框、底色和原生选框，不依赖单一颜色
- Screen-reader semantics: “菜单”使用 `aria-expanded`、`aria-controls`；记录子菜单使用原生 `details/summary` 语义；主题面板使用 `dialog`、`aria-modal`、标题说明和 `aria-pressed` 主题按钮
- Reduced motion and sensory considerations: 不依赖动画或颜色单独表达状态；最后一分钟除颜色外仍保留计时文字；系统启用“减少动态效果”后跳过档案箱过场，并将其余动画、延迟和循环统一缩短到近乎静止，滚动恢复即时跳转

## Responsive behavior
- Supported breakpoints/devices: 现代桌面与手机浏览器，主要断点 760px 和 430px，重点兼容约 349×748 窄屏
- Layout adaptations: 桌面端头部横向排布、选项可自动分栏；窄屏头部使用18px标题、最多两行的11px规则摘要和紧凑间距，所有设置均收进“菜单”绝对定位弹层，不再撑高粘性头部；计时中与已交卷状态隐藏规则摘要，操作区保持单行，菜单面板限制在视口内；题目选项单列显示
- Touch/hover differences: 按钮至少 42px 高、选项至少 52px 高；隐藏主题桌面端仅激活鼠标所在题卡和选项，键盘通过 `focus-within` 获得同等反馈；触屏关闭悬停抬升与题卡能量动画，依赖高对比选中边框、左侧能量条和底色

## Interaction states
- Loading: 本地单页首次打开不显示遮挡内容的全屏加载态；`body[data-quiz-state]` 使用 ready/running/submitted/review 明确控制桌面和手机头部信息密度，主动重新抽题时才显示短档案过场
- Empty: 无题库时沿用当前行为
- Error: 文件记录错误沿用记录状态文案
- Success: 交卷后恢复完整操作区并以短促上浮展示蓝色成绩摘要，同时提供“再答一组”直接重新抽题；存在错题时默认只显示错题并提供“显示全部题”，全部答对时保持显示全部题；正确题卡使用绿色状态条、浅绿底和轻微横向反馈，错误题卡采用橙色状态条及克制晃动
- Disabled: 交卷按钮交卷后禁用并降低不透明度；已判分选项保持可读但不再响应
- Offline/slow network, if applicable: 本地答题可用；远程题图可能延迟

## Content voice
- Tone: 简洁、直接、鼓励独立完成，不使用幼稚化语气
- Terminology: 使用“菜单”“交卷”“导出/导入记录”“出题策略”
- Microcopy rules: 计时状态优先显示短文案，避免头部换行

## Implementation constraints
- Framework/styling system: 单文件原生 HTML、CSS、JavaScript
- Design-token constraints: 所有颜色、圆角、阴影和焦点色继续由页面内 CSS 变量管理；不引入新框架或外部组件库
- Performance constraints: 菜单状态切换不得触发题目重绘；权重仅在生成新试卷时计算；持续动画只改变 transform、opacity 或背景位置；手机停止网格位移并缩小环境光；滚动进度通过 requestAnimationFrame 合帧更新
- Review-mode constraints: “检查全部题目”只出现在完成隐藏序列后打开的隐藏模式菜单中，不得在普通“菜单”弹层暴露；进入后按题库原始顺序渲染全部293题，始终展开答案和解析，不启动倒计时、不判分、不写考试记录或错题次数；293张题卡禁用批量入场与解析展开动画，待修标记保存到 `aviationQuizReviewFlags`
- Record-export constraints: 交卷后只将考试记录和错题统计保存到浏览器 `localStorage`，不得自动下载记录文件；JSON 文件仅由用户通过“菜单 → 导出记录”主动导出
- Cloud-sync constraints: 基础版保持纯本地记录；专业版交卷必须先写本地再异步同步，使用本机保存的共享口令申请固定对象 `aviation-quiz/records.json` 的5分钟预签名URL；不在页面加载、导入或相关题作答时立即同步；401清除失效口令，其他网络失败保留本地记录；并发采用最后写入覆盖
- Cache/update constraints: `html/artifacts/index-pro.html` 声明不缓存单文件文档，并在浏览器后退/前进缓存恢复旧DOM时自动刷新；已经打开且未刷新的旧标签页无法由磁盘新文件反向修改，发布新版本后仍需让该标签页执行一次刷新
- Question-source repair: `77-68` 的原始 Word 段落同时包含“如图：高度表2指示的高度是（）”题图和年级标记“345678”；主HTML与修正版题库必须保留题图并排除年级标记，正确答案继续使用 B（14500ft）
- Compatibility constraints: 保持现有本地文件打开方式、localStorage 键和答题记录格式；策略配置版本2首次加载时将旧版自动写入的 `random` 迁移为 `wrong-first`，此后 `aviationQuizQuestionStrategy` 继续记忆用户主动选择，并在缺失或无效时回退到 `wrong-first`；`aviationQuizTheme` 仅存储 `default` 或 `rgb`；累计 `wrongCounts` 不因答对而减少
- 双版本约束: `html/artifacts/index.html` 是可直接访问的独立基础版，`html/artifacts/index-pro.html` 是可直接访问的独立专业版，两者都不读取 URL 参数切换版本，由 Nginx 路径决定入口。两版都支持10/20/30/40/50题，默认10题，限时固定按每题30秒计算；基础版固定关闭相关题、RGB主题、题库检查模式和答案补充图片；专业版固定保留相关题连续练习、RGB主题、题量设置、全部293题检查模式和同目录 `answer-images.js` 答案补充图片。题库或共有逻辑修改时必须同步两个文件并分别验证，避免副本漂移。
- 版本归属约束: 今后新增或调整功能前必须先与用户确认属于基础版、高级版或两版共有；题库纠错、兼容性和安全修复默认仍需明确确认后再落入对应版本。
- 今日20题约束: 使用独立单文件，不修改主随机答题页面；当天题单固定为5类各4题，便于重复练习；不读取ASFC2026、不共享随机策略或错题权重；题库错位解析只在今日练习副本中校正
- Test/screenshot expectations: 每次修改后分别验证 `html/artifacts/index.html` 与 `html/artifacts/index-pro.html` 的HTML/JavaScript语法和固定版本开关；专业版继续验证隐藏五步序列及倒计时双击、5秒窗口/错误重置/失焦重置、主题菜单键盘与焦点、RGB持久化/减少动态/最后60秒优先级，以及口令设置/清除、401、云端404、下载合并、PUT覆盖和失败保留本地；两版共同验证10/20/30/40/50题选择与5/10/15/20/25分钟换算、题量记忆和切换后重新抽题、首次进入、首次选择、菜单开关、三种出题策略、选项随机、权重升降与边界、旧记录兼容、记录导入导出、判分、存在错题时默认只看错题、全对时显示全部题及过滤按钮双向切换，重点检查349×748

## Open questions
- [ ] 暂无；如未来增加更多操作，再评估菜单分组
