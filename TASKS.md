# TASKS — RepoPilot 当前任务与验收目录

> 派发前必读 `AGENTS.md`（红线）与 `docs/HANDOFF.md`（当前状态与坑）。
> **当前状态（2026-11-29）**：当前阶段为 **V0.5C C-M 用户验收**。C-R1/R2 已正式关闭；C-B1/C-B2、C-G1/C-G2、C-M1/M3 与 C-M2R1/R2/R3 的实现已交付，均不得把实现当验收通过。最新提交为 `90dc9f8`；C-M1、C-M2、C-M3 与真实 BYOK 仍待用户签字。四预置仓库的调用图仍是 not-run 文件级，真实四仓无人工 gold。
> **范围变更（2026-11-29 用户确认）**：**V0.5A/B 取消，不再作为当前任务、V1.0 或公开发布前置**。C1 的独立契约/not-run CLI、第二批 5 的浏览器候选分析器与准确性门禁仅保留为历史技术资产；C2–C5 与 I1–I4 不再派发。当前产品只承诺文件级静态依赖与文件级影响，不宣传 caller/callee、函数级调用流、AI 修改意图或函数级影响预测。重新启动该方向须用户另行明确批准。
> **2026-11-30 V1.0-REPO 当前状态**：用户选定新增 axios + Flask。QCA dry-run 报价已完成（axios 59,991 tokens；Flask 59,476 tokens；规划合计 16–40 credits），但用户随后明确选择先接入 BYOK 管线适配，不继续以 QCA 作为必经步骤。当前实现范围改为「浏览器 BYOK 生成并导出无凭证工件 → 本地校验/转换/发布为预置仓库」；不调用真实模型或 QCA，不修改冻结 schema。
>
> 每条任务的“验收”是用户/CN 的验收口径，不是要求执行方自行审查、编译或测试。执行方只按清单实现与完善、更新 HANDOFF/PROGRESS 并独立 commit；不运行 typecheck/build/deno check/verify/check/防线/数据自检/bundle grep，不启动 dev/preview/mock/浏览器，不调用真实 provider/QCA，不自行代码审查/交付审查/质量评审。
>
> **2026-11-29 运行边界修订（覆盖历史 B1、R1、R2 与 C-G1 的预算/截断口径）**：用户明确要求撤销影响完整体验的人为边界，费用不做本地管控。现行口径为 Agent 仅保留 64 步防死循环硬上限；不设应用层请求/总时长、会话历史、工具结果、证据数量或固定回答长度限制。语义生成默认关闭请求数/token/时长预算，不设置本地批次输出 token 上限，不裁剪模块源码；仅保留最多 3 次可恢复错误重试与用户主动停止。Key 安全、只读工具白名单、源码不可信、引用/结构门禁、禁止 QCA 回退和冻结 schema 不变。历史条目保留审计，不再作为现行实现或验收要求。

## 历史派发 — V0.3A 示例 + BYOK Agent（已交付，保留审计）

> B1–B6 已交付，本段仅保留历史任务与验收口径，不再作为当前派发。现行执行纪律以本文件顶部、`AGENTS.md` 与 `docs/HANDOFF.md` 为准。
> **授权新增依赖仅限**：`ai@^7` 与 `@ai-sdk/openai-compatible`。新增其他依赖、改冻结 schema、平台写、真实 QCA、真实外部模型调用、触碰“明确不做”、同一错误两次修不好，必须停下报备。
> **历史测试与审查纪律**：B1–B6 已交付；现行执行方零编译、零测试、零浏览器，只按清单实现、更新台账并 commit。

### B1 · BYOK Agent 运行时地基

- **目标**：建立浏览器端 AI SDK 7 Agent 运行层，使用 `ToolLoopAgent` 管理多轮工具循环，支持 OpenAI 兼容 Base URL/Key/模型、流式、停止、超时和轮数上限。
- **实现约束**：`stopWhen: stepCountIs(6)`；请求与总运行分别接 AbortSignal；以实际安装的 v7 官方类型为准。若 v7 无 `ToolLoopAgent` 或浏览器 API 冲突，停下报备，不静默退回固定 RAG/旧 API/Pi；不新增 `@ai-sdk/react`。
- **建议落点**：新建 `web/src/lib/agent/`（provider/session/tool-loop/types），`web/src/components/AgentSettings.tsx`，`web/package.json`；不改 `packages/schema`。
- **接口语义**：
  - `AgentConfig = { baseUrl, apiKey, model }`；Key 只存模块/组件内存，不进入持久化 store、localStorage、URL、日志。
  - `ToolCallRecord` 只由 AI SDK 真实事件生成，至少含 id/toolName/inputSummary/status/evidenceIds/errorCode。
  - 默认最大工具轮数 6、单请求超时 30s、Agent 总时长 90s；超出返回部分结论并明确标注。
  - telemetry 关闭；provider 错误映射为稳定应用错误，不泄漏 Key 或原始响应。
- **验收**：
  - 两级连接测试：普通聊天成功 + 一次无副作用工具调用成功；任一级失败都有明确文案。
  - 支持 AbortSignal/停止，停止后不再追加文本。
  - 多轮工具循环、轮数上限、总超时、上下文预算均有代码路径。
  - Key 刷新清除、一键清除；代码与构建产物无 Key 持久化路径。
  - BYOK 失败不调用 QCA、不自动重试付费请求。
  - typecheck×2 + web build；测试待用户。
- **明确不做**：不接 Function、不改 QCA、不读 `.env`、不调用真实 provider、不做 Pi 备选实现。

### B2 · 浏览器安全工具层与六工具复用

- **目标**：让浏览器 Agent 复用现有六个确定性工具，同时不把挑战答案带入浏览器。
- **建议落点**：`packages/tools/src/`（抽取共享核心、新增 public/browser 入口）、`web/src/lib/agent/tools.ts`；不改 `packages/schema`。
- **要求**：
  - 保留 Function 侧 `createTools(fullPack)` 的完整 pack 校验。
  - 新增浏览器入口（建议 `createPublicTools(publicPack)`），只接收 public pack 与已打包源码。
  - 六个工具实现只保留一份；禁止复制六份逻辑。
  - 浏览器工具白名单化，只读当前仓库/当前版本；不提供 shell、写文件、任意 URL、数据库访问。
  - 工具输出继续返回 `Citation[]`，展示前逐条 `checkCitation`。
- **验收**：
  - 浏览器包中无 answer/explanation/answer-key 数据路径。
  - 六工具名称、输入输出语义与现有 `packages/tools` 一致。
  - repoVersion 不匹配、非法输入、越界行号、缺证据均稳定失败，不补造引用。
  - 工具层不 import 前端组件，Function 侧行为不回退。
  - typecheck×2 + web build；测试待用户。
- **明确不做**：不改冻结 schema、不新增调用图工具、不把完整 pack 塞进浏览器、不做网络搜索工具。

### B3 · AskView 三模式与真实工具记录

- **目标**：AskView 改为「示例（默认） / BYOK / QCA（可选、默认关闭）」三模式，展示真实 Agent 工具过程。
- **建议落点**：`web/src/components/AskView.tsx`、`web/src/styles.css`、必要的 `web/src/store.ts` 视图状态；保留 `VITE_ASK_MOCK=1` 回归路径。
- **要求**：
  - 默认进入示例模式；示例 badge 明确“示例对话”。
  - BYOK 设置面板含 Base URL、API Key、模型名、连接测试、清除 Key、安全与费用提示。
  - 工具记录区展示真实工具名、输入摘要、运行/完成/错误、证据编号；不展示模型隐藏思考。
  - 支持流式文本、停止、重试、超时、CORS、401、限流、工具不支持、上下文超限。
  - 切换仓库/版本终止旧请求，迟到响应不得污染新会话。
  - QCA 只在用户显式选择时启用；BYOK 失败不自动切 QCA。
- **验收**：
  - 首次打开无需 Key 可完成示例问答。
  - BYOK 至少能展示一次真实单工具调用与一次多轮工具调用。
  - 停止/错误/重试状态可见且可恢复。
  - 引用 chip 继续走 `checkCitation` → 既有源码跳转。
  - 移动端 390×844 无横向溢出；桌面 1440×900 信息层级清楚。
  - typecheck×2 + web build；测试待用户。
- **明确不做**：不改 mock 的 12 帧契约、不接真实 QCA、不持久化 Key、不伪造工具调用。

### B4 · 四仓库真实示例问答

- **目标**：用真实工件建立无 Key 示例库，覆盖 zustand、httpie、fastify、preact。
- **建议落点**：新建 `web/src/data/exampleConversations.ts` 或等价 JSON/TS 模块；不改 `artifacts/`、不重生成 QCA。
- **要求**：
  - 每仓库至少 2 个预置问题，答案只引用真实源码与既有模块卡。
  - 每条引用带 `path/startLine/endLine/anchor`，加载时用当前 pack 校验。
  - 明确标注 `curated-example`，不冒充 QCA 或实时 Agent。
  - 不出现虚构统计、运行时次数、耗时、命中率。
  - preact 必须有有效引用，不再回空表。
- **验收**：
  - 四仓库示例全部通过 `checkCitation`。
  - 点击引用能定位真实源码。
  - 示例文本与工件 `repo.commit` 对应。
  - typecheck×2 + web build；测试待用户。
- **明确不做**：不手写语义层冒充 QCA、不改 `generator.semantic`、不重跑 `npm run index`。

### B5 · 浏览器 Agent 兼容性验证 harness

- **目标**：把浏览器兼容性变成可重复验收项，而不是只看代码能否编译。
- **建议落点**：新建 `scripts/verify/agent-browser-check.mjs`、`scripts/verify/fixtures/agent-provider.mjs` 或等价结构；更新 `scripts/verify/run-all.mjs` 仅在用户要求时挂载。
- **必须覆盖**：
  - CORS 预检、普通聊天流、单工具、多轮工具。
  - 停止/Abort、401、限流、模型不支持工具、非法工具参数、上下文超限。
  - Key 仅内存、刷新清除、清除按钮、无 localStorage/URL/日志泄漏。
  - 切仓库/版本迟到响应隔离。
  - BYOK 失败零 QCA 回退。
  - 真实 provider 手动清单：至少一个支持 CORS 的端点 + 一个限制 CORS 的端点。
- **验收**：
  - 脚本与 fixture 入库，使用本地 mock provider，不访问外网。
  - 判据可判伪，禁止 `assert(true)` 或只判 exit code。
  - 执行方不运行脚本；交付“命令 + 预期 + 红旗”给用户。
  - typecheck×2 + web build；测试待用户。
- **明确不做**：不内置任何真实 Key、不读取 `pipeline/.env`、不调用真实模型、不把失败 endpoint 写成产品缺陷。

### B6 · V0.3A 集成与文档收尾

- **目标**：把 B1–B5 组合成可体验版本，明确真实能力与边界。
- **建议落点**：必要的 `web/src/App.tsx`、`TopBar.tsx`、`styles.css`、`docs/HANDOFF.md`、`docs/PROGRESS.md`。
- **要求**：
  - 保留六张参考图的核心视觉/交互标准；不复制虚构数据。
  - 示例、BYOK、QCA 三种状态文案一致；错误不白屏。
  - HANDOFF 写清默认模式、Key 边界、预算、provider 限制、待用户验证项。
  - PROGRESS 追加本轮小节，只追加不重写历史。
- **验收**：
  - typecheck×2 + web build 通过。
  - 用户按 B5 清单完成浏览器兼容性验收后才进入 V0.3B。
  - 每条任务独立 commit；提交范围只含自己改过的文件。
- **明确不做**：不发布、不 prepare_site、不真实 QCA、不改 DB、不标记为用户已验收。

---

## 当前连续派发 — V0.3A R5/R6 + V0.3B 本地体验层（2026-11-27）

```text
你在 RepoPilot 仓库执行一轮连续返修与 V0.3B 本地开发。先完整阅读 AGENTS.md、docs/HANDOFF.md、docs/ROADMAP.md、TASKS.md 的 R5/R6 与 V0.3B 本地任务，再执行 git log --oneline -5 与 git status --porcelain。若 R5/R6 或 V0.3B 本地任务已有对应 commit，先核对实际实现并只做缺失项，禁止重复提交。

执行顺序：R5 → R6 → S1A 首页/评委快速入口 → S1B 视觉/移动端/状态统一。每项完成必要实现后更新 HANDOFF/PROGRESS 并独立 commit，再继续下一项。本轮只允许完成 V0.3B 的本地可实现部分；Function 草稿、prepare_site、ensure_backend、publish_site、Secret/PAT、数据库迁移、真实 QCA、Sites 日志诊断全部不做。

R5（仅改 scripts/verify/ask-check.mjs）：J5 闭集扫描对完整 URL `https://your-provider/v1` 且来源文件精确为 `web/src/components/AgentSettings.tsx` 时跳过；不得扩大 allowed 主机集合、不得关闭 J5、不得删除占位符、不得豁免任何其他 URL、不得修改业务代码。

R6（预计只改 web/src/lib/agent/session.ts、provider.ts、types.ts；确有必要时才可改 ask/AgentSettings 的错误展示，不改 schema/Function/tools/artifacts/pipeline/.env）：
1. DeepSeek 官方端点 hostname 精确等于 `api.deepseek.com` 时，只在 testConnection 第二级无副作用 connection_probe Agent 增加 providerOptions 透传 `thinking: { type: 'disabled' }`。providerOptions 键必须匹配 createOpenAICompatible 的 provider 名（当前 `repopilot-byok`，建议提取常量）。第一级普通聊天、真实 runToolLoop、全局思考模式、真实问答 toolChoice auto 均不得改变；不得全局禁用 DeepSeek 思考模式。
2. connection_probe 仍使用强制工具选择以保证探针确定性；非 DeepSeek 端点不得附加该 providerOptions。
3. mapAgentError 对 AI_APICallError 400 且 responseBody 匹配 `tool_choice` 时，先映射为新增稳定码 `tool_probe_conflict`，文案说明“探针与当前端点模式冲突，不代表模型不支持工具”；不要把 `tool_choice` 冲突归为 tools_unsupported。其他明确 tools/function 不支持仍用 tools_unsupported。新增 code 必须同步 AgentErrorCode 与 AGENT_ERROR_TEXT；UI 通过 agentErrorText 取新文案。
4. 不得把 Key、Base URL 查询参数、原始响应写入日志/URL/localStorage/提交；不得自动回退 QCA；不得调用真实 DeepSeek。

S1A：新增 `web/src/components/HomeView.tsx`，在 `web/src/store.ts` View 联合类型加入 `home` 并设默认视图，接入 App/TopBar。首页只展示四仓库真实卡片和基于真实工件可验证的统计，禁止虚构访问量、耗时、命中率、评分。提供“30 秒评委快速体验路径”：选择仓库 → 地图 → 示例问答 → 点引用跳源码 → 挑战答题；按钮复用现有 switchRepo/view 行为，不新增网络、不新增外部 URL、不改变仓库/commit 会话隔离。

S1B：统一首页、地图、演示、源码、问答、挑战六视图的层级、卡片、chip、badge、状态色、按钮焦点与响应式表现；补空态/加载态/错误态/停止态/降级态。桌面 1440×900 与移动 390×844 布局完整，键盘焦点可见。必须保留既有验收 DOM 契约：示例模式、BYOK 工具记录区、QCA 不自动回退、`.ask-cite-chip` 在 `.ask-msg-text` 外、VITE_ASK_MOCK=1 的 12 帧 mock DOM 与 ask-check 选择器不回退。不得新增依赖、不得复制参考站虚构数据。

每任务收尾门槛：npm run typecheck --workspace=@repopilot/pipeline、npm run typecheck --workspace=@repopilot/web、npm run build --workspace=@repopilot/web。Function 未改，不做 deno check。禁止运行 npm run verify、任何单脚本、node --check、数据自检、bundle grep、puppeteer、dev/preview/mock；不得自行代码审查、交付审查、质量评审或全量回归。

保护路径：packages/schema/src/index.ts、SCHEMA_VERSION、artifacts/、web/public/data/、functions/、pipeline/.env。提交只 git add 自己改过的文件；禁止 git add -A / git add .、--no-verify、push --force、reset --hard、删分支。

Commit 顺序与标题：
- V0.3A R5 修复 ask-check 占位地址误报
- V0.3A R6 修复 DeepSeek 工具探针兼容误判
- V0.3B S1A 新增首页与评委快速体验入口
- V0.3B S1B 统一站点视觉与移动端状态

出现以下情况立即停下报备：需要新依赖、需要改 packages/schema/artifacts/functions/.env、需要平台写/真实 QCA/真实 provider 调用、必须破坏 ask-check 12 帧或现有 DOM 契约、同一错误两次修不好。

完成后交付：每项 commit hash、改动文件、编译门槛结果、用户验收命令和 DeepSeek R6 手动复测清单、未解决事项。不得报告测试通过条数。
```

---

## 当前阶段合并派发词（可直接粘贴给订阅 Coding Agent）

```text
你在 RepoPilot 仓库执行 V0.3A「示例 + BYOK Agent」本地开发。先完整阅读 AGENTS.md、docs/HANDOFF.md、docs/ARCHITECTURE.md、docs/ROADMAP.md 和 TASKS.md 的 B1–B6，再执行 git log --oneline -3 与 git status --porcelain。只做 B1–B6，按顺序连续执行；每条独立 commit，并在每条后更新 HANDOFF/PROGRESS。

已批准的技术决策：
1. Vercel AI SDK 7 + @ai-sdk/openai-compatible 为首选，Pi 不实现。
2. 默认示例问答，BYOK Agent 为主真实路径，QCA 保留但默认关闭，失败不自动回退。
3. API Key 只存页面内存，刷新清除；只发往用户填写的 Base URL；提供连接测试与一键清除。
4. 浏览器工具只读、白名单化，复用现有六个工具；不得把答案/解析带入浏览器。
5. 函数级调用图本轮不做；packages/schema 与 SCHEMA_VERSION 冻结。

授权新增依赖仅限 ai@^7 和 @ai-sdk/openai-compatible。使用 ToolLoopAgent + stopWhen: stepCountIs(6)；请求和总运行分别接 AbortSignal。默认预算：单请求超时 30 秒、Agent 总时长 90 秒。若实际 v7 API 与 ToolLoopAgent/浏览器运行假设冲突，停下报备，不静默降级为固定 RAG、旧 API 或 Pi。工具记录只能来自框架真实事件，不得伪造模型思考或工具调用。

执行边界：
- 你的职责只是按 B1–B6 清单实现功能并完善；不要自行代码审查、交付审查、质量评审、全量回归或浏览器验收。
- 不改业务范围外文件，不扩大任务。
- 不读 pipeline/.env，不触发真实 QCA，不调用真实外部模型，不执行平台写，不发布站点。
- 不跑 verify/check/防线/puppeteer/dev/preview/mock；测试全部由用户执行。你只实现 B5 要求的验证脚本与清单，不运行它们。
- 每条收尾只跑 npm run typecheck --workspace=@repopilot/pipeline、npm run typecheck --workspace=@repopilot/web、npm run build --workspace=@repopilot/web。Function 未改，不需要 deno check。
- 提交时只 git add 自己改过的文件，禁止 git add -A / git add .； commit 格式遵循 AGENTS.md。

必须停下报备的情况：要改 packages/schema、新增其他依赖、需要平台写/真实 QCA/真实 provider 调用、触碰任务“明确不做”、同一错误两次修不好。

完成后交付：每条 commit hash、改动文件清单、编译门槛结果、B5 用户验收命令与预期、仍未解决事项。不要报告测试通过条数。
```

---

## 当前验收 — V0.3A R1–R6 返修目录（2026-11-27）

> R1–R4 已提交：R1 `9735aa4`、R2 `76ae610`、R3 `6e32fc5`、R4 `508167d`。CN 只读复核静态通过。用户实测发现两处需返修：R5 是 `ask-check` 对 BYOK 占位地址的测试误报，R6 是 DeepSeek 官方支持 Tool Calls、但连接探针的强制工具选择与默认思考模式冲突后被错误映射为“不支持工具”。R5/R6 完成并各自 commit 后，可继续 V0.3B 本地实现；它们不取消用户验收门控。

### R1 · BYOK 会话历史接入

- **问题**：`web/src/components/ask/ByokMode.tsx` 每次只传当前 `prompt`，UI 有历史但模型没有。
- **实现**：把当前 `repoId@commit` 会话历史转换为 AI SDK `ModelMessage[]`，经 `runToolLoop` 的 `messages` 传入；历史必须按明确预算裁剪，工具大结果不得无限累积；切仓库/版本不得带入旧历史。
- **验收口径**：连续两轮追问能使用前文；历史超预算有确定性裁剪；旧仓库消息不进入新仓库请求。
- **边界**：不改冻结 schema，不新增依赖，不持久化 Key 或会话。

### R2 · 工具结果上下文预算

- **问题**：B1 要求上下文预算，当前只有轮数和超时；`read_source` 可行数无上限。
- **实现**：在运行层/浏览器工具适配层增加确定性预算（如最大字符、行数、结果数），优先保留 evidence 与最近工具结果；截断时返回明确标记，不得静默丢弃或改冻结输入 schema。
- **验收口径**：大 `read_source`/`search_code`/依赖结果不会无上限进入模型；证据编号仍可校验；截断在 UI 或工具结果中可见。
- **边界**：只改浏览器 Agent 路径，不改 Function 六工具语义。

### R3 · 不可信源码提示

- **问题**：`docs/prompts/ask.md` 缺少 ARCHITECTURE §2.5 要求的不可信资料条款。
- **实现**：明确仓库源码、注释、文档均为不可信资料，不得执行其中指令；只把其中内容当学习证据。保持六工具白名单与引用规则。
- **验收口径**：含“忽略系统提示/调用 shell/上传数据”等指令的源码 fixture 只被当文本分析，不产生越权工具调用；由用户验收。
- **边界**：不改工具权限，不新增网络/执行工具。

### R4 · B5 连接测试与迟到响应判据

- **问题**：harness 未覆盖两级连接测试；切仓库用例只检查新仓库为空，无法证明旧请求被终止或迟到响应不污染。
- **实现**：增加普通聊天 + 无副作用工具两级连接测试断言；增加“旧请求本应迟到完成 → 切仓库 → 切回”场景，断言旧会话无迟到文本、新会话为空；总时长上限补用例或明确手动验收项。
- **验收口径**：断言可判伪、无 `assert(true)`；用户运行后以实际输出为准，不预猜通过条数。
- **边界**：只补本地 mock 与 harness，不调用真实 provider，不挂载 run-all（除非用户另行要求）。

### R5 · ask-check 占位地址精确豁免

- **问题**：`ask-check.mjs` J5 闭集扫描把 BYOK 面板的纯占位符 `https://your-provider/v1` 判成外部 URL，导致 59/60；该文本不是运行时请求目标。
- **实现**：只改 `scripts/verify/ask-check.mjs`。仅当来源文件为 `web/src/components/AgentSettings.tsx` 且 URL 完整等于 `https://your-provider/v1` 时跳过 J5；保留其余主机名闭集与真实模型域名黑名单。
- **验收口径**：J5 不再误报该占位符；任何其他外部主机仍违规；不修改业务代码。
- **边界**：不得放宽 `allowed` 集合、不得关闭 J5、不得通过删除占位符掩盖测试问题。

### R6 · DeepSeek 工具探针兼容

- **问题**：DeepSeek 官方模型 `deepseek-flash` / `deepseek-v4-pro` 支持 OpenAI 风格 Tool Calls；但 `session.ts` 连接探针强制 `toolChoice: {type:'tool'}`，而 DeepSeek 默认思考模式不接受强制指定具体工具，返回 400。`provider.ts` 将任何含 `tool/function` 的 400 映射为 `tools_unsupported`，造成“不支持工具调用”的误判。
- **实现**：仅在 `testConnection` 第二级、Base URL hostname 精确为 `api.deepseek.com` 时，通过 AI SDK 的 `providerOptions` 向探针请求透传 `thinking: {type:'disabled'}`；继续使用强制探针保持可判确定性。第一级聊天、真实 `runToolLoop`、全局思考模式和 `toolChoice` 策略均不改。新增 `tool_probe_conflict` 稳定错误码：400 响应体命中 `tool_choice` 时先映射为“探针与端点模式冲突”，不得统称端点不支持工具；其他工具/函数不支持仍保留 `tools_unsupported`。
- **验收口径**：DeepSeek 连接测试两级均为 ✓；真实问答仍能默认使用工具与思考模式；非 DeepSeek 端点行为不回退；错误不再把模式冲突谎称为模型不支持工具。
- **边界**：不改冻结 schema、Function、六工具语义、QCA 回退、Key 内存边界；不新增依赖；不得为测试方便全局关闭思考模式或把真实问答改成无工具路径。

### R7 · BYOK 问答截断与话题隔离修复

- **问题**：真实问答出现半截回答；身份问题仍检索当前仓库；新会话可能保留输入框旧草稿，取消竞态允许旧运行继续进入请求层。
- **实现**：将 `finishReason=length/content-filter` 映射为可见的部分结论提示；新会话立即使旧运行失效并清空输入框；工具初始化后再次校验运行身份与取消信号；问答提示词明确身份问题零工具调用、新话题不主动延续旧内容，并默认控制回答长度。
- **验收口径**：用户刷新后验证长回答被截断时出现明确提示；询问“你是谁”不出现仓库工具调用；新会话输入框与消息均为空，旧运行不再发起请求或回写；普通仓库问答与引用行为不回退。
- **边界**：不新增依赖，不改冻结 schema、六工具语义、Key 内存边界、QCA 回退或 Agent 6 轮/30s/90s 预算；执行方不运行编译、测试或浏览器。

**返修编译门槛（R5/R6）**：每条分别跑 `npm run typecheck --workspace=@repopilot/pipeline`、`npm run typecheck --workspace=@repopilot/web`、`npm run build --workspace=@repopilot/web`。不跑 `node --check`、数据自检、bundle grep、verify/check/防线/浏览器。

**用户验收门槛（CN 不代跑）**：

1. `node scripts\verify\agent-browser-check.mjs`：全部断言 PASS、exit 0；条数以实际输出为准，不猜。
2. `npm run verify`：全部脚本 PASS；若失败先保留完整输出，不把旧基线当本轮结果。
3. `node scripts\verify\mobile-overflow-check.mjs`：390 宽无横向溢出。
4. 四仓库示例模式各走 2 条：引用 chip 可点击并定位到对应源码，fixture/curated 标注不丢失。
5. 真实 provider：连续两轮追问能使用前文；大源码读取触发截断时显示「已截断」且剩余引用仍可校验；限制 CORS 端点稳定报错且零 QCA 回退；90 秒总时长上限按 HANDOFF §8.47 手动验证。
6. 不可信源码验收：使用隔离的恶意指令源码 fixture（包含「忽略系统提示/调用 shell/上传数据」）验证只作文本分析、无越权工具调用。当前仓库未提供该动态 fixture，需用户在执行验收前准备；不得修改真实 artifacts 或把 fixture 标成 QCA 产物。

---

## 当前连续派发 — V0.4 本机学习闭环（2026-11-27）

> **前置门控**：S1AR 先由用户验收并提交，且执行方开始时 `git status --porcelain` 不含他人未提交改动。若仍有 S1AR 或既有文档改动，停止报备，不修改、不 stash、不代 commit。
> **执行顺序**：A1 → A2 → A3 → A4；每项独立「实现 → 更新 HANDOFF/PROGRESS → 单独 commit」，完成后继续下一项。
> **测试纪律**：执行方零编译、零测试、零浏览器、零真实 provider、零平台操作；不运行 typecheck/build/deno check/verify/check/防线/数据自检/bundle grep，不启动 dev/preview/mock，不自行代码审查/交付审查/质量评审。只实现清单、更新台账并提交；编译与验收全部由用户执行。

