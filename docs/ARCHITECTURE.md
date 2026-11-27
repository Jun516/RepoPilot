# RepoPilot 技术架构设计（BYOK Agent + 离线函数级调用图）

- 更新：2026-11-27
- 前置文档：[ROADMAP.md](./ROADMAP.md)、[TASKS.md](../TASKS.md)、[HANDOFF.md](./HANDOFF.md)
- 产品定位：开源项目**学习教练**，核心闭环「理解 → 验证 → 动手」，以真实源码证据和可操作的影响分析建立可信度。
- 当前形态：面向比赛评委的专业级 Agent PoC；默认示例问答 + BYOK Agent，QCA 作为保留但默认关闭的可选路径。
- 赛事合规已由用户确认，本文件不再把「是否允许 BYOK / 是否必须 QCA」列为待调查事项。

---

## 0. 已确认决策

| 决策 | 结论 | 原因 |
|---|---|---|
| 产品问答形态 | **默认示例问答 + 用户自带 OpenAI 兼容 API + Agent 自主工具调用** | 无 Key 也能体验；有 Key 的用户可使用真实多轮工具循环 |
| Agent 框架 | **Vercel AI SDK 7 + `@ai-sdk/openai-compatible` 首选；Pi Agent Core + Pi AI 备选** | AI SDK 有明确浏览器支持、内建轮数/停止/流式工具事件与更完整的安全控制 |
| QCA | **保留 F1–F4 既有实现，默认关闭；不作为 BYOK 演示前置，不自动回退** | 保留平台能力与未来空间，同时避免 Key 失败时偷偷消耗 QCA credits |
| 浏览器工具 | **本地只读工具**，只访问当前仓库、当前版本的预索引工件 | 浏览器不能安全地读任意本地文件或执行 shell；工具必须白名单化 |
| 函数级调用图 | **离线生成独立 `call-graph.json`**，分语言分析器组合 | 不改冻结 pack schema；分析器可复用；静态结论可标注确定/可能/未解析 |
| TS/JS 调用图 | **ts-morph（符号确定解析）+ Jelly（可能调用补充）** | 类型/符号准确性与跨文件动态覆盖互补 |
| Python 调用图 | **PyCG 为主，Pyright 按需辅助** | PyCG 直接产出调用位置、候选 callee 与 unresolved 原因 |
| 调用图门禁 | **精确率 ≥95%、召回率 ≥85%、位置可定位率 100%、确定性输出** | 未达门禁的仓库只允许临时退回文件级并明确标注 |
| 学习进度 | **仅本机 localStorage，按 `repoId + repoVersion` 隔离** | 当前六张 DB 表不含学习者档案；不做跨账号云同步 |
| 自定义仓库 | **V0.5C 正式功能：GitHub 搜索/链接/ZIP + 免费结构模式 + 可选 BYOK 完整模式** | 四个预置仓库保留；导入不消耗 QCA，功能覆盖与内容质量分开验收 |
| 导入运行时 | **浏览器优先，Web Worker + WebAssembly 静态解析** | 先验证 CORS、内存、WASM 装载与 IndexedDB 配额；Function 代理只在实测需要时启用 |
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
        PARSE --> TS[ts-morph + Jelly]
        PARSE --> PY[PyCG + 可选 Pyright]
        TS --> CG[独立 call-graph.json]
        PY --> CG
        CG --> GATE[准确性基准与质量门禁]
    end

    subgraph Site["Qoder Sites"]
        subgraph FE["浏览器前端"]
            EX[默认示例问答]
            BYOK[BYOK Agent<br/>AI SDK 7]
            IMPORT[GitHub 搜索 / 链接 / ZIP]
            WORKER[Web Worker + WASM 解析]
            IDB[(IndexedDB 我的仓库)]
            ADAPTER[统一仓库适配层]
            TOOLS[本地只读工具注册表]
            UI[地图 / 源码 / 挑战 / 2.5D / 调用图]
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
    CG -->|静态 JSON| ADAPTER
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
- 学习地图、源码查看、挑战、2.5D 演示、调用图下钻、影响预测。
- Agent 配置与运行态、真实工具记录、引用 chip、安全提示。
- 本机学习档案与掌握度状态。
- 不持久化 API Key，不执行 shell，不读取任意本地文件。

