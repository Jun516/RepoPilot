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

    PACK -->|静态 JSON| FE
    CG -->|静态 JSON| FE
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
| V0.5C | 项目比较/运行指导，可选 |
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
- 赛事官方规则：https://tianchi.aliyun.com/competition/entrance/532536/introduction