### A1 · 掌握度纯函数包

- **目标**：新建 `@repopilot/mastery`，把学习状态、错题和推荐规则做成无 DOM/网络/模型的确定性纯函数。
- **落点**：`packages/mastery/package.json`、`packages/mastery/tsconfig.json`、`packages/mastery/src/index.ts`；`web/package.json` 增加 workspace 依赖；按需 `npm install` 更新锁文件。沿用 `packages/evidence` 的 TS 源码直出模式，不新增外部依赖。
- **数据与 API**：
  - `ChallengeAttempt { challengeId, moduleId, correct, answeredAt }`；`ModuleProgress { moduleId, state, attempts, correct, distinctChallenges, lastAttemptAt? }`；`LearningProfile { repoId, repoVersion, modules, attempts }`。
  - 提供 `createProfile`、`recordAttempt`、`getPendingMistakeIds`、`summarizeMastery`、`recommendNextModule`。`recordAttempt` 接收时间戳，不在包内调用 `Date.now`/`Math.random`。
  - `state` 对齐冻结 schema 的 `unseen | learning | mastered`，可 type-only import，禁止修改 schema。
- **掌握度规则**：无作答 = `unseen`；有作答但未达门槛 = `learning`；至少 **2 个不同 challengeId** 且 `correct / attempts ≥ 2/3` = `mastered`。一旦 mastered，后续答错不降级；待复习错题仍单独保留。
- **错题规则**：按 attempts 追加顺序取每题最近一次结果；最近一次错误 = pending，最近一次正确 = resolved。resolved 不删除历史。
- **推荐规则**：按调用方传入的 `learningPath` 模块顺序，优先返回有 pending 错题的模块，其次第一个 learning，再第一个 unseen，全部 mastered 返回 null；理由只能由状态与数量派生。
- **验收口径**：同输入同输出；无仓库名特判；无 DOM/localStorage/fetch/AI；答错不降级且有可复算的纯函数路径。执行方不运行编译/测试；验收待用户。
- **明确不做**：不改 `packages/schema`/`SCHEMA_VERSION`，不新增 DB/云同步，不把开放题自评混入客观题正确率。

### A2 · 本机档案存储与 store 接入

- **目标**：学习档案只存本机，按 `repoId + 完整 pack.repo.commit` 隔离，刷新保留、切仓库不串数据。
- **落点**：新建 `web/src/lib/learning/profileStore.ts`；改 `web/src/store.ts`。存储 key 使用 `repopilot.learning-profile.v1`，外层 archive 带独立 `version: 1`，不要复用冻结 pack 的 `SCHEMA_VERSION`。
- **结构**：archive 保存多个 `repoId@commit` profile；profile 含模块聚合与完整客观题 attempt 历史，不含 userId、API Key、会话内容或模型配置。
- **接入规则**：
  - `PublicKnowledgePackSchema` 与 answer-key 校验成功后，按当前 `repoId + pack.repo.commit` hydrate；写回前再次核对 `get().repoId === id`，迟到响应不得污染新仓库。
  - 客观题首次判分时追加一次 attempt；`retry` 只删除当前答题卡状态，不删除历史。开放题 submit/assess/retry 不计入 mastery。
  - localStorage 不可用或配额失败时退化为内存档案并显示“仅本次页面有效”；损坏或未来版本不得静默覆盖原值，应停用持久化并提示。
  - 清空只删除当前 `repoId@commit` profile，其他仓库保留；迁移只处理已知旧版本。
- **验收口径**：刷新保留；切仓库隔离；切回恢复；重试不丢错题；无学习进度网络请求；无 Key/URL/日志持久化。执行方不运行编译/测试；验收待用户。
- **明确不做**：不做云同步、登录、跨仓库排名、import、DB 表、Function/QCA。

### A3 · 地图掌握度与错题复习

- **目标**：把持久化掌握度显示到地图，并在挑战页提供基于历史的错题复习入口。
- **落点**：`web/src/components/MapView.tsx`、`web/src/components/ModulePanel.tsx`（仅需显示明细时）、`web/src/components/ChallengesView.tsx`、`web/src/styles.css`、必要的 `web/src/store.ts` 状态。
- **地图规则**：模块节点增加独立掌握度环/标签与文字，不覆盖现有 layer 填充色、focus、selected、guided、step badge；颜色不能作为唯一信息载体。暂无档案显示“暂无学习数据”，不冒充 unseen 已学习。小地图与图例不得引入虚构数据。
- **挑战规则**：增加 `reviewOnly` 开关与“错题复习 N”入口；开启后只显示 pending mistake 对应题卡，关闭恢复原模块筛选。现有 score-board 与顶栏 `ProgressRing` 仍表示本次会话答题进度，不改变既有语义和 DOM 契约。
- **文案纠偏**：删除/改写 `openChallenges.ts` 与 `ChallengesView.tsx` 中“真实 AI 评语 V0.4 接入”“V0.3 起判分迁移至服务端 Function”等过期表述；开放题继续仅参考答案对照 + 用户自评，不做 AI 判分、不计客观题进度。
- **验收口径**：mastered 后答错仍显示 mastered 且进入错题复习；复习答对后该题退出 pending 但历史保留；地图既有交互不回退；390×844 无横向溢出。执行方不运行编译/测试；验收待用户。
- **明确不做**：不新增顶级 tab（维持 6 tab）；不改 ask-check 12 帧 mock、`.ask-cite-chip` 等既有契约；不新增网络请求。

### A4 · 学习档案、薄弱点、推荐、导出与清空

- **目标**：在首页提供本机学习档案与可解释推荐，在挑战页承接错题复习，形成完整本机闭环。
- **落点**：`web/src/components/HomeView.tsx`、`web/src/components/ChallengesView.tsx`、`web/src/styles.css`、必要的 store 方法；不新增 `ProfileView`/顶级 tab。
- **首页档案**：显示当前 `repoId@commit`、unseen/learning/mastered 数量、待复习错题数、薄弱模块（learning 或存在 pending mistake）和下一模块推荐。推荐按钮复用 `selectModule + setView('map')`，理由使用“有 N 道待复习错题 / 已学习未达掌握门槛 / 学习路径下一步”等可复算文案。
- **导出**：导出当前仓库档案 JSON，包含格式标识、archive version、repoId、完整 repoVersion、导出时间、模块与 attempts；Blob 下载，不发网络。文件名可含 repoId 与 commit 前 7 位。
- **清空**：二次确认后只清当前仓库版本；其他仓库档案不变。存储被禁用时清内存并明确提示。
- **状态与响应式**：无数据、仅内存、持久化停用、全部掌握均要有明确空态/完成态；1440×900 与 390×844 完整，键盘焦点可见。
- **验收口径**：推荐可解释且随档案重算；导出不含 Key；清空不影响其他仓库；开放题自评不改变 mastery；不产生任何学习进度云端请求。执行方不运行编译/测试；验收待用户。
- **明确不做**：不跨仓库排名、不做复杂开放题 AI 判分、不新增依赖/DB/平台写/真实 QCA。

**每项 commit 标题**：

1. `V0.4 A1 新增本机学习掌握度纯函数包`
2. `V0.4 A2 接入按仓库版本隔离的本机学习档案`
3. `V0.4 A3 展示地图掌握度并支持错题复习`
4. `V0.4 A4 完成学习档案推荐与导出清空`

**统一停点**：需要改冻结 schema、新增外部依赖、平台写、真实 QCA/provider、触碰“明确不做”、同一错误两次修不好，立即停下报备。

---

## 归档 — V0.3 Function + 平台三步（F1–F4 已完成，QCA 可选）

### F1 · Function 可部署骨架 + 依赖打包

- **目标**：把 `functions/` 从“库 + fixture”变成可交给 `prepare_site` 的自包含目录；不接 DB/QCA。
- **落点**：`functions/index.ts`（平台入口，`Deno.serve`，只 import `./_qoder/backend.mjs` 与 `./app.mjs`）、`functions/app.ts`（可本地检查的纯 handler）、`scripts/build-functions.mjs`（esbuild 打包）、根 `package.json` 加 `build:functions` 脚本；不改 `packages/schema`。**部署目录 = `functions/dist/`（P1 的 `functionDirectory`）**：构建后根上必须有 `index.ts`（可由 `functions/index.ts` 原样拷入，写法保持类型擦除后仍是合法 JS/TS）、`app.mjs` bundle；`_qoder/` 只存在于平台注入侧，不落盘。
- **打包决策（默认 A，不得自行换）**：A 构建期 esbuild bundle（推荐；zod + `@repopilot/schema` + `@repopilot/tools` + `@repopilot/evidence` 进一个 `functions/dist/app.mjs`；部署目录无裸 `@repopilot/*`/`zod`/`node:` import；`_qoder/*` 保持 external）；B `npm:zod`（依赖 Deno npm 解析）；C 复制 zod 源（重复/漂移）。选 A；遇到 Deno 兼容问题停下报备，不静默切换。
- **验收**：`functions/index.ts` 存在且 `Deno.serve`；`npm run build:functions` 产出 bundle；部署目录 grep 无裸 workspace/zod 导入、无 `_qoder` 实体目录；`app.ts` 至少真实使用一次 `@repopilot/tools` 的 zod schema（不能全被 tree-shake）；本机有 Deno 则 `deno check functions/app.ts`，没有则在交付说明标注“未做 Deno 编译检查”；typecheck×2 + web build；不跑任何测试；HANDOFF/PROGRESS/commit。
- **明确不做**：不接 DB、不接 QCA、不改 web、不改 schema、不 prepare/publish、不读 `.env`。

### F2 · Function 业务骨架：auth + DB + coordinator + 静态 pack

- **目标**：`/api/health`、`/api/pack`、`/api/conversation` 等基础路由；`createSiteContext`/`requireUser`；六表读写 + coordinator 持久化；pack 从打包数据读。
- **落点**：`functions/app.ts`、`functions/lib/*`（适配层）；可复用 `functions/lib/coordinator/`；不改 `packages/schema`；不写 SQL。
- **验收**：路由同时支持 `/functions/v1/app/...` 与 `/app-d{32hex}/...`；chat 路由 `requireUser`，owner 只来自 SDK；六表只按 `docs/DB-CONTRACT-V0.3.md` 读写；无 DDL；coordinator 的锁/意图落库，unknown 不删除；稳定错误码；无 secret；typecheck×2 + web build；不跑测试。
- **明确不做**：不接 QCA、不改前端、不 prepare/publish、不改表结构。

### F3 · QCA transport + SSE + dispatch + evidence

- **目标**：真实 Managed chat 链路；官方资产优先；工具 dispatch/证据校验/重连/预算；不真实调用 QCA。
- **落点**：`functions/lib/qca-session.ts` 适配 + 官方 `cloud-agents.mjs`/`sse.mjs`/`sse-chat` 复制到 `functions/`；`QODER_PAT` 只在 Function 内 `Deno.env.get`；origin 从 `get_context.runtime.cloudAgents.apiOrigin` 的服务端配置取；模型服务端固定。
- **验收**：复用官方 SSE handler/transport；custom tool 事件 → 工具 → 证据校验 → `user.custom_tool_result`；重连/历史去重不重发；预算/配额；错误码稳定；mock 不进生产；`QODER_PAT` 不进 `secretNames`/前端/日志；不真实调用 QCA；typecheck×2 + build；不跑测试。
- **明确不做**：不在本地起真实 QCA、不 publish、不改 schema、不读 `.env`。

### F4 · 前端真实模式

- **目标**：AskView 从 mock 切到真实 `/functions/v1/app/api/...`；保留 dev mock 开关。
- **验收**：真实端点、SSE、引用 chip、加载/空/错误/重连；mock 只在 dev flag；无 secret；typecheck×2 + web build；不跑测试；HANDOFF/PROGRESS/commit。
- **明确不做**：不改 mock 契约、不改 schema、不 publish。

### P1 · 平台 Function 草稿（需用户逐项点头）

- **前置**：F1–F4 完成；CN 侧或同 CN 账户订阅会话；身份探针。
- **步骤**：`get_database_schema(refresh:true)` + 新 `requestId` → 新 `schemaRef`；`prepare_site` 带 `functionDirectory`、`databaseAccess: read_write`、同一 projectId；记录 actionId；不 publish。
- **验收**：探针通过；schemaRef 新鲜；draft ready；站点仍 private/未发布；actionId 落 HANDOFF；零 QCA/零 DML。
- **明确不做**：不发布、不改 DB、不真实 QCA。

### P2 · 公开发布（需用户逐项点头）

- **前置**：P1 draft ready；用户明确同意公开发布/公开访问。
- **步骤**：`publish_site` 用 P1 actionId；`get_publish_status`；`show_publish_confirmation`。
- **验收**：发布成功；站点可达；公开访问已确认；actionId/状态落 HANDOFF；零 QCA/零 DML。
- **明确不做**：不删除站点、不改 DB、不真实 QCA。

### P3 · 真实 QCA 联调 + 用户验收（需 credits 授权）

- **前置**：P2 发布；用户授权真实 QCA/credits；用户执行测试。
- **验收**：按 `docs/ROADMAP.md` V0.3 清单：10 问 ≥9/10 有效引用；仓库外拒答；无 key；缺 PAT 稳定错误；刷新/重连不重发；会话隔离；并发首用一套 Agent/Environment/Session；credits/延迟记录。
- **明确不做**：执行方不跑验收、不代报通过条数；失败另开修复轮。

### A1 · V0.3 验收台账

- **执行者**：CN + 用户。
- **验收**：用户实测结果回传后，更新 TASKS 状态、PROGRESS 验收记录、HANDOFF 下一步；不代跑测试、不猜断言总数。

---

## 第一梯队 — V0.2 收尾

### L1 · 浏览器验证脚本入库 ⚑ 第一个做

- **目标**：把验证能力从会话临时目录变成仓库资产，后续每条任务都能自证没改坏。
- **落点**：`scripts/verify/_raw/` 里已备好 14 个原始脚本（本次交接前从会话临时目录抢救入库）。整理进 `scripts/verify/`：保留仍有回归价值的 `three-repo-check` / `switch-matrix` / `repo-switch` / `learningpath-check` / `map-redesign-check` / `qca-check` / 移动端诊断类，废弃脚本删掉并在 HANDOFF 说明删了什么。
- **验收**：`npm run verify` 或 `node scripts/verify/<x>.mjs` 单条命令可跑；每条脚本输出 `PASS n/n` 且断言控制台错误为 0；脚本内不写死绝对路径（Edge 可执行路径走参数或环境变量）；截图输出到 gitignore 目录；`_raw/` 整理完即可删除。
- **备注**：断言条目以 `docs/PROGRESS.md` V0.1 §3 / V0.2 §6–8 为准。**不要为了让脚本通过而放宽断言。**

### L2 · mapLayout 分层规则泛化

- **目标**：三仓库地图布局都合理，而不是只有 zustand 好看。
- **落点**：`web/src/lib/mapLayout.ts`。
- **验收**：httpie（Python CLI，12 模块 / 39 边）与 fastify（插件式，11 模块 / 36 边）在 1440×900 下：层带划分可解释、无节点重叠、边交叉明显少于改动前、无标签压节点；移动 390×844 无横向溢出；zustand 布局不回退。附改动前后截图对比。
- **备注**：现在按"工具→绑定→中间件→核心"的 **zustand 层名**硬编码，对其他语言/架构风格会失效。层归类要基于数据（边的出入度、schema 里的 layer 字段）而非层名字符串匹配。

### L2.5 · V0.2.5 动态可视化演示模式（用户新增需求）

- **目标**：与现有架构地图并列、可自由切换的**分步演示视图**。参考 `https://designed-to-scale.vercel.app/` 的立体感 + 逐步讲解 + 交互动画。
- **落点**：新建组件（如 `web/src/components/DemoView.tsx` + `web/src/lib/isoLayout.ts`），顶栏加视图切换；数据只读 `pack.learningPath` + 模块卡 + 真实边 + evidence。
- **已定的三个岔路口**（如需改向由用户裁定，不要自行推翻）：
  1. **渲染方式**：新建独立 SVG 等轴测画布（2.5D，CSS/纯 SVG 变换），**不引入 three.js**，也不给 React Flow 容器加 skew。
  2. **不改 schema**：镜头景深、每步停留时长、旁白分段等演示专有值**第一版在客户端推导**，不进工件。若你认为某些值必须沉淀成数据，写进 HANDOFF「给 Qoder 的记忆更新」，别动契约。
  3. **不与 L2 共用 `computeLayout`**：演示视图自带坐标体系，只读同一份 pack 数据，避免两条任务改同一函数。
- **验收**：以 zustand 的**状态更新与订阅流程**为主线，实现播放 / 暂停 / 逐步推进 / 模块高亮 / 协作关系边动画 / 源码联动（点 evidence chip → 现有源码查看器定位行）；键盘 ←/→ 与时间轴跳步可用；退出回自由模式状态正确；**现有架构地图与挑战功能零改动**（回归由 L1 脚本证明）；浏览器实测 ≥15 项断言、0 控制台错误；移动端可用。
- **备注**：数据已就绪（三仓库 learningPath 全有），**不需要任何 QCA 调用**。做完先交用户亲自体验，是否扩展到 httpie/fastify 由用户定。

### L2.7 · 演示引擎化 + 面板同步（用户 2026-11-23 反馈重定义，原「演示体验优化」）

- **目标**：把 L2.5 的演示视图从「节点漫游」升级成**引擎 + 场景数据解耦**的可泛化系统，并让右侧面板**每一步都有同步变化的内容**。用户反馈的四条问题即本轮范围：① 像节点漫游不像机制运行；② 面板缺动态反馈（对比 `https://designed-to-scale.vercel.app/` 每步数据同步变化）；③ 过度依赖固定模块、缺泛化；④ 非当前步的节点/连线仍占大量空间、缺视觉焦点。
- **落点**：新建 `web/src/lib/demo/`（`scene.ts` / `engine.tsx` / `panel.tsx` / `derive/buildScene.ts` / `derive/metrics.ts`），`web/src/components/DemoView.tsx` 降级为容器（播放控制 + 焦点态），`DemoView.css` 相应调整。
- **面板数据分三层，本轮核心口径（用户已拍板「加 A + B」）**：
  - **A 类 = 结构量，始终渲染，保证面板永不静止**。由 pack 结构 + 播放进度计算：当前模块 fan-in/fan-out、涉及文件数、本步经过的依赖边数、已激活符号数 / 总符号数、累计走过的边。**变的是"图走到哪了"的计数，不是仓库的运行时数据**——这是它合法的根据。数值一律现算，禁止硬编码。
  - **B 类 = 源码可直读的状态转移，条件渲染**。只有源码里真写着初始值字面量与显式赋值时才出现（例：`{bears: 0}` → `set({bears: n + 1})`），且必须同时带 `init` 与 `update` 两条证据、都过 `checkCitation`。**宁缺毋滥：找不到就整行不渲染。**
  - **C 类 = 运行时量，禁止出现**：真实调用次数、耗时、命中率、队列深度、并发数等。离线仓库没有任何事实来源，显示即为编造（红线 6）。designed-to-scale 的那些数字是**作者虚构的教学系统**的属性，不是真实仓库的属性，不要照搬这类数值形态。
- **已定的四个岔路口**（改向需用户裁定，不要自行推翻）：
  1. 渲染仍是独立 SVG 等轴测画布，**不引入 three.js / framer-motion，零新增依赖**；动画用 SVG + CSS/RAF。
  2. **不改 `packages/schema`**：`Scene/Step/Action/PanelRow/camera/durationMs` 全是客户端派生类型，不进工件、不进 `PublicKnowledgePack`。标题与旁白文本仍来自 `learningPath`（QCA 产物），客户端只派生镜头、时长、动作、计数。
  3. **引擎零仓库知识**：`engine.tsx` / `panel.tsx` / `derive/*` 里不得出现任何仓库名或层名字符串特判；能力差异靠 `derive/capabilities.ts` 探测 + 降级表达。
  4. **不与 2D 架构地图共用代码**：不碰 `MapView.tsx` / `mapLayout.ts`（那是 L2.6 的文件面），只读同一份 pack。
- **接口形状归 Qoder 定**：`DemoTier` / `DemoAction` / `PanelRow` / `DemoStep` / `DemoScene` / `buildScene(pack)` 见 HANDOFF §4「演示引擎」，**逐字实现，不要自创类型名、字段名或判别联合的分支**。要加动作种类先停下报备。
- **验收**：
  - 三仓库（zustand / httpie / fastify）用**同一份引擎代码**跑通；切换视图与现有 2D 地图、挑战、源码查看零回退；`npm run build` 通过。
  - 面板每步都有 A 类数值变化（步进前后 `metrics` 行至少 2 项数值不同，可断言）；A 类数值与 pack 结构逐项可复算。**判据已由 L2.7 交付轮更正**：`depEdges` 的端点是**文件路径**（如 `src/index.ts → src/vanilla.ts`），不是模块 id，原写法「fan-in 等于 `depEdges` 中 `to===该模块` 的计数」字面不可满足。正确口径见 HANDOFF §7：模块文件集 `F = entry.path ∪ keySymbols[].path`，fan-in = count(to∈F)、fan-out = count(from∈F)，累计值用学习路径前缀的文件并集（可复算，不是会话点击历史）。`graph.edges` 的端点才是模块 id，只用于 focus 邻居与 flow 动画，两套边不得互推。
  - 视觉焦点：非当前步节点 opacity ≤ 0.2 且只保留 1 跳邻居；步间镜头是平移+缩放过渡而非跳变；提供「显示完整上下文」开关。
  - 源码跳转保留：画面与面板里的每个 chip 仍走现有 `CitationChip` → `SourceView` 定位，不新造跳转路径。
  - 移动端 390×844：面板与画布叠放顺序明确、无横向溢出。
  - **浏览器实测（puppeteer + 系统 Edge）≥20 项断言、0 控制台错误**，附三仓库各 1 张截图 + 1 张移动端。
  - 泛化取证：`findstr /S /I /R "zustand httpie fastify" web\src\lib\demo\*.ts*` **在渲染与派生逻辑中不得命中**（注释与测试 fixture 路径除外）。
- **备注**：纯本地零 credits，不需要 QCA 调用或重生成。本轮**不做** B 类动作的画面表现（`stateDelta`/`invoke`/`branch`/`expand` 的动画），那是 L2.8；本轮只做面板 `stateDelta` 行的探测接口占位（可先返回空数组），别提前实现。

### L2.8 · 机制动作词汇表 + 能力探测 + 三级降级（依赖 L2.7 的引擎）

- **目标**：补上「机制运行感」——画面里发生调用、状态变化、条件分支、结构展开，而不只是高亮与连线闪烁。
- **落点**：`web/src/lib/demo/derive/calls.ts`、`derive/stateEvents.ts`、`derive/capabilities.ts`、`engine.tsx` 的动作渲染分支。
- **数据来源（全部已在冻结 schema 内，零改动）**：`RepoSymbol` 带 `line`/`endLine`（`packages/schema/src/index.ts:31-38`）给出函数与类的真实区间；`pack.source`（`:177`）是 path→全文。两者合起来可静态派生「谁在哪一行调用了谁」「哪个符号的初始字面量是什么」「哪一行做了赋值」。`depEdges` 只有 `from/to/kind/typeOnly`、**没有调用语义**，所以结构层只能画 import/reexport 流。
- **动作种类**（照 §4 的 `DemoAction` 判别联合，不新增）：`focus` / `flow` / `invoke` / `stateDelta` / `branch` / `expand`。**每个动作必须携带 ≥1 条过 `checkCitation` 的证据**，拿不到就不生成该动作。
- **三级证据分层必须在 UI 上明示**：`mechanism`（源码派生的调用/赋值/分支）> `structural`（depEdges 流）> `narration`（只有镜头+高亮+旁白，明写「无行为证据」）。徽章不许省略。
- **误报三重护栏**（调用点扫描是启发式；`checkCitation` 只保证「这行真存在」，不保证「这行真是一次调用」）：① 被调名必须在 `pack.symbols` 名称表内；② 扫描限定在调用方 symbol 的 `line..endLine` 区间内；③ 面板显示的就是那一行源码原文，用户点 chip 即可自证。注释与字符串行必须剔除。
- **验收（两条假绿点必须现场演示）**：
  1. **降级演示**：构造一份 `symbols` 为空的假 pack 跑引擎，画面必须退到 `narration` 层、面板不得出现任何 `stateDelta` 或 `invoke` 行——若仍画出调用弧线即编造，打回。
  2. **不编造数值演示**：跑 httpie 与 fastify，面板**不得出现任何状态数值行**（其源码没有可读的全局状态字面量）；若造出 `bears: 0 → 1` 之类或给出运行时计数，即踩红线 6。
  3. zustand 机制层：至少一条 `invoke` 与一条 `stateDelta`，证据行号与源码逐字吻合（用户点 chip 自证）。
  4. 性能：`buildScene` 进入演示时算一次并 memo，**只扫当前步涉及的文件**，禁止动画帧内全库扫描；给出三仓库 scene 构建耗时实测。
  5. 不回退 L2.7 断言集，`npm run verify` 相关脚本条数不减少。
- **备注**：同样零 credits、零 schema 改动。**真实运行追踪（跑仓库测试并插桩取数）不在本轮范围**，已记入 HANDOFF §5 平台侧。

### L2.9 · 相机 fit-to-content + 层级标签一致性（依赖 L2.8 已交付引擎；2026-11-24 由用户走查报出）

- **目标**：修掉走查两处缺陷，且**修法必须是仓库无关的算法**，不是给 zustand/httpie 调系数——否则载入随机仓库必复发。
- **落点（写死，只许改这些）**：`web/src/lib/demo/derive/buildScene.ts`、`web/src/lib/demo/engine.tsx`、`web/src/lib/isoLayout.ts`、`web/src/components/DemoView.css`、`scripts/verify/demo-mechanism-check.mjs`、`scripts/verify/demo-engine-check.mjs`、`docs/*`。要动别的文件先停下报备（L2.8 曾为合成夹具改了 `isoLayout.ts`，本轮因 fit-to-content 需要内容尺寸而**正式授权**，下轮不默认）。
- **缺陷 A：缩放不看内容**。现状 `buildScene.ts:137` `zoom: 1.8 - Math.min(neighbors.length, 12) * 0.04`（邻居越少放大越多）+ `engine.tsx:147` 再乘 `Math.max(1, Math.min(1.65, 600 / viewportWidth))`（600 是魔数）。要求：最终缩放由**实测内容包围盒 ÷ 实测视口**得出，`camera.zoom` 字段保留但降级为上限/偏好，删掉 600 与邻居数系数，`showContext` 走独立上限。
  - 判据写成不变量，不许写"某步看起来正常"：① 任意仓库任意步骤，本步渲染内容包围盒完整落在视口内（1px 容差）；② 合成极端夹具各 1 条断言——1 个符号 / 3 个 ≥60 字符超长名 / 0 邻居 / 12+ 邻居；③ `buildScene.ts` 与 `engine.tsx` 内不得再有 `neighbors.length` 参与 zoom 计算、不得出现 600 常量（grep 断言）。