**共享工具 `packages/tools/`**
- 保留服务端 `createTools(fullPack)` 的完整校验。
- 抽取共享只读工具核心，新增浏览器安全入口（建议 `createPublicTools(publicPack)`）。
- 六个既有工具保持同一契约与证据语义；不得把答案/解析带入浏览器。

**共享仓库适配 `packages/repository/`（V0.5C）**
- 定义独立结构工件、语义层工件、导入任务与统一仓库视图。
- 将预置 pack、导入分析工件、SemanticLayerArtifact、CallGraphArtifact 适配为同一 UI 契约。
- 按真实能力暴露工具、挑战、演示和影响分析，不把缺失语义层包装成完整模块卡。

**证据 `packages/evidence/`**
- 继续使用 `checkCitation` 校验路径、版本、行界和锚点。
- 该校验只证明引用位置有效，不证明引用语义支持模型结论。
- 前端显示 ID（如 E01）在 UI/工具层生成，不修改冻结 `CitationSchema`。

**离线管线 `pipeline/`**
- 继续产出 pack、public pack、answer key、generation report。
- 新增独立 `callgraph` 命令，不调用 `npm run index` 的非 dry-run 形态，不触发 QCA。
- 调用图按仓库 commit 版本化，并同步到 `web/public/data/<repo>/`。

**Function `functions/`**
- 仅服务于可选 QCA 路径与既有会话/协调器。
- 不是 BYOK Agent 的必要条件。
- 不承担本机学习档案，不新增 DB 表。

---

## 2. BYOK Agent 运行时

### 2.1 框架与依赖

- 首选：`ai@^7` + `@ai-sdk/openai-compatible`。
- 使用 v7 的 `ToolLoopAgent` 管理模型与工具循环，`stopWhen: stepCountIs(6)` 限制步数，请求/总运行分别接入 AbortSignal；以实际安装版本的官方类型为准，不新增 `@ai-sdk/react` 或其他 UI 依赖。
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

### 2.3 默认预算

- 最大工具轮数：6。
- 单次 provider 请求超时：30 秒。
- 单轮 Agent 总时长：90 秒。
- 工具结果上下文预算：按模型上下文动态裁剪，优先保留证据与最近结果。
- 达到上限时停止并返回已有部分结论，明确标注「达到轮数/时长上限」。

这些是产品默认值，可在 Agent 配置面板展示；执行方不得静默改成无上限。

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

### 3.3 调用图工具（V0.5A 起）

在独立调用图门禁通过后新增：

- `get_callers(functionId, options)`
- `get_callees(functionId, options)`
- `get_call_path(fromId, toId, options)`
- `predict_impact(functionId, changeSummary)`

返回必须区分 `resolved` / `possible` / `unresolved`，并带调用点、分析依据、工具版本和 unresolved 原因。

---

## 4. 函数级调用图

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
- `learning → mastered`：该模块至少 2 题且正确率 ≥2/3。
- 答错不降级，但标记薄弱点并进入错题复习。
- 规则集中在纯函数包，不在组件里散落。

### 5.3 挑战范围

