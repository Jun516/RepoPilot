# HANDOFF — RepoPilot 当前快照

> 本文件是**跨 agent 交接的唯一状态载体**。每次交接覆盖对应小节，不要新建副本，不要把历史堆在这里（历史进 `docs/PROGRESS.md`）。
> 最后更新：2026-11-21 by 外部 agent（L1 完成：浏览器验证脚本入库）。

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

**V0.2 剩余**：用户抽检工件质量 → 开放题口径 → mapLayout 泛化 → 多仓库回归 → 用户验收 → V0.2 检查点。任务见 `TASKS.md`。

**主干不变**：V0.2 → V0.3 溯源问答（严格串行，验收不过不进下一版）。`functions/` 目前仍是空目录（只有 `.gitkeep`），V0.3 才启用。

## 2. 坑清单（都是真踩过的，别重复踩）

- **`session.usage` 的 credits 在事件顶层，不是嵌套字段**。读错位置会得到 0 credits 的假账。见 `pipeline/src/qca.ts`。
- **超时后必须 `--resume <sessionId>` 复用会话**，重跑整段等于双倍计费。zustand 首轮 challenges 240s 超时就是靠这个救回来的。
- **大上下文（>30k tokens）自动生成参数已升档**：25 credits 预算 / 25 分钟轮询超时。小仓库维持 5 credits / 10 分钟。别把它调小。
- **`contextSkipped` 是质量风险点**：httpie 跳过 6 个文件（含 `sessions.py` / `uploads.py` / `utils.py`）、fastify 跳过 2 个。这些文件对应的模块卡内容可能缺证据支撑，**抽检时优先看它们**。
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
- [ ] httpie / fastify 各补 1–2 道 `open` 挑战题（重生成 challenges 段，约 3–5 credits/仓库） — Qoder — 阻塞 V0.2 验收项"含开放题"
- [ ] 两个 Qoder 账号的进度隔离验证 — Qoder + 用户 — V0.4

## 6. 变更

**L1 · 浏览器验证脚本入库**（基线 `73f4339`）：

- 新增 `scripts/verify/lib.mjs`（Edge 探测 / 错误收集 / PASS n/n 报告器 / pack 数据读取 / 页面操作 / dev server 自动启停）、`scripts/verify/run-all.mjs`（总入口）。
- 迁入并数据驱动化 6 个回归脚本：`qca-check` / `three-repo-check` / `repo-switch` / `switch-matrix` / `learningpath-check` / `map-redesign-check`。
- 4 个移动端诊断脚本（`overflow-diag` / `mobile-t0-diag` / `mobile-transient-diag` / `mobile-overflow-diag`）整合为带断言的 `mobile-overflow-check.mjs`（诊断输出升级为 11 项断言，含导览滑入动画 t0/t300/t1200 瞬时溢出采样）。
- **删除 4 个废弃脚本**（随 `_raw/` 一并删除）：`dbg-guided.mjs`（导览空白一次性调试，问题已修）、`new-shots.mjs`（纯截图无断言）、`ref-shot.mjs`（外部参考站 designed-to-scale 截图，非本项目回归）、`repro.mjs`（Fix-1 复现脚本，回归已由 switch-matrix 覆盖）。`_raw/` 目录已按任务要求删除。
- 根 `package.json`：新增 devDependency `puppeteer-core@^24` 与 script `verify`；`.gitignore` 新增 `scripts/verify/.shots/`。
- 未改任何 web / pipeline / schema 源码与工件。

## 7. 决策

