# HANDOFF — RepoPilot 当前快照

> 本文件是**跨 agent 交接的唯一状态载体**。每次交接覆盖对应小节，不要新建副本，不要把历史堆在这里（历史进 `docs/PROGRESS.md`）。
> 最后更新：2026-11-22 by 外部 agent（L5.5 完成：模块卡局部重生成能力，本地仅 dry-run）。

---

## 1. 此刻状态

**版本**：V0.1 已用户验收（`7f1495a`）。**V0.2 数据侧已完成并提交检查点 `73f4339`**（交接前的干净基线，工作区当时 0 未提交改动）。你的改动请以 `git diff 73f4339` 为基线理解边界。

**三仓库真实 QCA 工件已全部生成**（2026-11-21，非 fixture）：

| 仓库 | commit | 上下文 tokens | modules | 图边 | 挑战题 | learningPath | credits |
|---|---|---|---|---|---|---|---|
| zustand v5.1.0 | `9fed2eb` | 14,003 | 11 | 17 | 12（8 choice / 4 judge） | 11 步 | 5.66 |
| httpie 3.2.4 | `2105caa` | 59,960（跳过 6 文件） | 12 | 39 | 12（10 choice / 2 judge） | 12 步 | 8.57 |
| fastify v5.12.8 | `0c7413a` | 59,746（跳过 2 文件） | 11 | 36 | 11（10 choice / 1 judge） | 11 步 | 7.37 |

模型 `qfmodel`，三仓库均 1 次尝试通过、`finalIssues: []`，合计 **21.60 credits**。工件在 `artifacts/<repo>/<commit>/`，前端数据已同步 `web/public/data/<repo>/`，仓库切换清单 `web/public/data/index.json`。

**V0.2 剩余**：L6 抽检已完成（commit `19e583e`，报告见 `docs/PROGRESS.md` §10）：34 张模块卡 → 9 条可疑项（6 高置信 / 3 待确认）。**Qoder 已独立验证 4 条为真实事实错误**：S1（immer `replace=true` 仍走 produce，非原样透传）、S3（headers 用 `HTTPHeadersDict`/`CIMultiDict`，非 `MultiValueOrderedDict`）、S4（重名后缀首个是 `-1`，不存在 `-0`）、S5（会话路径漏 `sessions/` 层级）。同报告附带的「2 条路径元数据异常」经复核为**误报，已撤回**。

**L5.5 已完成**：`--modules <id,id,...>` 支持目标模块 dry-run、精确 id 集合校验、局部 QCA 生成、原位合并、合并后全量校验与防线自测；真实 QCA 调用仍由 Qoder 执行。本地只用 `--dry-run` 和 `.cache` 中明确标记 `fixture:true` 的临时合并演练自证，未改真实工件。**真实局部重生成完成前，L2 / L2.5 不要开工**——模块卡内容会变，布局与演示坐标会返工。

其余：开放题口径 → 用户验收 → V0.2 检查点。

**主干不变**：V0.2 → V0.3 溯源问答（严格串行，验收不过不进下一版）。`functions/` 目前仍是空目录（只有 `.gitkeep`），V0.3 才启用。

## 2. 坑清单（都是真踩过的，别重复踩）