- 现有 choice/judge：确定性判分。
- 影响预测挑战：基于调用图候选集确定性判分。
- 开放题：只做文本作答、参考答案对照、自评；不做 AI 自动评分。
- 真实 open 题仍受冻结 schema 限制，不自行手写冒充 QCA 产物。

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
| 浏览器仓库获取 | `web/` 无 GitHub 搜索、下载、ZIP、Worker 或 WASM 运行时；现有 fetch 只加载本地工件和模型服务 | 新增浏览器获取层；CORS/重定向/速率先做技术验证 |
| 静态解析 | `pipeline/src/parse.ts:235-299` 使用 Node `fs/path/module/Buffer` 和 `require.resolve(...wasm)` | AST 遍历逻辑可抽取；文件读取、WASM URL、Worker 消息和字节计数需浏览器实现 |
| 六工具 | `packages/tools/src/index.ts:17-20` 仍要求完整 `PublicKnowledgePack`；`contracts.ts:17` 只是去掉 challenges | 新增结构工件入口，复用 `buildToolRegistry`；免费模式只暴露能证明事实的工具 |
| 学习地图 | `mapLayout.ts` 以 modules+graph 为硬输入 | 免费模式由目录/依赖派生结构分组；语义模式继续使用模块卡 |
| 2.5D 演示 | `buildScene.ts:79-158` 只有 `learningPath.steps` 才生成步骤 | 复用引擎与视觉，新增确定性结构步骤；不生成无证据机制讲解 |
| 源码浏览 | `SourceView.tsx:13` 默认路径写死 `src/vanilla.ts` | 改为工件入口/首个文件；CodePane/CitationChip 直接复用 |
| Agent | provider/session/tool-loop 可复用；工具入口受完整 pack 限制 | 免费模式暴露结构工具，完整模式暴露六工具；同一 Agent 运行时 |
| 挑战 | challenges+modules+answerKey 为硬依赖 | 免费模式不伪造挑战；完整模式生成后复用现有判分与掌握度 |
| 影响预测 | 当前未实现；只有文件级依赖和受限源码线索 | 免费模式先交付文件级反向依赖影响；函数级影响等待 V0.5A/B |
| 函数调用图 | C1 只有契约和 not-run CLI，无 analyzer、真实边或产物 | 不得用于导入仓库的真实函数图；C2+ 与门禁仍是前置 |
| 持久化 | 只有 localStorage 学习档案和导出，无 IndexedDB/导入恢复 | 新增 IndexedDB 仓库库；学习档案继续 localStorage |
| 语义来源 | 冻结 schema 仅允许 `fixture-handwritten/qca/mock`，且 modules/challenges 至少 1 | 纯结构和 BYOK 工件使用独立契约，不冒充 QCA |

### 6A.2 推荐工件契约

为避免修改冻结 `packages/schema`，推荐三层独立工件，由统一适配层合并：

```text
RepoAnalysisArtifact              # 免费结构模式，必需
- schemaVersion: 1
- repo: { id, url, ref, commit?, contentHash, version }
- source: { provider: 'github' | 'zip', license, language, scopeRoot }
- files / symbols / depEdges / source
- generator: { kind: 'static-analysis', parserVersion, configHash, generatedAt }
- stats: { files, symbols, depEdges, sourceLines, durationMs }

SemanticLayerArtifact             # BYOK 完整模式，可选
- schemaVersion: 1
- repoId / repoVersion / analysisHash
- provenance: { kind: 'byok', providerHost, model, generatedAt }
- modules / graph / learningPath / challenges / answerKey
- generation: { status, completedModuleIds, failedModuleIds, batches }
- gate: { structure, citations, dependencies, challenges }

CallGraphArtifact                 # V0.5A，可选
- status / gate / nodes / edges / unresolved
```

- `RepoAnalysisArtifact` 只描述静态事实，不要求 modules/challenges。
- `SemanticLayerArtifact` 与 QCA pack 分离，避免把 BYOK 写成 `qca`，也避免为了 provenance 改冻结 schema。
- 四个预置仓库通过 `pack → view` 适配器进入同一视图；导入仓库通过 `analysis + optional semantic + optional callgraph → view`。
- 如果用户宁愿最小扩展 `GeneratorMetaSchema.semantic`，必须单独批准；当前计划不依赖该改动。

### 6A.3 统一仓库视图模型

新增 `@repopilot/repository` 包，定义 `LearningRepositoryView` 与适配器：

```text
LearningRepositoryView
- repo / files / symbols / depEdges / source
- groups: StructuralGroup[] | SemanticModule[]
- graph / learningPath? / challenges? / answerKey?
- callgraph?
- capabilities: {
    source, symbolSearch, codeSearch, dependencies,
    structuralDemo, semanticDemo, agent, challenges,
    fileImpact, functionImpact
  }
- provenance: { analysis, semantic?, callgraph? }
```

约束：

- 现有页面只消费 `LearningRepositoryView`，不直接判断数据来自预置 pack 还是导入工件。
- 免费模式的结构分组名来自真实目录/文件路径，`summary/details` 不存在时不编造。
- `get_module_card` 与 `get_architecture` 在无语义层时返回稳定的 `semantic_unavailable`，不把结构分组包装成语义模块卡。
- `search_symbols/search_code/read_source/get_dependencies` 复用现有核心；入口校验改为分析工件。
- 挑战页在无 challenges 时显示“该仓库尚未生成学习挑战”，不显示空题卡或假答案。
- 调用图能力只有 `status=complete` 且 `gate=passed` 才开启；否则只显示文件级依赖。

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
- 静态影响只表示“依赖关系上可能受影响”，不表示运行时一定执行。
- 函数级影响分析在 V0.5A/B 门禁通过前不开放。

