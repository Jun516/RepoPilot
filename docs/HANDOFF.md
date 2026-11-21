# HANDOFF — RepoPilot 当前快照

> 本文件是**跨 agent 交接的唯一状态载体**。每次交接覆盖对应小节，不要新建副本，不要把历史堆在这里（历史进 `docs/PROGRESS.md`）。
> 最后更新：2026-11-21 by 外部 agent（L6 完成：三仓库回归 + 34 张模块卡抽检）。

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

**V0.2 剩余**：L6 抽检已完成（commit `19e583e`，报告见 `docs/PROGRESS.md` §10）：34 张模块卡 → 9 条可疑项（6 高置信 / 3 待确认）。**Qoder 已独立验证 S1（immer `replace=true` 透传）、S4（下载后缀 `-0`）、S5（sessions 层级）三条为真实事实错误**，判定成立。

**已定修复路线**：走**定向重生成**而非整段重跑 → 依赖新任务 **L5.5**（`--modules` 局部重生成，见 TASKS.md）。L5.5 落地后由 Qoder 只重跑错的 6 张卡（预估 1–2 credits），提示词加"每个论断必须落到具体行号，不确定就少写"。**L5.5 + 重生成完成前，L2 / L2.5 不要开工**——模块卡内容会变，布局与演示坐标会返工。

其余：开放题口径 → 用户验收 → V0.2 检查点。

**主干不变**：V0.2 → V0.3 溯源问答（严格串行，验收不过不进下一版）。`functions/` 目前仍是空目录（只有 `.gitkeep`），V0.3 才启用。

## 2. 坑清单（都是真踩过的，别重复踩）

- **`session.usage` 的 credits 在事件顶层，不是嵌套字段**。读错位置会得到 0 credits 的假账。见 `pipeline/src/qca.ts`。
- **超时后必须 `--resume <sessionId>` 复用会话**，重跑整段等于双倍计费。zustand 首轮 challenges 240s 超时就是靠这个救回来的。
- **大上下文（>30k tokens）自动生成参数已升档**：25 credits 预算 / 25 分钟轮询超时。小仓库维持 5 credits / 10 分钟。别把它调小。
- **`contextSkipped` 是质量风险点**：httpie 跳过 6 个文件（含 `sessions.py` / `uploads.py` / `utils.py`）、fastify 跳过 2 个。这些文件对应的模块卡内容可能缺证据支撑，**抽检时优先看它们**。
- **L6 已证实的后果**：跳过文件确实导致文案出错——S5（`sessions.py` 被跳过 → 工件漏写 `sessions/` 层级）、S4（`downloads.py` → 后缀写成 `-0`，实际首个是 `-1`）、S1（`immer.ts` → 把 `replace=true` 说成原样透传）。**上下文预算砍掉的文件，其模块卡不可信**。
- **`generation-report.contextSkipped` 里的路径本身可能不存在**：httpie 记的 `httpie/ssl.py` 实际是 `httpie/ssl_.py`，fastify 记的 `lib/http-methods.js` 在该 commit 中不存在。读这份报告时**不要假定路径有效**（L5 台账与任何后续上下文调整都要注意）。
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

**L6 · 三仓库前端回归 + 全模块质量抽检**：

- `docs/PROGRESS.md` 新增 V0.2 §10：三仓库前端实测、34 张模块卡覆盖表、9 条可疑项、2 条 skipped_files 路径异常、「最可疑 3 项」。
- 每条可疑项均记录模块名、工件原句、上游源码路径:行号与判定理由；高置信 6 条，条件/措辞待确认 3 条。
- 优先核对了 httpie 的 sessions/manager/builtin/uploads/实际 ssl_ 文件，以及 fastify 的 errors 与相关路由方法实现。
- 未修改任何 web / pipeline / schema 源码、pack、answer-key、generation-report 或测试脚本；本文件同步本轮状态。

## 7. 决策

