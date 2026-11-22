# HANDOFF — RepoPilot 当前快照

> 本文件是**跨 agent 交接的唯一状态载体**。每次交接覆盖对应小节，不要新建副本，不要把历史堆在这里（历史进 `docs/PROGRESS.md`）。
> 最后更新：2026-11-22 by Qoder（L6 质量修复闭环：6 张高置信模块卡定向重生成 + learningPath 同步 + L4 待对账项提交；L2 / L2.5 解锁）。

---

## 1. 此刻状态

**版本**：V0.1 已用户验收（`7f1495a`）。V0.2 数据侧检查点 `73f4339`，其后外部 agent 已完成 L1 `b9dcf26` → L6 `19e583e` → L5 `621b315` → L5.5 `6f07993` → L4 `50f43fe`，Qoder 本轮提交定向重生成对账（HEAD，commit 消息含「定向重生成」）。**你的改动以 `git diff HEAD`（即本轮提交之后）为基线理解边界**，工作区应为干净状态。

**三仓库真实 QCA 工件已全部生成**（2026-11-21，非 fixture）：

| 仓库 | commit | 上下文 tokens | modules | 图边 | 挑战题 | learningPath | credits |
|---|---|---|---|---|---|---|---|
| zustand v5.1.0 | `9fed2eb` | 14,003 | 11 | 17 | 12（8 choice / 4 judge） | 11 步 | 5.66 |
| httpie 3.2.4 | `2105caa` | 59,960（跳过 6 文件） | 12 | 39 | 12（10 choice / 2 judge） | 12 步 | 8.57 |
| fastify v5.12.8 | `0c7413a` | 59,746（跳过 2 文件） | 11 | 36 | 11（10 choice / 1 judge） | 11 步 | 7.37 |

模型 `qfmodel`，三仓库均 1 次尝试通过、`finalIssues: []`，初次生成合计 **21.60 credits**；2026-11-22 定向重生成再花 9.07，**账本合计 30.67 credits**（`node scripts/cost-report.mjs` 为准）。工件在 `artifacts/<repo>/<commit>/`，前端数据已同步 `web/public/data/<repo>/`，仓库切换清单 `web/public/data/index.json`。

**L6 质量修复已完成（2026-11-22，Qoder 执行真实局部重生成）**：6 张高置信模块卡定向重跑（zustand `immer-middleware`；httpie `request-items,downloads,sessions-config`；fastify `request-lifecycle,request-reply`），合计 **9.07 credits**，累计账本 21.60 → **30.67**。逐字段核对：只有目标卡的 name/tagline/summary/details/entry/keySymbols 变化，`layer` 全未变，其余段字节级一致；已证实的 4 处错误（S1/S3/S4/S5）在新卡中都不复存在，未单独复核过的 S7/S8 新论断也已源码核实成立。详见 `docs/PROGRESS.md` §12。3 条「措辞可能误导」的待确认项（S2/S6/S9）**按决定不重生成**，避免把本来正确的卡片改差。

**L4 已完成**（commit `50f43fe`）：防线自测用例 9 → **14**，两条新口径（负例必须命中预期防线消息、前置缺失显式 FAIL 不跳过）见 `docs/PROGRESS.md` §11——**给 `validatePack` 加检查时不要改写既有 issue 消息文案**，否则自测会 FAIL。

**L2 / L2.5 现已解锁**：模块卡内容已稳定（layer 未变、模块数与图边数未变），布局与演示坐标不会再因重生成返工。

**V0.2 剩余**：L3 开放题 UI（本地）→ open 题真实生成（归 Qoder，见 §5）→ 用户验收 → V0.2 检查点。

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
- **局部重生成的真实成本不按卡片数线性缩放**。按 modules 段原价折算估的 2.5–3.5 credits 实际花到 **9.07**（zustand 0.71 / httpie 3.98 / fastify 4.38）——局部上下文打包的是「目标卡引用文件的全文 + 直接 import 邻居」，大仓库的邻居文件体积才是计费主体。**报价时按整段 modules 价的一半以上预留**。
- **`--augment` 不会重算已存在的 learningPath**（`index.ts` 里见 `pack.learningPath` 已有就打印「跳过」），所以改了模块卡 `name`/`entry` 之后学习路径步骤的标题与证据仍是旧副本，`--augment` 救不了。本轮用现成的 `buildLearningPath(pack.modules, pack.graph.edges)` 跑一次性脚本重算（脚本在 gitignore 的 `pipeline/.cache/sync-learning-path.ts`，未入库）。**今后若把这条同步固化，应做成 `--augment --force` 或并入 L5.5 合并流程，而不是手写步骤数据**。
- **`scripts/verify/lib.mjs` 冷启动曾直接崩**：Windows + Node ≥ 22 下 `spawn('npm.cmd', …)` 不带 `shell:true` 会抛 `EINVAL`（`.cmd` 的 spawn 加固）。接手方当时 5173 端口已被占用，从没走到这条分支，所以这个缺陷没被发现。已修（`shell: process.platform === 'win32'`，参数全静态无注入面）。**教训：只在"服务已在跑"状态下验证过的脚本，等于没验证过自动起停那条路**。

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
- [ ] httpie / fastify 各补 1–2 道 `open` 挑战题（重生成 challenges 段，约 3–5 credits/仓库；L5.5 只支持 modules 段局部重生成，challenges 段目前只能整段重跑） — Qoder — 阻塞 V0.2 验收项"含开放题"
- [ ] 两个 Qoder 账号的进度隔离验证 — Qoder + 用户 — V0.4
- [x] ~~用 L5.5 对 L6 高置信 6 张模块卡执行真实 `--modules` 局部重生成~~ — 2026-11-22 Qoder 已执行（9.07 credits，三仓库各 1 次调用，结果与源码复核见 `docs/PROGRESS.md` §12）
- [x] ~~工作区 13 个文件未提交真实重生成改动待对账~~（外部 agent L4 轮提出）— 2026-11-22 Qoder 已复核并提交（本轮 commit 见 §1 与 §6）

