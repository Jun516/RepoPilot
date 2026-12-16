# RepoPilot 技术架构设计（BYOK Agent + 自定义仓库导入）

- 更新：2026-11-29
- 前置文档：[ROADMAP.md](./ROADMAP.md)、[TASKS.md](../TASKS.md)、[HANDOFF.md](./HANDOFF.md)
- 产品定位：开源项目**学习教练**，核心闭环「理解 → 验证 → 动手」，以真实源码证据和可操作的影响分析建立可信度。
- 当前形态：面向比赛评委的专业级 Agent PoC；默认示例问答 + BYOK Agent，QCA 作为保留但默认关闭的可选路径。
- **当前范围（2026-11-29 用户确认）**：只交付文件级静态依赖与文件级影响。V0.5A/V0.5B 已取消，不再是 V1.0 或公开发布前置；本文 §3.3、§4、§6A.4A 及 CallGraphArtifact 相关内容仅保留为历史技术设计，不构成当前产品承诺。既有 2.5D 机制演示与动态信息面板继续保留。
- 赛事合规已由用户确认，本文件不再把「是否允许 BYOK / 是否必须 QCA」列为待调查事项。

---

## 0. 已确认决策

| 决策 | 结论 | 原因 |
|---|---|---|
| 产品问答形态 | **默认示例问答 + 用户自带 OpenAI 兼容 API + Agent 自主工具调用** | 无 Key 也能体验；有 Key 的用户可使用真实多轮工具循环 |
| Agent 框架 | **Vercel AI SDK 7 + `@ai-sdk/openai-compatible` 首选；Pi Agent Core + Pi AI 备选** | AI SDK 有明确浏览器支持、内建轮数/停止/流式工具事件与更完整的安全控制 |
| QCA | **保留 F1–F4 既有实现，默认关闭；不作为 BYOK 演示前置，不自动回退** | 保留平台能力与未来空间，同时避免 Key 失败时偷偷消耗 QCA credits |
| 浏览器工具 | **本地只读工具**，只访问当前仓库、当前版本的预索引工件 | 浏览器不能安全地读任意本地文件或执行 shell；工具必须白名单化 |
| 当前依赖与影响 | **文件级 import/reexport 静态依赖与文件级反向依赖影响** | 真实、可溯源；不冒充函数调用或运行时影响 |
| 函数级调用图（历史） | **V0.5A 已取消**；独立 `call-graph.json` 与候选分析器保留 | 不改冻结 pack schema；历史技术资产不进入当前产品与发布前置 |
| TS/JS 调用图（历史） | ts-morph + Jelly 原方案保留，不再继续产品化 | 类型/符号准确性与跨文件动态覆盖互补 |
| Python 调用图（历史） | PyCG + 可选 Pyright 原方案保留，不再继续产品化 | PyCG 可产出调用位置、候选 callee 与 unresolved 原因 |
| 调用图门禁（历史） | 原目标准确率 ≥95%、召回率 ≥85%、位置可定位率 100% | V0.5A/B 已取消；历史门禁验证不恢复函数级产品范围 |
| 学习进度 | **仅本机 localStorage，按 `repoId + repoVersion` 隔离** | 当前六张 DB 表不含学习者档案；不做跨账号云同步 |
| 自定义仓库 | **V0.5C 正式功能：GitHub 搜索/链接/本地文件夹 + 免费结构模式 + 可选 BYOK 完整模式** | 四个预置仓库保留；导入不消耗 QCA，功能覆盖与内容质量分开验收 |
| 导入运行时 | **浏览器优先，Web Worker + WebAssembly 静态解析** | GitHub 逐文件路线已实测直连；若将来出现无法直连的语言/仓库形态，停下报备，不静默增加服务端代理 |
| 统一数据层 | **预置 pack 与导入结构工件经同一适配层进入现有视图** | 不为免费/完整模式开发两套前端；能力按工件真实状态暴露 |
| 导入持久化 | **源码与静态工件进 IndexedDB，学习档案仍留 localStorage** | 大工件不适合 localStorage；Key 永不持久化 |
| 语义来源 | **独立 provenance，QCA / BYOK / static-analysis 不混用** | 冻结 pack schema 不能表达 static-analysis/BYOK；需独立契约或用户批准最小扩展 |
| 开放题 | **保留自评/参考答案对照，不做复杂 AI 判分** | 控制范围与成本，避免不可验证的评分 |
| 视觉 | **保留六张参考图的核心层级、信息密度、导航和交互标准，不复制虚构数据** | 参考图是设计语言，不是事实来源 |

---

## 1. 总体架构

```mermaid
flowchart TB
    subgraph Offline["离线分析（本地，零 QCA）"]
        FETCH[仓库快照] --> PARSE[tree-sitter 符号/文件依赖]
        PARSE --> PACK[Knowledge Pack / Public Pack / Answer Key]
    end

    subgraph Site["Qoder Sites"]
        subgraph FE["浏览器前端"]
            EX[默认示例问答]
            BYOK[BYOK Agent<br/>AI SDK 7]
            IMPORT[GitHub 搜索 / 链接 / 本地文件夹]
            WORKER[Web Worker + WASM 解析]
            IDB[(IndexedDB 我的仓库)]
            ADAPTER[统一仓库适配层]
            TOOLS[本地只读工具注册表]
            UI[地图 / 源码 / 挑战 / 2.5D / 文件级影响]
            LOCAL[localStorage 学习进度]
            QCAUI[可选 QCA 模式]
        end
        subgraph FN["可选 Function（F1–F4 保留）"]
            QCA[QCA transport / SSE / dispatch]
            AUTH[Qoder 身份与六表会话]
        end
        DB[(六表会话与协调数据)]
    end

    PROVIDER[用户指定的 OpenAI 兼容服务]

    PACK -->|静态 JSON| ADAPTER
    IMPORT --> WORKER --> IDB --> ADAPTER
    ADAPTER --> TOOLS
    ADAPTER --> UI
    BYOK --> TOOLS
    BYOK -->|浏览器直连，Key 仅内存| PROVIDER
    TOOLS -->|file:line 证据| BYOK
    QCAUI -->|默认关闭| FN
    FN --> DB
    FN -->|平台 QODER_PAT| QCA
```

> 上图只画当前产品链路。V0.5A/B 的函数级调用图、caller/callee 与函数级影响已于 2026-11-29 取消；相关历史设计保留在 §3.3、§4 与 §6A.4A，不再挂载到当前适配层。

### 1.1 三条运行路径

1. **示例模式（默认）**
   -  curated Q&A，内容来自现有工件与真实源码。
   - 明确标注「示例对话」，不伪装工具调用或模型推理。
   - 不调用 QCA，不需要 Key，适合评委首次体验。

2. **BYOK Agent 模式（主真实路径）**
   - 用户填写 Base URL、API Key、模型名。
   - Key 只存页面内存，刷新清除；只发往用户填写的地址。
   - Agent 自主决定调用哪些本地工具、调用几轮、是否需要补充证据。
   - 展示真实工具调用记录、流式文本、停止、超时、错误与恢复。

3. **QCA 模式（可选）**
   - 复用已完成的 F1–F4 Function、六表、SSE、dispatch 与证据校验。
   - 默认关闭；只有用户显式选择且平台配置完成后才可用。
   - BYOK 失败不自动切到 QCA。

### 1.2 模块职责

**前端 `web/`**
- 学习地图、源码查看、挑战、2.5D 机制演示、文件级依赖与影响。
- Agent 配置与运行态、真实工具记录、引用 chip、安全提示。
- 本机学习档案与掌握度状态。
- 不持久化 API Key，不执行 shell，不读取任意本地文件。

