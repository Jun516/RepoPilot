# HANDOFF — RepoPilot 当前快照

> 本文件是**跨 agent 交接的唯一状态载体**。每次交接覆盖对应小节，不要新建副本，不要把历史堆在这里（历史进 `docs/PROGRESS.md`）。
> 最后更新：2026-11-22 by 外部 agent（L4 完成：防线注入用例扩展到多仓库，自测 9→14 例，三仓库全绿）。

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
- [ ] 工作区有 13 个文件的**未提交真实重生成改动**（三仓库 pack/public-pack/generation-report + web/public/data 4 份，indexedAt 2026-11-22T04:19 起），疑似 Qoder 已执行局部重生成但未对账提交 — Qoder + 用户 — 阻塞 V0.2 检查点（外部 agent 按硬边界 7 未触碰未提交）

## 6. 变更

**L4 · 防线注入用例扩展到多仓库**：

- `pipeline/src/validate.ts`：重写 `runSelfTest`——① 负例断言增强：`expectReject` 新增预期防线消息参数，拒绝必须命中对应检查的消息（如「行号越界」「边端点不存在」），只被无关检查顺手拒绝不再算 PASS；② 前置条件缺失（如工件无 learningPath、无 choice 题）时显式输出 `FAIL …前置条件缺失，负例未执行`，删除原 `if (pack.learningPath !== undefined)` 静默跳过分支；③ 新增 5 个负例：架构图幽灵关系边（graph.edges 指向不存在节点）、模块入口越界行号（entry 行号 = lineCount+1000）、挑战题证据幽灵路径、学习路径证据幽灵路径、学习路径证据错误锚点。
- 既有 8 个负例的注入方式与用例名**一字未动**，`validatePack` / `validateMermaidSyntax` 本体零改动，`runSelfTest` 签名不变（index.ts 三处调用点无需改）。
- CLI 收尾输出改为含用例数：`防线自测全部通过（14 例）…`。
- 对照实验脚本 `pipeline/.cache/l4-control.ts`（gitignored，不入库）：内存中删 learningPath 验证负例不被跳过。
- `docs/HANDOFF.md` 更新。未改 schema、web、真实工件、answer-key、既有测试脚本；零 QCA / SQL / 平台操作，未读 `.env`。

## 7. 决策

- **用例数固定 14**（8 既有负例 + 5 新增负例 + 1 正例），与工件形状无关：前置缺失走显式 FAIL 而非减少用例，保证跨仓库、跨轮次用例数可直接对账（9→14，只增不减）。
- **负例命中口径**：PASS 要求 issues 中存在包含预期防线消息的条目；一次注入触发多条 issue（如图幽灵边同时破坏 Mermaid 对账）不影响判定，但预期防线必须在列。这是对断言的增强，不是放宽。
- **五类注入的覆盖映射**（每个仓库工件各自全覆盖）：幽灵路径=模块 entry/挑战 evidence/学习路径 evidence 三处；越界行号=挑战 evidence/模块 entry 两处；错误锚点=挑战 evidence/学习路径 evidence 两处；learningPath 漏覆盖=pop 末步；幽灵关系边=learningPath.relationEdgeIds（既有）+ graph.edges 端点（新增）双路。
- **无 learningPath 的 pack 自测必失败**：这是「负例不许跳过」的设计结果。受影响的只有 legacy zustand fixture 路径（`fixturePack` 不含 learningPath/graphMermaid，且该路径属硬边界 4 禁跑范围）；若将来要复用，先 `--augment` 派生 learningPath 或由 Qoder 另行裁定，**不要为它削弱自测**。
- 新负例全部在 `structuredClone` 副本上注入，不落盘、不写 `artifacts/` 与 `web/public/data/`，无 fixture 冒充 QCA 问题。

## 8. 验证证据

- **typecheck**：`npm run typecheck --workspace=@repopilot/pipeline` 与 `--workspace=@repopilot/web` 均通过（exit 0）。
- **三仓库防线自测**（`npm run validate --workspace=@repopilot/pipeline -- ../artifacts/<repo>/<commit>/pack.json --self-test`）：zustand `9fed2eb` **14/14**、httpie `2105caa` **14/14**、fastify `0c7413a` **14/14**，全部 exit 0；每仓库五类注入逐项 PASS 且拒绝消息命中对应防线（如 httpie「行号越界: httpie/core.py:1298 > 298」、fastify「边端点不存在: server-binding -> ghost-node-injected」）。基线 9/9 → 14/14，用例数只增、断言只增强。
- **不跳过对照实验**：`npx tsx .cache/l4-control.ts`（pipeline/ 下）exit 0——内存中删 httpie 的 learningPath 后，4 个依赖它的负例全部显式 `FAIL …前置条件缺失`，整体 `passed=false`，证明负例不会被静默跳过、不会假绿。
- **验证对象说明**：本轮跑的是**当前盘上工件**，含 Qoder 未提交的真实重生成改动（见 §9）；三份 pack 全量校验均通过（11/12/11 模块）。
- 未改 web 代码，按完成定义不触发 build / 浏览器回归；`scripts/verify/` 与 `cost-report.mjs` 不消费自测输出格式，无需复跑改动。

