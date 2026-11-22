# HANDOFF — RepoPilot 当前快照

> 本文件是**跨 agent 交接的唯一状态载体**。每次交接覆盖对应小节，不要新建副本，不要把历史堆在这里（历史进 `docs/PROGRESS.md`）。
> 最后更新：2026-11-22 by 外部 agent（L5 完成：生成成本台账脚本化）。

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

**已定修复路线**：走**定向重生成**而非整段重跑 → 依赖新任务 **L5.5**（`--modules` 局部重生成，见 TASKS.md）。L5.5 落地后由 Qoder 只重跑错的 6 张卡（预估 1–2 credits），提示词加"每个论断必须落到具体行号，不确定就少写"。**L5.5 + 重生成完成前，L2 / L2.5 不要开工**——模块卡内容会变，布局与演示坐标会返工。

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
- [ ] L6 的 9 条模块卡可疑项与 2 条 skipped_files 路径异常复核，决定是否重生成对应语义段/报告 — Qoder + 用户 — 阻塞 V0.2 工件质量验收
- [ ] httpie / fastify 各补 1–2 道 `open` 挑战题（重生成 challenges 段，约 3–5 credits/仓库） — Qoder — 阻塞 V0.2 验收项"含开放题"
- [ ] 两个 Qoder 账号的进度隔离验证 — Qoder + 用户 — V0.4

## 6. 变更

**L5 · 生成成本台账脚本化**：

- 新增 `scripts/cost-report.mjs`（只读、零依赖、Node ESM）：读 `artifacts/<repo>/<commit>/generation-report.json`，输出每仓库每段（modules/graph/challenges）credits、上下文 tokens、跳过文件数、attempts、合计的汇总表，附 contextSkipped 路径明细（标注"以报告原文为准，不假定路径存在"）。
- 用法 `node scripts/cost-report.mjs [artifacts目录]`：缺省按脚本位置解析仓库根 `artifacts/`；参数支持相对（按 cwd）与绝对路径；无写死绝对路径。未找到报告或报告解析失败 → 明确报错 exit 1。
- 同一 purpose 多次调用（重试 / resume）按段累加；出现未知 purpose 动态追加列，不静默丢弃。
- 未修改任何 web / pipeline / schema 源码、工件、answer-key 或测试脚本；不触发 QCA / 网络 / SQL / 平台操作。

## 7. 决策

- 台账只消费 `generation-report.json` 的 `calls[].totalCredits` 聚合值——pipeline 已在 `qca.ts` 从 usage 事件**顶层** `total_credits` 聚合（坑清单第 1 条在源头已处理），脚本不重复解析原始事件流，也不读 `.cache/qca-usage.json`。model/sandbox 拆分不在报告里，如需拆分的台账需 Qoder 扩展报告字段（generation-report 非冻结契约，但不自行改）。
- 金额用整数分（`Math.round(x*100)`）累加后格式化为两位小数，避免浮点尾差。
- 数据驱动、无内置期望值：不把 5.66 / 21.60 写死进脚本断言，L5.5 局部重生成后无需改脚本；与手工账核对属验收动作而非脚本职责。
- 坏报告（缺 calls / credits 非有限非负数）明确报错 exit 1，不静默跳过；缺目录同样 exit 1。
- `contextSkipped` 按报告原文输出并标注不假定路径存在，沿用 L6 确立的口径。

## 8. 验证证据

- `node scripts/cost-report.mjs`：3 份报告全部解析成功——zustand **5.66**（2.31/0.35/3.00）、httpie **8.57**（3.24/0.47/4.86）、fastify **7.37**（3.72/0.36/3.29），合计 **21.60**；tokens 14,003/59,960/59,746、跳过 0/6/2、attempts 1/1/1，与 `docs/PROGRESS.md` V0.2 §6/§9 手工账**逐项一致**。
- 冒烟 4/4：外部 cwd 运行 exit 0 且输出不变；相对路径参数 exit 0；不存在目录 exit 1；坏 credits 报告 exit 1（真拒绝，非跳过）。期间修掉一个真 bug：Windows 下 `path.join(cwd, 绝对路径)` 不重置路径，已改 `path.resolve`。
- `npm run typecheck`：pipeline + web 均通过；防线自测 zustand 真实工件 **9/9**。
- 未改 web 代码，按完成定义不触发 build / 浏览器回归；零 QCA、零 SQL、零平台操作、未读取 `.env`。

## 9. 顺手发现

- 入库 `three-repo-check` 虽名为全量，实际每仓库只点首题、首步与一次证据跳转，模块卡点击也未覆盖三仓库；L6 按只读边界用内联命令补测，后续可在独立任务中决定是否把这些断言入库。
- **盘上 generation-report 的 contextSkipped 与旧记载不一致**：httpie 现为含 `httpie/ssl_.py` 的 6 条有效路径，fastify 现为 `lib/validation.js` / `lib/wrap-thenable.js`——§2 坑清单与 PROGRESS §10 记的「`ssl.py` / `lib/http-methods.js` 路径异常」在当前盘上报告里已不存在，报告疑似被平台侧更新过。本轮未改旧文案与工件，留 Qoder 统一口径（此条更新自 L6 的同类发现）。
- 移动端判分全流程仍未覆盖；L6 补充全量实测为桌面 1440×900，移动端沿用入库脚本的溢出/时间轴检查。

## 10. 下一步

- L5 已完成。按已定修复路线，下一条是 **L5.5**（`--modules` 局部重生成，外部 agent 只用 `--dry-run` 自证）→ Qoder 重生成已证实错误的模块卡 → 之后才开工 L2 / L2.5。
- 每次生成 / 局部重生成后复跑 `node scripts/cost-report.mjs` 对账；L5.5 落地后可用它核对"只有目标段 credits 变化、其余段账目不动"。
- Qoder/用户继续核对 PROGRESS §10.5 的 S5/S4/S1 与其余可疑项；「等平台侧」4 条不变。

## 11. 给 Qoder 的记忆更新

- L5 已完成：`scripts/cost-report.mjs` 入库，`node scripts/cost-report.mjs [artifacts目录]` 可复跑；输出与 PROGRESS V0.2 §6/§9 手工账逐项一致（zustand 5.66 / httpie 8.57 / fastify 7.37 / 合计 21.60，2026-11-22 实测）。
- 台账口径：只消费 `calls[].totalCredits`（usage 事件顶层 `total_credits` 的聚合）；同 purpose 多次调用按段累加；金额整数分累加；坏报告 exit 1；**无内置期望 credits**，工件重生成后无需改脚本。
- model/sandbox credits 拆分只在 `pipeline/.cache/qca-usage.json`，不在 generation-report；如需拆分台账请 Qoder 扩展报告字段，外部 agent 不自行改。
- **盘上 contextSkipped 已是有效路径**：httpie 含 `ssl_.py`（6 条），fastify 为 `lib/validation.js` / `lib/wrap-thenable.js`（2 条）；§2 坑清单与 PROGRESS §10 的「路径异常」记载已过时，待 Qoder 统一修正。fastify 跳过清单里没有 `lib/http-methods.js`。
- Windows 坑：`path.join(cwd, 绝对路径)` 不会重置路径，CLI 参数解析要用 `path.resolve`（本脚本已踩过并修复）。
- L6 结论仍然有效：9 条可疑项（高置信 6 / 待确认 3）、「186/186 为只读内联补测口径」、防线自测命令带工件路径、浏览器断言等待 600ms——均未被本轮改变。