**共享工具 `packages/tools/`**
- 保留服务端 `createTools(fullPack)` 的完整校验。
- 抽取共享只读工具核心，新增浏览器安全入口（建议 `createPublicTools(publicPack)`）。
- 六个既有工具保持同一契约与证据语义；不得把答案/解析带入浏览器。

**共享仓库适配 `packages/repository/`（V0.5C）**
- 定义独立结构工件、语义层工件、导入任务与统一仓库视图。
- 将预置 pack、导入分析工件与 SemanticLayerArtifact 适配为同一 UI 契约；CallGraphArtifact 仅作为历史独立资产保留，不进入当前产品视图。
- 按真实能力暴露工具、挑战、演示和影响分析，不把缺失语义层包装成完整模块卡。

**证据 `packages/evidence/`**
- 继续使用 `checkCitation` 校验路径、版本、行界和锚点。
- 该校验只证明引用位置有效，不证明引用语义支持模型结论。
- 前端显示 ID（如 E01）在 UI/工具层生成，不修改冻结 `CitationSchema`。

**离线管线 `pipeline/`**
- 继续产出 pack、public pack、answer key、generation report。
- 历史 `callgraph` 独立命令与 not-run 骨架保留；V0.5A/B 已取消，不再继续真实分析器或把调用图同步到当前产品数据链。该命令不调用 `npm run index` 的非 dry-run 形态，不触发 QCA。

**Function `functions/`**
- 仅服务于可选 QCA 路径与既有会话/协调器。
- 不是 BYOK Agent 的必要条件。
- 不承担本机学习档案，不新增 DB 表。

---

## 2. BYOK Agent 运行时

### 2.1 框架与依赖

- 首选：`ai@^7` + `@ai-sdk/openai-compatible`。
- 使用 v7 的 `ToolLoopAgent` 管理模型与工具循环，`stopWhen: stepCountIs(64)` 仅作为防死循环硬上限；不设置应用层请求超时、总运行超时或上下文裁剪，用户仍可通过 AbortSignal 主动停止。以实际安装版本的官方类型为准，不新增 `@ai-sdk/react` 或其他 UI 依赖。
- 若锁定的 v7 包不存在 `ToolLoopAgent` 或其浏览器 API 与任务假设冲突，停下报备，不静默退回固定 RAG、旧 API 或 Pi。
- 框架代码按需懒加载，只有进入 BYOK 模式才下载。
- 关闭不需要的 telemetry。
- Pi 仅在 AI SDK 出现不可解决的浏览器兼容或包体问题时启用；切换框架属于架构变更，须重新确认。

### 2.2 会话状态

建议最小接口：

```ts
AgentConfig {
  baseUrl: string
  apiKey: string
  model: string
}

AgentStatus = 'idle' | 'testing' | 'streaming' | 'tool-running' |
              'stopping' | 'done' | 'error'

ToolCallRecord {
  id: string
  toolName: string
  inputSummary: string
  status: 'running' | 'done' | 'error'
  evidenceIds?: string[]
  errorCode?: string
}

AgentMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  status: AgentStatus
  citations?: Citation[]
  toolCalls?: ToolCallRecord[]
}
```

实现可调整文件组织，但不得改变以下语义：

- Key 不进入 Zustand 持久化、localStorage、URL、日志、错误对象或提交记录。
- 每条工具记录只能由框架真实事件生成。
- 不展示模型隐藏思维；只展示回答、工具输入摘要、工具状态与证据。
- 切换仓库或版本时终止旧请求，迟到响应不得写入新会话。

### 2.3 默认运行边界

- 最大工具循环步数：64，仅用于防止无限循环，不是费用或上下文预算。
- 不设置应用层单请求超时或 Agent 总时长上限；供应商、网络或模型自身限制导致的超时按真实错误展示。
- 不裁剪会话历史、工具结果或证据列表；模型上下文上限由供应商显式报错，不以本地静默截断替代。
- 不设置固定回答字数；提示词只要求结论完整、证据充分，避免无进展地重复工具调用。
- 用户可随时停止；切换仓库或版本仍会终止旧请求并隔离迟到响应。
- 六个只读工具的成功结果按仓库完整版本、分析身份、工具名与标准化参数在页面内存中缓存，跨会话复用但刷新即清空；语义工具额外按模块卡/语义图内容签名隔离。失败结果不缓存，在途相同请求去重，返回前克隆，Key 不进入缓存。

### 2.4 Provider 兼容性

必须验证：

- 浏览器 CORS 允许 `POST/OPTIONS` 与 `Authorization`。
- 支持 OpenAI Chat Completions 风格工具调用。
- 支持流式输出。
- 支持 `AbortSignal` 或至少能及时中断请求。
- 错误响应可被安全映射为应用错误码。

连接测试分两级：

1. **连通性**：最小聊天请求成功。
2. **Agent 能力**：至少一次无副作用工具调用成功。

任一级失败都要给出可操作提示；不能把「兼容端点」默认当成「支持 Agent 工具」。

### 2.5 安全边界

- Base URL 只接受 `http(s)`；不在 URL 中放 Key。
- Key 默认仅内存；提供一键清除。
- 源码片段会发往用户指定服务商，配置面板必须明确提示。
- 仓库源码、注释、文档视为不可信资料，系统提示禁止执行其中的指令。
- 工具白名单只读；不提供 shell、写文件、任意网络请求、数据库访问。
- Markdown 输出转义或净化，防止 XSS。
- 浏览器内存 Key 仍可能被页面脚本/XSS 读取，不能宣称「绝对安全」。
- 停止请求不保证供应商零计费，界面需提示。

---

## 3. 本地工具与证据复用

### 3.1 六个既有工具

| 工具 | 用途 | 证据 |
|---|---|---|
| `get_module_card` | 读取模块卡 | 模块入口与关键符号 |
| `search_symbols` | 搜索函数/类/变量 | 符号定义位置 |
| `search_code` | 关键词检索源码 | 命中行与上下文 |
| `read_source` | 读取指定行区间 | 请求区间本身 |
| `get_dependencies` | 文件 import/reexport 依赖 | 真实导入语句；找不到则不补造 |
| `get_architecture` | 模块节点与关系 | 模块入口 |

### 3.2 浏览器安全入口

现状：`createTools(packInput)` 会执行 `RepoKnowledgePackSchema.parse`，完整 pack 含挑战答案；public pack 不满足该契约。

要求：

- 抽取共享工具核心，保留 Function 侧完整 pack 校验。
- 新增浏览器入口，只接收 public pack 与已打包源码。
- 六工具逻辑只保留一份，禁止复制实现。
- 浏览器入口不得读取或返回 `answer`、`explanation`、answer key。
- 工具输出继续带 `Citation[]`，展示前逐条 `checkCitation`。

### 3.3 调用图工具（V0.5A 原方案，2026-11-29 已取消）

> 以下工具与返回形状仅保留历史设计，不再派发、验收或宣传。当前六工具继续按文件级结构与 BYOK 语义能力交付。

原计划在独立调用图门禁通过后新增：

- `get_callers(functionId, options)`
- `get_callees(functionId, options)`
- `get_call_path(fromId, toId, options)`
- `predict_impact(functionId, changeSummary)`

返回必须区分 `resolved` / `possible` / `unresolved`，并带调用点、分析依据、工具版本和 unresolved 原因。

---

## 4. 函数级调用图（历史技术设计，V0.5A 已取消）

> 本节保留原契约、分析器与门禁方案供审计。2026-11-29 用户取消 V0.5A/B 后，不再实施或验收本节目标，也不将其作为 V1.0/公开发布前置；重新启动须用户另行明确批准。