### 6A.5 BYOK 完整生成

生成流程：

1. 复用已有 `RepoAnalysisArtifact`，不重新下载/解析。
2. 由目录、符号和依赖生成候选模块清单。
3. 用户选择全部模块或部分模块增量生成。
4. 按模块分批生成模块卡、机制讲解和关键符号。
5. 由模块卡和依赖确定性派生学习路径。
6. 按模块分批生成 choice/judge 挑战、答案、解析和证据。
7. 每批通过结构、引用、依赖和挑战质量门禁后写入检查点。
8. 基础结构就绪后立即可学习；语义内容分批到达，失败模块可单独重试。

安全与费用：

- Key 仅页面内存，刷新清除；只发往用户填写的 Base URL。
- 生成前展示模型、预计批次、上下文预算和“停止请求不保证供应商零计费”提示。
- 仓库源码/注释/文档均视为不可信资料，不执行其中指令。
- BYOK 失败只保留已有结构或已完成语义批次，不自动回退 QCA。
- 内容质量单独验收：引用有效不等于结论被证据支持。

### 6A.6 导入任务状态机

```text
ImportJob
- id / repoKey / mode / scope
- status: queued | running | paused | succeeded | failed | cancelled
- stages: preflight | fetch | unpack | parse | structure | semantic | gate | persist
- progress: { unit, completed, total?, indeterminate? }
- elapsedMs / timeoutMs / error?
- checkpoint: { stage, completedFiles?, completedBatches?, artifactHash? }
```

- 下载有可靠总字节时显示真实百分比；否则显示不定进度。
- 解析按文件计数，AI 按批次计数；不定阶段不伪造总百分比。
- 取消同时中断 fetch、终止 Worker、AbortController 停止模型请求。
- 重试从最后有效检查点继续；静态检查点入 IndexedDB，Key 不入检查点。
- 同一仓库同一版本只能有一个活动导入任务；迟到响应不得覆盖新版本。

### 6A.7 我的仓库与版本管理

- IndexedDB 保存仓库元数据、源码快照、结构工件、语义工件、调用图和导入检查点。
- 学习档案仍按 `repoId + repoVersion` 存 localStorage；导入仓库的 `repoVersion` 优先使用 commit，无 commit 的 ZIP 使用内容哈希。
- 支持继续学习、免费升级完整、重新生成失败模块、切换版本、删除和导出恢复。
- 导出包不含 API Key、Provider 凭证或会话历史；恢复时重新校验版本、结构和引用。
- 删除为本地破坏性操作，必须二次确认；不自动删除其他版本或预置仓库。

### 6A.8 获取、预检与部署限制

- MVP 仅支持公共 GitHub 仓库；私有仓库需要额外凭证方案和批准。
- GitHub 搜索先走浏览器直连；未经认证搜索有限制，官方文档当前为每分钟最多 10 次请求，需在 UI 做限流与缓存。
- 仓库归档下载是快照，不是 Git 历史；分支/tag 会移动，正式版本优先锁定 commit。
- ZIP 备用入口使用 `File.arrayBuffer()`；解压前限制压缩包大小、解压后大小、条目数，拒绝绝对路径、`..`、NUL 路径和符号链接逃逸。
- 只读取文本源码和配置，不运行 `npm install`、构建、测试、hook 或仓库脚本。
- 浏览器直连失败、超限或需要隐藏 GitHub Token 时，才评估同源 Function 代理；Function 部署、Secret 和平台写仍逐项批准。
- 50,000 行是现有管线上限，不代表浏览器一定能承受；Worker 只减少主线程阻塞，不消除内存限制。

### 6A.9 技术验证前置

在 C-R/C-B 大规模实现前，由用户执行以下验证：