## 6. 变更

本轮为 **Qoder 执行轮**（真实 QCA 局部重生成 + 对账提交），无本地功能代码新增：

- **真实局部重生成**（L5.5 交付的 `--modules` 首次实跑，三仓库各 1 次调用、均 1 次尝试通过）：zustand `immer-middleware` 0.71 / httpie `request-items,downloads,sessions-config` 3.98 / fastify `request-lifecycle,request-reply` 4.38，合计 9.07 credits。写入 `artifacts/<repo>/<commit>/{pack,public-pack,generation-report}.json` 并同步 `web/public/data/`（共 13 个文件，即外部 agent L4 轮挂在 §5 的待对账项）。
- **learningPath 同步**：zustand 卡 `name` 变更后，用现成 `buildLearningPath()` 跑一次性脚本重算，仅步骤 `s05` 的 title 与 evidence 随卡片更新；脚本留在 gitignore 的 `pipeline/.cache/sync-learning-path.ts`，未入库。
- **`scripts/verify/lib.mjs:161`**：`spawn('npm.cmd', …)` 补 `shell: process.platform === 'win32'`，修掉冷启动 `EINVAL` 崩溃（见 §2 最后一条）。
- **`docs/PROGRESS.md`**：新增 §11（按 L4 提交信息补记该轮台账，外部 agent 当时只写了本文件）与 §12（本轮重生成全过程与逐卡核对结论）。
- 未改 `packages/schema`、web 源码、`pipeline/src/*`、`TASKS.md`；零 SQL、零平台操作、未读 `pipeline/.env`。

## 7. 决策

- **只重生成 6 张高置信卡，3 条待确认项（S2/S6/S9）不动**。局部重生成不是无害操作：一张本来正确的卡可能被改差，而这三条的问题层级是「措辞可能误导」，改写的期望收益低于风险。若用户验收时读到别扭，再单独立项。
- **每仓库一次调用批量传多个 id**，而不是逐卡调用。局部上下文里邻居文件是重复计费的主体，合并调用实测省下的是整段 modules 价的四成左右。
- **learningPath 不同步的问题用一次性脚本解决，不改 CLI、不新增接口**。给 `--augment` 加强制重算开关属接口变更（L5.5 交付物），按硬边界先报备；本轮只需数据正确，脚本用完即弃。若用户希望固化，另派任务实现 `--augment --force`。
- **`lib.mjs` 那一行由 Qoder 直接修**，不另开任务：它是 §3 验证入口本身，且本轮的验收证据依赖它，绕过去等于交付一条没人验证过的命令。
- **L2 / L2.5 判定为解锁**：依据是逐字段 diff 显示 6 张卡的 `layer` 全部未变、模块数与图边数未变（11/17、12/39、11/36），布局分层与演示坐标的输入没动。

## 8. 验证证据