### 4.1 独立工件

新增 `packages/callgraph` 作为独立契约，不修改 `packages/schema` 或 `SCHEMA_VERSION`。

建议结构：

```text
CallGraphArtifact {
  schemaVersion: 1
  repo: { id, commit }
  generator: { analyzers[], configHash, generatedAt }
  nodes: CallGraphNode[]
  edges: CallGraphEdge[]
  unresolved: UnresolvedCall[]
  stats: { resolved, possible, unresolved, durationMs }
}

CallGraphNode {
  id, name, kind, path, startLine, endLine
}

CallGraphEdge {
  callerId, calleeId?, calleeCandidates[],
  callSite: { path, startLine, endLine, anchor? },
  resolution: 'resolved' | 'possible' | 'unresolved',
  basis: 'ts-symbol' | 'jelly-flow' | 'pycg' | 'pyright',
  unresolvedReason?
}
```

函数 ID 必须稳定，可由 `path + symbol + kind + line` 生成。工件按 commit 隔离，不放进入冻结 pack。

### 4.2 分语言分析器

**TS/JS**
- ts-morph：符号、声明、调用表达式、类型与精确 range。
- Jelly：跨 import/require、高阶函数与部分动态分派，标为 possible。
- 两者结果按 caller/callee/callSite 去重；冲突时保留来源，不静默合并成确定事实。

**Python**
- PyCG：主调用图来源。
- Pyright：只在类型歧义需要补充符号/声明时启用。
- 记录 PyCG 版本与 Python 版本；当前重写版要求 Python 3.12+，实施前必须核实本机环境。

**SCIP / CodeQL**
- SCIP 仅在未来需要统一「定义/引用/调用」索引时考虑。
- CodeQL 只用于复杂案例验证，不进入默认管线。

### 4.3 质量门禁

建立人工标注集，至少覆盖四仓库中的：

- 直接调用、跨文件 import、别名/reexport。
- 回调、高阶函数、方法、继承、重载。
- 反射、eval、动态属性。
- Python 装饰器、property、descriptor、隐式调用。

门禁目标：

- 精确率 ≥95%。
- 召回率 ≥85%。
- 已输出边位置可定位率 100%。
- 单仓库在约定时间/内存内完成。
- 所有 unresolved 有原因。
- 同一输入与配置输出确定。

这些是验收目标，不是当前实测指标。未达门禁的仓库：

- 不发布函数级入口；
- 保留文件级依赖；
- 明确显示「函数级分析不可用」；
- 不把半份调用图标成完整结果。

### 4.4 复用场景

- 源码查看：caller/callee 列表与调用点跳转。
- 学习地图：模块下钻到函数。
- 2.5D 演示：用 resolved/possible/unresolved 分层展示调用流。
- Agent 工具：补充 caller/callee 证据。
- AI 修改意图分析：把用户改动描述映射到候选函数与调用链。
- 影响预测挑战：程序计算候选影响集，用户作答后确定性判分。
- 回归测试建议：从受影响函数与现有测试引用关系生成启发式建议，明确不是运行结果。

---

## 5. 学习进度与挑战

### 5.1 本机持久化

- 存储键必须包含 `repoId + repoVersion`。
- 建议结构：`profileVersion`、`repoId`、`repoVersion`、`modules`、`attempts`、`updatedAt`。
- 刷新后保留；换仓库或 commit 自动隔离。
- 提供导出/清空本机进度。
- 不上传服务器，不承诺跨账号同步。

### 5.2 掌握度规则

初版规则必须可解释：

- `unseen → learning`：打开模块卡或首次答题。
- `learning → mastered`：该模块答过的不同 challengeId 数 ≥ `min(2, 该模块客观题数)` 且正确率 ≥2/3（题量由调用方按当前 pack 传入；每模块只有 1 题时答对即掌握，有 ≥2 题时仍要求 2 题）。
- 答错不降级，但标记薄弱点并进入错题复习。
- 规则集中在纯函数包，不在组件里散落。
- 掌握度环分母统一为「当前工件的全部模块」：首页、学习地图、挑战页同口径，不用 `summarizeMastery().total`（档案里有答题记录的模块数）当分母，否则只答过部分模块时同仓库会出现两个百分比。
- 重置入口：首页「清空当前档案」与地图 HUD / 挑战页「重置进度」共用 `store.clearLearningProfile`，只作用于当前 `repoId@commit`，并一并清掉本次会话答题卡（`answers` / `openAnswers` / `reviewOnly`）；attempt 历史直接清除，不做软删除或归档。

### 5.3 挑战范围

- 现有 choice/judge：确定性判分。
- 开放题：只做文本作答、参考答案对照、自评；不做 AI 自动评分。
- 真实 open 题仍受冻结 schema 限制，不自行手写冒充 QCA 产物。
- 影响预测挑战属已取消的 V0.5B 历史范围，不在当前挑战集内。

---

## 6. Qoder Sites 与 Function 边界

- 站点已建、后端 ready、六表已 apply、F1–F4 已交付；当前未发布。
- Function 部署目录仍为 `functions/dist/`，入口 `index.ts` + `Deno.serve`，`_qoder/` 由平台注入。
- `CLOUD_AGENTS_ORIGIN` 仍为空；只有可选 QCA 模式准备启用时才由 CN 账户会话读取平台配置。
- BYOK 浏览器直连不需要 Function 路由，不需要平台 PAT。
- 本机学习进度不需要新表；未来云同步必须另立 DB 契约并单独批准。
- 平台写操作仍逐项确认；本地文档与代码开发不触发平台操作。

---

## 6A. V0.5C 自定义仓库导入与统一适配层

### 6A.1 当前源码事实与复用边界

| 能力 | 当前事实 | V0.5C 处理 |
|---|---|---|
| 浏览器仓库获取 | `web/` 无 GitHub 搜索/逐文件下载、本地文件夹导入、Worker 或 WASM 运行时；现有 fetch 只加载本地工件和模型服务 | 新增浏览器获取层；GitHub 直连与匿名速率已实测通过 |
| 静态解析 | `pipeline/src/parse.ts:235-299` 使用 Node `fs/path/module/Buffer` 和 `require.resolve(...wasm)` | AST 遍历逻辑可抽取；文件读取、WASM URL、Worker 消息和字节计数需浏览器实现 |
| 六工具 | `packages/tools/src/index.ts:17-20` 仍要求完整 `PublicKnowledgePack`；`contracts.ts:17` 只是去掉 challenges | 新增结构工件入口，复用 `buildToolRegistry`；免费模式只暴露能证明事实的工具 |
| 学习地图 | `mapLayout.ts` 以 modules+graph 为硬输入 | 免费模式由目录/依赖派生结构分组；语义模式继续使用模块卡 |
| 2.5D 演示 | `buildScene.ts:79-158` 只有 `learningPath.steps` 才生成步骤 | 复用引擎与视觉，新增确定性结构步骤；不生成无证据机制讲解 |
| 源码浏览 | `SourceView.tsx:13` 默认路径写死 `src/vanilla.ts` | 改为工件入口/首个文件；CodePane/CitationChip 直接复用 |
| Agent | provider/session/tool-loop 可复用；工具入口受完整 pack 限制 | 免费模式暴露结构工具，完整模式暴露六工具；同一 Agent 运行时 |
| 挑战 | challenges+modules+answerKey 为硬依赖 | 免费模式不伪造挑战；完整模式生成后复用现有判分与掌握度 |
| 影响预测 | 当前未实现；只有文件级依赖和受限源码线索 | 免费模式交付文件级反向依赖影响；函数级影响随 V0.5A/B 取消 |
| 函数调用图 | C1 只有契约和 not-run CLI，无 analyzer、真实边或产物 | 历史资产不得用于真实函数图；V0.5A/B 已取消，C2+ 不再是当前前置 |
| 持久化 | 只有 localStorage 学习档案和导出，无 IndexedDB/导入恢复 | 新增 IndexedDB 仓库库；学习档案继续 localStorage |
| 语义来源 | 冻结 schema 仅允许 `fixture-handwritten/qca/mock`，且 modules/challenges 至少 1 | 纯结构和 BYOK 工件使用独立契约，不冒充 QCA |