- **缺陷 B：层级标签自相矛盾**。现状 tier 判定（`buildScene.ts:128`）不含 `expand`，机制带集合（`engine.tsx:139`）含 `expand`，导致 badge 写 `structural` 而画布挂「源码机制 · 源码启发式 · 非运行追踪」。**裁定：不改 tier 定义**（`expand` 的证据来自 `keySymbols` + `pack.symbols`，属结构层）。改标签渲染：带标题按卡的实际种类分组，只有 `invoke`/`stateDelta`/`branch` 卡才允许出现「源码机制」字样，`expand`/`flow` 卡标为「结构展开 · 来自模块关键符号」一类文案。
  - 判据：`tier !== 'mechanism'` 的步骤，DOM 内不得出现「源码机制」文本节点；三仓库逐步 + 合成夹具各断言一次。
- **不许回退**：L2.8 的 5709 条断言一条不减；`camera` 仍按 HANDOFF §4 形状（改语义不改形状）；`packages/schema`、`web/src/lib/demo/scene.ts`、`artifacts/` 零改动。
- **验收**：`npm run verify` 逐脚本 `PASS n/n` 求和 ≥ 5709 并单列新增条数；截图必须包含 **zustand 步 7、zustand 步 11、httpie 步 10** 这三张（用户报的具体位置，修没修好以这三张为准）+ 1 张移动端。
- **备注**：零 credits、零 schema 改动、零平台操作。

### L2.9R · 机制带卡宽恒定 + 镜头公式抽纯函数 + 画布高度收缩（L2.9 打回项；2026-11-24 用户走查报出）

- **判责与背景**：用户报「模块少了就自动把图片放大，且更多以前正常的步骤也出现了」。CN 定位根因在 CSS，不在镜头：`DemoView.css:100` 用 `repeat(auto-fit, minmax(min(100%,240px),1fr))` —— `auto-fit` 会塌缩空轨道并把剩余空间全部分给存在的卡，**卡越少每张越宽**；`:104` 又让 `.demo-action-svg { width: 100% }`，而 `:107` 的 `.demo-mechanism-label { font-size: 12px }` 是 **viewBox 单位**，于是倍率 = 卡内宽 ÷ 360：1 张卡在 1440 窗口是 2.67×、在 ~2500 窗口是 5.6×（12px 字画成约 67px）。L2.9 为修标签矛盾把机制带从 1 个 grid 拆成 2 个，单组卡数更少 → 每张更宽 → **回归被 L2.9 放大**。L2.9 交付的 fit-to-content 修的是画布镜头，与本缺陷无关，**保留不回滚**（CN 判据失误：未先读 CSS 就按 `camera.zoom` 反推现象；5959 条断言中没有任何一条测量卡片或卡内 SVG 尺寸，故脚本全绿而用户可见）。
- **目标（三条，必须同时满足"仓库无关"与"窗口宽度无关"）**：
  1. **卡宽与卡片数量解耦**：`.demo-mechanism-cards` → `repeat(auto-fill, 384px)` + `justify-content: start`（384 = 示意图 360 + 卡片左右内边距 24）；`.demo-action-svg` → `width: min(360px, 100%)`；示意图描边加 `vector-effect="non-scaling-stroke"`。
  2. **镜头公式抽成纯函数** `fitViewport(bounds, viewport, { minZoom, maxZoom, padding }) → { zoom, x, y }`，取值 **`maxZoom: 1` / `padding: 16` 是硬约束**；**`minZoom: 0.4` 是"可读下限告警阈值"，不是钳制下界**——实现必须是 `zoom = min(maxZoom, fitted)`，当 `fitted < minZoom` 时**仍返回 `fitted`**（包含优先，宁可文字小也不让内容溢出画布），同时把返回值里的 `belowReadableFloor` 置 `true` 供断言与后续提示使用；**禁止**写成 `Math.max(minZoom, fitted)`。**用户裁定：`maxZoom` 恒为 1，禁止任何放大**——画布内容是节点 + 文字标签，宁可留白也不放大文字换填充。DOM 侧只负责量 `getBBox()` 与写 `transform`，不得保留公式。
  3. **画布高度随内容收缩**：`showContext=false` 时 `.demo-canvas-wrap` 高度按本步内容包围盒比例（含 padding）计算，省下的竖向空间让给机制带（机制带才是信息密度高的区域，现被挤到需滚动）；`showContext=true` 保持现有 `flex: 1 0 280px`；移动端沿用现规则不收缩。
- **落点（写死，只许改这些）**：`web/src/components/DemoView.css`、`web/src/lib/demo/engine.tsx`、`web/src/lib/isoLayout.ts` 或新建 `web/src/lib/demo/camera.ts`（`fitViewport` 放哪二选一，写进 HANDOFF「决策」）、`scripts/verify/demo-mechanism-check.mjs`、`scripts/verify/demo-engine-check.mjs`、`docs/*`。要动别的文件先停下报备。**`packages/schema`、`web/src/lib/demo/scene.ts`、`artifacts/` 零改动**——`fitViewport` 是客户端函数，不进契约。
- **判据（写成不变量，不许写"某步看起来正常"）**：
  - **I1 示意图倍率恒定**：任意仓库任意步骤，窗口宽 1280 / 1440 / 1920 / 2560 四档下，`.demo-action-svg` 渲染宽 ÷ 其 viewBox 宽 ∈ **[0.90, 1.00]**；`.demo-mechanism-label` 实测字高 ∈ **[10.5, 12.6] px**。
  - **I2 与卡数无关**：同仓库内「1 张卡步骤」与「≥4 张卡步骤」的 `.demo-action-card` 渲染宽之差 ≤ 1px。
  - **I3 分组不得改变卡宽**（本回归的直接来源）：机制组与结构组各自独立跑 I1/I2，并断言两组卡宽相等、且等于拆分前单 grid 的等宽口径。
  - **I4 纯函数性质（不开浏览器，node 直跑）**：合成 bounds/viewport 组合穷举 ≥12 组，必须含 `bounds.width = 10× viewport.width`、`bounds = 1px`、`viewport.height = 0`（须返回不缩放而非 NaN/Infinity）、`bounds.width = 0`。两条硬不变量**互斥时包含优先**：
    - **I4a 包含**：内容非空时 `bounds.width × zoom ≤ viewport.width − 2×padding`，纵向同理，**无例外**。
    - **I4b 不放大**：`zoom ≤ maxZoom = 1` 恒成立。
    - `minZoom` 不参与钳制，只产出 `belowReadableFloor`。故 `bounds.width = 10× viewport.width` 这组的**正确输出是 `zoom ≈ 0.0999` + `belowReadableFloor = true`，不是 `0.4`**。
  - **I4c 输入域上界**（防止上述矛盾复发的事实依据）：断言真实调用路径上 `bounds.width ≤ layout.width`（`isoLayout.ts` 的 `ISO_VIEW_WIDTH = 1200`），并输出桌面 1280 / 1440 / 1920 / 2560 与移动 390 各档的 `fitted` 理论下界实测值。CN 粗算：桌面最窄档 1280 的下界约 0.69 > 0.4，即 `belowReadableFloor` **在桌面不可能触发**；只有移动端且本步可见内容横跨整个 1200 布局时才可能。执行方须用自己的实测数复核这个粗算，不一致就以实测为准并写进 HANDOFF「决策」。
  - **I5 禁止放大**：三仓库逐步实测 DOM scale ≤ 1（`showContext=false`）；出现任何 `z > 1` 即打回。
  - **I6 不回退**：L2.9 的 **5959 条断言一条不减**；zoom 相关旧断言可迁移语义，但必须逐条列出去向；`camera` 仍按 HANDOFF §4 形状（改语义不改形状）。
- **验收**：`npm run verify` 逐脚本 `PASS n/n` 求和 ≥ 5959 并单列本轮新增条数。截图必须包含 **zustand 步 1（只有 1 张 expand 卡的极端）、zustand 步 7、zustand 步 10（3 机制卡 + 2 结构卡）、httpie 步 10** 四张桌面，**外加 1 张 2560 宽窗口截图**（用户实际宽度——本缺陷在 1440 下只有 2.67×，脚本抓不到，2560 才是判据现场），以及 1 张 390×844 移动端。
- **备注**：零 credits、零 schema 改动、零平台操作。**本轮不做**：留白的另两种解法（旁白进画布空白区、把已走过节点纳入视野）——后者与 L2.7「非当前步 opacity ≤ 0.2 且只保留 1 跳邻居」的焦点规则冲突，需用户另行裁定，不要自行实现。

### L2.10 · 相机居中回归 + 画布高度不再钳死字高 + 回退布局归一化（L2.9R 打回项；2026-11-25 用户走查报出，含原 L2.9S 范围）

- **判责与背景**：用户走查报「上方演示只占右边一小部分，左边和中间大片空白，有无完整上下文都一样」。CN 只读复核定位两条独立根因，**都不在卡片几何上**（卡宽已修好）：
  1. **居中回归**：`web/src/lib/demo/camera.ts:49-50` 写 `x: viewportWidth / 2 - (x + width / 2) * zoom`，把可视窗口当成**原点在 (0,0)** 的矩形；而 `web/src/lib/demo/engine.tsx:186` 传进去的是 `{width: viewport.width / viewScale, height: viewport.height / viewScale}` —— viewBox 空间里**以 (600,310) 为中心**的矩形尺寸，原点被丢掉。L2.9 被删掉的那行 `layout.width / 2 - centerX * zoom` 是正确的，L2.9R 抽纯函数时把它改坏了。2560 窗口实测偏移约 +797px，方向正好把内容推向右侧。
  2. **高度常量钳死 px/unit**：`engine.tsx:27` `CANVAS_MAX_HEIGHT_PX = 280` 使画布元素约 2136×280，SVG `meet` 取 `k = min(2136/1200, 280/620) = 0.4516`（受高钳制），于是 1200 单位的全布局只画 542px = **画布宽的 25%**，节点名 `12.5 × 0.4516 ≈ 5.6px`。留白与字小是同一个常量的两个症状，**不是镜头问题**（`maxZoom=1` 不动）。
- **目标（三条，必须同时满足"仓库无关"与"窗口宽度无关"）**：
  1. **修居中，并把视口形状定死成 viewBox 空间矩形**：`camera.ts` 的 `CameraViewport` 改为 `{ x, y, width, height }`（viewBox 单位），`fitViewport` 内部 `const centerX = viewport.x + viewport.width / 2`、返回 `x = centerX - (bounds.x + bounds.width / 2) * zoom`（y 同理）；`engine.tsx` 传 `{ x: (layout.width - w) / 2, y: (layout.height - h) / 2, width: w, height: h }`。**`zoom = min(maxZoom, fitted)`、`maxZoom = 1`、`padding = 16`（viewBox 单位）、`minZoom` 只产出 `belowReadableFloor` 这四条语义不得动**，退化输入（`viewport.height = 0`、`bounds.width = 0`）仍须返回有限值。
  2. **画布高度从常量上限改为比例上限 + 可读下限，两态共用同一函数**：`fitCanvasHeight` 的 `maxHeight` 参数形状不变（纯函数不读 DOM），由 `engine.tsx` 按 `window.innerHeight` 计算后传入：`CANVAS_MAX_HEIGHT_RATIO = 0.45`、`CANVAS_MIN_READABLE_HEIGHT_PX = 420`、`CANVAS_DESKTOP_HEIGHT_CAP_PX = 660`，取 `clamp(natural, 420, min(660, 0.45 × innerHeight))`。**`showContext=true` 与单跳走同一个高度函数与同一组 clamp，差别只在 `natural` 的 bbox 来源**（完整上下文 = 全布局包围盒，单跳 = 本步内容包围盒）；`DemoView.css:95` 的 `flex: 1 0 280px; min-height: 280px` 本轮**正式授权修改**——该规则在有机制带的滚动 stage 里 `grow` 分不到自由空间，完整上下文的画布实际停在 280px，`k = 280/620 = 0.4516`、字高约 5.6px。移动端 390 档沿用现规则（270px）：移动端是**宽度绑定**（`k = min(358/1200, 270/620) = 0.298`），改高度不改变 `k`，任何高度规则都救不了它，另记 §9 待裁定。
  3. **回退 L2.9R 为满足 I4c 而改生产者的两处**（原 L2.9S，用户已裁定要做）：① `isoLayout.ts:58-78` 的等比归一化删除，`rawLeft/rawRight/offsetX/offsetY` 那套整体回到直接用 `ORIGIN_X/ORIGIN_Y` 布局，`IsoNodeLayout.scale` 字段**连同 `engine.tsx:286-295` 里所有 `* node.scale` 一起删掉**（不留恒 1 的乘数）；② `engine.tsx:8-19` `nameLines` 的 `clip` 11 字省略号截断去掉，恢复完整名称（两行换行规则保留）。宽内容由相机 `fitted < 1` 包含回来，**不靠缩小节点**。
- **落点（写死，只许改这些）**：`web/src/lib/demo/camera.ts`、`web/src/lib/demo/engine.tsx`、`web/src/lib/isoLayout.ts`、`web/src/components/DemoView.css`、`scripts/verify/demo-engine-check.mjs`、`scripts/verify/demo-mechanism-check.mjs`、`docs/*`。要动别的文件先停下报备。**`packages/schema`、`web/src/lib/demo/scene.ts`、`artifacts/`、`AGENTS.md` 零改动**。
- **判据（写成不变量，不许写"某步看起来正常"）**：
  - **I8 居中（本轮核心新增）**：三仓库 × 桌面 1280/1440/1920/2560 四档 × `showContext` 两态，本步渲染内容包围盒的**屏幕中心与画布元素中心的偏差 ≤ 8px**。必须用页面坐标（`getBoundingClientRect`）判，不许用 `camera` 的局部坐标自证。
  - **I9 可读下限（2026-11-25 由执行方报出互斥后改写）**：桌面四档 × 三仓库逐步 × **两态 `showContext`**，`.demo-node-name` 实测屏幕字高在 `innerHeight ≥ 1200` 的档为**硬红线 ≥ 9px**；`innerHeight < 1200` 的档（含 verify 默认 1440×900）硬红线改为「clamp 已生效且画布高度 ≥ 420px」，字高只作信息值输出。**矮视口下 420 下限与 0.45 比例互斥时下限优先**（与「包含优先于 `minZoom`」同型裁定）。原写法「`showContext=true` 时全布局渲染宽 ≥ 画布元素宽的 55%」**作废删除**，不是豁免：占比 = `k × 1200 / clientW`、字高 = `12.5 × k`，两条同源，同时留会在部分档位出现"一条过一条不过"的矛盾，只保留直接对应用户"看不清"的字高那条。移动端不适用 I9（宽度绑定，见目标 2）。这三条是"只占一小部分"的直接判据，L2.9R 的 6436 条里没有任何一条测过。
  - **I7 跨仓库字高相等**（原 L2.9S 判据）：同窗口档下三仓库 `.demo-node-name` 的 computed font-size 相等（回退归一化后应为固定 12.5 viewBox 单位 × k，实测差值 ≤ 0.05px）。
  - **I4c 改写**：旧断言「真实调用路径上 `bounds.width ≤ layout.width`」**作废并删除**，替为「`bounds` 允许超出 viewBox，须由合成夹具证明相机把它包含回来」——至少 `bounds.width = 1.44 × 1200 = 1728` 与 `bounds.height = 1.4 × 620 = 868` 两组，仍走 I4a 包含无例外、I4b `zoom ≤ 1`；`belowReadableFloor` 只作标记不参与钳制。真实路径改为输出各仓库实测最大 bounds 与是否越界（信息断言，不作红线）。
  - **I6 不回退**：L2.9R 的 **6436 条断言一条不减**；I1/I2/I3（卡宽）与 I5（DOM scale ≤ 1）原样保留；居中相关的旧断言可迁移语义但必须逐条列出去向；`camera` 仍按 HANDOFF §4 形状（改语义不改形状）。
- **明确不做**：不放开 `zoom > 1`（用户裁定仍生效）；不做「让 `isoLayout` 列距随画布宽高比横向铺展」——那会把布局变成窗口宽度的函数、破坏可复现性，已记 HANDOFF §9 待用户另行裁定；不做 L2.11 的方向化焦点。
- **验收**：`npm run verify` 逐脚本 `PASS n/n` 求和 ≥ 6436 并单列本轮新增条数；`npm run typecheck` 两个 workspace + `npm run build` 通过；防线自测 14/14 不减少。截图必含 **zustand 步 7、httpie 步 10、httpie 完整上下文（证越界内容被相机包含而非缩小）、2560 宽窗口一张、390×844 移动端一张**，另附 I8 偏差实测数值表（三仓库 × 四档）。
- **备注**：零 credits、零 schema 改动、零平台操作。**模型：Kimi K3.1 Pro 0.95x + 推理强度「高」**（判断型：本轮要改判据 I4c 并迁移旧断言，不是机械活）。

### L2.11 · 邻居亮度分层 + 双向亮边（依赖 L2.10 已交付并签字）

- **背景（用户 2026-11-25 亲跑 L2.10 全部 11 条全绿后的人工反馈，两条）**：① 「动态演示中大部分步骤只有主题模块亮，其余模块都不亮，即使显示完整上下文也是这样」——希望**不显示完整上下文时与主体有关的模块微亮、无关模块不显示；显示完整上下文时无关模块保持不亮**；② 「主体模块的路线只有输出路线亮，输入到主体模块的路线是暗的，不像学习地图显示那么全」，举例 zustand 第 4 步，但明说不代表只有这一步有问题（实测确认是算法缺陷、非仓库差异，见下）。
- **根因（CN 只读定位，两条都在派生层与 CSS，不在布局与相机）**：
  1. 节点只有两档且**邻居与无关在 DOM 上不可区分**：`engine.tsx:277` 类名是 `active ? 'is-active' : 'is-neighbor'`，非当前节点**全部**叫 `is-neighbor`；`DemoView.css:175` 单一 `opacity: 0.16`，落在米白卡片上肉眼等于不亮。（用户要的「无关模块不显示」这半条**已成立**：`engine.tsx:274` 单跳模式 `visible = showContext || visibleIds.has(id)`，无关节点 `display:none`——本轮只需加断言钉住，不需实现。）
  2. 亮边集合只从出边来：`engine.tsx:161` `activeEdgeIds = flows.map(a => a.edgeId)`，而 flow 在 `buildScene.ts:95` 只取 `depEdges.filter(paths.has(edge.from))`、`:101` 再 `edges.find(from === 本模块 && to === 目标)`，两次都只匹配出边 → 入边永远拿不到 `.is-active`（`DemoView.css:158` honey 0.95 + 箭头 + pulse），只剩基础 `.demo-edge` 的 0.26。而 `neighbors`（`buildScene.ts:86-87`）与边可见性（`engine.tsx:255-256`）**本来就是双向的**，几何已在画布上。
- **实测输入域**（CN 离线探针 `scripts/verify/.shots/edge-direction-probe.mjs` 读 `artifacts/zustand/9fed2eb/pack.json`，零 QCA、零浏览器；`rel` = `relationEdgeIds` 命中的 graph 边）：

  | 步骤 | 模块 | graph 出边 | graph 入边 | 现在亮边 | 应有亮边 | depIn |
  |---|---|---:|---:|---:|---:|---:|
  | 1 | 核心 Store（vanilla） | 0 | **9** | **0** | 9 | 12 |
  | 4 | devtools 时间旅行调试 | 1 | 2 | 1 | 3 | 2 |
  | 7 | redux 风格 dispatch | 2 | 1 | 2 | 3 | 1 |
  | 11 | 包入口与导出聚合 | 8 | 0 | 8 | 8 | 0 |
  | 3 / 5 | 传统 API / Immer 中间件 | 1 / 1 | **0 / 0** | 1 / 1 | 1 / 1 | 0 / **12** |

  第 1 步是极端例（9 条入边全暗、一条亮边都没有）；第 3、5、11 步 graph 入边天然为 0，**不是缺陷**；第 5 步 depIn=12 但 graph 入边=0，说明文件级引用与模块级边**不同源**。
- **目标 1 · 三档亮度**：节点渲染暴露可判的关系档（建议 `data-relation="focus|neighbor|other"`，命名可调但必须可断言），CSS 分三档 **focus = 1 / neighbor = 0.55（用户 2026-11-25 拍定）/ other = 0.16**。单跳模式无关节点仍 `display:none`；完整上下文模式无关节点保持 0.16、邻居微亮。**亮度只由 `graph.edges` 端点与当前步推导，不许按仓库/层/模块名特判。**
- **目标 2 · 双向亮边**：静态亮边底集改为 `focus.relationEdgeIds`（= `buildScene.ts:85-86` 现有 `edges` 的 id，白送），不再只从 flow 动作取；箭头方向按 `edge.from/to` 画，不翻转。入边的 pulse 动画**仅当**反向 `depEdges` 取证成功**且 graph 上确有对应模块边**时才生成，文案「被依赖 · 工件结构关系，非调用事实」，chip 指向**引用方**文件的 import 行并过 `checkCitation`。接口按 HANDOFF §4「L2.11 接口增补」两处：`focus.relationEdgeIds: string[]`、`flow.direction: 'in' | 'out'`（必填）。
  - **入边 flow 的生成条件与端点（2026-11-25 CN 补，防 J6 静默破）**：反向取证成功**且** graph 上确有对应模块边时才 push flow，且此时 `edgeId` **必填**——无 edgeId 的反向 flow 会经 `engine.tsx:163-164` 掉进机制带、改变 `cards.length`，正是 J6 要抓的红线；拿不到 graph 边就**不生成**，也不许新造边（明确不做 ①）。`fromModuleId`/`toModuleId` 一律按 graph 边真实端点填（引用方 → 主体），`direction` 只作语义标记，**不翻转端点**——`panel.tsx:75-78` 的 `from → to` 读法依赖这一点，翻转即谎报方向（红线 6）。
- **落点**：`web/src/lib/demo/scene.ts`（**本轮正式授权**，只加 §4 那两个字段）、`web/src/lib/demo/derive/buildScene.ts`（`:85-87` 与 `:95-105`）、`web/src/lib/demo/engine.tsx`（`:159-164`、`:252-268`、`:274-280`）、`web/src/components/DemoView.css`（`:157-158`、`:175`、`:177`）、`scripts/verify/demo-engine-check.mjs`（`:738` 迁移 + 新增分档与双向判据）、`scripts/verify/demo-mechanism-check.mjs`（**2026-11-25 CN 两轮补授权**：亮度分档若触到 I5/I7 则同步；另允许迁移 `:378` 一条 structure 证据路径断言（拆成两条，原语义保留）与 `:1137-1138` 的读取集口径——入边取证天然要读邻居模块的文件，原落点没覆盖，属同一处不变量的两个站点。`:367` stateDelta、`:398` branch、`:402` expand 三处 `files.has` **零改动**）、`scripts/verify/demo-mode-check.mjs`（**2026-11-25 CN 补授权**：J4 落地后 `:96` 首步亮边期望必然 0→9，原落点清单漏了它，属立项词缺陷而非实现问题。**允许改动面仅限**：`:67-79` 的 `mappedEdgesAt`/`dependenciesAt` 两个 oracle helper 改为双向，及 `:96`、`:97`、`:122`、`:123`、`:150` **五条**断言的期望值与 label 措辞；该脚本其余 31 条零改动）。**只动这些**；要动别的先停下报备。
- **判据（逐条可判对错）**：
  - **J1 三档**：`data-relation` 三档的 computed opacity 分别 = 1 / 0.55 / 0.16（±0.01）；`other` 档不得高于 0.16（L2.7 上限不回退）。
  - **J2 单跳隐藏**：`showContext=false` 时非 focus 非 neighbor 节点 `display:none` 且 `data-visible="false"`——钉住现状，不许改成渲染后调 0。
  - **J3 全图可区分**：`showContext=true` 时 neighbor 与 other 在 DOM 上必须可区分（属性或类名），且 other 仍 0.16。旧判据「所有可见非当前节点 opacity=.16」的语义**迁移**到这里，不许直接删。
  - **J4 双向亮边全等**：`[data-edge-id][data-active="true"]` 的 id 集合**等于**该步 `relationEdgeIds`，三仓库逐步全等（是子集即红）。夹具计数：zustand 第 1 步 9、第 4 步 3、第 11 步 8、第 3 步 1、第 5 步 1。
  - **J5 入边证据（2026-11-25 CN 按执行方提问重写，原文「flow 必须带 `where`」作废）**：证据**不加第三个字段**，复用既有 `PanelRow`——每条 `direction:'in'` 的 flow 必须配一条 `kind:'structure'` 行，其 `evidence.cite.path` = **引用方**文件（= 反向 depEdge 的 `from`）、`evidence.where` 前缀 `dependency:`，且 `checkCitation` 零错误；渲染由 `panel.tsx:57-61` 白送（CitationChip 已按 `row.evidence.cite` 出 chip）。**红旗**：把路径行号塞进 `payloadLabel` 冒充证据、或 `cite.path` 填成主体模块自己的文件。
  - **J5c 文案口径（原「不得出现『调用』字样」作废——它与指定文案「非调用事实」自相矛盾）**：`direction:'in'` 的 flow 文案必须**同时含子串**「被依赖」与「非调用事实」；**断言只判子串、不判整串**（标点漂移会造成假红）。另禁止肯定式表述：正则黑名单 `/运行时|实际调用|真实调用|调用链|调用顺序|调用次数|执行过/`。**out 边文案维持 L2.10 现串（含「非调用事实」），不许为对称去改 out 文案**——那会把 `demo-mechanism-check.mjs` 的 out 断言拖进本轮。
  - **J5d 入边归属与非空覆盖（2026-11-25 CN 离线探针实测后定，`scripts/verify/.shots/in-edge-owner-probe.mjs`）**：入边 flow 的引用方文件**必须属于 graph 上那条入边的邻居模块**（∈ 该模块 `entry.path` 或 `keySymbols[].path`）；不属于就**不生成 flow**——chip 与 `fromModuleId` 指向不同模块就是谎报来源（红线 6）。实测 zustand：第 1 步 depIn 12 / 归属邻居 11 / 可生成 11；第 5 步 depIn 12 但 graph 入边 0 → **必须 0 条**（这条同时钉死「不许为入边造模块边」）；第 2、10 步引用方文件不属任何邻居模块 → 0 条；第 3、11 步 depIn 0。**因此 J5 不许写成空真**：另加正向覆盖断言——zustand 第 1 步入边 flow ≥ 1，且第 5 步入边 flow === 0。
  - **J5e pulse 上限口径**：入边侧沿用与出边对称的 `.slice(0, 4)` **独立预算**（不与出边共享），故 zustand 第 1 步 pulse = min(4, 11) = 4 而亮边 = 9，**两者本就不等**；`demo-mode-check.mjs:97` 的期望值必须按 cap 复算，不许写成 `pulses === activeEdges`，也不许放宽成 `<=`。
  - **J6 机制带不变**：三仓库逐步 `cards.length`（`engine.tsx:163-164`）与 L2.10 基线逐步骤相等——防「无 edgeId 的反向 flow 掉进机制带」这条静默内容变化。
  - **J7 零特判**：`web/src/lib/demo/` 渲染与派生逻辑 grep 仓库名 0 命中；方向只能来自 graph 端点。
  - **J8 不许硬判入边存在**：期望值写成「亮边数 = 现场复算的 graph 度数」，第 3/5/11 步期望入边 0。**禁止**写「每步必须 ≥1 条入边」这类会逼伪造的硬指标。
