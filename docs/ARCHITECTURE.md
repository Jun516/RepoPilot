# RepoPilot 技术架构设计（方案 C：Qoder Sites + QCA）

- 日期：2026-11-19（方案 C 定稿修订）
- 前置文档：[RESEARCH.md](./RESEARCH.md)（竞品与可复用技术调研）、[ROADMAP.md](./ROADMAP.md)（可体验版本序列）。
- 产品定位：**开源项目学习教练**，核心闭环「理解 → 验证 → 动手」。当前形态为**面向比赛评委的专业级 Agent PoC**，不提前满足大规模企业商业化运营要求。
- 技术原则：**成熟外部开源框架 + Qoder 可复用的原生能力 + 少量具有产品创新价值的自研模块**，坚持 **TypeScript 全栈**。
- 平台事实已对照 Qoder 官方文档与本地 Sites 插件技能参考核实，来源见 §8。

---

## 0. 关键决策摘要

| 决策 | 结论 | 原因 |
|---|---|---|
| 总体方案 | **方案 C**：Qoder Sites（前端 + Function + Postgres）+ Qoder Cloud Agents（QCA）+ 成熟开源组件 + 少量自研创新模块 | 用户已拍板；全 Qoder 原生、免运维、免域名服务器、生态契合 |
| Agent Runtime | **QCA**（云端托管 Agent loop / 工具调度 / 长连接），**不自研通用 Agent 循环** | QCA 概览明确「无需自建 agent loop、管理工具执行沙箱或处理长连接」；优先复用官方 Sites Agent App 能力 |
| 工具执行 | **QCA custom tools（client-side）**：云端 Agent 请求 → Session `requires_action` 暂停 → 我们的 Function 执行确定性工具 → `user.custom_tool_result` 回填 | 让云端 Agent 调用我们的预索引工件与业务能力，工具与证据校验留在自家 Function |
| 后端语言 | **TypeScript 全栈**（前端 React，Function 为 Deno/TS Edge 运行时） | Sites Function 仅支持 Deno/TS，不支持 Python/常驻进程/原生模块 |
| 代码解析 | **离线预索引管线**（本地 Node/TS CLI），运行时零解析 | Edge 无持久进程、不宜跑原生模块；预索引精选仓库是既定产品决策 |
| 模型接入 | **QCA 为唯一推理后端**；模型适配层 = QCA 实现（结构化生成 helper + 会话编排） | 免团队 LLM Key；线上经平台托管 `QODER_PAT`，离线经开发期凭证 |
| 免用户 Key | 线上：开启站点 `qoder` 后端能力，平台自动创建并托管 `QODER_PAT`；访客零配置 | 官方推荐「访客触发 Cloud Agent、免自接模型/后端」模式 |
| 检索 | 预构建**符号索引 + 关键词倒排**（纯程序），MVP 不上向量库 | 精选中小仓库规模下足够；避免嵌入模型与向量设施 |
| 证据可信 | **AI 生成、程序验证**：所有 file:line 引用经代码校验后才展示 | 把幻觉风险转化为可信度卖点（核心创新） |
| 持久化与身份 | Function backend Postgres + Qoder 登录（`requireUser`）+ **持久化协调器** | 多用户隔离、会话恢复、安全初始化是官方对持久化 AI 应用的硬要求 |

**与上一版的关键差异**：上一版以「自研单 Agent 薄循环 + OpenAI 兼容 model-adapter + 团队 Key」为 MVP 主方案、QCA 为演进选项。本版**反转**：QCA 是主 Runtime，自研循环取消；团队 LLM Key 取消（改用平台托管 PAT）；自研工作量收敛到「确定性工具层 + 证据校验 + 持久化协调器 + 学习/挑战/比较/影响预测业务模块」。

---

## 1. 总体架构与模块划分