1. GitHub 仓库搜索与 archive 下载的浏览器 CORS、重定向、匿名速率和错误体。
2. `web-tree-sitter` 在 Vite + Web Worker 中的 WASM URL 装载与多语言解析。
3. 50,000 行源码在目标浏览器的内存、解析耗时和 IndexedDB 写入配额。
4. 现有工具核心在纯结构工件上的四个可复用工具与两个语义工具降级行为。
5. 结构分组驱动 MapView/DemoEngine 的最小夹具，不产生语义冒充。
6. BYOK 结构化输出在至少两个 OpenAI 兼容端点上的 JSON 契约、引用和批次恢复。

### 6A.10 开发成本与顺序

- **C-R：中**。搜索/链接/ZIP 交互不难，主要成本在预检、限流、ZIP 安全和失败恢复。
- **C-B：大**。浏览器解析器、Worker、结构工件、工具适配、结构地图/演示和文件级影响都是新能力。
- **C-G：大**。BYOK 工件生成、分批预算、检查点、质量门禁和内容质量验收是主要风险。
- **C-M：中**。IndexedDB、版本管理、导出恢复和统一回归工作量中等，但必须尽早定义契约。

建议 C-R/B 与 V0.5A 并行；C-G 在 C-B 工件稳定后实施；C-M 的数据模型从 C-R 开始预留，避免最后返工。

---

## 7. 数据与事实边界

| 数据 | 来源 | 可展示结论 |
|---|---|---|
| 模块/符号/文件依赖 | 离线解析与既有工件 | 结构事实 |
| 示例问答 | curated，引用真实工件 | 示例解释，明确非实时模型 |
| BYOK 工具记录 | AI SDK 真实事件 | 实际调用过程 |
| 引用有效性 | `checkCitation` | 位置/版本/锚点有效 |
| 函数调用边 | 静态分析器 | resolved/possible/unresolved，不是运行时真相 |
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
| V0.5A | 独立调用图、准确性门禁、caller/callee 源码下钻 |
| V0.5B | AI 修改意图、影响预测挑战、回归建议、2.5D 调用流 |
| V0.5C | GitHub 搜索/链接/ZIP 导入、免费结构模式、BYOK 完整模式、我的仓库、统一适配层 |
| V1.0 | 完整体验打磨、演示脚本、参赛材料一致性 |

---

## 10. 主要风险与对策

| 风险 | 对策 |
|---|---|
| Provider CORS/工具调用不兼容 | 两级连接测试；兼容性矩阵；优雅错误；不自动回退 QCA |
| Key 泄漏/XSS | 仅内存、清除按钮、Markdown 净化、无日志/持久化、安全提示 |
| 提示注入 | 仓库内容标为不可信；工具只读白名单；不执行源码指令 |
| Agent 无限循环/费用 | 最大轮数、总超时、上下文预算、显式停止 |
| 工具逻辑重复 | 抽取共享核心；Function 与浏览器不同校验入口 |
| 静态调用图误报/漏报 | 分语言组合、resolved/possible/unresolved、人工标注门禁 |
| 调用图拖慢初赛交付 | 先离线试点，不阻塞 V0.3A/B；未达门禁按仓库临时降级 |
| 视觉参考被误当成数据来源 | 只复用设计语言；所有数字与关系来自真实工件或本机状态 |
| 平台误操作 | 平台写仍逐项确认；BYOK 与调用图本地开发不触发平台 |
| 任意仓库抓取失控 | 公共仓库 MVP、体积/行数/解压上限、子目录、超时取消、只读不执行 |
| ZIP 路径穿越/解压炸弹 | 条目路径规范化、压缩/解压上限、拒绝符号链接逃逸、内容哈希版本 |
| 浏览器内存/WASM 性能 | Worker 隔离、分批解析、真实进度、超限缩范围，不静默截断 |
| BYOK 生成质量不稳定 | 分批生成、结构/引用/依赖/挑战门禁、失败模块重试、质量单独验收 |
| 免费模式语义冒充 | 独立 provenance 与能力位；无语义层时禁用模块卡/挑战/机制讲解 |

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
- GitHub 源代码存档：https://docs.github.com/zh/repositories/working-with-files/using-files/downloading-source-code-archives
- GitHub 仓库归档下载端点：https://docs.github.com/rest/repos/contents
- 赛事官方规则：https://tianchi.aliyun.com/competition/entrance/532536/introduction