### 6A.2 推荐工件契约

为避免修改冻结 `packages/schema`，推荐三层独立工件，由统一适配层合并：

```text
RepoAnalysisArtifact              # 免费结构模式，必需
- schemaVersion: 1
- repo: { id, url, ref, commit?, contentHash, version }
- sourceProvenance: { provider: 'github' | 'local', license, language, scopeRoot }
- scope: { scopeRoot, includedPaths, excludedPaths, filterHash, scopeHash,
           candidateFiles, includedFiles, skippedFiles, skipReasons }
- files / symbols / depEdges / sourceText
- generator: { kind: 'static-analysis', parserVersion, configHash, generatedAt }
- stats: { files, symbols, depEdges, sourceLines, durationMs, coverage }

SemanticLayerArtifact             # BYOK 完整模式，可选
- schemaVersion: 1
- repoId / repoVersion / scopeHash / analysisHash
- provenance: { kind: 'byok', providerHost, model, generationConfigHash,
               promptVersion, artifactVersion, granularity, generatedAt }
- features: { knowledgeCard?, mechanismDemo?, challenges? }
- modules / graph / learningPath / challenges? / answerKey?
- demoScenes: DemoSceneContract[]  # 适配现有 web DemoScene，独立于冻结 pack
- generation: { status, featureStates, completedFeatures, failedFeatures, batches,
                budget, usage, stopReason }
- gate: { structure, citations, dependencies, challenges, demo }

CallGraphArtifact                 # 历史独立资产，V0.5A 已取消，不进入当前产品
- status / gate / nodes / edges / unresolved
```

- `RepoAnalysisArtifact` 只描述静态事实，不要求 modules/challenges；`scope` 是仓库身份的一部分，结构覆盖率以过滤后适用解析器的候选文件为分母，跳过/失败/不支持分别计数。2026-11-28 C-B1 实现将草案的 `source` 定名为 `sourceProvenance`（来源）/`sourceText`（源码）；`.d.ts` 纳入索引并标 `declarationFile`，TSX/JSX 仅扩浏览器，独立契约位于 `packages/repository/src/index.ts`，不改冻结 schema。
- C-B1 的 WASM 采用方案 A：`npm run prepare:wasm` 从根依赖复制到 `web/public/wasm/`（忽略、不入库），版本权威留在 `pipeline/package.json`。IndexedDB v2 的源码与静态分析缓存独立，先保存源码再解析；内存 API 不可用时显式标记，不冒充达标。C-B1 实现交付不等于用户验收通过，入口为 HANDOFF §8.63。
- `SemanticLayerArtifact` 与 QCA pack 分离，避免把 BYOK 写成 `qca`，也避免为了 provenance 改冻结 schema。`demoScenes` 在生成层校验为现有 `DemoScene` 结构，在视图层重新验证；不是冻结 pack 字段。
- 四个预置仓库通过 `pack → view` 适配器进入同一视图；导入仓库通过 `analysis + optional semantic → view`。历史 callgraph 不挂载当前适配层。
- 如果用户宁愿最小扩展 `GeneratorMetaSchema.semantic`，必须单独批准；当前计划不依赖该改动。

### 6A.2A 分析范围、版本与复用键

- GitHub 仓库身份使用规范化 `owner/repo`；移动分支/tag 在预检后解析为完整 commit，逐文件获取与 `RepoAnalysisArtifact.repo.commit` 一致。本地文件夹导入无 commit 时按确定性文件清单与内容计算 `contentHash`。
- 静态复用键为 `repoKey + repoVersion + scopeHash + parserConfigHash`。同仓库不同 commit、本地导入内容变化或不同子目录均不覆盖旧工件；相同键已有成功工件时提示打开/继续，不重复下载或解析。
- AI 工件复用键为 `analysisHash + model + generationConfigHash + promptVersion + artifactVersion + 功能粒度 + 批次身份`。`generationConfigHash` 只包含模型与 provider host，不包含预算、超时、请求数或重试次数；选择入口（整仓库/指定模块/当前模块）也不进入批次键。模型、服务商、提示词、工件版本或实际 prompt 变化只使对应 AI 缓存失效，不触发源码下载、Worker 解析或 analysisHash 重算。
- `scopeHash` 由 scopeRoot、纳入/排除规则和确定性文件过滤结果计算；`filterHash` 单独记录规则版本。目录选择、过滤规则或 parserConfig 变化都必须生成新结构工件并重新计算 analysisHash。
- scope 外 import/reexport 保留 `{ targetPath, outOfScope: true }` 标记，不补造 scope 外文件、符号或依赖节点。影响分析报告区分“已覆盖 scope 内影响”和“scope 外未知”。
- 子目录范围在所有相关界面显示“局部分析”；`ready` 只表示当前 scope 的适用能力完成，不表示全仓库完成。

### 6A.2B 结构化语义演示契约

BYOK 输出先落独立 JSON，再由生成层适配为 `web/src/lib/demo/scene.ts` 的现有类型，不能要求改冻结 `packages/schema`：

```text
DemoScene = { repoCommit, steps, capabilities: ('mechanism'|'structural'|'narration')[] }
DemoStep = { id, moduleId, title, tier, actions, panel, camera, durationMs }
DemoAction = focus | flow | invoke | stateDelta | branch | expand
PanelRow = metrics | stateDelta | ops | calls | events | structure | evidenceOnly
DemoEvidence = { cite, where }
```

- `focus` 的 moduleId/neighbors/relationEdgeIds、`flow` 的 fromModuleId/toModuleId、`invoke` 的 SymbolRef、`expand` 的 symbols 都必须存在于当前 `LearningRepositoryView`；本地文件夹导入无 commit 时，`repoCommit` 使用 repoVersion 标识，不伪造 commit。
- 生成中间结构中的 scenes/relationships/steps/actions/panel/evidence 由适配器处理：relationships 先校验为模块/文件关系，再映射到 view graph 与 focus/flow；steps/actions/panel 直接适配现有契约，不引入引擎无法消费的新动作。
- 每个动作和证据行必须能定位到真实 source/citation。`invoke` 仅表达源码调用线索，`stateDelta` 仅表达源码赋值，`branch` 不声明实际路径，`expand` 不声明运行时对象展开。
- `metrics.value` 只允许由结构数据现算，例如文件/符号/边计数；禁止请求耗时、调用次数、运行时状态等无来源指标。
- 演示门禁失败时移除无证据动作或把步骤降为 structural/narration；整体证据不足时 `semanticDemo=unsupported/not-generated`，不能生成伪机制场景。

### 6A.3 统一仓库视图模型

新增 `@repopilot/repository` 包，定义 `LearningRepositoryView` 与适配器：