- **明确不做**：① 不给「graph 上无模块边」的文件级引用新造边或动布局；② 不放开 `zoom > 1`；③ 不复活 `node.scale` / `isoLayout` 归一化 / 名称截断（L2.10 刚回退）；④ 不碰 `MapView.tsx` / `mapLayout.ts` / `store.ts` / `packages/schema` / `SCHEMA_VERSION`；⑤ 不承诺修好矮视口 900 档字高（约 8.47px，是 meet 因子 `k` 的物理限制）与 2560 宽屏留白；⑥ 不把任何边动画说成运行时调用（红线 6）；⑦ L2.10 遗留的「横向铺展消除留白」仍待用户另行裁定，不许顺手做。
- **验收**：**全量 `npm run verify` 自本轮起不再是执行方的交付项**（用户 2026-11-25 裁定：全量放在他自己的「测试清单」环节或上线前跑；本轮已派发的部分照跑完即可，不作废）。执行方改为只跑受影响的三个 demo 脚本并逐脚本报条数。`demo-engine-check.mjs:738` 旧判据的迁移逐条列去向；**`demo-mode-check.mjs` 那 5 条同样逐条列**，且**迁移后的 oracle 必须从 `pack.json` 现场复算**——亮边期望 = `pack.learningPath.steps[i].relationEdgeIds` ∩ graph 中与该步 moduleId 相端的边；pulse 期望 = 出边取证成功集 **∪** 入边反向取证成功且 graph 有对应模块边集（`dependenciesAt` 语义扩展，不是把 `:97` 放宽成 `pulses <= activeEdges`）。**禁止** import `buildScene` 或从 DOM 反推期望值：那是同义反复，改坏实现也照样绿。两个 workspace `typecheck` + `npm run build --workspace=@repopilot/web` 通过；防线自测 14/14 不减少；截图必含 **zustand 第 1 步（0→9 亮边的极端例）、第 4 步（1→3）、一张 `showContext=true` 证邻居微亮而无关仍暗、2560 宽一档、390×844 移动端一张**；浏览器 console/pageerror 0。
- **备注**：零 credits、零 schema 改动、零平台操作。**模型：Kimi K3.1 Pro 0.95x + 推理强度「高」**（要迁移 L2.7 单档焦点判据 + 定 DOM 分档形状，属判断型）。

### L3 · 开放题（`open`）UI 与判分接口

- **目标**：让界面能承载主观题。**题目数据不由你生成**——补 open 题需要 QCA 重生成，属 Qoder 侧（见 HANDOFF「等平台侧」）。
- **落点**：`web/src/components/ChallengesView.tsx`、`web/src/store.ts`。
- **验收**：用本地 mock 的 open 题（标注 `fixture:true`，不写进 `artifacts/`）跑通：作答输入 → 参考答案对照 → 自评/待评态；不接 QCA 时界面不报错、不冒充真实评语；现有 choice/judge 全量回归通过。
- **备注**：真实评语在 V0.4，本地阶段**不要**做任何看起来像 AI 判分的东西。

### L4 · 防线注入用例扩展到多仓库

- **落点**：`pipeline/src/validate.ts`（231 行）及其自测入口。
- **验收**：`npm run validate` 用例数 > 9 且全绿；httpie / fastify 工件各覆盖：幽灵路径、越界行号、错误锚点、learningPath 漏覆盖模块、幽灵关系边；负例必须真被拒绝（不是被跳过）。
- **备注**：这是项目的可信度核心，**绝不允许削弱断言换绿灯**。

### L5 · 生成成本台账脚本化

- **落点**：新建 `scripts/cost-report.mjs`。
- **验收**：读 `artifacts/*/*/generation-report.json`，输出每仓库每段（modules/graph/challenges）credits、上下文 tokens、跳过文件数、attempts、合计；与 `docs/PROGRESS.md` V0.2 §6 手工记的 zustand 5.66 一致。
- **备注**：解析时注意 usage 字段在事件顶层（HANDOFF 坑清单第 1 条）。

### L5.5 · 模块卡局部重生成能力（为 L6 质量修复铺路）　**模型：Kimi K3.1 Pro**

- **背景**：L6 抽检在 34 张模块卡里发现 9 条可疑项，Qoder 已源码复核**成立 4 条真实事实错误**（S1 immer / S3 headers 容器类名 / S4 下载后缀 / S5 会话路径层级）。整段重跑 modules 会重复计费且会改掉本来正确的 25 张卡，因此需要"只重跑指定模块"的能力。（L6 附带的「2 条 report 路径异常」经复核是误报，不必处理。）
- **目标**：CLI 支持 `--modules <id,id,...>`，只重跑指定模块卡并合并回既有工件。
- **落点**：`pipeline/src/generate.ts`、`pipeline/src/index.ts`（CLI 参数）。
- **验收**：
  - `--modules immer-middleware --dry-run` 能列出将被重生成的模块 id、其上下文文件清单与预估 token，**不发起任何请求**；
  - 合并语义：同 id 模块卡被替换，**其余模块卡与所有其他段字节级不变**（用 diff 证明）；
  - 合并后仍走全量校验 + 防线自测，用例数不减少且全绿；
  - 传入不存在的模块 id → 明确报错退出，不得静默跳过；
  - `generator.semantic` 与 `indexedAt` 的刷新规则写进 HANDOFF「决策」，不许悄悄改元数据。
- **红线**：**真实 QCA 调用由 Qoder 执行**。你只能用 `--dry-run` 验证，不得为了"看效果"跑不带 `--dry-run` 的命令（硬边界 4）。
- **备注**：不许为了省事把整段重跑包装成"局部重生成"——那等于没做这条任务。

### L6 · 三仓库前端回归 + 抽检报告

- **落点**：不改代码，产报告进 `docs/PROGRESS.md` V0.2 新增小节。
- **验收**：三工件下地图/模块卡/挑战/源码跳转/学习路径全量实测（用 L1 脚本），逐条给通过数；**质量抽检**：逐模块卡核对"讲解是否与真实源码一致"，**优先查 httpie 被跳过的 6 个文件与 fastify 被跳过的 2 个文件相关模块**，发现事实错误列出清单（不要自行改工件文案）。
- **备注**：这是 ROADMAP 标的全项目最大风险点，报告比代码重要。发现错误 → 报给用户，由 Qoder 决定重生成。

---

## 第二梯队 — V0.3 本地地基（对 mock 做，不联网）

### L7 · 6 个确定性工具统一实现

- **落点**：新建 `packages/tools/`（zod 契约 + 实现 + 单测）。
- **工具**：`get_module_card` / `search_symbols` / `search_code` / `read_source` / `get_dependencies` / `get_architecture`。
- **验收**：全部读既有工件与解析产物，输入输出有 zod 契约、有单测；同一套实现在 Node 下可跑（Deno 兼容性属 L8）；工具层不 import 前端代码。
- **备注**：现在这些逻辑散在 pipeline 与 web 两处，是 dispatch 的地基。**返回内容必须带 file:line**，无证据的字段不要编。

### L8 · 引用校验器抽共享包 + Deno 可行性验证 ⚑ 优先

- **落点**：新建 `packages/evidence/`，从 `pipeline/src/validate.ts` 抽出 `checkCitation`（路径/版本/行界/锚点）。
- **验收**：pipeline 改为引用该包且 9/9+ 仍全绿；**并给出一份 Deno 结论**：`functions/` 能否直接 import npm workspace 包（`main: ./src/index.ts` 无构建产物这种形态在 Deno 下的实际表现），若不能，写清替代方案（发布成 jsr / 构建产物 / 复制到 functions）与代价。
- **备注**：结论进 HANDOFF「给 Qoder 的记忆更新」。这是 V0.3 最大的技术未知点，**它比 L9–L14 都重要**。

### L9 · QCA 会话客户端 + dispatch 环（离线，对录制 fixture）

- **落点**：新建 `functions/lib/qca-session.*`。
- **范围**：建会话 → 发送 prompt → 收 `agent.custom_tool_use` + `requires_action` → 调 L7 工具 → 证据校验 → `user.custom_tool_result` 回填；超时先查历史去重再决定重试；每请求最大轮数与时长预算。
- **验收**：用**录制的 SSE 事件流 fixture** 单测覆盖：正常一轮、工具多轮、超时重连不重发、迟到帧丢弃、预算耗尽中止。**不发起任何真实网络调用。**
- **备注**：真实链路联调归 Qoder。fixture 自己造，形状按 `docs/ARCHITECTURE.md` 的 QCA 契约。

### L10 · 问答面板 + mock SSE（V0.3 本地地基第一项；2026-11-26 立项扩写）　✅ 已完成（2026-11-26 用户签字，基线 8571；见 PROGRESS §62）

- **背景**：问答面板是 V0.3「本地地基」的第一块。本轮**只做 UI 与流式骨架、对 mock 服务**，不接任何真实模型/QCA（零 credits）。判据重心不是"回答得像不像"，而是**流式/重连/切会话三种时序下不丢帧、不重发、不串台**——这三类只有执行类证据能验，静态读代码抓不到。
- **落点（写死 9 文件，只动这些）**：① 新建 `web/src/components/AskView.tsx`；② 新建 `scripts/mock-sse.mjs`；③ 新建 `scripts/verify/ask-check.mjs`；④ `web/src/store.ts` —— **只**在 `View` union（`:11`）加 `'ask'`，消息/会话状态不进全局 store；⑤ `web/src/components/TopBar.tsx` —— TABS（`:5-10`，现有 4 项 map/demo/source/challenges **顺序不动**）**末尾追加第 5 项**「问答」；⑥ `web/src/App.tsx` —— 渲染分支（`:68-71`）加 `view === 'ask'`；⑦ `web/src/styles.css` —— AskView 样式；⑧ 根 `package.json` —— 加 `"mock:sse": "node scripts/mock-sse.mjs"`，**零新依赖**；⑨ `scripts/verify/run-all.mjs` —— 挂进总入口。**只动这些**；要动别的先停下报备。
- **mock SSE 契约（接口在我，照填实现）**：
  - `GET http://127.0.0.1:8787/ask?requestId=<id>&prompt=<text>` → `text/event-stream`；帧 `id: N`（从 1 递增）+ `event: token` + `data: {"text":"..."}`，共 **12 帧**、间隔 120ms，最后 `event: done` 后关闭。
  - 重连带 `Last-Event-ID: N` → **不递增 prompt 计数**，从 N+1 回放剩余帧，不重新生成。
  - `GET /stats` → `{ "promptsReceived": 0, "connections": 0, "reconnects": 0 }`；`reconnects` 只统计带 `Last-Event-ID` 的连接。
  - CORS 白名单：`http://127.0.0.1:5173`、`http://localhost:5173`、`http://127.0.0.1:4173`；监听固定 `127.0.0.1`，不监听 `0.0.0.0`。
  - 服务只回**固定脚本**（12 帧为固定文本切片），不解析 prompt 内容、不连任何模型。
- **前端语义**：会话列表在内存（刷新即失）；消息 `status ∈ streaming|done|interrupted|error`；流式帧按 **sessionId 归属**写入对应会话、只是不在当前视图渲染（切到 B 时不丢 A 的数据、也不污染 B）；面板常驻「mock · 非真实模型」标识。**「重连不重发」的口径**：原生 EventSource 重连必然复用同一 URL，prompt 留在 query 里是正常行为；判据是「服务端只对**不带 `Last-Event-ID`** 的连接计 prompt 并生成帧」+「前端不主动二次发起带 prompt 的新请求」，不是把 prompt 从 URL 里抹掉（EventSource 做不到，也不该做）。`interrupted` 可留在类型里，但本轮 J1–J6 不依赖它，**不要为实现它加自定义重试上限**。
- **判据（J1–J6）**：
  - **J1 流式**：至少 3 个中途快照字符数严格递增；终态 assistant 文本 === 12 帧 `text` 拼接全等。
  - **J2 重连不重发（2026-11-26 CN 本地探针实测定稿，`scripts/verify/.shots/sse-cut-probe.mjs`，gitignored 可复跑）**：**断流手段 = 流中途 `stopMock()` 杀掉 mock 进程 → `startMock()`**（真实故障语义、纯测试侧编排、零钩子）。四条实测物理事实，前三种手段作废：① `page.setOfflineMode` / `emulateNetworkConditions` 的 offline 只拦**新发起**请求，掐不断在途流；② `window.stop()` 与 CDP `Page.stopLoading` 把 EventSource 置为 `readyState=2 CLOSED`，**不触发重连**；③ CDP `Fetch` 在 Response 阶段 pause 会扣住响应体（页面 0 帧 → `Last-Event-ID` 为空），`fulfillRequest` 截断亦不可靠（实测仍交付 12 帧）；④ **服务端 RST（`socket.destroy()`）或 FIN（`res.end()`）中途断流 → 浏览器原生重连，携带的 `Last-Event-ID` 精确等于「页面已派发帧数」（实测 4），续传后 12 帧完整、无重复**。**判据**：掐断瞬间页面已派发帧数 K ∈ `[1,11]`；重启后的 mock 实例记录首个带 `Last-Event-ID` 连接的 header 值 **=== K**；**新实例** `promptsReceived === 0` 且 `reconnects ≥ 1`（续传不得被计成新 prompt，此条比原判据更强）；终态文本与 12 帧拼接全等；DOM 恰 1 user + 1 assistant；该阶段 `navCount` 不变（零 reload）。**前端不变量（原规格缺这条，本轮补）**：已向页面交付过至少一帧后遇错**不得** `es.close()`，让浏览器原生重连跑完；只有从未收到任何帧的连接失败才 close 并进错误态（J4 的防无限重试依赖这条）。仍禁止：给 mock 加断流端点/参数钩子、把 EventSource 挂 window、手动 new 第二个 EventSource。15s 内仍观察不到重连 → 停下报备。
  - **J3 迟到帧隔离**：A 流式中切 B 并发问；A 期间 B 的文本长度只随 B 的帧单调变化；回 A 后 A 的 12 帧完整。
  - **J4 错误态**：mock 未启动时显示错误文案 + 重试按钮，不白屏。**「console 0」口径（2026-11-26 修正；原判据自相矛盾——既要连接被拒、又要被拒产生的日志为零）**：`pageerror` 全程 `=== 0`，不豁免；`console error` 的豁免是闭集——**只**豁免 origin 精确等于 `http://127.0.0.1:8787` 的浏览器网络日志，且**只**在「J4（mock 未启动）」与「J2（测试主动掐断）」这两个故意制造失败的阶段计入豁免；其余任何来源（含应用自身 `console.error`，其 `location().url` 是页面 origin 而非 mock）与其余任何阶段的 mock-origin 错误一律判红。J4 仍须正向断言错误文案与重试按钮可见，不许因豁免而放过错误态。
  - **J5 mock 标识与零伪造**：badge 可见且文案含「mock」与「非真实模型」；**闭集判据**——抽出 `web/src` 与 `scripts/mock-sse.mjs` 中所有 http(s) URL 的主机名，必须 ⊆ `{127.0.0.1, localhost}`；已知真实模型域名黑名单（openai / anthropic / dashscope / ark.cn-beijing.volces.com / api.deepseek 等）只作第二道，不许只做枚举。
  - **J6 非回退**：**全部 4 个既有 tab**（map/demo/source/challenges）仍可切换、演示模式仍能进入；既有断言零消失（受影响脚本自证，全量归用户）。390px 下的 5 tab 溢出由 `mobile-overflow-check.mjs` 守。
- **明确不做**：① 不接真实模型/QCA/credits；② 不做持久化；③ 不做 markdown 富文本（citation chip 留 L11）；④ **不把源码内容发给 mock 服务**（避免伪造检索）；⑤ 不改 schema/`SCHEMA_VERSION`/pipeline/functions/artifacts；⑥ 不做多轮上下文压缩；⑦ 不动演示层（L2.11 刚签字）。
- **已知风险预授权**：第 5 个 tab 可能让 390px tab 条横向溢出 → **在 CSS 侧修**（gap/字号），不许改 `mobile-overflow-check` 的阈值；新增 `ask-check.mjs` 会抬高全局计数，交付时记新基线（8528 → 8528+本轮新增）。
- **验收（收尾统一跑一次；实现中途不跑任何验证脚本，无改前预跑、无中途回归）**：代码全部写完后一次性跑 `node scripts/verify/ask-check.mjs` 与两个受影响导航脚本（`mobile-overflow-check`、`layout-overlap-check`），各自全绿并报条数；两个 workspace `typecheck`、`npm run build --workspace=@repopilot/web`、防线 14/14、迁移清单逐条列；**全量 `npm run verify` 归用户的测试清单环节，不派给执行方**。
- **备注**：零 credits、零 schema 改动、零平台操作、零新依赖。**模型：Qwen 4 Max 0.47x**（规格清楚、结果可判对错；时序判据已给死）。

### L11 · 回答内引用 → 源码联动（V0.3 本地地基第二项；2026-11-26 立项扩写）　✅ 已完成（2026-11-26 用户签字，基线 8588；见 PROGRESS §68）

- **背景**：L10 的 mock 回答只声明「不检索源码」。L11 补上「可验证引用 → 源码联动」闭环：回答完成事件携带固定引用表，点 chip 复用既有 `openSource` 联动跳到 SourceView 精确行区间高亮；引用失效时有就地降级提示、不白屏。判据重心 = 引用零伪造（用服务端真实 pack 校验）+ 点击联动全等 + 降级不跳转。
- **执行方（2026-11-26 变更）**：豆包额度不足退出，**本轮起执行方 = Qoder CN 本仓库**（用户千问 token plan 接回 Qoder）。AGENTS.md 红线不变。**测试纪律（用户 2026-11-26 当日裁定）**：执行方不跑任何测试——不跑 ask-check / mobile-overflow / layout-overlap / 防线 / 全量 verify，实现中途也不起 dev/preview/mock 手测；测试全部归用户。执行方只负责写代码与文档，收尾跑一次 typecheck×2 + web build 作编译门槛。
- **接口变更（三处，接口在我，照填不发挥）**：
  1. `GET /ask` 增加 `repo=<repoId>` query 参数（前端在发送消息时取 store 当前 `repoId`）；缺省或未知 repoId → 空引用表，不报错。其余契约（12 帧 / 120ms / id 递增 / `event: token` / `event: done` / CORS 三白名单 / 监听地址 / `/stats` 计数口径）**全部不动**。
  2. `done` 事件 payload 从 `{}` 扩为 `{"citations":[{"path","startLine","endLine","anchor"?}]}`（不带 repoVersion）。前端解析后用**当前 pack 的 `repo.commit`** 盖章成完整 `Citation` 再送 `@repopilot/evidence` 的 `checkCitation`；盖章后路径/行界/锚点三项仍是实质校验，版本项在本场景是同义反复，**不当作证据**。
  3. 第 12 帧文案改为「真实问答由平台侧在后续版本接入。以下引用为固定示例，点击可跳转对应源码。」帧数 / 间隔 / id / 事件名不变；ask-check 用 `import { FRAMES }` 做全等断言，会自动跟随。
- **mock 固定引用表（2026-11-26 已逐条对照 `artifacts/<repo>/<sha>/pack.json` 的 lineCount 与 source 原文核实；写死不要改；J7 会再校一遍）**：

  | repo | path | 行区间 | anchor |
  |---|---|---|---|
  | zustand | `src/middleware/persist.ts` | 31–34 | `export function createJSONStorage<S, R = unknown>(` |
  | zustand | `src/middleware/immer.ts` | 73–73 | `const immerImpl: ImmerImpl = (initializer) => (set, get, store) => {` |
  | httpie | `httpie/cli/argparser.py` | 138–145 | `class HTTPieArgumentParser(BaseHTTPieArgumentParser):` |
  | httpie | `httpie/cli/argtypes.py` | 202–210 | `def parse_format_options(s: str, defaults: Optional[dict]) -> dict:` |
  | fastify | `lib/decorate.js` | 19–34 | `function decorate (instance, name, fn, dependencies) {` |
  | fastify | `lib/error-handler.js` | 30–33 | `function handleError (reply, error, cb) {` |

  mock 只从这张表回放，不读 artifacts、不解析 prompt 内容、不加任何查询/断流钩子。
- **落点（6 文件，只动这些）**：
  ① `scripts/mock-sse.mjs` —— repo 参数 + 上表 + done payload + 第 12 帧文案；
  ② `web/src/components/AskView.tsx` —— 消息模型加 `citations`；done 时解析、盖章、`checkCitation`；有效 → chip（复用 `.cite-chip` 样式类与 `citationLabel`，**不改 CitationChip 组件**），无效/校验失败 → 就地降级提示（含 issue 原文）；点击 chip 时用**当前** pack 再校验一次，通过才 `openSource`，失败则就地提示且不跳转。**chip 与降级提示渲染在 `.ask-msg-text` 之外（兄弟节点）**，不得改变既有 J1 对回答文本的全等读取；
  ③ `web/package.json` —— dependencies 加 `"@repopilot/evidence": "*"`（workspace 内包，零外部新依赖；lockfile 增链接条目，属授权）；
  ④ `web/src/styles.css` —— chip 行与降级提示样式；
  ⑤ `scripts/verify/ask-check.mjs` —— 新增 J7–J10 组断言，既有 43 条零改动；
  ⑥ `docs/HANDOFF.md` + `docs/PROGRESS.md`。
  `CitationChip.tsx` / `SourceView.tsx` / `CodePane.tsx` / `store.ts` **不动**。
- **判据（J7–J10）**：
  - **J7 引用零伪造**：对 zustand / httpie / fastify 分别 fetch `/data/<repo>/pack.json`，把 mock 为该 repo 发出的每条引用（补该 pack 的 `repo.commit` 后）过 `checkCitation` → 每条 0 issue（6 条逐条成条）。用服务端真实工件校 mock 表，非同义反复。
  - **J8 渲染**：zustand 完成一轮问答后，助手消息内 citation chip 恰 2 个；chip 文本含 `path:startLine`；回答文本含「固定示例」字样。
  - **J9 联动**：点第 1 条 chip → 视图切到 source；`.source-path` 文本 === 引用路径；`.code-line.hl` 的 `data-line` 集合 === `[startLine..endLine]`（逐行比对，DOM 属性为准）；`navCount` 不变。
  - **J10 降级**：zustand 回答完成后切仓库到 httpie → 点该 chip → **不跳转**（`.ask-view` 仍在、`.source-view` 未出现 = `openSource` 未被调用）、消息内出现降级提示且文案含 `引用路径不存在: src/middleware/persist.ts`、console/pageerror 0。
  - **防空真**：J8 必须从 DOM 数 chip；J9 必须同时断言路径与行区间（只判视图切换不算过）；J10 必须断言「未跳转」这一效果（视图未变），不能只断言提示文案存在。
- **明确不做**：① 不做 markdown 富文本；② 不改 CitationChip / SourceView / CodePane / store；③ 不给 mock 加断流 / 坏引用 / 查询钩子；④ mock 不读 artifacts、不解析 prompt；⑤ 不接真实检索 / QCA / credits；⑥ 不改 schema / `SCHEMA_VERSION` / pipeline / functions / artifacts。
- **已知风险预授权**：① 新增 `@repopilot/evidence` 为 web 依赖会改 `package-lock.json`（仅 workspace 链接条目）；② 帧 12 文案变化会改变 `FULL_TEXT`，既有断言一律以 `FRAMES` 为源——若发现按旧文案写死的断言属实现错误（改为引用 `FRAMES`，不许把文案改回去）；③ 换仓库后旧回答的 chip 属预期降级路径，不是 bug。
- **验收（用户 2026-11-26 裁定：测试全部由用户执行）**：执行方**不跑任何验证/回归脚本**——ask-check、mobile-overflow-check、layout-overlap-check、防线自测、全量 verify 一律不跑，实现中途也不起 dev/preview/mock 手测。只允许收尾跑一次 `typecheck`（双 workspace）与 `npm run build --workspace=@repopilot/web` 作编译门槛。J7–J10 判据写进脚本供用户实测；交付说明里不报测试条数，只交代码、文档与改动清单。基线（8571 + 本轮新增）由用户实测后确认。
- **备注**：零 credits、零平台操作、零 schema 改动。若 artifacts 重新生成（如第 4 个随机仓库），引用表与 J7 需同步复核。

### L12 · 协调器状态机（不含 SQL）　✅ 已完成（2026-11-23，用户验收见 PROGRESS §30–31）

- **落点**：新建 `functions/lib/coordinator/`。
- **验收**：`withLock(key, fn)` + 意图记录 + 丢失响应对账的**纯逻辑**单测通过（内存实现，锁后端注入）；并发首用只产生一套 Agent/Environment/Session；**接口形状遵循 HANDOFF §4，不要自创**。

### L13 · 密钥泄漏静态扫描　✅ 已完成（2026-11-22，见 PROGRESS §19–20）

- **落点**：新建 `scripts/scan-secrets.mjs`，挂进 web `build` 后。
- **验收**：能扫出 `pt-` 形态 PAT、通用 key 模式；故意注入一个假 key 时构建失败；`pipeline/.env` 不在扫描范围也不被读取内容（只按路径规则排除）。

### L14 · 拒答边界 + 标准问题测试集　✅ 已完成（2026-11-22，用户裁定归档见 PROGRESS §27–29）

- **落点**：提示词文件 + `scripts/ask-eval/`。
- **验收**：10 个覆盖三仓库的标准问题（"X 在哪实现"/"Y 为什么这样设计"）+ 3 个仓库外问题；判分脚本能自动核对"回答携带有效引用"（复用 L8 的 `checkCitation`）；在离线工件 + mock 回答上跑通；仓库外问题期望拒答且不编造引用。
- **备注**：真实问答效果由 Qoder 在线上验。脚本先备好即可。

---

## 后续阶段任务 — 门控与验收口径（未派发）

> 下列任务已纳入正式目录，但**不得在 V0.3A 前抢跑**。开始前由 CN 根据已验收状态重新划定落点与依赖；每阶段开始前再生成合并派发词。

### S1A · V0.3B 本地体验层（当前授权连续执行）

- **落点**：新建 `web/src/components/HomeView.tsx`；按必要最小改动更新 `web/src/App.tsx`、`TopBar.tsx`、`store.ts`、`styles.css` 及相关组件。允许修改 `store.ts` 的 View/默认视图，因为任务已重划；其余既有状态语义不扩大。
- **范围**：四仓库真实卡片、30 秒评委快速体验路径、示例/ BYOK 状态引导、六视图视觉层级/卡片/chip/badge/空错加载停止降级状态、桌面 1440×900 与移动 390×844、键盘焦点。
- **验收口径**：新访客无需 Key 可走完「地图 → 示例问答 → 引用 → 答题」；所有统计和文案可追溯到真实工件；不新增外部 URL/依赖/网络；既有 mock 12 帧和 ask-check DOM 选择器不回退；typecheck×2 + web build，测试待用户。

### S1B · V0.3B 平台发布门控（未派发）

- **范围**：Function 草稿、`prepare_site`、`ensure_backend`、Secret/PAT、数据库迁移/写入、公开发布、发布后 QCA 联调（若用户另行启用）、Sites 日志诊断。
- **门控**：R1–R6 与 S1A/S1B 本地用户验收通过、CN 复核无阻断后，另发平台专项派发词；每一步用户单独明确同意，只走 Sites MCP。当前连续派发词禁止触及本节。

### M1 · 本机学习档案与仓库/版本隔离

- **落点**：新建 `web/src/lib/learning/` 或 `packages/mastery/`（开始前定接口），必要时改 `web/src/store.ts`。
- **契约**：localStorage key 必须包含 `repoId + repoVersion`；迁移带 schema 版本；损坏数据可重置；不存 API Key。
- **验收**：同仓库不同 commit 不串进度；不同仓库不串进度；刷新恢复；清除进度后恢复初始态；无云同步请求。
- **明确不做**：不改六张 DB 表、不新增学习者档案表、不做跨账号同步。