## 9. 顺手发现

- **工作区有 13 个文件的未提交真实重生成改动**（`git status`：三仓库 pack/public-pack/generation-report + web/public/data 4 份）。zustand 的 immer 卡已重写（S1 修复方向：produce 包装口径更正、entry 改 73-87 行、keySymbols 增 StateCreator），`indexedAt` 2026-11-22T04:19 起，generation-report 有追加调用。**非本轮改动**，按硬边界 7 未触碰未提交，留 Qoder 对账（已记入 §5）。
- `fixturePack`（index.ts legacy zustand fixture 路径）不含 learningPath 与 graphMermaid，在新「不许跳过」口径下该路径自测会显式失败；属设计行为，见 §7 决策。
- `learningPath` 的步骤标题与 evidence 是生成时从旧模块卡派生的副本；L5.5 按验收要求保持该段字节级不变，因此目标卡若改了 name/entry，学习路径不会自动同步。现有校验只验证 evidence 自身有效，不检查它与新卡片是否一致；Qoder 真实重生成后应抽检目标模块对应步骤，是否另设确定性同步任务由用户决定。
- 入库 `three-repo-check` 虽名为全量，实际每仓库只点首题、首步与一次证据跳转，模块卡点击也未覆盖三仓库；L6 按只读边界用内联命令补测，后续可在独立任务中决定是否把这些断言入库。
- **盘上 generation-report 的 contextSkipped 与旧记载不一致**：httpie 现为含 `httpie/ssl_.py` 的 6 条有效路径，fastify 现为 `lib/validation.js` / `lib/wrap-thenable.js`——§2 坑清单与 PROGRESS §10 的旧「路径异常」记载在当前盘上报告里已不存在，留 Qoder 统一口径。本轮未改旧报告或工件。
- 移动端判分全流程仍未覆盖；L6 补充全量实测为桌面 1440×900，移动端沿用入库脚本的溢出/时间轴检查。

## 10. 下一步

- **交给 Qoder**：对账并提交工作区 13 个文件的真实重生成改动（先复核 6 张高置信卡修复质量与其余 3 条待确认项）；提交后复跑三仓库 `validate --self-test`（应为 14/14）+ `npm run verify` + `node scripts/cost-report.mjs`，并抽检目标模块对应 learningPath 步骤。
- 真实局部重生成验收完成前，L2 / L2.5 继续暂停；「等平台侧」共 5 条。
- L4 已完成，后续任务按 TASKS.md 派发（L3 开放题 UI 等本地任务无阻塞）。

## 11. 给 Qoder 的记忆更新

- **L4 已完成**：防线自测固定 **14 例**（8 既有负例 + 5 新增负例 + 1 正例），三仓库真实工件各 14/14 全绿。复跑：`npm run validate --workspace=@repopilot/pipeline -- ../artifacts/<repo>/<commit>/pack.json --self-test`。
- **新口径①（命中防线）**：负例 PASS 必须命中预期防线消息（expectReject 带 expected 参数），被无关检查顺手拒绝会 FAIL「未命中预期防线」。今后给 validatePack 加检查时，别改动既有 issue 消息文案，否则自测会 FAIL。
- **新口径②（不许跳过）**：前置条件缺失显式 FAIL，用例数恒 14。无 learningPath 的 pack（如 legacy fixture 路径）自测必失败——这是设计，不是 bug；需要时先 `--augment`，不要削弱自测。
- **五类注入覆盖映射**：幽灵路径（module entry / challenge evidence / learningPath evidence）、越界行号（challenge evidence / module entry）、错误锚点（challenge evidence / learningPath evidence）、learningPath 漏覆盖（pop 末步）、幽灵关系边（learningPath.relationEdgeIds + graph.edges 端点）。三仓库各自全覆盖，负例均真被拒绝。
- `runSelfTest` 签名与返回形状不变，index.ts 三处调用点、L5.5 合并门禁、`cost-report.mjs`、`scripts/verify/` 均不受影响；`validatePack` 本体零改动。
- 对照实验脚本 `pipeline/.cache/l4-control.ts`（gitignored）可复跑「删 learningPath → 4 负例显式 FAIL」。
- **本轮 commit 只含 `pipeline/src/validate.ts` + `docs/HANDOFF.md`**；工作区 13 个文件的未提交真实重生成改动是 Qoder 侧产物，外部 agent 未触碰，对账提交归 Qoder（§5 第 5 条）。本轮自测证据基于这些盘上最新工件。