```text
LearningRepositoryView
- repo / scope / files / symbols / depEdges / source
- groups: StructuralGroup[] | SemanticModule[]
- graph / learningPath? / challenges? / answerKey?
- demoScenes?
- callgraph?  # 历史字段，当前不填充、不展示
- capabilities: {
    source, symbolSearch, codeSearch, dependencies,
    structuralDemo, semanticDemo, agent, challenges,
    fileImpact, functionImpact  # functionImpact 历史能力，当前固定 unsupported
  }
- capabilityStatus: Record<Capability, CapabilityStatus>
- provenance: { analysis, semantic? }  # 历史 callgraph provenance 不进入当前产品

CapabilityStatus = ready | generating | partial | not-generated | unsupported | failed
FeatureKind = knowledge-card | mechanism-demo | challenges
FeatureGenerationState = pending | running | generated | gate-failed | ready | failed
FeatureGenerationKey = { repoId, repoVersion, scopeHash, moduleId?, feature, artifactVersion }
```

约束：

- 现有页面只消费 `LearningRepositoryView`，不直接判断数据来自预置 pack 还是导入工件。
- 免费模式的结构分组名来自真实目录/文件路径，`summary/details` 不存在时不编造。
- `get_module_card` 与 `get_architecture` 按对应语义工件是否 ready 独立返回结果或 `semantic_unavailable`，不把结构分组包装成语义模块卡。源码、索引、依赖和本地 Agent 工具不依赖语义生成；源码、索引、本地工具和用户 BYOK 模型齐备时即可开始真实问答，不等待知识卡、演示、挑战或全仓库完成。
- `search_symbols/search_code/read_source/get_dependencies` 复用现有核心；入口校验改为分析工件。
- 挑战页在无 challenges 时显示“该仓库尚未生成学习挑战”，不显示空题卡或假答案。
- 历史调用图能力曾要求 `status=complete` 且 `gate=passed`；V0.5A/B 已取消，当前不开放 caller/callee 或函数级视图，只展示文件级依赖与影响。
- `ready` 是能力事实，不是任务成功口号；`generated` 仅表示模型产物已写入，必须再通过门禁才变为 `ready`。`unsupported` 与 `failed` 有不同原因和恢复入口。

### 6A.3A 功能级解锁与完成度

- 结构 ready 后开放源码、结构地图、结构演示、文件级影响和可用的本地 Agent 工具；真实问答只额外要求用户提供可用 BYOK 模型。
- 发布单元是“模块 + 功能”：知识卡、机制演示、挑战题分别生成和过门禁。某功能失败只保持该功能 gate-failed/failed，不阻塞同模块其他 ready 功能，也不阻塞 Agent 或其他模块。
- 完成面板按 `repoId + repoVersion + scopeHash` 聚合功能状态：所有适用功能 ready 才显示 ready；存在 ready 与可继续生成项时显示 partial；仅结构可用且未启动生成时显示 not-generated；分析器/语言不适用显示 unsupported；生成失败显示 failed。
- 不支持能力不偷偷计入适用能力分母，但必须单独显示原因；面板不得把 unsupported/failed 折叠为“未生成”。

### 6A.4 免费结构模式

基础解析产物至少包括：

- 真实源码文本与文件行数。
- 函数/类/接口/类型/变量等符号索引。
- import/reexport 文件级依赖。
- 目录/文件派生的结构分组与基础依赖地图。
- 确定性结构学习顺序和 2.5D 结构演示步骤。
- 文件级静态影响分析：从目标文件出发遍历反向依赖，区分直接/传递影响和 type-only 边。

事实边界：

- 文件依赖不称“函数调用”。
- 结构演示只展示展开、聚焦、依赖流向和源码证据，不宣称运行顺序、耗时或状态变化。
- 静态影响只表示“依赖关系上可能受影响”，不表示运行时一定执行；局部分析只覆盖 scope 内依赖。
- 函数级影响分析不在当前范围；V0.5A/B 已于 2026-11-29 取消。

### 6A.4A 导入调用图与预置离线调用图（历史设计，V0.5A 已取消）

> 以下为取消前的技术方案，保留供审计，不再作为当前实施或验收步骤。当前导入仓库只交付文件级依赖与影响；既有 callgraph/not-run 与浏览器候选分析器不得冒充真实函数级能力。

- 四个预置仓库的 callgraph 是现有离线分析链路的独立产物；导入仓库必须在浏览器 Worker 内另行产出并过相同的 `status/gate/accuracy` 约束，不能因仓库使用同一语言就复用预置图。
- 先验证 ts-morph/Jelly 或 PyCG/Pyright 的可移植部分、WASM/JS 依赖与 Worker 资源成本；Node CLI、文件系统、子进程和原生二进制不得直接进入浏览器。
- 浏览器分析未实现或准确性未过门禁时，仅开放文件级依赖和 `callgraph=unsupported`；这是明确降级，不把 AI 推测、源码正则命中或模块关系图写成静态函数调用边。
- AI 的 invoke 动画和机制说明属于语义演示，只能引用源码线索或已通过门禁的 callgraph，且不得反向写入 `CallGraphArtifact`。

### 6A.5 BYOK 完整生成

生成流程：

1. 复用已有 `RepoAnalysisArtifact`，不重新下载/解析。
2. 由目录、符号和依赖生成候选模块清单。
3. 用户选择整仓库、选定模块或学习中的当前模块，并选择知识卡、机制演示、挑战题或其组合；单功能任务不重跑其他已 ready 功能。
4. 按所选功能分批生成候选模块卡/机制讲解、关键符号和结构化 `demoScenes`；语义学习路径只引用 ready 功能。
5. 挑战、答案、解析和证据按功能单独生成。
6. 每个功能先通过自身结构/引用/依赖/挑战或演示门禁，再原子发布并转 ready；引用校验只证明位置，不证明语义正确，内容质量另做抽检。
7. 基础结构 ready 后立即可学习；每个 ready 功能独立开放，失败功能可单独重试，不等待其他功能或全仓库。

重新生成采用候选版本，不覆盖当前版本：

```text
select module/feature → generate candidate → validate → atomic commit
                                  └→ fail: keep last valid artifact
```

- 候选和当前有效版本分别持有 artifactVersion；校验覆盖契约、引用、依赖/ID 和该功能门禁。
- 原子提交记录 oldArtifactVersion/newArtifactVersion、model、generationConfigHash、promptVersion；保留有限历史用于追溯和恢复，不无限堆积。
- 页面显示候选进度，只有提交成功后才替换正式视图；失败显示原因并保留旧工件。

### 6A.5A 生成运行边界与实际用量

```text
GenerationBudget
- maxInputTokens / maxOutputTokens / maxTotalTokens（0 = 不限制）
- maxRequests / requestTimeoutMs / totalTimeoutMs（0 = 不限制）
- maxRetries（默认 3，仅防止无限重试）
- state: active | paused-budget | stopped-limit | cancelled | completed

GenerationUsage
- requestsCompleted / elapsedMs
- tokens: { estimated?, providerReported?, unknown? }
- cost: { estimated?, providerReported?, unknown? }
- stopReason
```

- 当前默认关闭请求数、token 与时长上限（均设为 0）；内部预算字段与暂停状态仅为兼容未来显式配置保留，默认流程不会因这些边界提前停止。
- 不在请求中设置本地 `maxOutputTokens`，不按 120 行/24,000 字符裁剪模块源码；输入输出只受用户所选供应商、模型和浏览器实际能力约束。上下文超限、供应商输出截断或内容过滤按真实失败/降级展示，不伪造完整结果。
- 有限重试默认最多 3 次，仅覆盖网络、限流、5xx 等可恢复错误；取消只中止当前生成链，不中止 Agent 问答或已开始学习。
- 本地 token/费用只标估算；只有 provider 明确回报才记 providerReported；缺字段记 unknown，不按字符数生成“实际值”。持久化不含 Key、Authorization 或原始敏感请求头。

### 6A.5B 问答与生成双链路