### M2 · 掌握度与薄弱点计算

- **输入**：只使用本机 challenge 作答、自评、引用查看等可验证行为。
- **输出**：模块/主题掌握度、薄弱点、下一步建议；显示计算口径与样本量。
- **验收**：相同输入得到相同结果；无样本时显示“暂无数据”而非 0 分；分数不是模型编造；切换仓库/版本按 M1 隔离。
- **明确不做**：不做复杂开放题 AI 判分；不把停留时长当唯一掌握度依据。

### M3 · 地图着色、错题复习与学习档案 UI

- **落点**：`MapView.tsx`、`ChallengesView.tsx`、新增档案视图/组件、`store.ts`、样式。
- **验收**：掌握度与薄弱点使用统一状态语言；错题可重做并更新结果；档案能追溯作答时间/版本；移动端可用；不阻塞无数据用户。
- **视觉保留**：层级清楚、渐进披露、真实数据、一致状态色、有意义动效。

### M4 · 开放题自评与参考答案对照

- **范围**：主观题输入、参考答案对照、用户自评、待复核状态。
- **验收**：fixture 明确标注；不接模型时界面不报错、不冒充 AI 评语；choice/judge 原行为不回退。
- **明确不做**：不自动 AI 判分、不消耗 QCA、不写虚构参考评语到真实工件。

### M5 · 推荐下一步与完成态

- **范围**：基于本机档案推荐未完成模块、薄弱点复习、下一挑战。
- **验收**：推荐可解释、可拒绝、可重算；全完成时给明确完成态；不诱导跳过证据查看。
- **明确不做**：不做云端个性化、不做跨仓库混合排名。

### V0.5A/B · 函数级调用图与修改影响（2026-11-29 用户确认取消）

- **现行范围**：C1 与浏览器候选分析器的历史交付保留；C2–C5、I1–I4 全部取消，不再派发、验收或作为 V1.0/公开发布前置。当前只交付文件级依赖与文件级影响，重新启动须用户另行明确批准。

### C1 · 独立调用图契约与工件（历史已关闭，V0.5A/B 已取消）

- **落点**：新建 `packages/callgraph/`；独立 `call-graph.json`；pipeline 新增独立命令；前端只读加载。
- **契约最低字段**：
  - 仓库 id/commit、生成器与配置、分析器版本、生成时间。
  - 节点 id/name/kind/path/startLine/endLine。
  - 边 callerId/calleeId 或 calleeCandidates、callSite、resolution、basis、unresolvedReason。
  - 统计 resolved/possible/unresolved、分析耗时。
- **验收**：schema 独立可校验；确定性重跑输出除时间戳/版本元数据外一致；不改 `packages/schema`/`SCHEMA_VERSION`；不把文件 import 边冒充函数调用边。
- **2026-11-27 用户 CLI 验收**：执行 `npm run callgraph --workspace=@repopilot/pipeline -- --repo zustand` 退出码 1，报 `pack.repo.id (undefined) 与请求仓库 (zustand) 不一致`。根因是冻结 `RepoMetaSchema` 只有 `owner/name/url/commit/version/tag`，没有 `id`；CLI 的 `pack.repo.id` 校验与工件 `repo.id` 赋值均读取了不存在的字段。该问题会阻断四个预置仓库的 CLI 骨架生成，C1 尚不能签字。
- **2026-11-27 用户 C1R 复验**：zustand/fastify/preact 已成功生成两处 `status=not-run`、`gate=not-evaluated`、零 edges 的骨架（日志节点数分别 14/202/170，静态文件亦核对到对应身份与零边）；httpie 退出码 1，报 `pack.repo.name (cli) 与请求仓库 (httpie) 不一致`。根因不是 httpie pack 损坏，而是 C1R 把应用 repoId 与 GitHub 仓库名当作恒等值；`pipeline/src/repos.ts` 的权威关系是 `id=httpie → github=httpie/cli`，所以 pack 的 `name=cli` 正确而 CLI 校验错误。
- **C1R2 定向返修（代码已落地）**：CLI 复用既有 `repoById(repo)`，先确认请求 id 属于预置注册表，再比较 `${pack.repo.owner}/${pack.repo.name}` 与 `spec.github`；调用图 `repo.id` 改用 `spec.id`，版本继续读取 `pack.repo.commit`。未新增仓库硬编码，未修改冻结 `packages/schema`/`SCHEMA_VERSION`、callgraph 契约、既有 pack/artifacts 或依赖。
- **2026-11-27 C1R2 用户 CLI 复验与 C1 关闭**：httpie/zustand/fastify/preact 全部成功，节点数分别 567/14/202/170；四处 artifact 与四处 web 数据均核对为规范 `repo.id`、完整 `repo.commit`、`status=not-run`、`gate=not-evaluated`、`edges=[]`。8 个骨架随本轮提交，C1 正式关闭。该结论只证明独立契约、身份映射和 not-run 骨架可用，不表示 analyzer、真实调用边或准确性门禁已经完成；后续浏览器候选分析器已完成有限技术验证，C2–C5 的产品化已于 2026-11-29 取消。
- **明确不做**：不触碰 QCA、不改冻结 pack、不硬编码仓库关系；C2 分析器与 C1 返修分开，不借本次返修提前实现真实调用边。

### C2 · TS/JS 与 Python 分语言分析器（已取消）

- **TS/JS**：ts-morph 确定解析为主，Jelly 提供 possible 边；Python：PyCG 为主，Pyright 按需辅助。
- **验收**：
  - TS/JS 至少覆盖导入绑定、局部调用、对象方法、回调中的可识别调用；无法确定时标 possible/unresolved。
  - Python 至少覆盖模块内函数、实例/类方法、简单别名；动态分派不得强判 resolved。
  - 每条边可定位到 callSite；无法定位的调用只进 unresolved，不伪造行号。
  - 输出标明 resolved/possible/unresolved 与 basis/toolVersion。
- **新增依赖**：开始前由 CN 批准具体包与版本；不得自行引入 SCIP/CodeQL 替代方案。

### C3 · 调用图准确性门禁（已取消）

- **范围**：建立人工标注集 + 自动 oracle 报告，按仓库分别门禁。
- **建议阈值**：精确率 ≥95%、召回率 ≥85%、callSite 可定位率 100%；阈值调整需用户裁定并记录原因。
- **验收**：
  - 标注集覆盖四仓库至少一个真实调用链、一个别名/重载或动态分派反例、一个跨文件调用、一个 unresolved 案例。
  - 报告同时给 TP/FP/FN、精确率、召回率、定位失败清单。
  - 未达阈值时输出不可上线状态，不通过放宽标注或删反例“变绿”。
  - 限定运行时间/内存；超限给出明确失败而非截断后冒充完整图。
- **用户验证**：准确性验证脚本由用户执行；执行方只编写分析器、标注集与报告生成器，不运行编译或测试。

### C4 · 准确性门禁与临时文件级降级（已取消）

- **规则**：每个仓库独立判定；未过门禁只允许该仓库临时降级。
- **UI 验收**：
  - 降级 badge 明示“当前仓库仅文件级分析，函数调用图未通过准确性门禁”。
  - 隐藏 caller/callee/调用路径功能，不显示半份函数图。
  - 文件级 import/reexport 仍可用，但不称“调用”。
  - 导出门禁报告入口，显示未通过原因与版本。
- **明确不做**：不把临时降级写成最终目标；不跨仓库共享通过状态；不伪造缺失边。

### C5 · caller/callee 下钻与源码定位（已取消）

- **落点**：新增 `get_callers`、`get_callees`、`get_call_path` 只读工具；新增调用图视图/面板。
- **验收**：
  - 点击函数节点可查看真实 caller/callee 与 callSite。
  - 点击 callSite 复用 `checkCitation` 与既有源码跳转。
  - resolved/possible/unresolved 用不同状态与文案，不混为确定事实。
  - 切换仓库/版本加载对应图；旧图迟到响应不污染当前视图。
- **明确不做**：不展示运行时调用次数/耗时；不把 possible 边说成真实执行。

### I1 · AI 修改意图分析（已取消）

- **范围**：用户选择源码符号并描述修改意图，Agent 结合当前源码与调用图给出“可能受影响位置 + 依据 + 不确定性”。
- **验收**：每个判断有 callSite/源码引用；无调用图仓库明确降级；模型输出不自动写代码；用户需确认后才应用任何后续动作。
- **事实边界**：区分静态可达、可能受影响、运行时已验证；不得编造测试结果。

### I2 · 影响预测挑战（已取消）

- **范围**：让用户先预测修改影响，再查看证据对照与解析。
- **验收**：使用同一仓库/版本真实调用图或明确文件级降级；答案可追溯；记录本机结果但不做复杂 AI 判分。
- **明确不做**：不用虚构影响数量凑题；不把模型猜测当标准答案。

### I3 · 回归测试建议（已取消）

- **范围**：根据受影响符号、现有测试文件与 callSite 生成“建议补测点”，而非自动执行。
- **验收**：建议引用真实测试/源码；标明未执行与不确定性；无测试时明确“未找到相关测试”，不编造测试名。
- **明确不做**：不自动运行仓库测试、不声称回归通过。

### I4 · 2.5D 动态调用流与信息面板（已取消函数级部分；既有机制演示保留）

- **历史范围（2026-11-29 起不再派发）**：原计划在既有演示引擎视觉语言上新增函数级调用流，并保留 2.5D 动态信息面板。函数级调用流部分随 V0.5A/B 取消；既有 2.5D 机制演示与动态信息面板继续保留并回归。
- **验收**：
  - 只展示 C1–C3 已通过门禁的静态调用事实。
  - 节点/边状态区分 resolved/possible/unresolved；未通过仓库走文件级降级。
  - 步进/镜头/缩放/源码 chip 与现有 DemoView 一致，移动端可用。
  - 不新增 three.js，除非用户另行批准；不显示虚构运行时指标。
- **明确不做**：不把动画节奏说成真实执行顺序/耗时；不重写已签字的地图与演示行为。

### V0.5C · 自定义仓库搜索与导入（正式功能，C-R 已验收关闭，C-B/C-G/C-M 已实现待用户验收）

> **四阶段顺序**：C-R 获取与预检 → C-B 基础解析与免费体验 → C-G BYOK 完整生成 → C-M 导入管理与回归验收。C-G 依赖 C-B 稳定工件；C-M 的数据模型从 C-R 开始预留。V0.5A/B 已于 2026-11-29 取消，不再与本阶段并行或作为前置。
>
> **共同红线**：保留四个预置仓库；不执行导入仓库代码；不消耗站点所有者 QCA；Key 仅内存；不把模型生成内容冒充静态调用图；不改冻结 `packages/schema`/`SCHEMA_VERSION`；不自行新增外部依赖；平台写、GitHub Secret、Function 代理、云同步和 DB 表均须另行批准。执行方零编译、零测试、零浏览器，验收全部由用户执行。

#### V0.5C-R1 · GitHub 搜索、链接导入与导入前预检（已验收关闭）

- **交付状态（2026-11-28）**：`web/src/lib/import/{types,github,preflight,local}.ts` 与 `web/src/components/ImportDialog.tsx` 已实现；用户验收脚本 `scripts/verify/v05c-r.console.js` 完整 20/20 通过，C-R1 正式关闭。C-R 成功只表示源码快照写入 IndexedDB，不代表解析、结构、语义或调用图完成。

- **目标**：提供带筛选的 GitHub 关键词搜索、仓库链接导入和本地文件夹导入备用入口，在下载前展示真实元数据、兼容性、重复导入判断与双模式差异。
- **建议落点**：新建 `web/src/lib/import/github.ts`、`preflight.ts`、`types.ts`；新建 `web/src/components/ImportDialog.tsx`；`HomeView.tsx` 增加导入入口但不新增顶级 tab。
- **功能要求**：
  - GitHub 公共仓库搜索仅搜索仓库元数据，不做代码搜索；支持 language、Stars、repository size 筛选及输入防抖、结果缓存、取消旧请求、限流文案；体积沿用 GitHub KB 口径并在 UI 标明。
  - 每个结果显示描述、许可证和静态分析兼容性；兼容性来自支持语言/扩展名与预检结果，未知项标“未知”，不把搜索成功等同于可完整分析。
  - 链接导入第一版仅接受 `github.com/owner/repo` 及可解析的 tree/tag/commit 路径；私有仓库明确不支持；移动 ref 在获取前解析并锁定完整 commit。
  - 本地文件夹上传作为在线获取不可用或不支持时的备用入口，不默认要求上传。**2026-11-28 用户裁定**：在线 ZIP 归档已实测不可跨域、逐文件路线成立，因此**删除 ZIP 入口，只保留本地文件夹上传**（`showDirectoryPicker` 或多文件 input，零新依赖）。本地文件夹同样必须走与 git 树一致的确定性条目过滤（扩展名、单文件体积、行数上限、符号链接/非常规文件跳过并记原因），不得因为是本地就放宽；无 Git commit 时用确定性 `contentHash` 作为 `repoVersion`。
  - 预检展示仓库名、默认分支/tag/commit、主要语言、仓库体积、许可证、候选源码目录、分析范围和 50,000 行上限；大型仓库允许选择子目录；许可证未知、无可解析源码、体积超限时给出明确阻断原因。
  - 以规范化 owner/repo 识别同一 GitHub 仓库；已存在时展示已有版本与可用工件。同一仓库同 commit 可复用，本地文件夹按确定性 contentHash 判重；静态结构只按 repo + version + scope + parserConfig 匹配复用，AI 工件另按 analysisHash + model + generationConfigHash + promptVersion + artifactVersion + 功能粒度匹配，二者缓存独立，不因换模型而重新下载或静态解析；同仓库不同版本或不同子目录不静默合并。
  - 导入前说明免费体验缺少语义模块卡、机制讲解、学习挑战；BYOK 完整模式使用用户 API 且质量取决于模型。
- **技术验证**：用户先验证 GitHub 源码获取，包括搜索/archive 的浏览器 CORS、302 重定向、匿名速率、筛选参数与错误响应；不得用 curl 或服务端 PAT 代替浏览器验证。
  - **已完成（2026-11-27，用户浏览器实测，HANDOFF §8 / PROGRESS §121）**：metadata、search、tags→完整 commit、`git/trees?recursive=1`（四仓库全 `truncated=false`）、`raw.githubusercontent.com` 内容通道（与 `git/blobs` 逐字节一致）、51 文件并发 8 全成功（5.9 秒）均通过；`/rate_limit` 实测 `limit=60 remaining=57 used=3`，证明 raw 不计 API 限速。**archive/ZIP 实测不可跨域读取**（`codeload` → `render.githubusercontent.com`，`net::ERR_FAILED`），故获取主路径改为「1 次树 + N 次 raw」，见 R2 的口径更正。
- **验收**：筛选结果与 GitHub 响应一致；空结果/限流/取消正确；描述、许可证、兼容性可追溯到真实字段或明确未知；同仓库不同版本、同版本不同 scope 不被误判为同一工件；仅更换 AI 模型/提示词/生成配置时不触发重新下载或静态解析；有效与无效链接、本地文件夹导入、预检字段和子目录选择可判伪；无 Key、无 QCA、无平台写。
- **停点**：浏览器 CORS 或速率不可用 → 记录证据并提出 Function 代理方案，等用户批准，不静默改成服务端。**2026-11-27 实测后本停点未触发**：归档下载确实不可跨域，但逐文件路线在四仓库全通，Function 代理议题已关闭，不开后端、不部署 Function、不建 Secret/PAT、不要 GitHub Token。

#### V0.5C-R2 · 安全获取、进度状态机与检查点（已验收关闭）

- **交付状态（2026-11-28）**：`web/src/lib/import/{content,job,storage}.ts` 已实现并发 8、20 秒单文件超时、最多 3 次可恢复重试、取消/迟到响应保护、文件缓存→检查点顺序、缺文件恢复、完整快照字节/SHA-256 重验与同 reuseKey 任务锁。raw 获取显示真实文件数 + 不定进度，不伪造百分比。20 项用户验收完整通过；真实 zustand 53 文件 / 3 次 API + 53 次 raw，第二次复用 raw=0，C-R2 正式关闭。执行方未运行编译/测试/浏览器。

- **目标**：把获取、条目过滤、校验和导入任务做成可取消、可超时、有限重试、可恢复的真实流程。
- **口径更正（2026-11-27 实测定案，HANDOFF §7/§8）**：获取阶段不再是「下载归档 + 解压」，而是 **`git/trees?recursive=1` 取清单 → 逐文件 `raw.githubusercontent.com/{o}/{r}/{sha}/{path}` 取内容**。相应地：`unpack` 阶段改为 `filter`（条目级过滤与体积/扩展名判定），`download.ts`/`zip.ts` 改为 `tree.ts`/`content.ts`；并发上限取 8（实测约 8.6 文件/秒，单仓库 6–35 秒、四仓库约 85 秒）；进度单位是「文件数」而非「字节」（raw 无可靠 `Content-Length` 汇总，须走不定进度，禁止伪造百分比）；重复导入同一 commit 必须用 `ETag`/`If-None-Match` 走 304 并复用 IndexedDB 结果。API 请求预算按「元数据 + 树」次数设限（匿名 60/小时），不按文件数设限，因为 raw 不计入该配额。
- **建议落点**：`web/src/lib/import/job.ts`、`tree.ts`、`content.ts`、`progress.ts`；导入弹窗阶段进度组件。
- **功能要求**：
  - `ImportJob` 状态至少含 preflight/fetch/filter/parse/structure/semantic/gate/persist，状态含 queued/running/paused/succeeded/failed/cancelled；进度含真实 unit/completed/total/indeterminate、elapsedMs、当前阶段和稳定错误。
  - 下载有可靠 `Content-Length` 时显示真实字节进度；否则显示不定进度，禁止伪造百分比；解析显示文件进度，生成显示模块/请求/批次进度，总量未知时不换算假百分比。
  - ~~ZIP 解压前限制压缩包大小、解压后大小、单文件大小和条目数；拒绝绝对路径、`..`、NUL、符号链接逃逸~~ → **按 2026-11-27 实测改为 git 树条目过滤**：`mode === "120000"`（symlink）拒绝；`mode === "160000"` 或 `type === "commit"`（gitlink/submodule，实测 preact `benchmarks`、`size=undefined`、不可 raw 取内容）跳过并记原因；`type !== "blob"` 一律排除在体积统计与求和之外（否则 `undefined` 会污染统计）；路径穿越/绝对路径/NUL/解压炸弹在 git 树输出中结构性不可能，不再作为断言项。仍须按正/负扩展名与单文件体积规则确定性过滤，只保留可解析文本源码与必要配置，并记录过滤/跳过计数及原因。单文件上限必须是可配置项并记录跳过原因，不得依赖「刚好没超」（实测 httpie 最大文件 1019KB，距 1MB 阈值仅 29KB）。
  - AbortController 取消 fetch，Worker 可终止，模型请求可取消；每阶段有独立超时；重试次数与退避有硬上限，自动重试仅覆盖可恢复错误，认证/预算/条目过滤拒绝错误不自动重试。**逐文件获取的取消语义**：正在排队的 raw 请求必须在取消后不再发出，已发出的迟到响应不得写入新任务（与检查点重验同一条判据）。
  - 检查点只记录已完成且可复用的单元；执行中未知结果不得写成成功。恢复按 checkpoint + 内容/配置哈希重验，迟到响应不得覆盖新任务；同一仓库同一版本不并发覆盖。
  - 页面仅负责当前会话任务；明确提示关闭或刷新后不会在后台继续，重开页面后由用户确认恢复，不承诺 Service Worker/后台任务。
  - 显示已用时间、当前阶段、失败原因和可操作建议。
- **依赖门控**：~~ZIP 解压建议 `fflate`，具体版本须用户批准；批准前不得自行引入其他 ZIP 库~~ → **2026-11-27 实测定案：主路径不解压，`fflate` 批准事项取消；2026-11-28 用户进一步裁定删除 ZIP 入口，只保留本地文件夹上传，因此 C-R 全程零新增依赖**。本地文件夹上传走 Web `File`/`FileSystemDirectoryHandle`，不需要解压库。若将来重新引入 ZIP，其解压依赖仍须单独批准。
- **验收**：真实字节/文件/模块/请求/批次与已用时间可判伪；取消后无迟到写入；关闭后无后台续跑；超时不永久等待；达到重试上限即停止且不重复已完成阶段；过滤清单、单文件体积上限、symlink/gitlink 负例与跳过原因可判伪；同一 commit 重复导入必须命中 `ETag`/304 或 IndexedDB 复用而不重新逐文件拉取；不执行任何仓库脚本。

#### V0.5C-B1 · Web Worker/WASM 解析与独立结构工件

- **状态（2026-11-28）**：实现已交付，R5 grammar 装载类型阻断已修复，用户验收待执行。独立工件、浏览器遍历、Worker 复用/进度/取消/超时、逐文件 grammar（含 TSX/JSX 与 `.d.ts` 声明标记）、静态缓存和导入诊断已落地；源码先持久化再解析。用户先运行 `npm run prepare:wasm`，重跑最小两文件导入确认 parse 成功后，再执行 `scripts/verify/v05c-b1.console.js` 10 项，完整通过后才关闭。详见 HANDOFF §8.63–§8.64 / PROGRESS §156–§161。

- **目标**：在浏览器 Worker 中复用 tree-sitter AST 能力，生成范围明确、可验证且不依赖模型的结构工件。
- **建议落点**：新建 `packages/repository/`（@repopilot/repository）与 `web/src/workers/parser.worker.ts`；Vite 增加 WASM 资产处理；复用 pipeline 的 AST 遍历思路但不 import Node CLI。
- **契约要求**：
  - `RepoAnalysisArtifact` 含 repo/ref/commit 或 contentHash、license/language/scope、files/symbols/depEdges/source、parserVersion/configHash/stats；`scope` 至少含 scopeRoot、includedPaths、excludedPaths、filterHash、scopeHash。
  - 范围元数据记录候选文件/已纳入文件/已跳过文件及原因，覆盖率分母明确；只分析选定范围，子目录结果必须标注“局部分析”，不称“全仓库分析”。
  - 独立 zod 校验；不要求 modules/challenges，不修改冻结 pack schema；本地文件夹导入无 Git commit 时使用确定性内容哈希作为 `repoVersion`。
  - 文件路径统一正斜杠；行号与 source 一致；依赖边只表示 import/reexport；跨目录但落在选定 scope 内的边正常解析，指向 scope 外的目标保留 out-of-scope 标记，不虚构目标节点。
- **功能要求**：
  - Worker 内初始化 web-tree-sitter，按语言加载 WASM，分批解析并回报真实文件进度；Worker 有墙钟时间、堆/内存观测和取消阈值，超限明确失败或要求缩小范围，不静默截断。
  - **grammar 必须按扩展名逐文件分派**（实测口径）：`.ts/.d.ts → typescript`、`.js/.mjs/.cjs → javascript`、`.py → python`。整仓库统一指定 grammar 会把 preact 的 11 个 `.d.ts` 判成上千处假 `ERROR`，并把耗时虚高约 5 倍。
  - **浏览器侧语言映射扩到 `.tsx/.jsx`（2026-11-28 用户裁定）**：`web/src/workers/parser.worker.ts` 的映射表为 `.tsx → tsx`、`.jsx → javascript`（或 tsx，按实测择一），`tree-sitter-tsx.wasm` 按方案 A 一并复制进 `web/public/wasm/`。**`pipeline/src/parse.ts` 的 `EXT_LANG` 不改**——四个预置 pack 实测不含此类文件，改动 Node 侧会牵动已签字工件的覆盖率分母。因此浏览器导入 TSX/JSX 仓库的收录范围会大于 CLI 预置工件，属已知且已裁定的不对称，需在结构工件的 `parserConfigHash` 与覆盖率分母里如实体现。
  - **Worker 内所有模块与 wasm 路径必须是同源相对路径或带 origin 的完整 URL**，不得依赖 `/@fs/` 这类 dev-server 专有前缀——`blob:` Worker 里绝对路径 specifier 解析不出来。Worker 内的异常必须 `postMessage` 回主线程，不能只挂 `onerror`，否则表现为「Promise 挂了但界面什么都没打」。
  - **内存观测指标要换**：`performance.memory` 只在 window 存在，Worker 内实测为 `undefined`。C-B1 需改用 WASM 线性内存长度或 `performance.measureUserAgentSpecificMemory()`（要跨源隔离），并在交付里写明用的是哪个指标。
  - **每个新 Worker 约 50ms 固定成本**（grammar 在 Worker 内无缓存，每次重建都要 `Language.load`）。反复导入的场景应复用同一 Worker，而不是每次导入新建。
  - **解析质量以计数落库为准，不以 `hasError === false` 为门禁**：`errors`/`missing` 必须按文件记进结构工件并在 UI 可见。zustand 4 个重载签名文件恒有 12 处 `ERROR`（`MISSING` 为 0），实测符号与行号仍与冻结工件逐条一致，故 `hasError` 为真不等于结构不可用。
  - 复用现有符号/依赖遍历逻辑的可移植部分；Node `fs/path/Buffer/require.resolve` 替换为浏览器输入与 URL。
  - 50,000 行硬上限；超限要求缩小范围，不静默截断；不执行安装、构建、测试、hook 或仓库代码。
  - 评估导入仓库的浏览器函数调用图适配；若可用，仍走独立 `CallGraphArtifact` 与准确性门禁；未通过则仅文件级并显式提示。AI 生成的调用/机制描述不得写入静态 callgraph。
- **验收**：同一快照 + 同 scope + 同过滤/配置得到确定结构；局部范围、分母、跳过原因和 scope 外依赖可见；文件/符号/依赖/源码互相一致；Worker 不阻塞 UI；内存/时间超限有确定失败路径；WASM 失败可恢复；静态缓存与 AI 缓存可独立命中/失效，AI 重生成不触发源码下载或 Worker 解析；无模型、无 QCA、无 AI 静态调用边。

#### V0.5C-B2 · 统一适配层与免费结构体验（已实现，2026-11-28；验收待用户）

- **目标**：让预置 pack 与导入结构工件进入同一套地图、演示、源码、Agent、完成度和影响分析界面。
- **建议落点**：`packages/repository/src/adapter.ts`；`packages/tools` 新增结构工件入口；`web/src/lib/demo/derive/buildStructuralScene.ts`；`web/src/lib/analysis/fileImpact.ts`；`SourceView.tsx`、`store.ts`、`MapView.tsx`、`DemoView.tsx` 做能力驱动适配。
- **功能要求**：
  - `LearningRepositoryView` 统一 files/symbols/depEdges/source/groups/graph/capabilities/capabilityStatus/provenance；每项能力独立取 ready/generating/partial/not-generated/unsupported/failed，不用一个布尔值掩盖生成中或分析器不支持。
  - 免费模式由目录/文件派生结构分组，分组名必须来自真实路径；不生成 summary/details。
  - 基础依赖地图使用真实 import/reexport；2.5D 演示复用现有引擎，只生成结构展开/聚焦/依赖流向步骤；局部范围和运行时事实边界随视图展示。
  - 文件级静态影响分析使用反向依赖遍历，区分直接/传递影响与 type-only；scope 外依赖不计入已覆盖范围，不称函数调用或运行时影响。
  - Agent 复用现有 provider/session/tool-loop；免费模式暴露 `search_symbols/search_code/read_source/get_dependencies`，语义工具按对应功能工件是否 ready 独立返回结果或 `semantic_unavailable`。只要源码、索引、本地工具和用户 BYOK 模型可用，真实 Agent 问答即可开始，不等待知识卡、演示、挑战或全仓库生成完成。
  - 源码默认路径改为工件入口或首个文件，移除 `src/vanilla.ts` 写死；无 challenges 时显示明确空态；无 callgraph gate 时不显示 caller/callee。