```mermaid
flowchart TB
    subgraph Offline["离线索引管线（本地 Node/TS CLI，开发期运行）"]
        F[repo_fetcher<br>浅克隆/归档下载] --> P[repo_parser<br>tree-sitter 符号+依赖边]
        P --> K[context_packer<br>repomix 打包+token 预算]
        K --> G[artifact_generator<br>QCA 结构化生成 模块卡/图/挑战]
        G --> V[artifact_validator<br>纯代码校验引用/图/schema]
        V --> A[(Repo Knowledge Pack<br>版本化 JSON 工件)]
    end

    subgraph Site["Qoder Sites（运行时）"]
        subgraph FE["前端（React + Vite 静态导出）"]
            UI1[学习地图 React Flow]
            UI2[溯源问答面板 SSE]
            UI3[挑战与进度]
            UI4[项目比较 / 影响预测]
            UI5[源码查看器]
        end
        subgraph FN["app Edge Function（Deno/TS）"]
            COORD[持久化协调器<br>withLock/意图/对账]
            DISPATCH[custom tool 分派<br>requires_action→执行→回填]
            TL[确定性工具层<br>读工件 统一契约]
            EV[证据校验器]
            GEN[QCA 结构化生成 helper]
            BIZ[业务路由<br>判分/进度/搜索/影响/配额]
            CLIENT[官方 cloud-agents.mjs 客户端]
        end
        DB[(平台 Postgres<br>function_backend<br>档案/掌握度/挑战/会话/协调)]
        SEC[QODER_PAT 平台托管<br>GITHUB_PAT 应用 Secret]
    end

    QCA[Qoder Cloud Agents<br>云端 Agent + Session + SSE]

    A -->|构建期打包为静态 JSON| FE
    A -->|只读检索数据| TL
    UI2 -->|SSE| COORD
    COORD --> CLIENT
    GEN --> CLIENT
    CLIENT -->|Bearer QODER_PAT| QCA
    QCA -->|agent.custom_tool_use<br>requires_action| DISPATCH
    DISPATCH --> TL
    TL --> EV
    DISPATCH -->|user.custom_tool_result| CLIENT
    QCA -->|agent.message SSE| EV
    EV -->|投影+校验引用| UI2
    BIZ --> DB
    COORD --> DB
    BIZ --> GEN
    BIZ --> GH[GitHub REST API<br>仅项目搜索]
```

### 1.1 四个模块的职责边界

**① 前端（`web/`，React + Vite + TS）**
- 学习地图：React Flow 自定义节点 = 模块卡（摘要 + 入口文件 + 掌握度着色 + 「发起挑战」按钮）。
- 问答面板：SSE 流式渲染；引用渲染为可点击 chip → 打开源码查看器并高亮对应行。
- 挑战 UI：选择/判断即时判分反馈；开放题展示评语 + 代码证据。
- 项目比较卡、修改影响预测视图、运行指导页。
- 只消费两类数据：静态知识工件（JSON）+ Function 业务 API。**不含任何 Key、不直连 GitHub/QCA。**
- 复用官方浏览器资产 `conversation-stream.mjs` + `sse.mjs` 管理 SSE 读取器生命周期（切换会话/卸载即取消，迟到帧不污染新视图）。

**② 离线索引管线（`pipeline/`，Node/TS CLI）**
- 唯一允许使用原生模块（tree-sitter Node 绑定）与长时间运行的模块。
- 流程：拉取仓库 → tree-sitter 提取符号与 import 依赖边 → repomix 打包（token 计数、敏感信息扫描）→ **QCA 结构化生成**模块知识卡、Mermaid 架构图、挑战题 → **纯代码校验**（引用路径/行号存在、Mermaid 可解析、节点→源码映射可解析、挑战题 schema 与证据锚点合法）→ 输出版本化 `RepoKnowledgePack` JSON。
- 校验失败的工件不发布；生成环节可重跑，校验环节确定性。
- 产物提交进仓库（`artifacts/<repo>/<version>/`），构建期随前端打包。**运行时不需要 GitHub 拉码、不需要解析、不需要代码搜索 API。**
- 生成环节调用 QCA（开发期凭证，见 §4.3），与线上共用同一套提示词与 schema，保证线上/离线行为一致。

**③ Agent 应用后端（`functions/`，单个 `app` Edge Function）**