- puppeteer-core 放**根** devDependencies（脚本属仓库级资产，不进 web/pipeline workspace）。
- Edge 路径：`RP_EDGE_PATH` 环境变量 > 常见安装位置自动探测（x86 / Program Files / LOCALAPPDATA / mac / linux），找不到则报错提示设 env。
- dev server 生命周期：脚本探测 5173，已在跑复用、没跑自动起 vite dev 并在结束 taskkill 进程树；`RP_BASE_URL` 设置后视为外部服务器不自动启停。run-all 统一启停一次，单条脚本独立运行也自足。
- 断言基准一律读真实 pack（数量/模块名/步数/层序/关系边数），替换 fixture 时代写死值（14 题、'Vanilla 核心' 等）；HUD 标题断言取 `pack.repo.name`（httpie 的 name 是 `cli`）。
- `repo-switch` 原用临时仓库 testrepo（已清理）+ fixture 徽标断言，改为真实仓库对 zustand↔httpie（均 QCA），断言语义不变、13→15 项。
- `learningpath-check` 原「首步为核心」宽松断言（title 非空即过）**收紧**为逐字比对模块名，并新增逐步标题比对（12→22 项）。
- `qca-check` 原用 `.react-flow__node` 计全部节点（地图改版后含 4 个 band 节点会误判），改 `.react-flow__node-module` 只计模块节点。
- `map-redesign-check` 层序断言改用 band 节点 `data-id` 的 top 递增（原按 zustand 层名文案找节点），为 L2 泛化铺路。

## 8. 验证证据

- `npm run verify`：**7/7 脚本全绿，合计 180/180 断言，0 控制台错误**——qca-check 7/7、three-repo-check 42/42、repo-switch 15/15、switch-matrix 55/55、learningpath-check 22/22、map-redesign-check 28/28、mobile-overflow-check 11/11。单条 `node scripts/verify/<x>.mjs` 亦逐一跑通。
- `npm run typecheck`：pipeline + web 均通过；`vite build` 通过（js 592.65 kB / gzip 187.82 kB）。
- 防线自测：zustand 真实工件 **9/9** 全绿（命令需带参数，见 §9）。
- 截图样本在 `scripts/verify/.shots/`（gitignore，重跑即生成）。

## 9. 顺手发现

- `AGENTS.md` 的命令清单里 `npm run validate --workspace=@repopilot/pipeline` 缺参数，直接跑会 usage 报错 exit 2。实际用法：`npm run validate --workspace=@repopilot/pipeline -- ../artifacts/zustand/9fed2eb/pack.json --self-test`。未改 AGENTS.md（超 L1 范围）。
- HUD 标题用 `pack.repo.name`，httpie 显示「cli 学习地图」而非「httpie 学习地图」，对用户可能有歧义。未改前端，留产品侧定夺。
- 原始 `three-repo-check` 的移动端只断言溢出与时间轴，未覆盖移动端判分全流程；现有覆盖以 PROGRESS 记录口径为准，未扩断言（超范围）。

## 10. 下一步

- L2（mapLayout 分层规则泛化）：回归保护已就绪——`map-redesign-check`（zustand 不回退）+ `three-repo-check`（三仓库）+ `mobile-overflow-check`；L2 需新增 httpie/fastify 的层带/重叠/交叉断言与前后截图对比。
- L6 抽检可直接复用 `three-repo-check` 全量实测部分。

## 11. 给 Qoder 的记忆更新

- 浏览器回归已入库：`npm run verify`（7 脚本 180 断言）或单条 `node scripts/verify/<x>.mjs`；dev server 自动启停；`RP_EDGE_PATH` / `RP_BASE_URL` 可覆盖；截图在 `scripts/verify/.shots/`（gitignore）。`_raw/` 已删除，不要再引用会话临时目录脚本。
- puppeteer-core 现为根 package.json devDependency（^24），`npm install` 即得。
- 防线自测命令要带工件路径：`npm run validate --workspace=@repopilot/pipeline -- ../artifacts/zustand/9fed2eb/pack.json --self-test`（9/9）。
- 回归断言全部数据驱动读 pack：QCA 重生成工件（如补 open 题）后脚本无需改数量；但 open 题会改变「挑战题数=pack.challenges.length」的构成，L3 的 fixture mock 题**不进 artifacts/public data**，不影响回归。
- HUD 标题 = `pack.repo.name + ' 学习地图'`（httpie → 「cli 学习地图」），断言勿用仓库 id 拼标题。
- 视图切换矩阵的筛选基准 = 前 4 个带挑战题的模块（按 pack.modules 顺序）；若工件模块顺序变化，矩阵筛选随之变化属预期。