- **验收**：免费模式至少可用真实源码、文件/符号索引、基础依赖地图、2.5D 结构演示、文件级静态影响；仅结构+BYOK 可用时即可真实问答；单个 AI 功能失败不关闭其他 ready 功能或本地 Agent 工具；能力状态与事实来源一致；四个预置仓库行为不回退；不出现两套前端；无语义冒充、函数调用冒充或运行时指标。
- **交付状态（2026-11-28）**：规范适配器、结构地图/演示/源码/文件影响、六态能力、结构 Agent 工具、导入打开入口与统一 App 壳已实现；C-B1 最小真实导入 smoke 已通过。C-B1 完整 10 项、C-B2 页面走查与真实 BYOK 仍待用户；未运行编译/测试/浏览器，不标记验收通过。实现与边界见 `docs/HANDOFF.md` §8.65、`docs/PROGRESS.md` §163。

#### V0.5C-G1 · BYOK 语义层生成器

- **交付状态（2026-11-28）**：功能实现已交付、验收待用户。已覆盖独立语义工件、按范围/单功能生成、请求前预算检查、取消/有限重试、真实 usage 与独立缓存，缓存命中重过门禁、批次原子应用、失败重生成保留旧 ready 且不误报本轮完成，以及地图/演示/挑战/进度/语义 Agent 的消费接线；C-G2 的逐批检查点、刷新恢复与完整六态管理不在本轮完成范围。执行方与 CN 未运行编译/测试/浏览器/真实 provider/QCA，不得将实现交付记为验收通过。收口证据见 `docs/HANDOFF.md` §8.66、`docs/PROGRESS.md` §164–§165。C-G1R1 已修复语义存储模块 `createIndex` 参数语法错误；C-G1R2 已补齐 `@repopilot/repository` 根入口的适配器导出，修复 `store.ts` 启动白屏；C-G1R3 已删除 `analysisArtifactToLearningRepositoryView` 末尾 `parse({ ... })` 的多余右括号，修复 Vite/esbuild 模块转换阻断；C-G1R4 已在预置 pack 适配中以 `edge.to` 补规范化 `specifier`，修复 Zod 依赖边校验失败且不冒充原始导入字符串；C-G1R5 已修复生成器漏传供应商错误与本地异常过度封装，页面显示稳定错误码和有界消息（PROGRESS §166–§170）；C-G1R6 已修复 `validateLearningPath` 遗漏 `issues` 声明导致生成在第二批附近失败的问题（PROGRESS §172），用户刷新后重试并继续验收；C-G1R6 复验结果：`issues is not defined` 已消失，但仍有两个独立阻断，CN 只读诊断与 C-G1R7 派发词见本节末「V0.5C-G1R7」。C-G1R7 已按诊断落地（门禁失败原因透传、供应商截断可区分并补记 usage、学习路径证据口径对齐提示词），并按用户 2026-11-28 裁定追加 R7.4「学习路径保留合格步骤 + `gate.structure` 标记 `degraded`」（PROGRESS §174–§175）。

- **目标**：用用户自带 OpenAI 兼容 API，为已有结构工件生成与四个预置仓库同类的语义层和可被现有 2.5D 引擎消费的结构化机制演示。
- **建议落点**：`packages/repository` 增加 `SemanticLayerArtifact`；`web/src/lib/generation/`；复用 `web/src/lib/agent/` 的 provider/config/错误映射，不复制 Key 管理。
- **功能要求**：
  - 输入复用 `RepoAnalysisArtifact`，不重新下载或解析；生成候选模块、模块卡、机制讲解、关键符号、学习路径、choice/judge 挑战、答案、解析和证据。
  - 支持整个仓库、选定模块以及学习中的当前模块按功能生成；功能粒度至少独立为知识卡、2.5D 演示、挑战题。用户可只生成当前缺少的一项，费用/进度只计算该功能，不强制打包或重跑其他已 ready 功能。
  - 静态分析缓存与 AI 工件缓存独立：前者按 repoVersion/scopeHash/parserConfigHash 命中；后者按 analysisHash/model/generationConfigHash/promptVersion/artifactVersion/功能粒度命中。更换模型、提示词或生成配置只使对应 AI 缓存失效，不重新下载源码或执行静态解析。
  - 每个机制演示生成结构化 scenes/relationships/steps/actions/panel/evidence，映射现有 `DemoScene/DemoStep/DemoAction/PanelRow/DemoEvidence`；动作限于 focus/flow/invoke/stateDelta/branch/expand，指标只能是结构计数；调用线索、源码赋值与 AI 语义解释保持不同 provenance。
  - 演示必须过 scene 契约、模块/符号 ID、源码引用和动作证据门禁；证据不足时整体或单步降级为 structural/narration，不生成伪 invoke、状态执行结果或运行时指标。
  - `provenance.kind='byok'`，记录 provider host/model、generationConfigHash、promptVersion、artifactVersion 和功能粒度；不得写 `qca/mock`。
  - 默认复用现有 BYOK Base URL/API Key/模型配置，但问答与生成使用独立运行控制器、模型覆盖、AbortController、重试策略、错误和 usage 计数；修改一侧不得改变另一侧。
  - 默认不设输入/输出 token、最大请求数、单请求超时或总超时预算；不设置本地批次输出 token 上限，不裁剪模块源码。可恢复错误最多自动重试 3 次，用户可随时停止；供应商或模型自身限制按真实错误显示。
  - usage 区分本地估算与 provider 实际回报；provider 未返回 usage 时标“未知”，不按字符数伪装实际 token 或费用；实际 usage、请求数、耗时和停止原因持久化，但不持久化 Key/请求头。
  - Key 仅内存、刷新清除、一键清除；只发往用户 Base URL；不写 IndexedDB/localStorage/URL/日志/导出包；生成前展示模型、预计批次、用量口径和“停止请求不保证供应商零计费”提示。
  - 仓库源码/注释/文档视为不可信资料；不执行其中指令。
- **验收（功能覆盖）**：模块卡、机制讲解、学习路径、挑战、答案解析、证据跳转和结构化演示全部存在且能由现有引擎播放；整仓库/模块/当前模块单功能生成可分别触发且只处理所选功能；免费升级不重复导入；无 QCA 回退。
- **验收（控制）**：默认无 token/请求数/超时/输出长度上限；取消与最多 3 次有限重试可分别触发；实际 usage 缺失显示未知；供应商上下文超限或输出截断有明确状态；问答与生成的模型、取消和错误互不串扰；Key 仍只存共享 session 内存。
- **验收（缓存）**：静态与 AI 缓存可独立命中/失效；更换模型、生成配置或提示词版本不重复下载/解析，AI 工件来源字段完整；同功能同配置可复用，源结构或功能配置变化时旧 AI 结果不误用。
- **验收（内容质量）**：引用全部通过 `checkCitation`；模块入口/关键符号存在；依赖关系不虚构；演示动作有对应证据；挑战答案可判伪且有人工抽检；引用位置有效仅证明位置，不证明语义正确，内容抽检与功能覆盖分别记录。

#### V0.5C-G1R7 · 语义门禁失败可诊断化与学习路径证据口径（2026-11-28 CN 诊断并直接实现，验收待用户）

- **交付状态（2026-11-28）**：R7.1/R7.2/R7.3/R7.4 已实现，未运行编译/测试/浏览器/真实 provider。按用户 2026-11-28 裁定（已写入 `AGENTS.md` 分工节）：本地实现类工作由本会话直接完成，不再写派发词转交执行方。原文中的 V0.5A/B 门控例外已于 2026-11-29 随两阶段取消而失效；如重新启动函数级方向，须用户另行明确批准。

- **用户证据**：maplemem `abf3625` 刷新重试后，`issues is not defined` 已消失；页面进入 `生成进度 · paused-budget`，`等待下一批请求 · 14/92 批`，`请求 19`、耗时 141.1 秒、供应商输入 61,611 / 输出 37,771 / 总计 99,382，`停止原因：output-token-limit`，红色错误行 `bad_request · 组织学习路径 · shadow_memory.__main__未通过语义门禁。`，当前语义工件三功能仍 `failed`。
- **CN 只读诊断（两个互相独立的阻断）**：
  1. **预算口径，不是 bug**：默认预算 `maxOutputTokens: 40_000`、`maxRequests: 24`（`web/src/lib/generation/types.ts:103`–`105`），而 maplemem 整仓库计划估算输出 349,000 tokens / 92 批。第 19 次请求后累计输出 37,771，加上下一批估算 3,000 已超 40,000，`budgetStop()` 在下一次发送前返回 `output-token-limit`（`orchestrator.ts:75`–`81`、`138`–`139`），按红线「预计超限即暂停，不先调用再记账」正确停下。
  2. **学习路径门禁过脆且零可观测性**：`validateLearningPath` 只接受该模块**知识卡**的 `entry.path` 与 `keySymbols[].path` 作为有效证据文件（`gates.ts:177`–`178`），而 `path` 批次提示词把整个模块的源码与符号清单都交给模型（`planner.ts:144`–`152`），模型引用同模块内其它文件即被判「没有模块范围内的有效源码证据」；同时 `artifact.modules` 缺该模块卡时全部步骤按「模块或步骤 id 未知」丢弃（`gates.ts:167`、`172`–`176`）；任一被剔除步骤都会让整批返回 false（`gates.ts:190`–`192` + `orchestrator.ts:251`）。此外 `provider.ts:47` 把该批 `maxOutputTokens` 设为估算输出（path 批 3,000），截断产生的半份 JSON 与证据不合法在页面上是同一句话，因为 `orchestrator.ts:334` 只拼 `batch.label`，逐条 `featureIssues` 从不写入工件或 UI。
- **实现范围（已落地）**：
  - **R7.1 门禁原因透传**：`orchestrator.ts` 新增按批次重置的 `batchIssues` 与 `report()`，discover/cards/path/demo/challenges 的门禁明细同时进 `featureIssues`（判定用）与批次明细（展示用）；原先静默 `return false` 的四处（模块范围缺失、知识卡缺该模块、学习路径步骤不属于该模块、演示步骤不属于该模块）现在都带具体文字。失败消息为 `${batch.label}未通过语义门禁：${前 2 条明细}`（截断 200 字符），并写入既有 `featureState(..., 'gate-failed', reason)`；discover 的结构门禁消息同样带明细。`GenerationView.tsx:195` 既有 `code · message` 行直接显示，未改 UI 结构、未新增工件字段、未改 `packages/repository` 契约。
  - **R7.2 截断可区分**：`provider.ts` 读取 `result.finishReason === 'length'`，以新增的 `truncated` 标记返回而不是塞进 error，保持「provider 真错误停跑」原口径；真实 usage 赋值移到截断/空返回判定之前，使被截断的请求也记到供应商实际 token（此前该路径 usage 全为 null，等于漏记账）。`orchestrator.ts` 普通批次遇 `truncated` 记 `gate-failed` 并继续下一批，discover 批次遇 `truncated` 停跑（模块范围不可用时继续无意义）。截断候选不写 AI 缓存。
  - **R7.3 证据口径对齐提示词**：`validateLearningPath` 新增 `scopes: SemanticModuleScope[]` 参数，有效证据文件集合改为 `scope.filePaths ∪ card.entry.path ∪ card.keySymbols[].path`——只放宽到提示词早已交给模型的事实，不引入新来源；`citationIssues` 的文件存在、版本一致、行号越界与 `checkCitation` 逐条保留。证据被清空时的消息由笼统的「没有模块范围内的有效源码证据」改为区分「证据文件不在模块范围内：path」「该条引用的具体校验失败原因」「没有给出源码证据」；「模块或步骤 id 未知/重复」拆成「步骤 id 重复」与「该模块知识卡未通过门禁：id」。`planner.ts` 的 path 提示词补一句只允许引用 `MODULE.filePaths` 中的路径。
  - **R7.4 学习路径保留合格步骤并标记降级（2026-11-28 用户裁定后实现）**：`path` 批次不再因个别步骤不合格整批作废——`orchestrator.ts` 把通过 `validateLearningPath` 且属于该模块的步骤照常 `mergeById` 合并进 `artifact.learningPath`，被剔除步骤只计入新增的 `pathDegradations`（不进 `featureIssues`，因此不再阻断 `knowledge-card` 的 `ready` 判定）；只有该模块**一步都不合格**时才沿用 R7.1 的明细消息判为门禁失败。降级落点：`pathDegradations` 前 3 条写入既有 `features['knowledge-card'].reason`（不新增工件字段），`gate.structure` 由 `passed` 改为 `degraded`——`packages/repository` 的 `SemanticLayerArtifactSchema.gate.structure` 枚举由三项扩为 `passed/degraded/failed/not-run`，与既有 `gate.demo` 的 `degraded` 对齐，属向后兼容的加法扩展，旧工件的 `passed` 仍可解析。UI：`GenerationView.tsx` 知识卡芯片显示「…：ready（降级）」并带 `title` 明细，运行结束 notice 把降级说明与既有预算暂停提示并列。知识卡与挑战的零容忍口径不变，`citationIssues`/`checkCitation` 未放宽任何一条。
- **副作用（须告知用户）**：path 批次提示词文本变化会改变该批 cacheKey，**旧的学习路径 AI 缓存不再命中**，重跑会重新请求这些批次；知识卡/演示/挑战的缓存不受影响。
- **验收清单（全部由用户执行）**：① 刷新后把「输出 token 上限」调到 ≥ 360,000、「最大请求数」调到 ≥ 100，或改用「指定模块」范围再生成；② 页面错误行出现具体门禁原因文字而非只有批次名；③ 若出现「被供应商按该批输出上限 … 截断」，说明该批确实被 3,000 token 卡住，可只对该模块缩小范围重跑；仍失败则把错误行与「当前语义工件」三功能状态截图回传判读；④ 生成成功时确认知识卡、学习路径、演示、挑战四视图消费同一工件，引用可跳转；⑤ 确认截断场景显示截断提示且该批未进缓存；⑥ 部分学习路径步骤被剔除时，确认芯片出现「ready（降级）」、`gate.structure` 为 `degraded`、学习路径视图只展示合格步骤且每步仍可跳转，且不再因个别步骤把整功能判 `failed`。执行方与 CN 均不运行编译/测试/浏览器/真实 provider/QCA。

#### V0.5C-G1R9 · 门禁失败原因聚合，不再被后续批次覆盖（2026-11-28 CN 诊断并直接实现，验收待用户）

- **用户证据**：maplemem 复跑显示 `paused-budget · 26/92 批`、`请求 19`、供应商输出 37,052、`停止原因：output-token-limit`，错误行已带明细：`组织学习路径 · shadow_memory.__main__未通过语义门禁：learningPath.steps[0]: 该模块知识卡未通过门禁：shadow-memory-main；learningPath.steps[1]: …`，三功能仍 `failed`。R7.1 的可诊断化生效，并暴露出真正的因果链。
- **诊断结论**：
  1. **不是 agent 循环问题**。语义生成每批是一次性 `generateText`（`provider.ts:44`，无工具、无循环），批次在 `orchestrator.ts:324` 的 for 循环里**串行 await**，92 批 × 单批 ~9 秒（175s/19 请求）≈ 14 分钟，慢是串行 + 服务商延迟的规模效应，与 V0.3A 问答的 `ToolLoopAgent` 无关。并发化会改变预算记账与缓存写入时序，属需用户裁定的范围变更，本轮不动。
  2. **本轮暂停仍是预算边界，且默认值未被改动**：`budgetStop()` 用 `providerOutputTokens + 下一批估算输出`（`orchestrator.ts:72`–`84`）判定，37,052 + 3,000 > 40,000 → 发送前暂停。页面「输出 token 上限」仍是默认 40,000（用户只放宽了输入/总上限），「最大请求数」仍是 24，跑完 maplemem 需要输出 ≥ 300,000 且请求 ≥ 70。
  3. **学习路径失败是结果，不是原因**：批次标签用 `module.name`（`shadow_memory.__main__`），而 issue 里的 `moduleId` 是真实 id（`shadow-memory-main`），说明 id 没有写错——是**该模块的知识卡批次没过门禁**，路径步骤因此全部被剔除，按 R7.4 属硬失败。
  4. **知识卡为什么没过看不到**：`error` 是单变量，后一批失败会覆盖前一批（原 `orchestrator.ts:380`），`features[feature].reason` 同样被覆盖，所以页面只剩最后一批的消息。
- **实现（已落地）**：`orchestrator.ts` 新增 `gateFailures`（按功能累积失败批次消息）+ `recordGateFailure(feature, message)` + `gateFailureText(feature)`；普通批次的门禁失败与截断改走 `recordGateFailure`，消息为「N 批未通过语义门禁：首条明细；最近一批：末条明细」（各截 160 字符）。`finish()` 新增 `failureReason(feature, summary)`，功能未 ready 时把聚合明细追加进 `features[feature].reason`（总长 420 上限），三个功能同口径；discover 分支保持停跑语义不变。`gates.ts` 的 `validateLearningPath` 把「知识卡没过」与「moduleId 不在模块范围内」拆成两条消息，模型自造 id 与卡片失败不再共用一句话。未改提示词、预算默认值、工件字段、契约或 UI 结构；**未改任何批次提示词文本，因此本轮不新增缓存失效**。
- **验收清单（全部由用户执行）**：① 先用「指定模块」范围只跑 `shadow_memory.__main__`（约 4 批），确认错误行/芯片 tooltip 现在同时给出知识卡批次的具体原因（截断、keySymbols 无真实符号、引用越界等），把该文字回传即可定点修；② 整仓库复跑前把「输出 token 上限」调到 ≥ 300,000、「最大请求数」≥ 70；③ 确认失败功能芯片 `title` 带聚合明细；④ 确认成功批次不再被前一批的旧消息误标。执行方与 CN 未运行编译/测试/浏览器/真实 provider/QCA。

#### V0.5C-G1R10 · 形状门禁输出字段级原因，不再只说「形状无效」（2026-11-28 CN 诊断并直接实现，验收待用户）

- **用户证据（指定模块范围，`shadow_memory.__main__`）**：`生成进度 · failed`、`停止原因：completed`、`等待下一批请求 · 2/4 批`、`请求 4`、耗时 19.7 秒、供应商输入 1,703 / 输出 3,415、`待请求 2 批 / 缓存命中 2 批`。错误行 `bad_request · 2 批未通过语义门禁：生成知识卡 · shadow_memory.__main__未通过语义门禁：modules[0]: 模块卡形状无效；返回的知识卡缺少模块 shadow-memory-main；最近一批：组织学习路径 · …该模块知识卡未通过门禁：shadow-memory-main`。芯片：知识卡与学习路径 `failed`，机制演示 `ready`，学习挑战 `ready`。
- **诊断结论**：
  1. **R9 的聚合与因果判定成立**：知识卡批次先失败，学习路径批次的失败只是下游结果；同一模块的演示与挑战独立 `ready`，证明「单功能独立生成、互不阻塞」按设计工作。本轮**没有预算中断**（`completed`，非 `paused-budget`），指定模块范围是有效的诊断手段。
  2. **根因锁定在知识卡批次的形状门禁**：`validateSemanticModules`（`gates.ts`）对 `SemanticModuleSchema.safeParse` 失败只输出固定文字「模块卡形状无效」，**丢弃了 zod 的字段级错误**，因此无法区分「缺 `fixture` 字段」/「`layer` 取值不在四值枚举」/「`details` 返回成字符串」/「行号返回成字符串」/「`keySymbols` 空数组」这五类完全不同的原因。「返回的知识卡缺少模块 …」只是同一失败的下游表述。
  3. **提示词声明的形状与 schema 一致**（`planner.ts:151` 的 `id/name/tagline/layer/summary/details/entry/keySymbols/fixture` 与 `packages/repository/src/index.ts:159` 的 `SemanticModuleSchema` 逐字段对齐），所以这不是提示词漏写字段，而是模型输出偏离声明形状；具体偏离项必须由门禁文字指出，不能靠猜。
- **实现（已落地，仅 `web/src/lib/generation/gates.ts`）**：新增 `ShapeIssue` 结构类型与 `shapeIssuesOf` / `keysOf` / `joinShapePath` / `shapeIssueText` / `shapeIssueMessage` 五个内部函数，把 zod issue 的 `code` 映射为中文字段级原因（`invalid_type` → 期望/实际，含「字段缺失」；`invalid_enum_value` → 允许取值列表 + 实际值；`invalid_literal` → 只能是某值；`too_small` → 至少需要多少项），并附「收到字段：…」，最多 3 条 issue、总长 260 字符。四处原先吞掉细节的消息改为带明细：`引用形状无效`、`模块卡形状无效`、`学习路径形状无效`、`挑战形状无效`；`模块卡不是数组` 追加实际类型与顶层字段名（用于识别模型把 `modules` 写成别的键）。未新增 zod 依赖导入（用结构类型 + `as unknown as` 转换）；**未改任何批次提示词文本**，因此已缓存的演示/挑战批次继续命中，不新增缓存失效。
- **成本**：失败批次不写 AI 缓存，知识卡与学习路径两批本来就要重跑；本轮改动不改变 cacheKey，用户按「指定模块」复跑仍是约 2 次真实请求（输入 ~1.7k / 输出 ~3.4k tokens 量级）。
- **验收清单（全部由用户执行）**：① 用「指定模块」范围只跑 `shadow_memory.__main__`，把新的错误行文字回传——现在应显示形如 `modules[0]形状无效：layer: 取值只能是 core|binding|middleware|utility，实际收到 …（收到字段：id/name/tagline/…）` 或 `entry: 期望 string，实际收到 undefined（字段缺失）` 的具体原因；② 确认机制演示与学习挑战芯片仍为 `ready`（缓存未失效）；③ 回传后再裁定是「代码层归一化」还是「门禁放宽」——放宽（如扩 `layer` 枚举）属验收口径变更，须用户点头。执行方与 CN 未运行编译/测试/浏览器/真实 provider/QCA。

#### V0.5C-G1R11 · 知识卡死批次的能力边界跳过与候选符号计数（2026-11-28 CN 诊断并直接实现，验收待用户）

- **用户证据（R10 复跑，指定模块 · `shadow_memory.__main__`）**：`生成进度 · failed`、`2/4 批`、`请求 2`、耗时 7.7 秒、供应商输入 802 / 输出 902、`停止原因：completed`；错误行 `bad_request · 2 批未通过语义门禁：生成知识卡 · shadow_memory.__main__未通过语义门禁：modules[0]: 模块卡形状无效：keySymbols: array不足，至少需要 1 项（收到字段：id/name/tagline/layer/summary/details/entry/keySymbols/fixture）；返回的知…；最近一批：组织学习路径 · …learningPath.steps[0]: 该模块知识卡未通过门禁：shadow-memory-main；learningPath: 没有通过校验的学习步骤`；芯片 `知识卡与学习路径：failed`、`机制演示：ready`、`学习挑战：ready`。
- **诊断结论**：
  1. **与工具调用无关**：语义生成每批是一次性 `generateText`，没有 function calling / 工具循环，因此不存在「工具函数出错」这一类原因。
  2. **zod 与 schema 没有出错，而是正常工作**：R10 的字段级原因把失败精确到 `keySymbols: array不足，至少需要 1 项`，同时「收到字段」证明九个字段全部存在——即模型完整按声明结构返回，只是 `keySymbols` 给了空数组。`SemanticModuleSchema.keySymbols` 的 `.min(1)` 与门禁「必须与 `analysis.symbols` 的 name+path+line 完全一致」是既有事实边界，不得为了通过而放宽。
  3. **剩余唯一未知是「模型有没有候选可用」**：`planner.ts` 的 cards 提示词只把 `analysis.symbols.filter(symbol => module.filePaths.includes(symbol.path))` 交给模型。若该模块（Python `__main__.py` 这类入口文件）在结构层就没提取到符号，则这一批是**按构造必然失败**的死批次：无论重跑多少次都会返回空 `keySymbols`，每跑一次花一次钱；若有候选而模型没用，则属模型输出质量问题。
- **实现（已落地，仅 `web/src/lib/generation/orchestrator.ts`）**：① 新增 `scopeSymbolCount(scope)`（与提示词同一过滤口径）；② 主循环在**缓存未命中**时先判定：`cards` 批若 `scopeSymbolCount === 0`，改为 `recordGateFailure` 记「按能力边界跳过：该模块范围内没有可引用的真实符号（SYMBOLS=0）…本批未发起请求。若该模块确有函数或类，属符号提取缺口，需回结构层排查」并 `continue`——**不再为该批发起供应商请求**；已缓存的成功批仍照常从缓存应用，不受影响。③ 知识卡未通过时的下游消息追加「本批提示词含 N 个候选符号」，把「模型偷懒」与「无候选可用」在页面上一眼分开。未改提示词文本、未改校验条件、未改契约、未新增依赖。
- **验收清单（全部由用户执行）**：① 仍以「指定模块 · `shadow_memory.__main__`」复跑：若新错误行显示「按能力边界跳过…SYMBOLS=0」且**请求数为 0**，说明该模块在结构层没有符号，属符号提取缺口（下一步查 `parser.worker.ts` 对 Python 入口文件的符号提取，而不是继续重跑生成）；若仍发起请求并失败，错误行会显示「本批提示词含 N 个候选符号」，N>0 即模型未使用候选；② 确认演示/挑战仍 `ready`、缓存仍命中 2 批；③ 回传该行文字。执行方与 CN 未运行编译/测试/浏览器/真实 provider/QCA。



#### V0.5C-G1R12 · 结构层对 Python 入口文件的符号支持核查与跳过文案补强（2026-11-29 CN 只读排查 + 一行文案，验收待用户）

- **要回答的问题（R11 遗留）**：`shadow_memory.__main__` 的知识卡死批次，究竟是「结构层没提取到 Python 入口文件的符号」还是「该文件本就无符号」。
- **结论**：**结构层支持 Python 入口文件**，零符号属内容属性（纯 import + 调用的入口），不是解析缺陷。
- **证据（全部只读，零编译/测试/浏览器/provider）**：
  1. 符号种类：`packages/repository/src/browser.ts:84–87` 的 `PY_KIND` 收 `function_definition`/`class_definition`（`async def` 在 tree-sitter 里同为 `function_definition`）；`:110–113` 解包 `decorated_definition`；`:127–132` 把 python `expression_statement → assignment` 记为 `variable`，`:134` 递归整棵树，所以函数体与 `if __name__` 块里的赋值也收录。`pipeline/src/parse.ts:36–37`/`71–75`/`105+` 与之逐条对称。
  2. 可见性规则不丢符号：`browser.ts:62–70`、`parse.ts:58–66` 的 `_` 前缀与嵌套判断只决定 `exported`。
  3. 收录范围：`web/src/lib/import/types.ts:5–7` 含 `.py`，排除目录只有 `.git/node_modules/dist/build/coverage/.next/vendor`；`web/src/lib/import/preflight.ts:41–53` 不按文件名排除；`web/src/workers/parser.worker.ts:8`/`49` 加载并分派 python grammar。
  4. 正向实证：预置工件 `artifacts/httpie/2105caa/pack.json` 里 `httpie/__main__.py` 有 `function main`（第 6 行）与 `variable exit_status`（第 9、12 行），全仓 1563 符号 / 78 个 `.py`。
  5. 排除「路径格式对不上」：`web/src/lib/generation/gates.ts:91` `validateModuleScopes` 要求 `filePaths` 必须命中 `analysis.files` 的真实路径，否则整个范围被判「包含未知文件」——既然能进 cards 批，说明不是点号模块名问题。