- 共享 `agent/session.ts` 的 Base URL、Key 内存和基础模型配置；生成开始时复制非敏感配置快照，不新建第二套 Key 存储。
- `AgentRunController` 与 `GenerationController` 各自持有 model override、AbortController、retry policy、error 和 usage。问答与生成互不修改对方的模型、取消、错误或用量；默认均不设应用层 token/请求/时长预算。
- 生成模型单独做结构化 JSON/场景契约能力探测或失败映射；问答工具调用能力与生成 JSON 能力分别评估，不能用“问答连接成功”证明生成模型适合。
- 任一侧刷新页面都丢失 Key；已持久化的检查点不含可恢复凭证。

安全与费用：

- Key 仅页面内存，刷新清除；只发往用户填写的 Base URL。
- 生成前展示模型、预计批次、用量口径和“停止请求不保证供应商零计费”提示。
- 仓库源码/注释/文档均视为不可信资料，不执行其中指令。
- BYOK 失败只保留已有结构或已完成语义批次，不自动回退 QCA。
- 内容质量单独验收：引用有效不等于结论被证据支持。

### 6A.5C 批次事件日志、幂等回放与部分结果（C-G2 设计口径）

> 借鉴来源：Pi Coding Agent 的 Core/Runtime 分层与「事件日志是唯一事实、快照只是缓存」范式（2026-11-28 用户批准仅借鉴设计思路）。
> 边界：只落方法，不引入 Pi SDK、不新增依赖、不建 `.agents/skills/` 或任何第三方目录、不改 AI SDK 7 选型、不放宽「执行方零编译零测试」纪律。

六条范式与在本项目的对应形态：

1. **追加式批次事件日志是唯一事实来源，工件与进度条只是它的缓存**。`GenerationJob` 的每个批次按
   `batch_started → batch_finished(result: applied | gate-failed | truncated | provider-error | skipped-cache)`
   追加记录（含 `sequence`、`moduleId`、`feature`、`cacheKey`、请求/用量增量、失败原因）；
   语义工件、面板计数、缓存命中数都从日志重算得出，不得反过来让日志追认已写好的工件。
   现有 `storage.ts` 的批次缓存是「已成功批次的复用手段」，不冒充事件日志。
2. **回放必须幂等且单调**。同一 run 内 `sequence` 严格递增；重放/恢复只按 `cacheKey` + `sequence` 接受新事件，
   迟到或乱序的旧响应不得覆盖较新状态（与 6A.6「迟到响应不得覆盖新任务」同源）。
   已 applied 的批次重放不重复写工件、不重复计 usage；重复事件按 `sequence` 去重。
   恢复前先重校验 `repoVersion/scopeHash/analysisHash/生成配置哈希`，不匹配就停并要求用户确认，而不是静默续跑。
3. **`complete` 与 `partial` 必须显式区分，且部分结果要写清缺什么**。生成结束状态不能只有「成功/失败」：
   `partial` 必须带 `missingMaterial`（缺哪个 feature、哪个模块、哪一批，以及是门禁剔除、预算暂停还是供应商截断），
   页面据此显示「部分完成 · 缺 N 项」。预算护栏按设计暂停（`paused-budget` + `output-token-limit`）属于 `partial`，不是失败；
   一步都不合格才是硬失败。任何情况下不得把半份结果当完整语义层发布（红线 6 同源）。
   C-G1R8 的学习路径降级（`gate.structure = 'degraded'` + `features['knowledge-card'].reason`）是本条的第一个实例。
4. **取消、有限重试与错误分类归 Runtime，端口只接指令**。AbortSignal 必须一路传入 provider 端口，取消能中断在途请求；默认不设置 token、请求数或超时预算。provider 错误归一为「可重试 / 不可重试」两类：
   网络、限流与 5xx 可重试；认证、安全拦截、结构不合规不可重试且立即停止该批。重试次数最多 3 次，不无限循环。
   错误分类与 `finishReason === 'length'`（供应商截断）必须是不同 code，不能都并进「内容无效」。
5. **无进展守卫（no-progress guard）为强制项**。连续一轮既没有新增 applied 批次、也没有新的可诊断事件、也没到达终态，即判定为空转并停止，
   给出明确原因（如「同一批次反复被门禁剔除且原因未变」），不得无限重试消耗 credits。判定阈值与上限写进配置，不靠口头约定。
6. **可追溯回答三问，但不把原始供应商事件当产品契约**：页面/日志要能回答「调了哪几批、为什么停在这里、花了多少」，
   且三问的答案来自事件日志与真实 usage 记账（截断/空返回判定之前先记账，见 6A.5A）。
   原始 SSE/SDK 事件、请求头、Key 一律不作为对外契约持久化，也不进导出包。

**落地范围**：本节只描述 C-G2 的实现口径；具体检查点字段与存储形态在 `web/src/lib/generation/` 内部演进，
不改 `packages/schema` 与 `SCHEMA_VERSION`；`packages/repository` 只做向后兼容的加法扩展（如枚举增值），旧工件须仍能解析。

### 6A.6 导入任务状态机

```text
ImportJob
- id / repoKey / repoVersion / scopeHash / mode
- status: queued | running | paused | succeeded | failed | cancelled
- stages: preflight | fetch | filter | parse | structure | semantic | gate | persist
- progress: { stage, unit, completed, total?, indeterminate? }
- elapsedMs / timeoutMs / retryCount / maxRetries / error?
- checkpoint: { stage, completedFiles?, completedModules?, completedRequests?,
                completedBatches?, repoVersion, scopeHash, analysisHash?, parserConfigHash? }
```

- 下载有可靠总字节时显示真实百分比；否则显示不定进度。
- 解析按文件计数，AI 按模块/功能/请求/批次计数；不定阶段不伪造总百分比。已用时间与当前阶段持续更新，但不伪造 ETA。
- 取消同时中断 fetch、终止 Worker、AbortController 停止当前模型请求；问答运行与学习会话不受生成取消影响。
- 每阶段独立超时；自动重试只处理可恢复错误，次数/退避有上限，认证、预算和安全错误立即停止。重试计入请求与 usage 预算。
- 检查点只保存已完成且通过校验的单元；执行中结果未知不标成功。恢复时重验 repoVersion/scopeHash/analysisHash/parserConfigHash；继续未知请求前提示可能重复计费。
- 当前页面关闭/刷新后不保留运行中的线程，不承诺后台续跑；IndexedDB 仅保存可恢复检查点，用户重开页面后确认继续。
- 同一仓库同一版本/scope 只能有一个活动导入任务；迟到响应不得覆盖新任务。

### 6A.7 我的仓库与版本管理

- IndexedDB 保存仓库元数据、源码快照、结构工件、AI 功能工件和导入检查点；历史 CallGraphArtifact 不进入当前产品持久化链路。学习档案仍按 `repoId + repoVersion` 存 localStorage。
- 导入仓库的 `repoVersion` 优先使用 commit，无 commit 的本地文件夹导入使用内容哈希；结构读取校验 scopeHash/parserConfigHash，AI 读取另校验 analysisHash、模型/生成配置/提示词/工件版本与功能粒度。
- 支持继续学习、免费升级完整、重新生成指定模块/功能、切换版本/scope、删除和导出恢复；每个仓库/版本/scope 有独立功能完成面板与恢复入口。重新生成失败不删除当前有效语义工件。
- IndexedDB 使用事务或临时版本原子切换；配额/事务失败不把部分数据标为成功。损坏、未来 schemaVersion 或哈希不匹配时拒绝挂载并保留旧版本。
- 导出包不含 API Key、Provider 凭证或会话历史；恢复时重新校验版本、范围、结构和引用。
- 删除为本地破坏性操作，必须二次确认；不自动删除其他版本或预置仓库。