Runtime 是 QCA，Function 是「应用后端 + 工具执行侧」，**不含自研 LLM 循环**。子模块：
- `coord/`（持久化协调器）：跨 Function 实例的 `withLock(key, cb)`、资源/会话/消息**意图落库**、丢失响应后按元数据**对账**。这是官方对持久化多用户 AI 应用的硬要求（[initialization.md](file:///E:/Qoder/Qoder%20CN/resources/extensions/qoder.sites/dist/plugin/skills/sites-build-agent-app/references/initialization.md)），属自研业务基础设施，**不是 Agent 循环**。
- `dispatch/`（custom tool 分派）：监听 QCA `agent.custom_tool_use` 事件与 `requires_action` 暂停 → 调用确定性工具 → 经 `user.custom_tool_result` 回填（`custom_tool_use_id` = 调用事件 id）。同一轮阻塞的多个结果放在同一 `events` 数组。超时重试前先查会话历史去重。
- `tools/`（确定性工具层）：统一契约（§2.2），全部无状态、只读工件或受控外呼，输出「结论摘要 + 证据引用」。
- `evidence/`（证据校验器）：§2.4 三道防线。
- `qca/`（模型适配层 = QCA 实现）：
  - `generateStructured(schema, prompt)`：单轮 QCA 结构化生成（查询转换、比较卡、开放题判分、教练建议、离线工件生成），解析 + 校验 JSON。**非 Agent 循环**。
  - `coach`：会话编排，复用官方 `cloud-agents.mjs` 客户端 + `ensureCloudResources` helper + SSE 投影。
- `routes/`（业务路由）：挑战判分、掌握度更新、进度读取、GitHub 搜索代理、影响预测、配额控制。
- 平台约束（已核实）：入口 `index.ts` + `Deno.serve`；依赖相对导入、自包含；不能跑 Express/常驻进程；数据库/Storage SDK 由平台注入；官方 `.mjs` 资产复制进 Function 目录相对导入。

**④ 数据层**
- **静态知识工件**（只读）：模块卡、架构图 nodes/edges、符号索引、挑战题库（含标准答案与证据，**答案部分不下发前端**，判分在 Function）。
- **平台 Postgres**（`function_backend` 模式，审核制迁移、平台注入 SDK、租户 RLS）：`learner_profile`、`module_mastery`、`challenge_attempt`、`conversation`/`message`、以及协调器所需的 `resource_binding`/`session_intent`/`message_intent`/`lock_lease`。所有权由 Function 用 `requireUser` 注入的用户上下文强制，不信任浏览器提交的 owner。
- MVP 不引入：向量库、图数据库、Redis、对象 Storage（工件走静态打包足够）。

### 1.2 代码组织（npm workspaces 单仓库）

```
repopilot/
├─ web/              # 前端（React + Vite + React Flow）
├─ functions/        # app Edge Function（coord / dispatch / tools / evidence / qca / routes + 官方 .mjs 资产）
├─ pipeline/         # 离线索引 CLI（tree-sitter + repomix + QCA 生成 + 校验）
├─ packages/schema/  # 共享 zod schema：工具契约、知识工件、挑战题、学习者档案、协调记录
├─ artifacts/        # 预索引产物（版本化 JSON）
└─ docs/
```

`packages/schema` 是四层解耦的锚点：管线产出、Function 消费、前端渲染共用同一套类型，schema 即文档。QCA custom tool 的 `input_schema`（JSON Schema）由工具 zod schema 派生。

---

## 2. 关键实现方式

### 2.1 GitHub 项目搜索与智能比较（P1，薄实现）

- 仅用 `GET /search/repositories`（认证后 30 次/分钟，官方限额已核实）。**不使用代码搜索 API**（10 次/分钟且运行时不需要——检索走本地工件）。
- 流程：用户自然语言 → `generateStructured` 经 QCA 转换为 GitHub 查询限定符（`language:python stars:>1000 topic:cli` 等）→ Function 执行搜索 → 结果缓存（Postgres 表，TTL 24h）→ QCA 对 Top 5 生成比较卡（技术栈/适用场景/学习难度，依据 README 与仓库元数据）。
- 团队 `GITHUB_PAT` 存平台**应用 Secret**（Portal 录入，`prepare_site.secretNames` 声明名称）；客户端封装退避（`x-ratelimit-reset`/`retry-after`）与并发上限。
- 比较卡明确标注「基于 README 与元数据」，不假装读过全部代码——诚实边界也是可信度设计。

### 2.2 工具调用（QCA custom tools + 确定性工具层）

**统一契约**（zod 定义于 `packages/schema`）：

```
Tool {
  name: string
  description: string          # 给模型的用途说明
  inputSchema: ZodSchema       # 参数校验，非法输入直接拒绝；派生 QCA input_schema
  execute(input, ctx): Promise<ToolResult>
}
ToolResult {
  summary: string              # 结论摘要（回传 QCA 进上下文的部分）
  evidence: Citation[]         # { path, startLine, endLine, repoVersion }
  data?: unknown               # 结构化数据（给程序用，不进上下文）
  error?: { code, message }    # 稳定错误码，不泄漏上游原始错误
}
```

**QCA 侧声明**（官方契约，已核实）：每个工具在 Agent `tools` 中以独立条目声明：

```json
{ "type": "custom", "name": "read_source",
  "description": "按路径与行区间读取预索引源码。",
  "input_schema": { "type": "object", "properties": { "...": {} }, "required": ["..."] } }
```

规则：`name/description/input_schema` 必填；`input_schema` 须为 `type:object` 的 JSON Schema；工具名大小写不敏感去重、不得与内置工具（`Bash`/`Read` 等）冲突、`mcp__` 前缀保留；custom tool 不支持 `permission_policy`（由客户端执行）。

**执行闭环**：
1. Agent 决定调用 → 事件流出现 `agent.custom_tool_use`（含 `id`、`name`、`input`）。
2. Session 进入 `idle`，`stop_reason.type = requires_action`，`stop_reason.event_ids` 列出待处理调用。
3. Function `dispatch` 校验参数 → 执行确定性工具 → 证据校验 → 把 `summary + evidence` 序列化为文本 `content`。
4. 经 `user.custom_tool_result`（`custom_tool_use_id` = 调用事件 `id`）回填同一 Session；同一轮多个结果合并到一个 `events` 数组。
5. Agent 基于结果继续推理。超时/丢失响应：**先查会话历史**，若已有匹配该调用 id 的结果则直接续读回复，不重复执行副作用。

**MVP 工具清单**（全部无状态、只读工件或受控外呼）：

| 工具 | 实现 | 说明 |
|---|---|---|
| `get_module_card` | 纯程序 | 读模块知识卡 |
| `search_symbols` | 纯程序 | 符号索引精确/前缀匹配（函数/类名） |
| `search_code` | 纯程序 | 预构建关键词倒排索引 + 命中行上下文 |
| `read_source` | 纯程序 | 按 path+行区间读打包源码（工件内） |
| `get_dependencies` | 纯程序 | tree-sitter 依赖边查询（谁依赖我/我依赖谁） |
| `get_architecture` | 纯程序 | 返回 nodes/edges 摘要 |
| `predict_impact` | 纯程序+QCA | 依赖图遍历候选影响集 + QCA 语义裁剪（§2.5） |
| `search_github` | 程序+QCA | §2.1，仅搜索路由使用 |

设计要点：
- **摘要+引用分离**是未来上下文隔离的关键：子 Agent 只接收 summary+evidence，原始大 payload 留在 data 通道。
- 工具不持有会话状态；ctx 只含 repoVersion、预算计数等只读信息。未来任何子 Agent 可复用同一工具注册表。
- 每请求设最大工具轮数与时长预算（Function 侧计数 + QCA Session 生命周期上限），超限返回已有部分结论并明示。

### 2.3 模型接入（QCA 为唯一推理后端）

- **模型适配层 = QCA 实现**，暴露两类能力：
  - `generateStructured(schema, prompt, opts)`：单轮结构化生成。用于 NL→GitHub 查询、比较卡、开放题判分、教练建议、离线工件生成。返回经 zod 校验的 JSON。**这是结构化生成 utility，不是 Agent 循环。**
  - `coach` 会话编排：复用官方 `createCloudAgentsClient({ origin })` + `ensureCloudResources` + SSE。模型 id 来自 `GET /api/v1/cloud/models` 的启用项，服务端固定配置。
- **认证边界**：
  - 线上：Function 内 `Deno.env.get('QODER_PAT')`（平台托管，**不**进 `secretNames`、**不**经普通 Secret 工具写入、**不**进前端/提示词/Session 环境）。
  - 离线管线：开发期 QCA 凭证（个人 PAT 官方定位「适合个人开发和调试」）。**创建/配置任何凭证前单独向用户确认。**
- API origin 取自 `sites.get_context.runtime.cloudAgents.apiOrigin`（当前账户实测 `https://api.qoder.com.cn`，`configured: true`），**不**用 `sitesOpenApiOrigin` 或文档示例兜底。
- 换模型 = 改服务端配置（QCA 目录内），不改业务代码。未来若需脱离 QCA，替换的是 `qca/` 实现，工具层与证据校验不动（约束①）。

### 2.4 源码证据验证（可信度核心，保留创新）

三道防线，全部纯程序：

1. **生成时校验（离线）**：工件中每条引用（模块卡入口文件、图节点映射、挑战题证据锚点）必须满足：路径存在于该 repoVersion 的文件清单、行号在文件范围内、锚点文本与源码片段一致。不合格工件整体拒绝发布。
2. **回答时校验（在线）**：两处把关——(a) custom tool 回填前，工具产出的 evidence 来自已校验工件；(b) QCA 最终 `agent.message` 投影给前端前，Function 逐条校验结构化引用（同上规则）。无效引用剔除并降级标注；有效引用打「已验证」标记。校验器纯查表，毫秒级。
3. **判分时校验（在线）**：客观题判分是确定性代码比对；开放题由 QCA 依据「题目证据锚点 + 用户答案」评语，评语中的引用同样过第 2 道校验。

前端契约：无有效引用的回答展示「未找到代码依据」提示，而不是编造位置。

### 2.5 修改影响预测 / 二次开发导航（保留创新）

- 形态：「想加 X 功能要动哪些文件」「改这里会影响什么」。
- 实现：`predict_impact` 工具先做**确定性依赖图遍历**（tree-sitter import 边，正向/反向可达集）产出候选影响文件集 → QCA 依据模块卡与源码语义**裁剪与排序**（区分直接影响/间接影响/测试波及）→ 输出带 file:line 证据的影响清单。
- 程序负责事实（可达集），模型负责语义裁剪；影响清单的引用同样过 §2.4 校验。
- 与学习地图联动：影响节点可在地图上高亮，形成「学习进度 + 改动影响」双视图。

### 2.6 学习挑战与掌握度闭环（保留创新）

- 挑战题离线由 QCA 从真实代码生成、经证据校验入库（每仓库 ≥ 8 道，选择/判断为主 + 1–2 开放题）。
- 客观题判分：确定性代码比对（同答案同结果）。开放题：QCA 依据证据锚点评语，引用过校验。
- 掌握度状态机（纯程序，可解释）：`unseen → learning`（打开模块卡或首次答题）；`learning → mastered`（该模块挑战正确率 ≥ 2/3 且至少 2 题）；答错不降级但标记薄弱点。
- 地图节点按掌握度着色，形成学习进度地图；教练建议基于档案（QCA 建议 + 程序数据）。

---

## 3. AI 模型 vs 普通程序分工

原则：**模型负责语义与生成，程序负责事实与裁决。** 模型输出一律经程序校验后才成为产品事实。推理全部经 QCA。

| 能力 | 普通程序 | QCA 模型 |
|---|---|---|
| 仓库拉取/打包/token 计数 | ✓（git、repomix） | — |
| 符号提取、import 依赖边 | ✓（tree-sitter） | — |
| 模块知识卡内容 | 校验引用/schema | ✓ 生成摘要与讲解 |
| 架构图 | Mermaid 解析→nodes/edges、节点映射校验 | ✓ 生成 Mermaid（结构语义） |
| 代码检索 | ✓ 符号索引+关键词倒排 | —（MVP 不用嵌入） |
| 溯源问答 | 工具执行、引用校验、预算控制、协调 | ✓ 推理与组织回答（Agent loop 由 QCA 托管） |
| 自然语言→GitHub 查询 | 执行搜索、缓存、退避 | ✓ 限定符转换（结构化生成） |
| 项目比较卡 | 元数据获取 | ✓ 对比分析（标注依据） |
| 修改影响预测 | ✓ 依赖图可达集 | ✓ 语义裁剪与排序 |
| 挑战题生成 | schema/证据校验、去重 | ✓ 从真实代码出题 |
| 客观题判分 | ✓ 确定性比对 | — |
| 开放题评语 | 引用校验 | ✓ 依据证据评语 |
| 掌握度状态机 | ✓（规则驱动） | — |
| 学习路径建议 | 进度数据组装 | ✓ 教练式建议 |
| 运行指导 | README/脚本文件提取 | ✓ 步骤化讲解 |
| 配额/限流/所有权/协调 | ✓ | — |

---

## 4. Qoder Sites 部署与账户可用条件

### 4.1 平台能力核对（已对照官方文档/插件参考核实）

| 需求 | Sites/QCA 能力 | 结论 |
|---|---|---|
| React 前端 | 静态导出托管（Vite 构建产物） | ✓ |
| 后端 API | 单个 `app` Edge Function，Deno/TS，`Deno.serve`，支持子路由与 SSE | ✓ |
| Python / 常驻进程 / 原生模块 | **不支持** | ✗ → 解析放离线管线 |
| 持久化 | Function backend Postgres（审核制迁移、平台注入 SDK、租户 RLS） | ✓ |
| 用户身份 | Qoder 登录：Gateway 注入用户上下文，Function `requireUser` | ✓ 免自建账号体系 |
| 服务端密钥 | 应用 Secret（Portal 录入，`Deno.env.get`）；`QODER_PAT` 平台托管 | ✓ |
| Agent Runtime | QCA：`qoder` 后端能力自动创建并托管 `QODER_PAT`；custom tools 拉取-回填 | ✓ 主方案 |
| 文件存储 | Storage（签名 URL） | MVP 不需要 |

### 4.2 当前账户实测状态（只读，2026-11-19）

| 项 | 实测值 | 来源 |
|---|---|---|
| 产品 / 区域 / 环境 | `qoder-cn` / `cn` / `prod` | `sites.get_context` |
| Cloud Agents | `configured: true`，`apiOrigin: https://api.qoder.com.cn`，`apiPathPrefix: /api/v1/cloud` | `sites.get_context.runtime.cloudAgents` |
| Sites OpenAPI | `https://openapi.qoder.com.cn`（管理端，与 QCA API 分离） | `sites.get_context.runtime` |
| 桌面端能力 | `secretValueInput: true`（可 Portal 录入 Secret）、`filePreview: true` | `sites.get_context.runtime.host` |
| 现有站点 | **无**（`sites: []`、`developmentSites: []`、`projects: []`） | `get_context` / `list_sites` |
| 订阅计划 / Credits 余额 / backend 配额 | **工具不可读，待确认** | 见 §4.4 |

**结论**：账户层面 Sites 与 QCA 均已配置可用，具备开发条件。尚未创建任何站点；后端开通、PAT 创建、Credits 消耗、公开发布均为**写操作，需单独确认**（§4.4）。

### 4.3 用户免 API Key 与凭证边界

- **线上（访客零配置）**：开启站点 `qoder` 后端能力 → 平台自动为站点所有者创建 Qoder PAT 并托管为服务端 `QODER_PAT` → Function 以之调用 QCA。访客打开站点即用，用量走 Qoder 账号体系。
- **官方推荐表述**（已核实）：「站点可以调用 Qoder Cloud Agents 的 Agent 服务，在访问者操作后执行任务……无需自行接入模型或维护后端。」
- **离线管线**：开发期 QCA 凭证（个人 PAT，官方定位「适合个人开发和调试」）。
- **`QODER_PAT` 纪律**：只在 Function 内读取；不要求用户粘贴 PAT、不改名为应用 Secret、不经普通 Secret 工具写入、不进 `secretNames`、不进前端/提示词/Session 环境。缺失/失效产生安全服务错误，**不**授权私铸令牌、换区域或从 Function 重新分配后端。
- **GITHUB_PAT**：普通应用 Secret，Portal 录入，`secretNames` 声明名称。

### 4.4 需单独确认的写操作（门控清单）

以下操作**本轮不执行**，实施到对应版本时**逐项单独向用户确认**：

| 操作 | 触发版本 | 确认要点 |
|---|---|---|
| 开启 Sites 后端（`ensure_backend`：`qoder` + `database` + `functions`） | V0.3 | 平台将自动创建 Qoder PAT 并托管为 `QODER_PAT`；需明确覆盖「开通 + PAT 创建/使用」的确认 |
| 创建/配置平台 PAT | V0.3 | 同上，与后端开通一并确认；不重复询问同一站点同一用途 |
| 配置离线管线开发期 QCA 凭证 | V0.2 | 个人 PAT 用于开发/调试；确认创建与本地配置方式 |
| 消耗 Credits（真实 QCA 调用） | V0.2 起 | 离线生成与在线问答均消耗 Credits；先小额验证并记录用量 |
| 正式公开发布（`publish_site` + 允许公开访问） | V0.3 起 | 个人计划「任何人都可访问」需点击「允许公开访问」确认 |
| 数据库迁移（建表） | V0.3/V0.4 | 审核制迁移，先 plan 后 apply |

### 4.5 约束驱动的设计（不是妥协，是边界）

- **Edge 无长任务** → 索引全部离线；在线请求只做「查工件 + 有限轮 QCA 调用」，SSE 流式输出，单请求设轮数/时长上限。
- **依赖自包含** → Function 只用纯 TS/JS 依赖 + 官方 `.mjs` 资产；tree-sitter 原生绑定只存在于离线管线。
- **发布预览不执行 Function** → 联调以本地 Deno + Vite 代理为主，发布后用真实站点做主流程验收。
- **成本控制** → Function 内每用户每日配额、每请求最大轮数；预索引仓库之外不开放实时解析。
- **custom tool 往返延迟** → 每次工具调用多一轮「拉取-回填」；工具尽量一次返回充分证据，减少轮数；延迟与 Credits 在 V0.3 实测。

### 4.6 身份与数据所有权

- 浏览地图/阅读工件：匿名可用（公开站点）。
- 保存进度、挑战记录、会话历史：要求 Qoder 登录（401 时前端引导平台登录跳转）。
- Function 以 Gateway 注入的 `user_id` 为准做所有权过滤；忽略浏览器提交的任何 owner 字段。
- **不**在无关用户间共享 Cloud Session 或可写 Environment；无用户数据的 Environment 模板可复用（每 Session 隔离运行时），用户特定状态绑定到该用户/会话。

### 4.7 PoC 定位与合规边界（诚实标注）

- 当前为**评委体验 PoC**：个人计划 Sites 可匿名公开（已核实），平台托管 PAT 支撑访客 AI 调用，满足比赛演示。
- **正式生产合规存在已知矛盾**（已核实，超出当前 PoC 范围，仅记录）：生产级 Service Account 要求 Teams/Enterprise 组织（且须云市场兑换码创建），而企业版 Sites 禁止组织外公开访问；个人 PAT 被官方计费页提示「不建议用于正式生产调度，建议仅用于测试或 POC 验证」。访客调用 QCA 的 Credits 扣费归属官方文档未写明。
- 因此**不**将本架构宣称为已满足大规模商业化生产合规；赛后若转正式运营，再评估企业公开支持或外部 Runtime 迁移（约束①已预留替换点）。

---

## 5. 核心数据模型（schema 即文档，zod 定义）

```
RepoKnowledgePack {
  repo: { owner, name, commit, version }
  files: FileEntry[]                 # path, size, lineCount（引用校验的依据）
  symbols: Symbol[]                  # name, kind, path, line（tree-sitter）
  depEdges: { from, to, kind }[]     # import 依赖（影响预测可达集的依据）
  modules: ModuleCard[]              # id, 摘要, 入口文件引用, 关键符号, 讲解
  graph: { nodes: ModuleNode[], edges }  # 由 Mermaid 解析并校验
  challenges: Challenge[]            # 见下；answer/evidence 仅服务端可见
  searchIndex: { inverted, packedSource }  # 关键词检索与 read_source 数据
  runGuide?: RunGuide                # P1：README/脚本 → 步骤化运行指南
}

Challenge {
  id, moduleId, type: 'choice' | 'judge' | 'open'
  prompt, options?, answer, evidence: Citation[]   # 全部经离线校验
  difficulty
}

LearnerProfile { userId, repoVersion, goals, updatedAt }
ModuleMastery  { userId, moduleId, state: 'unseen'|'learning'|'mastered',
                 attempts, correct, lastAttemptAt }   # 状态机由程序规则驱动
ChallengeAttempt { userId, challengeId, answer, verdict, feedback, at }
Conversation / Message { userId, repoVersion, role, content, citations }

# 持久化协调器（官方 initialization 要求）
ResourceBinding { scope, kind: 'agent'|'environment', configFingerprint,
                  resourceId, pinnedVersion, intentState }
SessionIntent   { userId, appConversationId, cloudSessionId?, bindingRef,
                  lastEventId, intentState }
MessageIntent   { appRequestId, fingerprint, acceptedEventIds[], deliveryOutcome }
LockLease       { key, holder, expiresAt, fencingToken }
```

掌握度规则见 §2.6。协调记录的 `intentState`/`deliveryOutcome` 区分 known/unknown，丢失响应保持 pending 直至对账，**不**因锁过期清除未知意图。

---

## 6. 架构演进约束的落实（对照既定四条）

| 约束 | 本设计的落实 | 未来演进动作 |
|---|---|---|
| ① Core/工具/模型适配/状态解耦 | Runtime=QCA（可替换）；工具层独立目录；模型适配层=`qca/` 实现；状态只在 Postgres；schema 包共享契约 | 脱离 QCA 时替换 `qca/` 实现，工具/证据/业务不动 |
| ② 工具接口标准化、子 Agent 可复用 | 统一 Tool/ToolResult 契约 + 无状态 + 注册表；QCA custom tool `input_schema` 由 zod 派生 | 子 Agent 直接复用同一工具注册表与 custom tool 声明 |
| ③ 预留委派/上下文隔离/共享状态/汇总 | 「摘要+引用」输出约定；LearnerProfile 即共享状态域对象；协调器即共享状态基础设施 | QCA `multiagent` 编排（Coordinator/Advisor）或进程内多 Session；隔离=只传 summary；汇总=合并 ToolResult |
| ④ 暂不实现复杂编排 | 单 QCA Agent + custom tools，无自研编排框架 | 需要时评估 QCA multiagent；按上下文隔离需求拆子 Agent（如检索子 Agent），不按拟人角色拆 |

---

## 7. 风险与对策

| 风险 | 对策 |
|---|---|
| 持久化协调器复杂度（withLock/意图/对账/原子 fencing） | 按官方 initialization 契约实现最小但真实版本；基于 Postgres 租约/意图表 + 原子条件更新；所需原子原语在实现时按平台 SDK 能力核实，缺失则报告依赖并先做独立切片 |
| custom tool 往返延迟 / Session 沙箱开销 | 工具一次返回充分证据减少轮数；V0.3 实测端到端延迟，必要时合并工具 |
| Credits 消耗不可预知 | V0.2 起小额验证并记录每问用量；每用户每日配额 + 全局熔断；模型选 QCA 目录中性价比项 |
| 账户计划配额（Free 仅静态 / backend_sites / PV 限额） | 开通后端时如实核对计划；若 limit=0 仅静态则如实报告，不找配额绕路；限额数值官方未公布，以实测为准 |
| Edge Function 请求时长限制 | 每请求最大工具轮数；SSE 增量输出；超限返回部分结论；Stream 生命周期低于 Function 上限并重连 |
| 工件质量（图/题不准） | 离线校验器硬门禁 + 人工抽检演示仓库；不合格不发布 |
| 平台能力变化 / 锁定 | 部署前按 §4.1 清单逐项复核；约束①预留 `qca/` 替换点；发布预览不执行 Function，主流程验收在真实站点做 |
| 幻觉 | §2.4 三道程序防线；无证据即明示 |
| 生产合规矛盾 | §4.7 诚实标注；PoC 不宣称生产合规；赛后评估 |

---

## 8. 来源

- QCA 概览（无需自建 agent loop）：https://docs.qoder.com/zh/cloud-agents/overview
- QCA Agent 工具配置（custom tools / `requires_action` / `user.custom_tool_result`）：https://docs.qoder.com/zh/cloud-agents/tools
- QCA 发送事件（`user.custom_tool_result` 回传）：https://docs.qoder.com/zh/cloud-agents/api/sessions/events/send
- QCA 计费（个人 PAT 生产警告）：https://docs.qoder.com/zh/cloud-agents/billing
- QCA 个人与企业空间：https://docs.qoder.com/cloud-agents/personal-and-enterprise-spaces
- Service Account Credits 包前提：https://docs.qoder.com/account/enterprise/service-account-credits-pack
- Qoder Sites（公开访问 / 企业限制 / Free 静态 / 访客调用 QCA）：https://docs.qoder.com/zh/qoder/sites
- 本地 Sites 插件技能参考：sites-build-agent-app（SKILL.md / api.md / initialization.md / streaming.md）、sites-building（function-backend.md / environment.md）、sites-hosting（limits.md）。