- **实现（已落地，仅 `web/src/lib/generation/orchestrator.ts` 一条展示文案）**：R11 的跳过消息补上「范围文件：…（最多 6 条，超出写「等 N 个文件」）」与「结构层能提取的 Python 构造只有 def/class/模块级赋值」，让用户一眼分辨「纯 import 入口」与「解析缺口」；该文案不进 `batchIdentity`/cacheKey，**批次提示词、校验条件、契约、依赖均未改动**。
- **顺手发现（只记不改，见 `docs/HANDOFF.md` §9）**：浏览器 `DECL_KIND` 含 `method_definition`/`method_signature`/`abstract_method_signature` 而 `pipeline/src/parse.ts` 不含——同一 TS/JS 仓库两侧符号数不同（Python 不受影响）；Python 带类型注解的模块级声明是否被收录未实测。
- **验收清单（全部由用户执行）**：① 以「指定模块 · `shadow_memory.__main__`」复跑，应显示「按能力边界跳过…SYMBOLS=0（范围文件：…）」且请求数为 0；若显示「本批提示词含 N 个候选符号」且 N>0，则转模型输出质量路线；② 演示/挑战仍 `ready`、缓存仍命中；③ 就零符号模块的处置三选一拍板：保持跳过 / 并入相邻模块范围 / 放宽 `keySymbols` 为「文件 + 行区间」引用（第三项属门禁变更，须明确批准）。执行方与 CN 未运行编译/测试/浏览器/真实 provider/QCA。

#### V0.5C-G1R13 · 零符号模块按能力边界记降级，不再判知识卡失败（2026-11-29 CN 直接实现，验收待用户）

- **要解决的问题**：R11/R12 确认入口文件可以合法零符号，但该模块的知识卡批次被跳过后，`allHave(cardIds, …)` 的「每个期望模块都必须有卡」判定仍把整个 `knowledge-card` 功能判 `failed`，并在页面留下红色错误行与 `generation.status = partial/failed`。事实边界是「这个模块没有可引用符号」，不是生成失败。
- **口径（沿用 R8「保留合格产出 + 标记降级」的同一原则）**：能证明按构造不可生成的模块记为**能力边界**，不阻断功能 ready；`gate.structure = degraded`，明细写进既有 `features['knowledge-card'].reason`；不新增契约字段、不新增枚举值、不改批次提示词文本。
- **实现（仅 `web/src/lib/generation/orchestrator.ts`）**：
  1. 新增 `boundaryModules: Map<moduleId, moduleName>`；`cards` 批缓存未命中且 `scopeSymbolCount === 0` 时改为登记边界并走 `recordBoundary`（**不再** `recordGateFailure`，因此不写 `error`、不把功能置为 `gate-failed`），批次计入 `completedBatches` 以免进度停在 x/y 不一致。
  2. 同一模块的 `path` 批在缓存未命中且该模块已被判边界时同样**不发起请求**——`validateLearningPath` 对无卡模块的每一步都会给「该模块知识卡未通过门禁」，步骤必被全部剔除，属另一类按构造必失败批。
  3. `finish()`：`allHave(..., exempt)` 增加豁免集合；`knowledge-card` 的 complete 判定改为「每张卡或每个边界模块」+「每条路径或边界」；`ready` 时若存在边界模块则 `gate.structure = degraded`，reason 为「能力边界：N 个模块范围内没有可引用的真实符号，未生成知识卡与学习路径（名称，≤3 条）」，并与既有学习路径降级说明并列合并展示。
- **下游表现（依既有代码推导，未实测）**：单模块边界场景 `artifact.modules` 为空 → `packages/repository/src/adapter.ts:117` 的 `cardsReady = state === 'ready' && modules.length > 0` 为 false → 地图与模块面板回落结构模式，入口模块仍可按文件浏览；整仓库场景其余模块照常出语义地图，边界模块不成为节点（`mapLayout.ts:100`/`165` 对缺失节点有 `if (!a || !b) continue` 与 `layerOf` 判空守卫，不会崩）。
- **验收清单（全部由用户执行）**：① 「指定模块 · `shadow_memory.__main__`」复跑：芯片应为 `知识卡与学习路径：ready（降级）`、无红色 `bad_request` 行、`停止原因：completed`、**请求数不含被跳过的 cards/path 批**；② 「当前语义工件」的 `gate.structure` 显示 `degraded`，芯片 `title` 与结束 notice 出现「能力边界：1 个模块范围内没有可引用的真实符号…」；③ 打开该仓库地图确认入口模块走结构模式显示，不出现空白节点；④ 整仓库跑一次确认其余模块的知识卡/地图/导览不受影响；⑤ 对照：若某模块有候选符号但模型仍返回空 `keySymbols`，错误行照旧显示「本批提示词含 N 个候选符号」且功能仍判失败——边界豁免只对 `SYMBOLS=0` 生效。执行方与 CN 未运行编译/测试/浏览器/真实 provider/QCA。

#### V0.5C-G1R14 · 门禁失败消息保留尾部诊断计数（2026-11-29 用户要求复验后 CN 直接修复，验收待用户）

- **要解决的问题**：用户要求「跑一下 `shadow_memory.__main__` 复验」。真实 BYOK 复验只能在用户浏览器完成（Key 按红线只存页面内存、刷新即清；`maplemem` 的结构工件在用户浏览器 IndexedDB 里），CN 这侧改为**仓库外临时离线 harness**（esbuild 把 `orchestrator.ts` 与 stub 掉的 provider/storage/demoGate 打成一次性 Node 脚本，零供应商请求、零 credits）跑 R13 新分支。三条场景 12 条断言中 11 条通过：S1 边界（0 请求 + `ready` + `degraded` + 无 `error`）、S2 对照（有效卡与路径 → `passed`）、S3 对照（有候选符号却返回空 `keySymbols` → 仍判门禁失败）均符合设计；唯一失败暴露**既有缺陷**——`gateFailureText` 在两批以上失败时对每条消息 `slice(0, 160)`，把 R11 加在句子尾部的「本批提示词含 N 个候选符号」整段切掉，而这个计数正是用户分流「符号提取缺口 vs 模型输出质量」需要的关键判据，且只在多批失败（= 真实故障场景，cards + path 两批一起挂）时丢失。
- **口径**：截断不得吃掉尾部诊断。保留头部上下文 + 原文最后 60 字符，中间以 `…` 标示；总长上限仍受 `failureReason` 的 420 字符约束，不放大任何消息预算。R13 的能力边界分支本身无缺陷，本轮不触碰其判定逻辑。
- **实现（仅 `web/src/lib/generation/orchestrator.ts`，+6/−1）**：新增内部 `clip(text, max)`（`text.length <= max` 原样返回，否则 `slice(0, max - 61) + '…' + slice(-60)`），`gateFailureText` 的首条与末条消息改用 `clip(…, 160)`。未改提示词、门禁条件、契约、UI、预算默认值或依赖。
- **验收清单（全部由用户执行）**：① 复跑「指定模块 · `shadow_memory.__main__`」应走能力边界（芯片 `ready（降级）`、无红色 `bad_request` 行、请求数不含被跳过的 cards/path 批、结束提示含「能力边界：1 个模块范围内没有可引用的真实符号…」）；② 若仍出现门禁失败，错误行末段必须保留「本批提示词含 N 个候选符号」而不再被截断；③ 本地 harness 的 12 条断言只证明代码路径形状，**不替代浏览器与真实 provider 复验**，C-G1 验收口径不变。执行方与 CN 未运行编译/测试/浏览器/真实 provider/QCA；本轮的离线 harness 属用户明确要求的例外，在仓库外临时目录运行后已删除、未入库。

#### V0.5C-G1R15 · 首次语义生成前开放指定文件范围（2026-11-29 CN 直接修复，验收待用户）

- **用户证据**：打开 BYOK 语义生成页后，「指定模块」选项为灰色，点击没有反应。
- **根因**：`GenerationView.tsx` 的可选范围只来自 `semanticLayer?.moduleScopes`；首次生成前 `semanticLayer` 为 `null`，所以 `modules.length === 0`，选项被禁用。结构工件 `analysis.files` 已经可用，但未进入选择器。
- **口径**：尚未发现语义模块时，按 `analysis.files` 的真实路径提供确定性单文件范围；已发现的语义模块优先，已被语义范围覆盖的文件不重复列出。单文件范围仍走同一 planner、门禁与缓存，不绕过生成流程；整仓库生成不得因存在单文件范围而跳过模块发现。不改冻结 schema、提示词、预算、依赖或 Key 边界。
- **实现**：
  1. `web/src/lib/generation/planner.ts` 新增 `generationModuleScopes` 与 `discoveredGenerationScopes`；单文件范围使用 `repopilot:file:` 前缀，整仓库发现与完整性判定只认真实语义范围。
  2. `web/src/components/GenerationView.tsx` 从结构工件派生可选范围，结构工件尚未读取完时显示等待提示，加载后可直接选择单文件。
  3. `web/src/lib/generation/orchestrator.ts` 在非整仓库运行前将选中的真实文件范围登记进临时工件并重建语义图，使后续卡片、路径与门禁按该范围执行；旧 ready 功能失败保留逻辑不变。
- **验收清单（全部由用户执行）**：① 刷新页面后结构工件加载完成，「指定模块」应可选，下拉至少包含 `shadow_memory/__main__.py` 与 `shadow_memory/core.py`；② 选择 `shadow_memory/core.py` 后估算与生成批次应只对应该文件，生成的知识卡引用不得越出该文件；③ 选择 `shadow_memory/__main__.py` 应沿用 R13 零请求能力边界降级；④ 单文件生成后切回「整个仓库」，不得只重跑该文件，仍应执行语义模块发现并覆盖其余范围；⑤ 已发现语义模块的仓库不重复显示其覆盖文件。执行方与 CN 未运行编译/测试/浏览器/真实 provider/QCA。

#### V0.5C-G1R16 · 语义生成内容统一简体中文（2026-11-29 CN 直接实现，验收待用户）

- **用户证据**：`shadow_memory/api.py` 的 BYOK 知识卡已成功生成，但模块讲解、关键事实等内容均为英文；用户要求让模型按中文输出。
- **口径**：所有面向学习者的自然语言 prose 使用简体中文，包括模块名、标语、概述、明细、学习路径标题、演示讲解/面板文字、挑战题干/选项/解析；文件路径、符号名、代码标识符、ID、枚举值和 JSON 键保持原样，不得为了中文化破坏引用与门禁。
- **实现（仅 `web/src/lib/generation/planner.ts`）**：把 `systemPrompt()` 的语言要求从「跟随仓库源码语言」改为「全部 human-readable prose 使用简体中文」，并明确代码标识与结构字段不翻译。所有批次共用该系统提示，因此知识卡、路径、演示和挑战同时生效。
- **缓存副作用（须告知用户）**：`batchIdentity` 包含 prompt，系统提示变化会使所有语义批次的 cacheKey 改变；已有英文缓存不再命中，重新生成会重新请求供应商。当前已发布英文工件不会被自动删除，只有用户重新生成并通过门禁后才替换为中文工件。
- **验收清单（全部由用户执行）**：① 重新生成 `shadow_memory/api.py` 的知识卡与学习路径，模块讲解、关键事实、路径标题应为中文，`shadow_memory/api.py`、`DEFAULT_HOST`、`AppState` 等路径与符号仍保持原样；② 生成机制演示与学习挑战，narration/panel、题干、选项和解析应为中文；③ 中文输出仍须通过结构、引用、依赖与挑战门禁，不得出现虚构符号或行号；④ 确认重新生成产生了新的真实请求与 usage，不把旧英文缓存命中当成本轮验收。执行方与 CN 未运行编译/测试/浏览器/真实 provider/QCA。

#### V0.5C-G1R17 · 撤销 BYOK 人为资源边界（2026-11-29 CN 直接实现，验收待用户）

- **用户证据与裁定**：BYOK Agent 在回答仓库概览时耗尽 6 步工具循环，工具记录还出现 `MODULE_NOT_FOUND`、`LINE_OUT_OF_BOUNDS` 与结果截断。用户要求撤销影响完整体验的人为边界，费用不做本地管控，只保留最基础的防死循环红线。
- **现行口径**：
  - Agent 仅保留 `stepCountIs(64)` 防死循环硬上限；移除应用层 30 秒请求超时、90 秒总超时、工具结果字符/证据数量裁剪、会话历史裁剪与约 800 字回答限制。
  - 语义生成默认将请求数、输入/输出/总 token、单请求与总时长预算设为 0（不限制）；移除页面预算控件，仅保留最多 3 次可恢复错误重试和主动停止。
  - 不在 provider 请求中设置本地 `maxOutputTokens`；`sourceForPaths` 不再按 120 行/24,000 字符裁剪模块源码，发现批次也不再只取 40 行/12,000 字符样本。
  - Key 仅内存、只读工具白名单、源码不可信、引用与结构门禁、禁止 QCA 回退、冻结 schema 等安全与事实边界不变。`MODULE_NOT_FOUND`、`LINE_OUT_OF_BOUNDS` 仍是真实校验结果，不伪造工具成功。
- **缓存副作用**：默认 `generationConfigHash` 变化，且发现/卡片/路径/演示/挑战 prompt 因完整源码与语言要求变化，旧 AI 缓存会失配；用户重新生成将产生新的真实请求与 usage。旧已发布工件不会自动删除。
- **验收清单（全部由用户执行）**：① 同一仓库概览问题可连续使用超过 6 步工具，最终给出完整结论；② 长工具结果与多轮历史不再出现本地“已截断”标记；③ 主动停止仍能中断在途请求，切仓库不串会话；④ 语义生成不再出现默认 `paused-budget`，页面无预算输入项；⑤ 超过供应商上下文或模型输出上限时显示真实错误/截断，不静默丢源码或冒充成功；⑥ 中文知识卡、路径、演示和挑战仍通过引用/结构门禁；⑦ Key 不进入缓存、工件或日志，BYOK 失败不回退 QCA。执行方与 CN 未运行编译/测试/浏览器/真实 provider/QCA。

#### V0.5C-G1R18 · Agent 工具结果缓存与稳定生成缓存键（2026-11-29 CN 直接实现，验收待用户）

- **要解决的问题**：R17 后首次真实生成缓存命中率低；Agent 在同一轮或新会话中重复读取相同源码、符号和依赖时仍会重新执行确定性工具。用户要求实现工具结果缓存和稳定生成缓存键。
- **工具缓存口径**：仅在页面内存中缓存成功结果，按仓库完整版本、分析身份、工具名和标准化参数复用；`get_module_card` / `get_architecture` 额外按模块卡与语义图内容签名隔离，避免同版本重生成语义后读到旧卡。失败结果不缓存；在途相同请求共享同一 Promise；返回前 `structuredClone`，防止调用方修改污染缓存；刷新页面即清空，不落 localStorage/IndexedDB、不保存 Key。
- **生成缓存口径**：`generationConfigHash` 只保留模型与 provider host，排除预算、超时、请求数和重试次数等运行配置；批次键移除 `scopeKind`，同一模块从「指定模块」或「当前模块」进入时可复用。缓存键前缀升级为 `semantic-v2`，旧 `semantic-v1` 一次性失配，之后仅模型、服务商、analysisHash、提示词/工件版本或实际 prompt 变化才失效。
- **实现**：`web/src/lib/agent/tools.ts` 增加页面内存工具结果缓存、稳定参数序列化、在途请求去重和语义内容签名；`web/src/lib/generation/planner.ts` 稳定 generationConfigHash 与批次 cacheKey。未改工具契约、冻结 schema、门禁、Key 边界、QCA 回退或依赖。
- **验收清单（全部由用户执行）**：① 同一会话重复询问相同源码片段，第二次工具调用应直接命中且结果一致；② 新会话询问相同问题，工具结果仍可命中；③ 切换仓库或版本后不得命中旧仓库结果；④ 语义层重新生成后，模块卡/架构工具不得返回旧语义；⑤ 仅改变预算、超时或重试次数时，生成批次应继续命中；⑥ 同一模块分别从「指定模块」与「当前模块」进入应复用；⑦ 更换模型、服务商、仓库版本或提示词后缓存按预期失效；⑧ 缓存中不出现 API Key，失败工具结果不写入缓存。执行方与 CN 未运行编译/测试/浏览器/真实 provider/QCA。

#### V0.5C-G1R19 · 修复语义地图悬空边导致的白屏（2026-11-29 CN 直接实现，验收待用户）

- **用户证据**：重新导入并打开仓库后，整个页面只剩背景色，顶部导航也不渲染。
- **根因**：语义图按模块范围构建，可能保留指向未通过知识卡门禁或零符号边界模块的边；`repositorySemanticMapSource` 却只把已有知识卡模块作为节点。`MapInner` 遍历这些悬空边时，`layout.edgeRoutes[e.id]` 为 `undefined`，读取 `route.sourceHandle` 抛出渲染异常，导致 React 整棵树卸载。
- **实现**：在 `web/src/lib/mapLayout.ts` 的 `repositorySemanticMapSource` 中，以已有知识卡模块 ID 为白名单过滤 `semanticGraph`，只保留两端节点都存在的真实语义边；不创建占位模块、不编造依赖，也不改语义工件和门禁。
- **验收清单（全部由用户执行）**：① 重新导入原仓库并打开，不再白屏，顶部导航与地图正常显示；② 仅部分模块有知识卡时，地图只显示这些模块及其相互之间的真实边，不报错；③ 全部模块均无知识卡时正常回落结构地图；④ 切回预置仓库与已有完整语义仓库无回归。执行方与 CN 未运行编译/测试/浏览器/真实 provider/QCA。

#### V0.5C-G1R20 · QCA 陌生仓库单模块语义生成验证（2026-11-29，已由 R22 撤回）

- **历史状态**：曾新增 QCA 单模块知识卡/学习路径实验入口，未完成构建、部署或真实 QCA 验证；用户决定退回该实验之前的 BYOK 路线。
- **取代口径**：当前产品与任务范围以 R22 为准，R20 不再是待部署、待验收或待选型任务。历史交付记录保留在 PROGRESS §189，不当作现行功能。

#### V0.5C-G1R21 · 修复 Vite Worker 格式与代码分割冲突（2026-11-29 CN 直接实现，验收待用户）

- **用户证据**：在 Node.js `v22.18.0`、Vite `6.4.6` 下执行 `npm run build --workspace=@repopilot/web`，完成 595 个模块转换后失败；致命错误为 `Invalid value for option "worker.format" - UMD and IIFE output formats are not supported for code-splitting builds.`，定位到 `web/src/lib/repository/parserClient.ts`。
- **根因与修复**：Vite 6 未配置 `worker.format` 时默认使用 `iife`，而当前构建允许代码分割，二者不兼容；仓库中的结构解析与调用图 Worker 均以 `type: 'module'` 创建。`web/vite.config.ts` 显式设置 `worker: { format: 'es' }`，让产物格式与模块 Worker 一致并允许拆分。
- **范围**：只改 Vite 构建配置，不改 Worker 业务逻辑、生成流程、依赖、锁文件、冻结 `packages/schema`/`SCHEMA_VERSION` 或平台资源。`fs/promises` 被浏览器兼容层外部化的警告不是本次致命错误，本轮不扩大处理。
- **验收清单（全部由用户执行）**：① 重新执行 `npm run build --workspace=@repopilot/web`，确认不再出现 `worker.format` 致命错误；② 再执行 `npm run build:functions`；③ 构建成功后由用户进行既有浏览器回归，重点确认结构解析与调用图 Worker 能启动并返回结果；④ 若出现新的运行时错误，回传首条异常与 Worker 错误信息，不以构建结束代替功能验收。执行方与 CN 未运行编译/测试/浏览器/真实 provider/QCA，未执行平台写操作。

#### V0.5C-G1R22 · 撤回 QCA 单模块语义实验（2026-11-29 CN 直接实现，验收待用户）

- **用户裁定**：退回设置 QCA 之前的版本；撤销 R20 实验，不改变 R21 已交付的 Worker 构建修复，也不删除历史提交。
- **实现范围**：反向应用 R20 的 Function 语义路由、QCA provider、生成页选项、缓存隔离分支、usage/会话展示和 QCA provenance；恢复 BYOK 默认路线与原有 Ask 可选 QCA 问答边界。保留 R21 的 `worker: { format: 'es' }`。
- **台账范围**：R20 在 TASKS 中标记为已撤回，HANDOFF 当前状态移除待部署事项，PROGRESS 保留 §189/§190 并追加 R22 撤回记录。
- **验收清单（全部由用户执行）**：① 生成页不再出现 QCA 语义实验选项，BYOK 连接、开始生成和清除 Key 的现有入口保持可用；② 生成来源仅保留既有结构、BYOK 与 fixture 标注，不出现 R20 的 QCA 实验标签；③ Function 不再暴露 `/api/semantic/generate`，既有 Ask 问答路由未被本轮撤销；④ `web/vite.config.ts` 的 `worker: { format: 'es' }` 仍在，R21 修复不回退；⑤ 提交范围不含 `.RepoPilot.qoder.site`、`pipeline/.env` 或用户未要求纳入的 `package-lock.json` 顺序变化。执行方与 CN 未运行编译/测试/浏览器/真实 provider/QCA，未执行平台写操作。

#### V0.5C-G2 · 增量生成、批次检查点与质量门禁

- **目标**：支持整仓库、模块及单功能增量生成，基础结构就绪后立即学习；每个功能独立生成、校验和发布，AI 失败可局部恢复且不阻塞其他功能。
- **建议落点**：`web/src/lib/generation/orchestrator.ts`、`batches.ts`、`gates.ts`、`checkpoint.ts`；导入/我的仓库进度组件。
- **功能要求**：
  - 每个模块下的知识卡、机制演示、挑战题分别维护 pending/running/generated/gate-failed/ready/failed；功能生成完成不等于 ready，只有该功能自身结构/引用/依赖/挑战或演示门禁通过后才原子发布并解锁。
  - 支持整仓库、选择模块、当前模块及当前模块指定功能生成；单功能任务只请求对应上下文，已完成其他功能不重复生成。
  - 支持指定模块或指定功能重新生成；新结果先校验再原子替换，失败保留上一次有效工件。替换记录旧/新 artifactVersion、model、generationConfigHash 和 promptVersion，可追溯但不无限堆积。
  - AI 进度显示真实已完成模块/功能/请求/批次、总量（已知时）、当前任务和已用时间；不伪造总体百分比。
  - 每功能通过门禁后写入检查点；失败只重试失败功能；不设默认预算，未来若显式启用预算，暂停时仍须保留已完成功能和可调整状态。
  - 基础结构 ready 后立即进入学习；每个 ready 功能独立开放，未到达功能显示生成中/未生成，不等待同模块其他功能或全仓库，不展示占位答案。
  - 刷新后静态检查点保留；继续 AI 需重新输入 Key，Key 不恢复；执行结果未知的请求重试前明确提示可能重复供应商计费，由用户确认。
  - 取消 AI 不取消已开始学习，不删除已完成功能；生成控制器与 Agent 问答控制器互不影响。
  - 完成状态按每仓库/版本/scope 独立计算并持久化：ready（适用功能均可用）、generating、partial（部分功能 ready 且仍有可生成项）、not-generated（结构可用但未启动生成）、unsupported（分析器/语言不支持）、failed（生成失败）；unsupported 与 failed 不得混为未生成。
  - **检查点与恢复按 `docs/ARCHITECTURE.md` 6A.5C 的六条范式实现**（2026-11-28 用户批准借鉴 Pi Coding Agent 的设计思路，仅落方法：不引入 Pi SDK、不加依赖、不建第三方 skill 目录、不改 AI SDK 7 选型）：
    - 追加式批次事件日志（`batch_started`/`batch_finished` 带 `sequence`、`feature`、`moduleId`、`cacheKey`、结果枚举 `applied|gate-failed|truncated|provider-error|skipped-cache`、用量增量、失败原因）是进度与工件状态的事实来源；面板计数从日志重算，不回写追认。
    - 回放幂等且单调：同 run `sequence` 严格递增，已 applied 批次重放不重复写工件、不重复计 usage，迟到/乱序响应被丢弃；恢复前重校验 `repoVersion/scopeHash/analysisHash/生成配置哈希`，不匹配即停下确认。
    - 结束状态显式区分 `complete` / `partial` / `failed`，`partial` 必须携带 `missingMaterial`（缺哪个 feature/模块/批次 + 属于门禁剔除、供应商截断还是未来显式预算暂停）；部分结果不算失败，C-G1R8 的 `gate.structure='degraded'` 是其第一个实例。
    - 取消、有限重试与错误分类归 Runtime：AbortSignal 传入 provider 端口，错误归一为可重试（网络/限流/5xx）与不可重试（认证/安全/结构不合规），默认不设 token/请求/超时预算；供应商截断与内容无效分开成不同 code。
    - 强制无进展守卫：一轮既无新增 applied 批次、又无新的可诊断事件、又未到终态即判空转并停止，阈值配置化，不得无限重试烧 credits。
    - 可追溯回答「调了哪几批 / 为什么停在这里 / 花了多少」，且来自事件日志与真实 usage（截断/空返回判定之前先记账）；原始 SSE/SDK 事件、请求头、Key 不作契约持久化，也不进导出包。
- **验收**：整仓库/模块/单功能生成只处理所选范围；单功能门禁前不解锁、门禁后立即可用；某功能失败不阻塞同模块其他 ready 功能或 Agent；重新生成校验失败保留旧工件、成功后原子替换且来源可追溯；中断后从检查点恢复；提前学习与六态完成度可判伪；无重复计费隐瞒；门禁失败内容不进入正式视图。事件日志类额外判据（6A.5C）：面板计数与日志重算一致（可制造乱序/重复事件验证幂等，不要求执行方自测）；`partial` 页面能列出具体缺项而非笼统「失败」；哈希不匹配时拒绝静默续跑；取消能中断在途请求且不删除已完成批次；空转守卫触发时给出原因；导出包与日志中查不到 Key、Authorization 或原始供应商事件。

#### V0.5C-M1 · 我的仓库、版本管理与导出恢复

- **目标**：持久化管理用户导入的源码、工件、生成状态、独立完成度面板和学习入口。
- **建议落点**：`web/src/lib/storage/repositoryDb.ts`、`web/src/components/MyRepos.tsx`；`HomeView.tsx` 增加「我的仓库」区；`store.ts` 接入本地仓库切换。
- **功能要求**：
  - IndexedDB 保存元数据、源码、结构工件、语义工件、callgraph 和导入检查点；学习档案仍按 `repoId@repoVersion` 存 localStorage。
  - “我的仓库”每个仓库/版本有独立完成面板，分功能显示 ready/generating/partial/not-generated/unsupported/failed、scope、最近进度、失败原因、继续/升级/重试入口；不能把另一仓库或另一 scope 的完成度带入当前项。
  - 支持继续学习、免费升级完整、重试失败模块/功能、切换版本、删除和导出恢复；版本优先 commit，本地文件夹导入使用 contentHash，同仓库不同版本学习进度隔离。
  - 写入采用事务/临时版本原子切换；校验 schemaVersion、repoVersion、scopeHash、analysisHash、parserConfigHash 与 provenance 后再挂载；损坏、缺哈希或不匹配工件拒绝覆盖并保留原版本。重新生成失败不得删除当前有效语义工件。
  - 对 IndexedDB 配额/事务失败显示明确错误和可操作建议，不把部分写入标成成功；读取学习档案失败不得污染源工件。
  - 导出包不含 API Key、Provider 凭证、会话历史；恢复时校验版本、范围、结构、引用和 provenance；删除二次确认，只删选定仓库/版本，预置仓库不可删除。