### 6A.7A BYOK 语义工件发布为预置仓库

浏览器 BYOK 工件通过独立适配管线转为预置仓库，复用同一套视图、工具、挑战与演示，而不是把 BYOK 输出伪装成 QCA：

```text
浏览器无凭证导出包
  → validateRepoExportPackage（身份、源码哈希、scope、语义门禁）
  → pipeline/src/importSemantic.ts（完整性与演示门禁复验）
  → ByokKnowledgePack（generator.semantic = byok）
  → public pack + answer key + manifest → web
```

- 既有 QCA 预置仓继续使用 `pack.json`；BYOK 预置仓使用独立 `byok-pack.json`，完整件与公开件都保留 `analysisHash`、`scopeHash`、featureProvenance 和演示场景。冻结 `packages/schema` 与 `SCHEMA_VERSION` 不变。
- 导出校验从浏览器恢复逻辑提取为共享纯校验，供恢复与转换同时使用。发布前重新检查知识卡、学习路径、挑战答案键，并对每个保存的演示场景运行 `validateDemoCandidate`。
- 公开件移除挑战答案与解释，答案单独写入 `answer-key.json`；工具只接收公开件，`ToolPack` 使用结构子集，避免把 BYOK generator 元数据塞进冻结枚举。
- 前端根据 manifest 的 `semantic: 'byok'` 选择 `byok-pack.json`；`DisplayKnowledgePack = PublicKnowledgePack | ByokPublicPack`，视图适配器继续把两种预置来源归一为 `LearningRepositoryView`。
- 默认转换只写 `.cache/byok-presets/`；`--publish` 才写版本化 artifacts、前端数据与 manifest，已有目标目录或仓库 ID 时拒绝覆盖。真实 BYOK 生成与发布由用户执行，管线本身不调用 provider 或 QCA。
- 适配保证格式、事实来源与功能链路一致，不保证语义 prose 或推理质量提升；2.5D 场景仍是源码派生的静态演示，不是运行时轨迹。

### 6A.8 获取、预检与部署限制

- MVP 仅支持公共 GitHub 仓库；私有仓库需要额外凭证方案和批准。
- GitHub 搜索支持 language/Stars/size 筛选，结果展示描述、许可证和兼容性；兼容性由支持语言/扩展名与预检得出，未知项不猜。搜索先走浏览器直连，未经认证请求需在 UI 做限流与缓存；具体速率以用户验证时官方响应为准。
- GitHub 公共仓库获取固定为「1 次 `git/trees?recursive=1` 取清单 + N 次 `raw.githubusercontent.com` 取内容」；归档下载已实测被 CORS 拒绝，不再作为入口。分支/tag 会移动，预检后必须锁定完整 commit。
- git 树条目执行确定性过滤：`mode === "120000"`（symlink）拒绝；`mode === "160000"` 或 `type === "commit"`（submodule/gitlink）跳过并记原因；`type !== "blob"` 排除在体积统计之外；再按扩展名与目录排除规则筛选。路径穿越、绝对路径、NUL 和解压炸弹在 git 树输出中结构性不可能，不再列为断言项。
- 本地文件夹入口使用 `File`/`FileSystemDirectoryHandle`，复用同一套扩展名与目录排除规则；符号链接/非常规文件跳过并记原因，不得因为是本地就放宽。无 Git commit 时以确定性文件清单与内容计算 `contentHash`，不引入解压依赖。
- 导入不再设置文件数、单文件/总体积、仓库体积、源码行数或解析器默认墙钟/内存硬上限。GitHub 在正式导入前获取并校验源码，按实际文件数、字节、行数和粗略 BYOK 生成输入量显示提醒；达到 large/very-large 阈值时需用户确认，未达到可直接继续。检查结果直接复用给导入任务，避免重复下载。Worker 保留主动取消、进度和可选显式限制，不把资源风险伪装成“已通过”。
- 只读取文本源码和配置，不运行 `npm install`、构建、测试、hook 或仓库脚本。
- 逐文件浏览器直连已实测通过，Function 代理不再列入备选；若将来出现无法直连的语言/仓库形态，停下报备，不静默增加 Function、Secret 或平台写操作。
- 50,000 行是旧管线的历史硬顶，2026-11-30 起仅作为 large 提醒阈值之一。Worker 只减少主线程阻塞，不消除浏览器与 IndexedDB 的真实资源限制；超大仓库的耗时、内存和配额风险必须在导入前明确提示，不得用固定上限替代用户判断。

### 6A.9 关键技术验证前置

以下五项为用户明确指定的验证项，归入现有任务，不另增阶段；其余支撑验证一并列出。全部由用户执行：

| 批次 | 验证项 | 归属 | 通过证据 |
|---|---|---|---|
| 第一批 1 | GitHub 源码获取 | R1/R2 | **已通过并关闭（2026-11-28 用户 Console 20/20）**：metadata/search/tags→commit/trees/raw 全通；archive 被 CORS 拒绝，定案树+raw；raw 不计 API 配额。真实 zustand 53 候选文件 / 3 次 API + 53 次 raw，第二次复用 raw=0。业务实现含独立导入契约、预检、IndexedDB 缓存/检查点；succeeded 只表示源码持久化，不代表解析或语义完成 |
| 第一批 2 | Worker/WASM 解析 | B1 | **已通过**：167 文件/29,800 行 mismatch=0，符号含行号一致，主线程最大帧间隔 6ms，terminate 真取消；Worker 堆内存与真实 50,000 行仍未测 |
| 第一批 3 | 统一数据适配 | B2 | **已通过（2026-11-28 用户浏览器实测，候选适配层）**：四 pack 确定性/完整性、两种入口公共结构字段收敛、语义功能独立解锁、provenance 分离与 not-run 函数图锁定成立；C-B2 业务实现尚未派发 |
| 第二批 4 | 结构化演示生成 | G1/G2 | **已通过并关闭（2026-11-28）**：确定性 `buildScene` 与候选门禁两小段均完成用户验收，完整 Console 脚本 46/46、`failures:[]`、`PASS`；不代表真实 AI 输出/provider/缓存/六态/原子发布或 C-G 业务实现完成 |
| 第二批 5 | 调用图浏览器适配（历史技术验证） | B1/B2 | **技术验证已通过并关闭（2026-11-28），不恢复 V0.5A/B 产品化**：完整 Console 20/20、`failures:[]`、`PASS`；静态 tree-sitter Worker、独立人工 gold 门禁、身份/位置/统计校验与文件级降级成立。zustand 51 文件 / 295 nodes / 443 edges / 366 unresolved，338ms、最大帧间隔 6.2ms；不把 not-run、合成 gold 或真实 Worker 运行当四仓真实函数图 |

第一批关键路径成立后才开展第二批。陌生仓库验收另选未参与开发调优的公开 JS/TS/Python 仓库，记录来源、commit/license、scope 与真实覆盖；不得为验收仓库硬编码模块、路径、依赖、答案或演示。大型局部导入、网络中断、预算耗尽、异常目录与 git 树条目负例按真实能力状态验收，不修改测试输入换取通过。

支撑验收还包括：超过旧 50,000 行阈值的真实仓库在目标浏览器中的内存/IndexedDB 配额；大型仓库提醒、用户确认与主动取消；IndexedDB 配额/事务失败与哈希不匹配恢复；预算前检查、实际 usage 缺失、取消/超时/有限重试/检查点；页面关闭后无后台续跑。

### 6A.10 开发成本与顺序