- **改动面**：`git diff --stat` = 13 个文件（9 工件/报告 + 4 前端数据镜像）。逐字段核对：只有 6 张目标卡的 name/tagline/summary/details/entry/keySymbols 变化，`layer` 未变，`repo/files/symbols/depEdges/graph/graphMermaid/challenges/source/learningPath/schemaVersion` 与 HEAD 完全一致；answer-key 未变。
- **6 张新卡全部源码复核**（不只是机器门禁）：S1 不再声称 `replace=true` 原样透传（对照 `src/middleware/immer.ts:78-87` 两分支都走 `produce`）；S3 不再点名 `MultiValueOrderedDict`；S4 删除 `-0/-1` 后缀细节；S5 补上 `sessions/<host>/<name>.json` 层级；S7「preValidation → validateSchema → preHandler → handler」经 `lib/handle-request.js:91/115/137` 证实成立；S8 关于 `Reply` 构造、`buildReply` props+`setPrototypeOf`、`setupResponseListeners` 计时与 onResponse 的论断经 `lib/reply.js:66-78/1024-1049/975-1009` 证实成立。
- **防线自测**：三仓库各 **14/14** exit 0（用例数由 L4 从 9 扩到 14，只增未减）。这 14/14 与外部 agent L4 轮跑的是同一份盘上工件，构成对重生成结果的独立交叉校验。
- **成本对账**：`node scripts/cost-report.mjs` → fastify 11.75 / httpie 12.55 / zustand 6.37，合计 **30.67** = 原 21.60 + 本轮 9.07，attempts 各 2、ctxTokens 与 skipped 明细与报告原文一致。
- **typecheck / build**：pipeline 与 web 双 workspace `tsc --noEmit` 通过；`npm run build --workspace=@repopilot/web` 通过（592.65 kB js）。
- **浏览器回归**：修复后 `npm run verify` **冷启动**（5173 未占用）7/7 脚本、**180/180** 断言、0 FAIL、控制台错误断言 12 组全过；单条 `qca-check.mjs` 冷启动 7/7 且跑完端口自动释放。

## 9. 顺手发现

- **外部 agent 的 L4 轮没往 `docs/PROGRESS.md` 追加台账**（只改了本文件），我按其提交信息补了 §11。建议把「PROGRESS 追加一条」写进 AGENTS.md「完成的定义」，否则版本历史只存在于 git log。
- **`--modules` 只覆盖 modules 段**。open 挑战题要改的是 challenges 段，L5.5 没做那条路径，所以 §5 的 open 题事项仍需整段重跑 challenges（成本更高、且 challenges 段全量重跑会重排题目与答案键）。
- 局部重生成实测花费 ≈ 该仓库 modules 段原价的 55–118%（httpie 3.24→3.98、fastify 3.72→4.38、zustand 2.31→0.71），**报价按整段价算更安全**。
- `web/public/data/pack.json` 仍是 V0.1 的默认仓库双写（`index.ts:117-119`）。L2/L3 若调整数据加载路径，注意这份冗余还在。
- 三仓库 challenges 段的题数与模块覆盖未受本轮影响（12/12/11），但挑战题题干仍引用旧卡片叙述里的措辞；抽查时若发现题干与新卡叙述矛盾，属于 challenges 段问题，不要误判为 modules 重生成没做干净。

## 10. 下一步

- **用户验收 V0.2**（工件质量门现已修复，验收项见 `docs/ROADMAP.md` §2 V0.2 清单）。通过 → Qoder 提交 V0.2 检查点；不过 → 按反馈定位是 modules / challenges / UI 哪一段。
- **可立即派发**：L3 开放题 UI（Qwen 4 Max，规格清楚）；L2 布局泛化与 L2.5 演示模式已解锁（Kimi K3.1 Pro），建议排在 V0.2 验收之后以免与 L3 抢前端文件。
- **仍等门控**：open 题 challenges 段重生成（约 3–5 credits/仓库，需用户确认）；V0.3 平台四步。
- 「等平台侧」现存 3 条未结（V0.3 平台四步、open 题重生成、双账号隔离）。

## 11. 给 Qoder 的记忆更新

- **L6 质量修复已闭环（2026-11-22）**：6 张高置信卡真实局部重生成完成，9.07 credits，累计账本 **30.67**；4 处证实错误已消失，S7/S8 新论断源码复核成立；3 条待确认项按「下行风险高于收益」决定不改。
- **L2 / L2.5 现已解锁**，重生成不再构成返工理由（layer、模块数、图边数均未变）。
- **L5.5 的 `--modules` 首跑验证有效**：合并只动目标卡、其他段字节级保持，防线自测 14/14，成本台账自动记账（attempts 2、calls 追加带 `moduleIds`）。
- **口径：局部重生成成本按整段 modules 价预估**，邻居文件是计费主体，按卡数线性外推会低估一倍。
- **口径：`--augment` 见已有 learningPath 即跳过，无强制重算**；改卡名/入口后学习路径步骤需另行同步（本轮一次性脚本处理，未固化）。
- **口径：`scripts/verify/lib.mjs` 的自动起服务分支现已在冷启动下验证通过**（Windows `spawn` + `.cmd` 需 `shell:true`）。
- **L4 轮的两条新口径必须遵守**（详见 PROGRESS §11）：防线用例恒 14；负例要命中预期防线消息 ⇒ **不要改写 `validatePack` 既有 issue 文案**；前置缺失显式 FAIL ⇒ 不含 learningPath 的 pack 自测必失败，属设计。