- **`session.usage` 的 credits 在事件顶层，不是嵌套字段**。读错位置会得到 0 credits 的假账。见 `pipeline/src/qca.ts`。
- **超时后必须 `--resume <sessionId>` 复用会话**，重跑整段等于双倍计费。zustand 首轮 challenges 240s 超时就是靠这个救回来的。
- **大上下文（>30k tokens）自动生成参数已升档**：25 credits 预算 / 25 分钟轮询超时。小仓库维持 5 credits / 10 分钟。别把它调小。
- **`contextSkipped` 是质量风险点**：httpie 跳过 6 个文件（含 `sessions.py` / `uploads.py` / `utils.py`）、fastify 跳过 2 个。这些文件对应的模块卡内容可能缺证据支撑，**抽检时优先看它们**。
- **L6 已证实的后果**：跳过文件确实导致文案出错——S5（`sessions.py` 被跳过 → 工件漏写 `sessions/` 层级）、S4（`downloads.py` → 后缀写成 `-0`，实际首个是 `-1`）、S1（`immer.ts` → 把 `replace=true` 说成原样透传）。**上下文预算砍掉的文件，其模块卡不可信**。
- **`generation-report.contextSkipped` 的路径是有效的**（Qoder 实测：httpie 的 `httpie/ssl_.py`、`sessions.py`、`uploads.py`、`utils.py`、`plugins/builtin.py`、`plugins/manager.py` 与 fastify 的 `lib/validation.js`、`lib/wrap-thenable.js` 在 `.cache` 固定 commit 中均存在）。**L6 报告里的「2 条路径元数据异常」是接手方误读**（他比对的字符串 `httpie/ssl.py`、`lib/http-methods.js` 根本不在报告中），不要据此怀疑 report。
- **接手方报告的次要结论要抽样验证**：L6 的 9 条可疑项里，4 条高置信经源码复核成立（S1/S3/S4/S5），但同报告附带的 2 条"路径异常"是假的。引用其结论前先自己看一眼证据行。
- **framer-motion 11 的 `layout` 属性会阻塞 `AnimatePresence mode="wait"` 的 exit 完成**，症状是切视图后空白。已用"移除题卡 layout"解决（V0.1 Fix-1），别再加回来。
- **`--augment` 安全、`index` 不安全**。前者只补 learningPath 不碰语义层不触发 QCA；后者花 credits，属红线（见 AGENTS.md 硬边界 4）。
- **schema 是三方共用契约**。web 与 pipeline 都直接 import `@repopilot/schema`（`main: ./src/index.ts`，无构建产物）。改它之前先看 AGENTS.md 硬边界 3。
- **Deno 能否消费 npm workspace 包尚未验证**（`functions/` 是 Deno）。这是 V0.3 第一个会炸的未知点，L8 的任务之一就是把它踩出来。
- **挑战题里没有 `open` 类型**（三仓库全 choice/judge）。V0.2 验收口径要"1–2 道开放题"，**补 open 题需要 QCA 重新生成 challenges 段 → 那是 Qoder 侧的活，不要自己手写题目冒充 QCA 产物**。本地能做的只有 UI 与判分接口。

## 3. 验证复跑配方

**L1 已完成入库**：`scripts/verify/` 下 7 个可复跑回归脚本 + 共享库 `lib.mjs` + 总入口 `run-all.mjs`。`_raw/` 已删除（去向见 §6）。

```bash
npm run verify                              # 全量：7 脚本 180 项断言（约 3 分钟）
node scripts/verify/qca-check.mjs           # 单条冒烟（zustand，7 项）
node scripts/verify/three-repo-check.mjs    # 三仓库全量 42 项；可传 repo id 只跑部分
node scripts/verify/repo-switch.mjs         # 仓库切换专项 15 项（zustand↔httpie）
node scripts/verify/switch-matrix.mjs       # Fix-1 视图切换矩阵 55 项
node scripts/verify/learningpath-check.mjs  # 导览逐步走完 learningPath 22 项
node scripts/verify/map-redesign-check.mjs  # 分层地图 + 导览交互 28 项
node scripts/verify/mobile-overflow-check.mjs # 移动端瞬时溢出（t0/t300/t1200）11 项
```

