# HANDOFF — RepoPilot 当前快照

> 本文件是**跨 agent 交接的唯一状态载体**。每次交接覆盖对应小节，不要新建副本，不要把历史堆在这里（历史进 `docs/PROGRESS.md`）。
> 最后更新：2026-11-22 by 豆包（L3 开放题 UI 与判分接口本地闭环：前端本地 fixture + gradeOpen 纯函数 + 27 项专项回归；verify 扩为 8 脚本 / 207 断言）。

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

**V0.2 剩余**：~~L3 开放题 UI（本地）~~ 已完成（本轮 commit）→ open 题真实生成（归 Qoder，见 §5；**需先拍板契约扩展**，冻结 schema 的题型枚举没有 `open`）→ 用户验收 → V0.2 检查点。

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

**L1 已完成入库**：`scripts/verify/` 下 8 个可复跑回归脚本 + 共享库 `lib.mjs` + 总入口 `run-all.mjs`。`_raw/` 已删除（去向见上一轮 §6）。

```bash
npm run verify                              # 全量：8 脚本 207 项断言（约 3 分钟）
node scripts/verify/qca-check.mjs           # 单条冒烟（zustand，7 项）
node scripts/verify/three-repo-check.mjs    # 三仓库全量 42 项；可传 repo id 只跑部分
node scripts/verify/repo-switch.mjs         # 仓库切换专项 15 项（zustand↔httpie）
node scripts/verify/switch-matrix.mjs       # Fix-1 视图切换矩阵 55 项
node scripts/verify/learningpath-check.mjs  # 导览逐步走完 learningPath 22 项
node scripts/verify/map-redesign-check.mjs  # 分层地图 + 导览交互 28 项
node scripts/verify/mobile-overflow-check.mjs # 移动端瞬时溢出（t0/t300/t1200）11 项
node scripts/verify/open-challenge-check.mjs  # L3 开放题专项 27 项（桌面 23 + 移动 4）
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
- [ ] httpie / fastify 各补 1–2 道 `open` 挑战题（重生成 challenges 段，约 3–5 credits/仓库；L5.5 只支持 modules 段局部重生成，challenges 段目前只能整段重跑） — Qoder — 阻塞 V0.2 验收项"含开放题"。**L3 UI 与判分接口已就绪**（挑战视图「展开开放题示例（fixture）」开关可体验）
- [ ] **open 题契约扩展拍板**：冻结 schema 的 `ChallengeTypeSchema` 枚举只有 choice/judge，真实 open 题进工件前需 Qoder 决定如何加 `open`（及参考答案在 answerKey 中的形状）；前端本地类型已对齐 PublicChallenge 公共字段，届时可平滑迁移 — Qoder — 阻塞上一条（真实 open 题重生成）
- [ ] 两个 Qoder 账号的进度隔离验证 — Qoder + 用户 — V0.4
- [x] ~~用 L5.5 对 L6 高置信 6 张模块卡执行真实 `--modules` 局部重生成~~ — 2026-11-22 Qoder 已执行（9.07 credits，三仓库各 1 次调用，结果与源码复核见 `docs/PROGRESS.md` §12）
- [x] ~~工作区 13 个文件未提交真实重生成改动待对账~~（外部 agent L4 轮提出）— 2026-11-22 Qoder 已复核并提交（本轮 commit 见 §1 与 §6）

## 6. 变更

本轮为 **L3 · 开放题（open）UI 与判分接口**（纯前端本地，零 QCA 调用）：

- **新建 `web/src/lib/openChallenges.ts`**：前端本地 `OpenChallenge` / `OpenAnswerKeyEntry` / `OpenAnswerRecord` / `OpenVerdict` 类型（不进 `@schema`）；三仓库各 2 道 mock open 题（`fixture:true`，题干与参考答案手写但逐条对照 `pack.source` 真实源码核实，evidence 原样复用真实工件已校验引用含 anchor/repoVersion）；`gradeOpen(answer, key, evidence)` 判分纯函数（§4 形状，本地仅待评/自评态）。
- **`web/src/store.ts`**：新增 `openFixtureEnabled`（默认 false）/ `openAnswers` 与 `toggleOpenFixture / submitOpen / assessOpen / retryOpen`；切仓库时 `openAnswers` 随 `answers` 一起重置，开关状态保留。真实题的 `answers / answer / retry / isCorrect` 零改动。
- **`web/src/components/ChallengesView.tsx`**：fixture 开关条 + `OpenChallengeCard`（文本作答 → 提交 → 参考答案对照 + 自查要点 → 待评/自评 → 重新作答），跟随模块筛选；全部使用独立 class（`open-challenge-card / open-reference / open-status / open-input` 等），不复用 `.challenge-card / .verdict / .option`。
- **`web/src/styles.css`**：新增开放题样式块（violet 系 fixture 视觉、虚线边框区分真实题卡）。
- **新建 `scripts/verify/open-challenge-check.mjs`**（27 项断言）并挂入 `run-all.mjs`（7 → 8 脚本）。
- 未改 `packages/schema`、`pipeline/`、`artifacts/`、`web/public/data/`、`validate.ts`、`TASKS.md`；零 SQL、零平台操作、未读 `pipeline/.env`、零 QCA 调用；mock 数据只在前端源码里，未写进任何工件目录。

## 7. 决策

- **open 类型定义在 web 本地，不动冻结契约**：`ChallengeTypeSchema` 枚举只有 choice/judge，加 `open` 属契约变更（硬边界 3），已作为「等平台侧」新条目报给 Qoder 拍板；本地类型形状对齐 PublicChallenge 公共字段，契约扩展后可平滑迁移。
- **mock 默认收起 + 独立 class**：既有回归按 `.challenge-card` / `.verdict` / `.filter-pill` 计数与文本断言，open 卡若复用这些 class 会污染 180 项断言；独立 class + 默认收起使原断言面零改动（实测 180/180 不回退）。
- **open 题不计入得分与进度环**：`openAnswers` 与 `answers` 分离存储，score-board / ProgressRing 只统计真实 choice/judge，避免污染 V0.4 掌握度口径。
- **判分接口按 §4 形状做纯函数 `gradeOpen`**：输入 answer 记录 + answerKey 记录（evidence 来自题目作第三参）→ 输出 verdict/explanation/evidence；本地只产出 pending / self-assessed 两态与固定说明文案，无任何自动判分或 AI 评语伪装；V0.4 服务端化时签名不变。
- **mock evidence 原样复用真实 pack 已校验引用**（含 anchor/repoVersion），保证 CitationChip 源码联动真实可跳且「已验证」标识不失实；题干/参考答案虽手写，论断均对照源码核实（vanilla.ts:75-78、persist.ts:182-185、argtypes.py:78-98、base.py:31-46、handle-request.js:106-150、error-handler.js:63-92）。
- **开关状态跨仓库保留、作答切仓库重置**：与真实题 answers 的行为一致；open 卡提交状态在视图切换与收起/展开间保留（store 持久，组件草稿本地）。

## 8. 验证证据

- **typecheck**：pipeline 与 web 双 workspace `tsc --noEmit` 通过。
- **build**：`npm run build --workspace=@repopilot/web` 通过（604.90 kB js，较上轮 +12.25 kB 为 open 数据与 UI）。
- **防线自测**：zustand `npm run validate … --self-test` **14/14** exit 0（未改 validate.ts，用例数不减）。
- **浏览器全量回归**：`npm run verify` **8/8 脚本、207/207 断言**（原 180 项零回退 + open 专项 27 项），0 FAIL，各脚本控制台错误断言全过。
- **open 专项 27 项**（桌面 23 + 移动 4）覆盖：默认收起不污染真实题数/进度环、fixture 标注、空输入禁提交、提交→参考答案对照→待评态、无自动判分伪装（无对错判定文案、输入锁定、明示不自动判分）、自评已掌握/重新作答、证据 chip 跳源码、视图切换与收起展开后状态保留、模块筛选（含无 open 题模块）、切 httpie 后作答重置且新 mock 就位、移动端 390×844 无横向溢出（0px）可完整作答。单条 `node scripts/verify/open-challenge-check.mjs` 亦 27/27。

## 9. 顺手发现

- **fastify 真实挑战题的 evidence 全是整文件区间**（如 `lib/server.js:1-441`、`lib/reply.js:1-1098`），open mock 复用后 chip 也显示整文件区间，定位精度差。建议 Qoder 未来重生成 challenges 段时收窄证据区间（本轮未动）。
- **`web/public/data/pack.json` 仍是 V0.1 的默认仓库双写**（`index.ts:117-119`，沿用上轮记录）。L3 未动数据加载路径；L2/L2.5 若调整注意这份冗余还在。
- **TopBar 进度环与 ChallengesView 得分板各自独立统计答对数**（两处实现同一口径）。未来 open 题若计入掌握度，需先统一这两处统计口径（本轮未动）。

## 10. 下一步

- **用户验收 V0.2**：开放题 UI 可在挑战视图「展开开放题示例（fixture）」开关亲自体验（三仓库各 2 道）；验收项见 `docs/ROADMAP.md` §2。通过 → Qoder 提交 V0.2 检查点；不过 → 按反馈定位是 modules / challenges / UI 哪一段。
- **真实 open 题**：Qoder 先拍板契约扩展（§5 新条目），再整段重生成 challenges（约 3–5 credits/仓库，需用户确认）。
- **可立即派发**：L2 布局泛化 / L2.5 演示模式（已解锁；L3 已提交，不再抢前端文件）。
- 「等平台侧」现存 **4 条**未结（V0.3 平台四步、open 题重生成、open 契约扩展拍板、双账号隔离）。

## 11. 给 Qoder 的记忆更新

- **L3 已闭环（2026-11-22）**：open 题 UI 与判分接口本地完成；mock 为前端本地 fixture（`web/src/lib/openChallenges.ts`，每仓库 2 道，默认收起），不在 artifacts/ 与 web/public/data/；verify 现为 **8 脚本 / 207 断言**。
- **口径：真实 open 题进工件前必须先扩展冻结契约**（`ChallengeTypeSchema` 加 `open` + 参考答案在 answerKey 的形状），由 Qoder 拍板；前端本地类型已对齐 PublicChallenge 公共字段。
- **口径：open 判分接口 = `gradeOpen(answer, key, evidence)` 纯函数**（§4 形状），本地仅 pending/self-assessed 两态 + 固定文案；V0.4 服务端化签名不变，前端只换数据来源。
- **口径：open 作答与 choice/judge 分离存储（`openAnswers`），不计得分与进度环**；切仓库重置、开关保留、视图切换/收起展开保留提交态。
- **坑：回归脚本按 `.challenge-card` / `.verdict` / `.filter-pill` 计数断言**，新增题型或卡片必须用独立 class（open 用 `open-challenge-card` 等），否则 180 项原断言会挂。
- **口径：mock 题 evidence 一律原样复用真实工件已校验引用**（含 anchor/repoVersion），不新造引用；fastify 现有 evidence 为整文件区间，重生成 challenges 时建议收窄。
- **上轮口径继续有效**：防线用例恒 14、不改 `validatePack` 既有 issue 文案；`--augment` 不重算已有 learningPath；局部重生成成本按整段 modules 价预估；账本合计 30.67 credits。