- **C-R：中**。搜索/链接/本地文件夹交互不难，主要成本在预检、限流、git 树条目过滤和失败恢复。
- **C-B：大**。浏览器解析器、Worker、结构工件、工具适配、结构地图/演示和文件级影响都是新能力。
- **C-G：大**。BYOK 工件生成、分批预算、检查点、质量门禁和内容质量验收是主要风险。
- **C-M：中**。IndexedDB、版本管理、导出恢复和统一回归工作量中等，但必须尽早定义契约。

按 C-R 获取预检 → C-B 免费结构体验 → C-G BYOK 完整生成 → C-M 导入管理与统一回归的顺序实施；C-G 依赖 C-B 工件稳定，C-M 的数据模型从 C-R 开始预留。V0.5A/B 已取消，不再与 C-R/B 并行，也不再作为后续阶段前置。

---

## 7. 数据与事实边界

| 数据 | 来源 | 可展示结论 |
|---|---|---|
| 模块/符号/文件依赖 | 离线解析与既有工件 | 结构事实 |
| 分析范围/覆盖率 | scope + 过滤清单 + 解析结果 | 当前 scope 覆盖事实，不代表全仓库 |
| BYOK 模块卡/机制说明 | 用户 provider + 证据门禁 | AI 语义解释，不是静态分析事实 |
| BYOK 演示动作 | 结构化输出 + 真实 source/citation 证据 | 源码机制线索；不是运行时追踪，也不依赖已取消的函数级调用图 |
| 示例问答 | curated，引用真实工件 | 示例解释，明确非实时模型 |
| BYOK 工具记录 | AI SDK 真实事件 | 实际调用过程 |
| 引用有效性 | `checkCitation` | 位置/版本/锚点有效 |
| 函数调用边（历史资产） | 静态分析器 | resolved/possible/unresolved，不是运行时真相；V0.5A/B 已取消，不进入当前产品展示 |
| 掌握度 | 本机答题记录 | 学习者状态 |
| 2.5D 结构量 | pack + 当前步骤现算 | 结构计数 |
| 运行时量 | 无事实来源 | 禁止展示 |

---

## 8. 视觉与交互标准

六张参考图保留以下核心标准：

1. **清晰层级**：顶栏/侧栏/主画布/详情面板职责明确。
2. **高信息密度但不拥挤**：卡片、chip、badge、折叠面板组合使用。
3. **渐进披露**：默认展示结论与证据入口，细节按需展开。
4. **一致状态语言**：加载、运行、完成、中断、错误、降级有统一颜色与文案。
5. **有意义的动效**：只用于焦点、流向、状态变化，不做装饰性抖动。
6. **响应式**：桌面 1440×900 完整体验，移动 390×844 纵向叠放且无横向溢出。
7. **真实数据**：不复制参考站虚构数字，不手写调用关系。
8. **评委快速入口**：首页提供「30 秒体验路径」与推荐问题，不要求先配置 Key。

---

## 9. 版本映射

| 版本 | 范围 |
|---|---|
| V0.3A | 默认示例 + BYOK Agent + 六工具 + 工具记录 + 浏览器兼容性验证 |
| V0.3B | 项目首页、评委快速入口、视觉统一、公开发布 |
| V0.4 | 本机掌握度、学习档案、错题复习、推荐 |
| V0.5A | **2026-11-29 已取消**；独立调用图、准确性门禁、caller/callee 源码下钻仅保留历史资产 |
| V0.5B | **2026-11-29 已取消**；AI 修改意图、影响预测挑战、回归建议、函数级调用流不再产品化 |
| V0.5C | GitHub 搜索/链接/本地文件夹导入、免费结构模式、BYOK 完整模式、我的仓库、统一适配层；当前验收阶段 |
| V1.0 | 完整体验打磨、演示脚本、参赛材料一致性；按文件级能力交付，不要求函数级调用图 |

---

## 10. 主要风险与对策

| 风险 | 对策 |
|---|---|
| Provider CORS/工具调用不兼容 | 两级连接测试；兼容性矩阵；优雅错误；不自动回退 QCA |
| Key 泄漏/XSS | 仅内存、清除按钮、Markdown 净化、无日志/持久化、安全提示 |
| 提示注入 | 仓库内容标为不可信；工具只读白名单；不执行源码指令 |
| Agent 无限循环/费用 | 64 步防死循环硬上限、有限重试、显式停止；不设费用预算 |
| 工具逻辑重复 | 抽取共享核心；Function 与浏览器不同校验入口 |
| 文件级依赖被误称为调用 | 只展示 import/reexport 与反向依赖；明确 scope 和静态边界，不编造函数调用或运行时数据 |
| 历史调用图资产被误宣传 | V0.5A/B 已取消；not-run、possible/unresolved 边和候选分析器只作历史资产，不进入当前产品承诺 |
| 视觉参考被误当成数据来源 | 只复用设计语言；所有数字与关系来自真实工件或本机状态 |
| 平台误操作 | 平台写仍逐项确认；BYOK 与本地开发不触发平台 |
| 任意仓库抓取失控 | 公共仓库 MVP、导入前实际规模统计与 large/very-large 提醒、用户确认、子目录、超时取消、只读不执行；不设文件数/体积/行数硬顶，不静默截断 |
| git 树条目与本地导入风险 | symlink `120000` 拒绝、gitlink `160000`/非 blob 跳过、`undefined` size 排除求和、扩展名/目录过滤、本地同等过滤与内容哈希版本 |
| 浏览器内存/WASM 性能 | Worker 隔离、真实进度、主动取消、导入前风险提醒、显式可选限制；不把无默认上限宣称为资源无限 |
| BYOK 生成质量不稳定 | 功能级分批生成与门禁、失败保留旧工件、原子替换、人工抽检；引用有效不证明语义正确 |
| AI 重生成重复静态成本 | 静态与 AI 缓存键分离；模型/配置/提示词变化只失效对应 AI 工件 |
| 单功能失败拖垮学习 | 功能级独立状态与发布；本地 Agent 工具和真实问答不依赖全部语义生成 |
| 免费模式语义冒充 | 独立 provenance 与能力位；无语义层时禁用模块卡/挑战/机制讲解 |
| 预算超支/usage 不明 | 默认不设预算；展示真实/估算用量与停止原因，缺失标未知，用户可主动停止 |
| 局部分析冒充全仓库 | scopeHash + 覆盖分母 + 跳过原因 + scope 外依赖标记；所有界面显示局部分析 |
| 工件错版本/跨仓库污染 | repoVersion/scopeHash/analysisHash/parserConfigHash 与 AI provenance 校验；按仓库/版本/scope 隔离与原子切换 |

---

## 11. 来源

- Vercel AI SDK 浏览器支持：https://ai-sdk.dev/docs/getting-started/navigating-the-library
- Vercel AI SDK Loop Control：https://ai-sdk.dev/docs/agents/loop-control
- OpenAI Compatible Provider：https://ai-sdk.dev/providers/openai-compatible-providers
- Pi AI / Pi Agent Core：https://github.com/earendil-works/pi
- Jelly：https://github.com/cs-au-dk/jelly
- ts-morph：https://ts-morph.com/
- PyCG：https://github.com/vitsalis/PyCG
- SCIP：https://github.com/scip-code/scip
- CodeQL CLI 许可：https://github.com/github/codeql-cli-binaries/blob/main/LICENSE.md
- GitHub 搜索 REST API 与速率限制：https://docs.github.com/zh/rest/search/search
- GitHub 源代码存档：https://docs.github.com/zh/repositories/working-with-files/using-files/downloading-source-code-archives （保留作事实来源；浏览器跨域读取已实测失败，不作为 RepoPilot 获取通道）
- GitHub 仓库归档下载端点：https://docs.github.com/rest/repos/contents
- 赛事官方规则：https://tianchi.aliyun.com/competition/entrance/532536/introduction