- 技术栈：`puppeteer-core`（根 devDependency）+ 系统 Edge（不下载 Chromium）。桌面 1440×900、移动 390×844。每条脚本输出 `PASS n/n`，控制台错误必须为 0，FAIL 即 exit 1。
- **dev server 自动启停**：5173 已在跑则复用；没跑则脚本自动起 vite dev 并在结束时结束进程树。
- 环境变量：`RP_EDGE_PATH` 指定 Edge 可执行路径（缺省自动探测常见安装位置）；`RP_BASE_URL` 指定外部前端地址（设置后不自动启停）。脚本内无写死绝对路径。
- 截图输出 `scripts/verify/.shots/`（已 gitignore）。
- **断言基准数据驱动**：节点数/题数/步数/模块名/层序全部读真实 `pack.json`，工件重生成后无需改脚本。断言条目以 `docs/PROGRESS.md` V0.1 §3 / V0.2 §6–8 为准，**不要为了让脚本通过而放宽断言**。

## 4. 接口形状归 Qoder 定（"接口在我、实现在他"）

以下三处，**外部 agent 只填实现，不要自创接口**。形状有变动需求先停下报备：

- **进度仓储**（V0.4，L20）：本地用 `localStorage` 实现，但必须实现在一层接口后面。真实 Postgres 表由 Qoder 侧设计。形状草案：`loadProfile(learnerId) / recordAttempt(learnerId, attempt) / getMastery(learnerId, moduleId)`—— learnerId 本地阶段用固定占位，将来换成 Qoder 登录态。
- **持久化协调器**（V0.3，L12）：只做 `withLock(key, fn)` 的**状态机与意图记录逻辑**，锁后端注入（本地用内存 Map 实现）。原子条件更新 SQL 归 Qoder。
- **判分服务**（V0.4，L17）：把 `ChallengesView` 里的客户端判分抽成共享纯函数（输入 answer + answerKey 记录 → 输出 verdict/explanation/evidence），**服务端化时签名不变**，这样前端只换数据来源不换逻辑。`answer-key.json` 最终要从前端下发里摘掉，但**在 Qoder 侧 Function 就绪前不要摘**（摘了判分就没数据了）。

## 5. 等平台侧（Qoder 或被用户叫回时处理）

外部 agent 在此追加条目，格式 `- [ ] 事项 — 需要谁 — 阻塞了哪个任务`。

- [ ] V0.3 平台四步：开 Sites 后端 + 平台 PAT、DB 迁移、公开发布、真实 QCA 问答联调 — Qoder — 阻塞 V0.3 后半
- [ ] 用 L5.5 对 L6 高置信 6 张模块卡执行真实 `--modules` 局部重生成（预估 1–2 credits），并复核其余 3 条待确认项 — Qoder + 用户 — 阻塞 V0.2 工件质量验收
- [ ] httpie / fastify 各补 1–2 道 `open` 挑战题（重生成 challenges 段，约 3–5 credits/仓库） — Qoder — 阻塞 V0.2 验收项"含开放题"
- [ ] 两个 Qoder 账号的进度隔离验证 — Qoder + 用户 — V0.4

## 6. 变更

**L5.5 · 模块卡局部重生成能力**：

- `pipeline/src/generate.ts`：新增局部模块输出 schema、目标模块上下文裁剪与提示词、`dryRunModules`、`mergeModuleCards`、`mergeGenerationReport`、`generateModulesSemantic`。真实生成路径只调用 `purpose=modules`，不会调用 graph/challenges 生成函数。
- `pipeline/src/index.ts`：新增 `--modules <id,id,...>` 参数解析与冲突检查；dry-run 打印目标 id、上下文文件、提示词/上下文 token、跳过文件和 `QCA 请求：0`；真实路径读取既有真实工件与报告，合并通过全量校验和防线自测后才写回。
- 合并按原模块数组顺序原位替换指定 id；返回 id 缺失、额外或重复都会拒绝。未知 id、非 QCA 既有工件、commit 不匹配、既有工件校验失败均明确报错。
- 生成报告保留历史 calls 并追加带 `moduleIds` 的 modules 调用；graph/challenges 历史调用不覆盖。`attempts` / `contextTokens` 累加，跳过与可疑文件去重合并。
- 验证产物仅写入已 gitignore 的 `pipeline/.cache/`；合并演练卡片明确 `fixture:true`，未写入 `artifacts/` 或 `web/public/data/`，未冒充 QCA 新产物。
- 未修改 schema、web、真实工件、answer-key 或既有测试脚本；未执行真实 QCA、SQL 或平台操作。