- 质量结论只分「高置信」与「条件/措辞待确认」，后者不冒充已证实错误；所有条目交 Qoder/用户决定，不自行改文案或重生成。
- 抽检源码以 `pipeline/.cache/<repo>` 的固定 commit 为准，三个本地缓存 HEAD 均与工件 commit 一致且工作树干净。
- 入库 `three-repo-check` 的 42 项保留为基线；其未全覆盖的 34 张模块卡、35 道题与 34 个学习步骤，用同一 L1 `lib.mjs` 只读内联命令补测，不在本轮修改测试代码。
- skipped_files 中不存在的路径单独记为元数据异常，不计入模块卡事实错误；httpie 按实际 `ssl_.py` 补核。
- 最终补充通过数只采用按 L1 配方等待 600ms 的完整复跑，等待不足的中间结果全部作废。

## 8. 验证证据

- `npm run verify`：**7/7 脚本、180/180 断言、0 控制台错误**——qca-check 7/7、three-repo-check 42/42、repo-switch 15/15、switch-matrix 55/55、learningpath-check 22/22、map-redesign-check 28/28、mobile-overflow-check 11/11。
- L6 只读补充全量实测：**186/186、0 控制台错误**——zustand 61/61、httpie 65/65、fastify 60/60；覆盖地图 3/3、模块卡 34/34、模块卡源码跳转 34/34、挑战题逐题判分 35/35（题数/完成进度另 6/6）、学习步骤标题与关系边 68/68、退出导览 3/3、错误检查 3/3。
- 质量抽检：34 张模块卡逐张对照真实源码；9 条可疑项（高置信 6 / 待确认 3）与 2 条 skipped_files 路径异常已写入 `docs/PROGRESS.md` V0.2 §10，未修改工件。
- `npm run typecheck`：pipeline + web 均通过；防线自测 zustand 真实工件 **9/9**。未改 web 代码，未触发 build、QCA、SQL 或平台操作。

## 9. 顺手发现

- 入库 `three-repo-check` 虽名为全量，实际每仓库只点首题、首步与一次证据跳转，模块卡点击也未覆盖三仓库；本轮按只读边界用内联命令补测，后续可在独立任务中决定是否把这些断言入库。
- §2 旧坑清单写 httpie 跳过 `utils.py`，generation-report 则写 `ssl.py`，而固定提交实际文件为 `ssl_.py`；本轮未改旧文案，已在 L6 报告记录路径异常，留 Qoder 统一口径。
- 移动端判分全流程仍未覆盖；L6 补充全量实测为桌面 1440×900，移动端沿用入库脚本的溢出/时间轴检查。

## 10. 下一步

- Qoder/用户先核对 `docs/PROGRESS.md` §10.5 的 S5（sessions 路径）、S4（下载重名后缀）、S1（immer replace），再处理其余 6 条与 2 条元数据异常；是否重生成由 Qoder/用户决定。
- 工件质量口径确认后继续 L2（mapLayout 分层规则泛化）；回归沿用 `map-redesign-check` + `three-repo-check` + `mobile-overflow-check`，按需把 L6 补充断言持久化。

## 11. 给 Qoder 的记忆更新

- L6 已完成：报告固定在 `docs/PROGRESS.md` V0.2 §10；入库回归 180/180、只读补充全量 186/186、typecheck 双通过、防线 9/9，均为 2026-11-21 实测。
- 模块卡质量不是全绿：9 条可疑项（高置信 6 / 待确认 3）+ 2 条 skipped_files 路径异常。最可疑为 S5 sessions 路径漏 `sessions` 层、S4 下载后缀误写 `-0`、S1 immer 误写 `replace=true` 原样透传；未经用户确认不要改 pack 或触发 QCA。
- httpie generation-report 的 `httpie/ssl.py` 与 fastify 的 `lib/http-methods.js` 在各自固定 commit 均不存在；httpie 实际 SSL 文件是 `httpie/ssl_.py`。
- `three-repo-check` 的 42 项不是逐模块/逐题/逐步全量；本轮补充覆盖用同一 `lib.mjs` 内联执行且未入库，引用 186/186 时必须说明这一口径。
- 浏览器断言等待时间沿用 L1 配方，模块卡到源码视图等待 600ms；缩短等待造成的中间失败不得记为产品回归。
- 防线自测命令继续带工件路径：`npm run validate --workspace=@repopilot/pipeline -- ../artifacts/zustand/9fed2eb/pack.json --self-test`。