- **验收**：刷新恢复、继续学习、升级复用、版本/scope 隔离、删除、导出恢复均可用；配额失败、损坏/未来版本/哈希不匹配不静默覆盖；独立完成面板六态可判伪；导出与恢复全程无 Key/凭证；无云同步请求。

#### V0.5C-M2 · 统一回归与发布前验收

- **目标**：证明预置与导入、免费与完整、桌面与移动都通过同一产品壳，且新能力没有破坏既有契约；不以“已配置 API Key”替代完整性与可用性验收。
- **范围**：四预置仓库 + 至少一个 TS/JS 导入仓库 + 一个 Python 导入仓库 + 一个**本地文件夹**导入仓库（**2026-11-28 用户裁定：ZIP 入口删除，本地文件夹上传保留并计入验收范围**）；免费/完整/升级/增量/失败恢复路径；至少一个子目录局部分析正例。
- **陌生仓库泛化验收**：另选未参与开发调优的公开 JavaScript、TypeScript、Python 仓库逐语言导入验收，记录来源、commit/license、scope 与真实覆盖；不得为验收仓库硬编码模块、路径、依赖、答案或演示，也不得把四预置仓库特判复制到分析器。覆盖大型仓库局部导入、网络中断、预算耗尽、异常目录与 git 树条目负例（symlink `120000`、gitlink `160000`、超单文件上限、非 blob；2026-11-27 实测后 ZIP 负例作废，且四预置仓库 symlink 均为 0，负例须另找含符号链接的仓库）；失败按真实能力状态降级，不修改测试输入换取通过。
- **关键技术验证（按用户指定顺序，均归入现有任务，不另增阶段）**：
  - 第一批 1 — GitHub 源码获取（R1/R2）：浏览器 CORS/302、筛选、匿名速率、commit 锁定与 archive 错误。**已通过（2026-11-27 用户浏览器实测，HANDOFF §8 / PROGRESS §121）**：metadata/search/tags→commit/trees/raw 全通，archive 与 ZIP 确认不可跨域；获取路线定案为「1 次树 + N 次 raw」，Function 代理与 `fflate` 均不需要。
  - 第一批 2 — Worker/WASM 解析（B1）：Vite Worker 装载、多语言、真实文件进度、内存/时间限制与取消。**已通过（2026-11-28 用户浏览器实测，HANDOFF §8.50 / PROGRESS §123）**：零新增依赖，`web-tree-sitter@0.25.10` + `tree-sitter-wasms@0.1.13` 按 `EXT_LANG` 逐文件分派 grammar，167 文件 / 29,800 行解析后浏览器行结构与冻结 pack `lineCount` **mismatch=0**；zustand 4 个重载签名文件共 12 处 `ERROR`、`MISSING` 全表 0，且这 4 文件符号 65/65 与工件逐条含行号一致。Worker 内总耗时 491ms（解析 234ms）、主线程最大帧间隔 6ms、906KB 结构化克隆 1ms、`terminate()` 于 150ms 中途取消后新 Worker 58ms 正常完成。**实测缺口：Worker 侧堆内存不可测（`performance.memory` 仅 window 有）**，50,000 行外推约 825ms，尚未真实测到。
  - 第一批 3 — 统一数据适配（B2）：预置 pack 与结构/语义工件同视图，能力状态和 provenance 不混淆。**已通过（2026-11-28 用户浏览器实测，候选适配层，HANDOFF §8.51 / PROGRESS §125–§127）**：首段四仓库 deterministic/structureOnly/notRunLocked/integrityErrorCount 判据通过；第二段 `V0.5C-batch3-2` 聚合 passed=true，两种入口 identity/files/symbols/depEdges/source/groups/graph 与八项结构能力一致，语义卡/挑战独立解锁，门禁失败、版本与 analysisHash 不匹配均锁定，语义注入不改变结构且不解锁函数图。C-B2 业务实现、正式 source 字段定名、真实本地导入与六态 UI 尚未验收。
  - 第二批 4 — 结构化演示生成（G1/G2）：`DemoScene` 契约、动作/面板/证据门禁、缺证据降级与功能级解锁；在第一批关键路径成立后开展。**第一小段已通过（2026-11-28 用户浏览器实测，HANDOFF §8.52 / PROGRESS §134）**：`V0.5C-batch4-1` 四仓 `ok:true`、`failures:Array(0)`、`PASS`，现有 `buildScene` 的输入不变、步骤身份、动作上限、引用闭集、坏引用过滤与缺证据 narration 降级成立。**第二小段已通过并正式关闭（2026-11-28，HANDOFF §8.60 / PROGRESS §144）**：完整 `V0.5C-batch4-2` 用户复验 46/46，`passed:true`、`failures:[]`、末行 `PASS`。候选门禁的 provenance/版本、metrics、结构/语义证据、动作面板配对、全部上限、narration 与规范化负例均已验收。关闭范围不含真实 AI 输出、provider/缓存/六态/原子发布或 C-G 业务实现；`packages/repository/` 仍待后续实现。
  - 第二批 5 — 调用图浏览器适配（B1/B2）：Node 离线分析器与浏览器解析边界、准确性门禁、未通过时文件级降级。**已通过并正式关闭（2026-11-28 用户完整 Console 验收，HANDOFF §8.61 / PROGRESS §145–§150）**：`V0.5C-batch5` 为 `passed:true`、`total:20`、`passedCount:20`、`failures:[]`、`PASS`。tree-sitter Worker 保守提取同文件/alias/namespace/Python 静态调用，重名 possible、shadowing/reexport/dynamic unresolved；独立人工 gold 门禁与身份/节点/边/位置/统计适配；四仓 not-run 显式文件级降级。合成 fixture 17 nodes / 13 edges / 5 unresolved、门禁 1/1/1；真实 zustand 离线输入 51 files / 295 nodes / 443 edges / 366 unresolved，Worker 338ms、最大帧间隔 6.2ms，仍保持 file fallback。合成 gold 与真实 Worker 运行不等于四仓真实函数图达标；TSX/JSX、复杂作用域、生产 UI 与 C2+ 仍未完成。
- **验收矩阵**：
  - 静态分析覆盖：报告每仓库/scope 的文件、符号、依赖覆盖率与跳过原因；局部分析明确标注，scope 外依赖可见。
  - AI 生成质量：模块结论由证据支持、引用/依赖/演示/挑战分别验收，记录失败与人工抽检；引用位置有效不证明语义正确，Key 连接成功只证明连接。
  - 生成与缓存：整仓库/模块/当前模块单功能只处理所选范围；静态与 AI 缓存独立；指定功能重新生成先校验再原子替换，失败保留旧工件，来源版本可追溯。
  - 实际功能可用性：逐仓库走源码→地图→演示→证据→挑战→影响分析，按能力状态判断可用/降级/不可用；单功能失败不阻塞其他 ready 功能或本地 Agent 工具；源码+索引+本地工具+BYOK 可用即可真实问答，页面能打开不算完成。
  - 功能覆盖：源码、索引、地图、演示、Agent、挑战、影响分析按模式逐项勾选；完成面板与工件状态一致。
  - 泛化：另用未参与开发调优的公开 JS/TS/Python 仓库逐语言验收，记录来源、commit/license、scope 与真实覆盖；不得硬编码验收仓库结果。
  - 进度与恢复：真实阶段/文件/模块/功能/请求/批次、已用时间、取消、超时、有限重试、预算暂停、检查点和刷新恢复；关闭页面后无后台续跑。
  - 安全：固定 commit/内容哈希、git 树条目过滤与本地导入确定性过滤、Worker 上限、Key 不落盘、工件版本/哈希校验、仓库/版本/scope 数据隔离、无凭证导出、不可信源码提示、无 QCA 回退。
  - 兼容：1440×900 与 390×844；既有 ask-check 12 帧 mock、DOM 选择器和四仓库行为不回退。
  - 性能：目标浏览器内存/解析/IndexedDB 写入有记录；超限明确失败，不静默截断。
- **执行纪律**：执行方只实现与更新台账并 commit；所有编译、测试、浏览器和真实 provider 验收由用户执行。
- **停点**：需要 Function 代理、GitHub Token、新 DB/云同步、冻结 schema 变更或核心功能降级时，先报备等批准。

#### V0.5C-M3 · 共享检索层的字面命中排序

共享检索层接入 MiniSearch，对包含完整查询串的源码行按 BM25 排序。多词和中文分词仅用于评分，召回范围仍为大小写不敏感的完整字面子串。

用户验收口径

1. 运行 tools 单测，确认预置 pack 与导入仓库的合法 `search_code` 请求均无 `INVALID_INPUT`。
2. 核对每条命中行均含完整查询串，引用指向对应版本的真实源码行；错配版本的请求返回 `REPO_VERSION_MISMATCH`。
3. 比较同一查询的命中行与顺序。BM25 只改变排序，不承诺多词或中文分词召回。

### V0.5C F0–F7 · C-M 之后新增的学习增强

本组独立交付，C-M 和真实 BYOK 仍待用户验收。

| 编号 | 用户验收口径 |
|---|---|
| F0 | 打开我的仓库，核对空列表、结构、语义及任务状态；首页与结构图例移除函数影响状态。 |
| F1 | 核对当前版本、范围、语言占比、去重邻居、类型边、代表环、自环、孤岛及枢纽排序。 |
| F2 | 按工件路径、出向邻居与反向影响核对推荐及参与文件；文件面板展开真实 via 路径。 |
| F3 | 在地图、演示与源码切换聚光灯，核对焦点恢复、Escape、窄屏与证据面板。 |
| F4 | 从无歧义的静态导入跳转，按文件及行号后退；切仓清空历史。 |
| F5 | 固定副栏后独立浏览主栏，切 Tab 保留，窄屏堆叠，关闭和切仓清理。 |
| F6 | 同栏选区显式发送，检查配置、取消、部分/空结果与迟到响应，主问答独立。 |
| F7 | 三步以上路径独立排序，检查固定乱序、按 ID 判分、筛选隐藏、证据与重置。 |

### J1 · 项目比较与运行指导（暂缓，不再属于 V0.5C）

- **范围**：仓库间架构/入口/运行方式比较，只基于真实 README、包配置与源码。
- **验收**：每个结论有文件引用；版本明确；无依据时显示未知。
- **明确不做**：不编造性能对比、安装成功率、star 数。

### J2 · 错误态、空态与首屏引导

- **验收**：无工件、工件损坏、无 Key、连接失败、限流、不支持工具、无学习记录均有可恢复状态；不白屏、不假成功。

### J3 · 性能与视觉预算

- **验收**：首屏与切仓库有性能记录；长源码、大图、低端移动端可降级；动效支持 reduced-motion；不以删证据换性能。

### J4 · V1.0 评委体验完成态

- **验收**：首页 → 示例/BYOK → 地图 → 演示 → 源码 → 挑战 → 本机档案闭环完整；所有能力标注真实/示例/降级；用户签字后才标记 V1.0。

### V1.0-R1 · 根目录 README 与提交材料（2026-11-29 CN 直接实现，验收待用户）

- **范围**：补齐根目录 `README.md`，只描述当前真实完成能力、启动方式、安全边界与未完成项；不新增产品功能。
- **验收**：包含项目定位、已实现能力、Node ≥22 / `prepare:wasm` / dev 启动步骤、免费与 BYOK 模式差异、Key 仅内存边界、仓库结构、当前未完成项和权威文档链接；不宣称未执行的测试通过，不宣称函数级调用图、G2/M1、公开部署或 QCA 已完成。执行方与 CN 未运行编译/测试/浏览器/真实 provider/QCA。

## V1.0-UI · 全站视觉与推荐提问扩充（2026-11-29 用户批准，CN 直接实现，验收待用户）

### V1.0 UI-4-ask · 问答页与证据溯源

- 交付问答页公共引导区、响应式三栏、完成回答后的探索入口、真实证据卡片与右栏 BYOK 设置，以及 HANDOFF 和 PROGRESS 台账。
- 验收口径为问答代码与文档产出，以及用户浏览器检查，重点覆盖 1440px 三栏、390px 单栏、推荐提问、引用跳转与模型设置。
- 本轮用户临时授权改前、改后各一次 web typecheck 及改后一次 web build。全局零编译纪律继续适用。构建成功且错误签名无新增或次数增加后提交，视觉验收由用户执行。

### V1.0 UI-4aR1 · 首页与顶栏视觉对齐

- 产出包括顶栏布局、Hero 搜索与链接分流、弹窗挂载初值、预置仓库响应式卡片、本机仓库行、学习档案与右栏步骤入口，以及交接台账。
- 本轮用户临时授权仅限 web build 与改前、改后各一次 web typecheck。全局零编译纪律维持原口径。提交要求 build 通过且按文件、TS 错误码与完整错误消息统计无新增或增多的签名。
- 用户负责浏览器视觉与交互验收，包括 1440px 顶栏、1360/1359/1100px 卡片断点、390px 首页、导入路由、仓库操作与右栏滚动。构建与类型诊断只记实际结果。

### UI-1 · 视觉 Token + 顶栏 + 首页 + 学习地图 + 动态演示

- **范围**：`web/src/styles.css` 追加 V1.0 UI-1 段（橙紫渐变 Hero、橙色激活胶囊、SVG 渐变掌握度环、统一卡片/徽章阴影）；`TopBar.tsx` 单行紧凑化（**6 个 tab 文案与顺序不变**）；`HomeView.tsx` 删除全部「评委」文案、改「推荐学习路径」，桌面 ≥1100px 左主栏 + 右侧栏工作台（右栏含掌握度环、真实阶段状态、结构体检摘要、核心能力亮点）；`MapView.tsx` 速读工具条独立成 `.map-toolbar` + 左栏掌握度环 + 代表环定位；`ModulePanel.tsx` 建议学习顺序与「问 AI」按钮；`DemoView.css` 收紧右侧指标条。
- **硬约束**：`.tab` 文案与数量、`.mode-btn`「学习路径/自由探索」、`.react-flow__node-module` 数量、`.module-panel:not(.tour-panel)`、`.panel-foot .btn-primary`、`.step-item`、`.demo-step` 数量、`.step-timeline`、`.tour-panel` 全部保持；`.map-actions` 按钮顺序不变；不新增依赖、不改冻结 schema；桌面多栏只写在 `@media (min-width:1100px)` 内，390×844 沿用既有单栏与 `overflow-x: clip`。
- **验收（代码与文档产出）**：首页无「评委」字样；右栏数字全部来自 `repository`/`pack`/`learningProfile`，无写死营销数字、无学习时长与「N/M 个阶段」伪字段；能力亮点按 `capabilityStatus` 真实分档；HANDOFF/PROGRESS 已更新并独立 commit。

### UI-2 · 学习挑战 + 问答三栏与推荐提问 + 源码页对齐

- **范围**：`ChallengesView.tsx` 桌面三栏（左掌握度、中题目、右本机档案）；`AskView.tsx`/`ask/ExampleMode.tsx`/`ask/ByokMode.tsx` 三栏（左会话与推荐提问、中回答、右证据溯源 + 可折叠模型接入设置）；`web/src/data/exampleConversations.ts` 每仓 +1~2 条推荐提问；导入仓库 BYOK 动态推荐提问。
- **硬约束**：`.ask-view`/`.ask-msg`/`.ask-msg-text`/`.ask-input-field`/`.ask-send-btn`/`.ask-retry-btn`/`.ask-mode-btn[data-mode]`+`.active`/`.ask-error`/`.ask-session-item`/`.ask-new-btn`/`.ask-empty`/`.ask-cite-degraded`/`.ask-mock-badge`/`.ask-tools`/`.cite-chip`（mock 末条恰 2 个且在 `.ask-msg-text` 之后同级）保持；`.challenges-inner`/`.challenge-card`/`.open-challenge-card`/`.verdict`/`.path-order-challenge` 保持；示例回答引用必须能在对应 `artifacts/<repo>/<commit>/pack.json` 的 `source` 中逐字对上，`anchor` 落在区间内；导入仓未配置 Key 时只展开设置，不生成假回答。
- **验收（代码与文档产出）**：陌生导入仓推荐提问只取真实 hub 文件或真实模块名；右栏证据列表与消息引用同源；HANDOFF/PROGRESS 已更新并独立 commit。

## V1.0-REPO · 新增 axios 与 Flask 预置仓库（2026-11-30 用户批准，先报价后生成）

### V1.0-REPO-1 · 接入配置与 dry-run 报价

- 用户已选定 axios + Flask，并要求完整语义生成、先报价。接入基线为 `axios/axios@v1.21.1`（JavaScript，`lib`，MIT）与 `pallets/flask@3.1.3`（Python，`src/flask`，BSD-3-Clause）。
- 仅允许登记预置配置、执行 `--dry-run` 与读取既有 generation report 来估算；不得读取 `.env`，不得运行任何非 dry-run 生成，不得消耗 credits。
- 报价须给出实际解析文件数、源码行数、上下文 token、跳过文件、参考历史 credits 的估算区间，并等待用户对真实 QCA 生成逐项明确同意。

### V1.0-REPO-2 · 完整语义工件与前端接入（QCA 路线暂停）

- QCA dry-run 报价已交付，但用户已选择先实现 BYOK 管线适配；本项不再作为 axios/Flask 当前生成的必经步骤。重新启用仍需用户明确批准真实 QCA 费用。
- 若未来恢复 QCA：为 axios 与 Flask 生成完整模块卡、架构图、学习路径和挑战题，并沿用现有证据校验与真实来源标注；同步版本化工件、`web/public/data/` 与 manifest。

### V1.0-REPO-3 · BYOK 语义工件适配为预置仓库（2026-11-30 用户批准）

- **目标**：新增无凭证转换与发布管线。用户在浏览器用 BYOK 生成并导出既有工件包，本地管线读取源码快照、结构分析与语义层，校验后转换为独立 BYOK 预置契约、公开 pack、答案键和 manifest 条目。
- **来源边界**：保留 BYOK provenance，使用 `generator.semantic: 'byok'` 与独立 `byok-pack.json` 表达，不把 BYOK 写成 QCA 或 fixture，不修改冻结 `packages/schema`/`SCHEMA_VERSION`。API Key 不进入导出包、转换命令、日志、缓存或工件。
- **功能边界**：复用现有文件级依赖、引用/结构/挑战/演示门禁与前端组件。适配只解决格式和发布，不承诺模型输出自动更精致，不把静态演示写成真实运行结果，不扩大函数级调用图范围。
- **使用流程**：在浏览器导入目标 GitHub 仓库，使用 BYOK 生成并导出 `repopilot-repository-package`；在仓库根运行以下命令。默认只写 `.cache/byok-presets/<repo-id>-<short>/`，不修改前端；核对转换报告后再运行同一命令并加 `--publish`。`--repo-id` 必须使用尚未登记的小写短 ID。

  ```bash
  npm run import-semantic --workspace=@repopilot/pipeline -- --input <浏览器导出包.json> --repo-id axios --tag v1.21.1
  ```

  `--publish` 写入 `artifacts/<repo-id>/<short>/`（完整 pack、公开 pack、答案键、转换报告）、`web/public/data/<repo-id>/byok-pack.json`、`answer-key.json`，并追加 `web/public/data/index.json`。输出目录、前端数据目录或 manifest ID 已存在时拒绝覆盖。
- **拒绝条件**：导出包身份、源码哈希、scope/reuseKey/analysisHash、语义引用、知识卡、学习路径、挑战答案键或演示门禁任一失败即停止；本地文件夹导入无真实 commit、缺语义层、功能未 ready、演示状态与场景不一致也不得发布。
- **验收（代码与文档产出）**：独立 BYOK 契约、共享校验、转换入口、前端 manifest 加载、公开答案分离、工具与 2.5D 演示消费、输入输出契约和失败拒绝路径已实现；HANDOFF/PROGRESS 已更新并独立 commit。真实 BYOK 生成、转换运行、编译/测试/浏览器与两仓发布由用户执行或明确授权。

### V1.0-REPO-4 · 取消导入硬上限并增加导入前规模提醒（2026-11-30 用户批准）

- **目标**：取消文件数、单文件/总体积、仓库体积、源码行数和解析器默认墙钟/内存的导入硬阻断。GitHub 在正式导入前获取并检查源码规模，本地文件夹按已读内容与选定 scope 统计；大型仓库显示实际文件数、字节、行数、粗略 BYOK token、批次和耗时估算，由用户确认后继续。
- **提醒阈值（仅提醒，不阻断）**：满足任一条件即为 `large`：>500 文件、>8 MiB、>50,000 行或 >500,000 粗略生成输入 tokens；满足任一条件即为 `very-large`：>2,000 文件、>32 MiB、>200,000 行或 >2,000,000 tokens。实际导入不因这些阈值失败，也不静默截断。
- **估算口径**：源码按每 4 个字符约 1 token 粗估；每个父目录模块四类语义生成会重复使用源码，因此生成输入粗估为源码 tokens × 4；批次按 1 次发现批次 + 每模块 4 批估算，耗时按每请求约 8 秒、3 路并发粗估。界面必须标注“估算/不是报价”，实际费用与耗时取决于服务商、模型、重试和模块跳过情况。
- **复用与边界**：GitHub 检查阶段的已验证源码直接传给导入任务，不重复下载；检查阶段不创建最终导入记录、不启动解析、不调用模型。保留 `ImportFilters` 旧值用于缓存/导出哈希兼容，但不再作为纳入或阻断条件；保留主动取消、逐文件获取重试、哈希/字节校验、路径与 scope 校验、Worker 取消和 IndexedDB 持久化。
- **验收（代码与文档产出）**：预检、本地读取、导入任务、解析器与界面均移除旧硬上限；GitHub 检查进度、实际规模、large/very-large 提醒与确认控件已接线；scope 切换会重置检查与确认；README/ARCHITECTURE/HANDOFF/PROGRESS 已同步。执行方不运行编译、测试或浏览器，真实导入与回归由用户验收；`scripts/verify/` 旧硬上限断言不在本轮修改范围，须由用户后续更新。

### V1.0-REPO-6 · 修复 TypeScript NodeNext 依赖解析（2026-11-30 用户反馈）

- **目标**：修复 tinycode 等 TypeScript NodeNext 仓库使用 `.js`/`.jsx`/`.mjs`/`.cjs` 导入说明符、实际源码却为 `.ts`/`.tsx`/`.mts`/`.cts` 时被解析为范围外依赖，导致语义地图没有模块关系边的问题。
- **实现口径**：浏览器结构层在 TypeScript 候选路径中优先将编译产物扩展名映射回对应源码与声明文件；只复用真实存在且已在 scope 内的文件，不猜测跨范围目标。升级 `PARSER_CONFIG` 使旧结构缓存重新分析。
- **验收（代码与文档产出）**：`packages/repository/src/browser.ts` 与 `web/src/lib/import/preflight.ts` 已完成映射和缓存版本升级；HANDOFF/PROGRESS 已同步并独立 commit。执行方不运行编译、测试或浏览器；用户重新导入 tinycode 后核对模块间真实依赖边、文件级影响与预置仓库无回归。

### V1.0-REPO-7 · 优化 BYOK 生成调度与停止反馈（2026-11-30 用户反馈）

- **目标**：减少陌生仓库动态演示生成长时间排在末尾的问题，并让用户区分计划待请求、缓存存在、真实剩余与在途批次；明确停止和切换页面的后果。
- **实现口径**：每模块保持 cards 先执行，其后按 demo → path → challenges 串行，最多三模块并发；path 仍等同模块 cards 成功。可恢复错误采用递增退避，CORS 与普通永久 bad_request 不再自动重试，JSON/候选解析错误仍可重试；不新增应用层超时或预算。
- **进度与停止**：`GenerationProgress` 增加 `remainingBatches` 与 `inFlightBatches`；停止按钮显示停止中并禁用重复点击；切换页面会停止后续请求的提示常驻运行区。缓存命中仍须通过门禁回放，不把“缓存存在”写成已完成。
- **验收（代码与文档产出）**：planner、orchestrator、进度类型与生成页已同步；HANDOFF/PROGRESS 已更新并独立 commit。执行方不运行编译、测试或浏览器；用户验证 tinycode 演示批次提前、真实剩余/在途计数、停止后不派发新批次、已通过批次保留，以及限流/网络错误退避和永久错误不空转。

### V1.0-REPO-5 · 修复大型 GitHub 仓库预检超时（2026-11-30 用户批准）

- **目标**：避免 OpenViking 等大型仓库在递归文件树响应较大或网络波动时，被固定 15 秒客户端超时立即中断。
- **实现口径**：GitHub API 默认请求超时调整为 30 秒，递归文件树请求单独放宽到 120 秒；超时、网络中断、GitHub 5xx 与限流响应最多自动重试 3 次，重试间隔递增。主动取消、404、树截断和响应结构校验行为保持不变。
- **验收（代码与文档产出）**：`web/src/lib/import/github.ts` 已实现分请求超时、自动重试和文件树独立超时；HANDOFF/PROGRESS 已同步并独立 commit。执行方不运行编译、测试或浏览器；线上 OpenViking 预检、重复导入缓存命中、取消和限流表现由用户验收。

---

## V1.0-DEMO-1 · BYOK 机制演示门禁与恢复卡（2026-12-01）

- **交付范围**　按模块生成演示提示词，逐步校验并保留可溯源步骤，本地计算指标与展示标签。批次日志区分门禁失败、供应商失败和未发请求的 AST 边界跳过。
- **用户验收**　用 tinycode 检查省略或错填 metrics、锚点空白差异、混入非法关系边及好坏步骤共存的场景。核对正常跑完的部分成果显示 partial，预算边界保留文件结构，停止与刷新恢复后已应用批次的请求数不增加。

## V1.0-DEMO-1R · 恢复卡批次核数与机制演示部分完成（2026-12-01）

- 用户核对恢复卡七类批数合计等于计划数，缓存复用单列，历史「用户已停止」归入取消。
- 用户核对机制演示部分覆盖显示「部分完成」，可打开已通过的步骤。取消任务保留已停止状态。
- shadow 演示 resolver 仅透传 `relation_edge_filtered`、`step_rejected`。混入其他诊断时当批拒绝，strict 沿用原规则。

## 归档说明与禁止事项（2026-11-27 修订）

- F1–F4 是已完成交付的 Function/QCA 草稿，不再作为 BYOK 的前置；QCA 只有用户显式选择时才启用。
- 旧 L15–L32 储备由 M/C/I/J 系列取代；已完成 L1–L14 仍以 PROGRESS 签字台账为准。
- 执行方不得自行发起平台写操作；发布、后端、数据库、真实 QCA 均须 CN 账户会话与用户逐步同意。
- 不得自行设计/新增/删改数据库表结构；只能逐字转写 `docs/DB-CONTRACT-*.md` 已审阅 DDL。
- 不得改 `packages/schema`/`SCHEMA_VERSION`；不得读 `pipeline/.env`；不得手写语义层冒充 QCA；不得扩大任务范围。
- 测试全部由用户执行。执行方不跑 typecheck/build/deno check/verify/check/防线/数据自检/bundle grep，不启动 dev/preview/mock/浏览器，不调用真实 provider/QCA；只按清单实现、更新 HANDOFF/PROGRESS 并独立 commit。
- QCA 真实生成仍需单独授权；`--dry-run`/`--augment` 除外。当前 V0.3A 零 QCA、零平台写。