## 7. 决策

- **上下文范围**：只打包目标卡片 `entry.path` / `keySymbols[].path` 及其直接 import 邻居，不做全仓库 modules 上下文重跑；目标引用文件若因安全检查或预算未入包则直接失败，不生成无证据卡片。
- **token 口径**：dry-run 同时报告源码上下文 tokens 与完整提示词 tokens（含目标约束和过滤后的导出符号索引），后者是本次调用的预估值。
- **局部语义**：QCA 返回的 modules 数组必须与请求 id 集合完全一致；合并只原位替换目标卡片，非目标卡片及 repo/files/symbols/depEdges/graph/graphMermaid/learningPath/challenges/source 全部从既有工件克隆，不重算、不重排。
- **元数据规则**：`generator.semantic` 保持 `qca`，且拒绝把真实 QCA 卡片合并进非 QCA 工件；`generator.deterministic` 不变；合并候选对象使用新的 `indexedAt`，只有全量校验与防线自测通过后才写回，失败时盘上时间戳不变。
- **重试边界**：既有工件先过全量校验；合并后只有目标模块/schema 错误才重试目标模块，出现非目标段错误直接失败，绝不借局部任务重跑其他段。
- **成本台账**：局部调用仍记 `purpose=modules`，附加 `moduleIds` 标识目标；旧 calls 原样保留并追加新调用，因此 L5 的 `cost-report.mjs` 无需修改，graph/challenges 账目不因局部重生成丢失。
- **CLI 边界**：`--modules` 不与 `--all` / `--augment` 同用；`--resume` 只允许 modules 会话。缺值、空 id、重复 id 是用法错误（exit 2），不存在的模块 id 是执行错误（exit 1）。

## 8. 验证证据

- **验收① dry-run 实际输出**：`npm run index --workspace=@repopilot/pipeline -- --repo zustand --modules immer-middleware --dry-run` exit 0；列出目标 `immer-middleware`、2 个上下文文件 `src/middleware/immer.ts` / `src/vanilla.ts`、完整提示词 **2134 tokens**、源码上下文 **1676 tokens**、跳过文件无、`QCA 请求：0`。`pipeline/.cache/zustand/dry-run-modules/meta.json` 同步记录 `qcaRequests: 0`。
- **验收② 合并字节级证据**：系统 Node `v22.23.2` 临时合并演练 **31/31**；10 张非目标卡片逐一 JSON 字节值相等，schemaVersion/repo/files/symbols/depEdges/graph/graphMermaid/learningPath/challenges/source 全部相等，模块顺序不变。`git diff --no-index pipeline/.cache/l5-5-pack-before.json pipeline/.cache/l5-5-pack-after.json` 只有 3 处预期 hunk：`generator.indexedAt`、目标卡 summary 的 `[merge-fixture]` 前缀、目标卡 `fixture:false → true`；没有其他模块卡或其他段 diff。
- **验收③ 合并后校验**：`npm run validate --workspace=@repopilot/pipeline -- .cache/l5-5-pack-after.json --self-test` 通过，11 模块 / 12 挑战 / 16 文件，防线自测 **9/9**（基线同为 9/9，数量未减少）；`npm run typecheck --workspace=@repopilot/pipeline` 与 web workspace 均通过。
- **验收④ 未知 id**：同一 dry-run 命令改传 `--modules not-a-real-module` 实际 **exit 1**，输出 `[modules] 不存在的模块 id: not-a-real-module` 并列出可用 id；没有静默跳过，也未进入 QCA。
- 额外合并断言：历史 generation-report calls 原样保留，只追加 modules，graph/challenges 账目不变；合并未知 id 同样拒绝。
- 未改 web 代码，按完成定义不触发 build / 浏览器回归；零真实 QCA、零 SQL、零平台操作，未读取 `.env`，真实工件与前端数据均未改。

## 9. 顺手发现

- `learningPath` 的步骤标题与 evidence 是生成时从旧模块卡派生的副本；L5.5 按验收要求保持该段字节级不变，因此目标卡若改了 name/entry，学习路径不会自动同步。现有校验只验证 evidence 自身有效，不检查它与新卡片是否一致；Qoder 真实重生成后应抽检目标模块对应步骤，是否另设确定性同步任务由用户决定。
- 入库 `three-repo-check` 虽名为全量，实际每仓库只点首题、首步与一次证据跳转，模块卡点击也未覆盖三仓库；L6 按只读边界用内联命令补测，后续可在独立任务中决定是否把这些断言入库。
- **盘上 generation-report 的 contextSkipped 与旧记载不一致**：httpie 现为含 `httpie/ssl_.py` 的 6 条有效路径，fastify 现为 `lib/validation.js` / `lib/wrap-thenable.js`——§2 坑清单与 PROGRESS §10 的旧「路径异常」记载在当前盘上报告里已不存在，留 Qoder 统一口径。本轮未改旧报告或工件。
- 移动端判分全流程仍未覆盖；L6 补充全量实测为桌面 1440×900，移动端沿用入库脚本的溢出/时间轴检查。

## 10. 下一步

- **交给 Qoder**：按 L6 高置信 6 张卡清单执行真实 `--modules <id,id,...>` 局部重生成；逐仓库只传目标 id，不回退成整段 modules/graph/challenges 重跑。真实调用前可先用相同参数加 `--dry-run` 核对上下文。
- 每次真实局部重生成后：复跑全量 validate + 防线自测、`node scripts/cost-report.mjs` 对账（旧 calls + 新 modules）、`npm run verify` 浏览器回归，并检查目标模块对应的 learningPath 步骤。
- Qoder/用户复核其余 3 条待确认项；真实局部重生成验收完成前，L2 / L2.5 继续暂停。「等平台侧」共 4 条。

## 11. 给 Qoder 的记忆更新

- **L5.5 已完成**：`npm run index --workspace=@repopilot/pipeline -- --repo zustand --modules immer-middleware --dry-run` 可复跑；输出目标 id、目标上下文文件、完整提示词/上下文 tokens 与 `QCA 请求：0`。真实 QCA 局部生成由 Qoder 去掉 `--dry-run` 后执行，外部 agent 未执行。
- 局部上下文 = 目标卡 entry/keySymbols 文件 + 直接 import 邻居；目标引用未入包会失败。QCA 返回 id 集合必须精确匹配，合并按原顺序只替换目标卡，不重算 graph/challenges/learningPath。
- 元数据口径：只允许在 `generator.semantic=qca` 的既有工件上合并；semantic/deterministic 不变，indexedAt 在成功合并候选上刷新且仅校验全部通过后写回。局部生成失败不得覆盖盘上 pack。
- 报告口径：旧 generation-report calls 原样保留，新 modules 调用带 `moduleIds` 追加；attempts/contextTokens 累加，contextSkipped/suspiciousFiles 去重合并。`scripts/cost-report.mjs` 无需修改。
- 本地证据：immer dry-run 2 文件、2134 prompt tokens / 1676 context tokens；临时 fixture 合并演练 31/31，`git diff --no-index` 仅 indexedAt + 目标卡两处字段；合并后全量校验与防线 9/9；未知 id exit 1。
- `learningPath` 不随目标卡自动同步是刻意遵守"其他段字节级不变"的结果，不是漏做整段重跑；真实重生成后需抽检对应步骤，是否新增同步任务由用户另行派发。
- L6 结论未被本轮改变：9 条可疑项（高置信 6 / 待确认 3），S1/S3/S4/S5 已独立证实；真实工件仍保持原样，等待 Qoder 局部重生成。旧 contextSkipped「路径异常」以当前盘上报告为准，待 Qoder 统一文档口径。
