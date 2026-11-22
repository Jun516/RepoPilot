# HANDOFF — RepoPilot 当前快照

> 本文件是**跨 agent 交接的唯一状态载体**。每次交接覆盖对应小节，不要新建副本，不要把历史堆在这里（历史进 `docs/PROGRESS.md`）。
> 最后更新：2026-11-22 by Qoder（L3 验收通过 + 判分接口形状裁定 + 回归假红修复；V0.2 现只剩用户人工验收）。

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
- **`switch-matrix` 的 `rapid-mash-settled-map` 在全量并跑时会假红**：原实现是连点后 `sleep(900)` 再断言，而 `check` 要求 `opacity === '1'`（入场动画真正收尾）。单跑 3/3 通过、`run-all` 里连续失败——负载下 900ms 不够。已改成轮询完整落定条件（上限 4s，判定式与 `check` 一致，**不是放宽断言**）。**教训：固定 sleep 的动画断言只在单跑时验证过，等于没验证过。**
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
node scripts/verify/open-challenge-check.mjs # L3 开放题 fixture 专项 27 项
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
- **判分服务**（V0.4，L17）：**权威形状已由 L3 落地并冻结**——`gradeOpen(answer: OpenAnswerRecord | undefined, key: OpenAnswerKeyEntry | undefined, evidence: Citation[]) → OpenVerdict | null`，`OpenVerdict = { status: 'pending' | 'self-assessed', explanation, evidence, selfAssessment }`（`web/src/lib/openChallenges.ts`）。V0.4 服务端判分 Function **必须返回同一形状**，只把 `status` 扩成 `'pending' | 'self-assessed' | 'ai-graded'` 并填真实 explanation，前端不改组件签名。客观题判分同理仍是纯函数，服务端化时签名不变。`answer-key.json` 最终要从前端下发里摘掉，但**在 Qoder 侧 Function 就绪前不要摘**（摘了判分就没数据了）。

## 5. 等平台侧（Qoder 或被用户叫回时处理）

外部 agent 在此追加条目，格式 `- [ ] 事项 — 需要谁 — 阻塞了哪个任务`。

- [ ] V0.3 平台四步：开 Sites 后端 + 平台 PAT、DB 迁移、公开发布、真实 QCA 问答联调 — Qoder — 阻塞 V0.3 后半
- [ ] ~~httpie / fastify 各补 1–2 道 `open` 挑战题~~ — **Qoder 已裁定推迟到 V0.4**：真实 open 题要同时改 `packages/schema` 的 `ChallengeType`（红线 3）与 `validate.ts` 的答案合法性检查，且 challenges 段只能整段重跑（约 8 credits），会把已人工核对过的 23 道题重排。V0.4 判分服务化时本来就要重做该段，届时一并进工件。**V0.2 验收口径相应改为「开放题 UI 就绪 + fixture 演示」**，需用户认可这一偏离。。**L3 UI 与判分接口已就绪**（挑战视图「展开开放题示例（fixture）」开关可体验）
- [ ] **open 题契约扩展拍板**：冻结 schema 的 `ChallengeTypeSchema` 枚举只有 choice/judge，真实 open 题进工件前需 Qoder 决定如何加 `open`（及参考答案在 answerKey 中的形状）；前端本地类型已对齐 PublicChallenge 公共字段，届时可平滑迁移 — Qoder — 阻塞上一条（真实 open 题重生成）
- [ ] 两个 Qoder 账号的进度隔离验证 — Qoder + 用户 — V0.4
- [x] ~~用 L5.5 对 L6 高置信 6 张模块卡执行真实 `--modules` 局部重生成~~ — 2026-11-22 Qoder 已执行（9.07 credits，三仓库各 1 次调用，结果与源码复核见 `docs/PROGRESS.md` §12）
- [x] ~~工作区 13 个文件未提交真实重生成改动待对账~~（外部 agent L4 轮提出）— 2026-11-22 Qoder 已复核并提交（本轮 commit 见 §1 与 §6）

## 6. 变更

本轮为 **Qoder 验收轮**（验收 L3 + 修回归假红 + 裁两件接口事项）：

- **`scripts/verify/switch-matrix.mjs:84`**：`rapid-mash-settled-map` 由「固定 sleep(900) 后断言」改为「轮询完整落定条件，上限 4s」。判定式与 `check` 内部完全一致（单层 wrap + `opacity === '1'` + 地图节点数=模块数），断言强度未变。
- **§4 判分服务接口形状已固化**（见 §4）：`gradeOpen(answer, key, evidence) → OpenVerdict | null` 定为权威形状，V0.4 服务端 Function 必须返回同形状、只扩 `status` 枚举。这是豆包在 L3「关键决策」里提请 Qoder 确认的事项，现已拍板。
- **§5 open 题事项已裁定推迟**：不改 `ChallengeType`、不整段重跑 challenges，V0.2 验收口径改为「开放题 UI 就绪 + fixture 演示」。
- **`docs/PROGRESS.md`**：新增 §13（L3 交付与 Qoder 验收证据）。外部 agent 连续两轮（L4、L3）只写 HANDOFF 不写台账，台账由 Qoder 补记。
- 未改 schema、pipeline、真实工件、`web/src` 业务代码；零 QCA、零 SQL、零平台操作、未读 `.env`。

## 7. 决策

- **接受豆包把 open 类型留在 web 本地而不进 schema**。理由：`ChallengeType` 是三方共用契约的 union 成员，加 `'open'` 必须同步改 `validate.ts` 的答案合法性检查与未来 Deno Function；而现在加它没有任何真实数据受益（工件里没有 open 题）。等 V0.4 判分服务化一并做，改动面最小。
- **代价明说**：ROADMAP V0.2 验收项「每仓库 ≥ 8 道挑战题（含 1–2 开放题）」本轮**不满足**，以 fixture 演示替代，需用户认可偏离；不认可则 V0.2 不带病过，改为现在花约 8 credits 整段重跑 challenges。
- **假红按工具缺陷处理，不记为功能回退**：L3 提交后我冷跑两次 `run-all` 都红，但单跑 3/3 绿、且失败态显示地图节点已挂载（`mapNodes:11`）只是动画未收尾——所以是断言时序问题，不是 Fix-1 复发。
- **`gradeOpen` 三参数（evidence 独立于 key）予以保留**：与前端渲染时证据来自题目、答案键来自另一文件的数据分布一致；服务端化时 Function 一次返回同形状即可，不必改回两参数。

## 8. 验证证据

- **L3 改动面**：`git show --stat c80f92e` = 7 文件（`web/src/lib/openChallenges.ts` 269 行新增、`ChallengesView.tsx` +158、`store.ts` +35、`styles.css` +54、`scripts/verify/open-challenge-check.mjs` 160 行新增、`run-all.mjs` +1、`docs/HANDOFF.md`）。`packages/schema` / `pipeline/` / `artifacts/` / `web/public/data` **零命中**；既有 7 个 verify 脚本未被改动（只新增文件与 run-all 挂载一行）——「原 180 项零回退」的说法成立。
- **fixture 边界**：`OpenChallenge.fixture` 与 `OpenAnswerKeyEntry.fixture` 类型为字面量 `true`（编译期不可伪造）；`OPEN_PENDING_EXPLANATION` 是固定文案，明确写「不做本地自动判分…真实 AI 评语将在 V0.4 由服务端判分 Function 提供」，无 AI 伪装。
- **mock 引用真实性（前端无校验器覆盖，Qoder 手工补验）**：一次性脚本 `pipeline/.cache/check-open-fixtures.mjs` 逐条比对 6 道 mock 题的 `path/startLine/endLine/anchor` 与 `pipeline/.cache/<repo>/` 源码及 `pack.files` 行号上界，并核对 `moduleId` 存在——**6/6 命中，0 异常**。
- **回归**：`npm run typecheck --workspace=@repopilot/web` 通过；`npm run build` 通过（604.90 kB js）；防线自测三仓库各 14/14（L3 未动 `validate.ts`）。
- **修复后全量**：`node scripts/verify/run-all.mjs` 冷启动连跑两次 **207/207**（8 脚本，原 180 + open 专项 27）、exit 0、0 FAIL、控制台错误断言全过。修复前同一命令连续两次 206/207，单跑 `switch-matrix` 三次 55/55。

## 9. 顺手发现

- **外部 agent 连续两轮不写 `docs/PROGRESS.md`**（L4、L3 都只改 HANDOFF）。建议把「PROGRESS 追加本轮小节」写进 AGENTS.md 的「完成的定义」，否则版本历史只存在于 git log 与 HANDOFF 的临时小节里。
- **L2 的客观基线已量化（用户看 httpie 地图时反馈"看不清卡"触发）**：一次性脚本 `pipeline/.cache/l2-baseline.mjs`（puppeteer 取真实渲染矩形）实测——**节点互叠 0**（布局数学没问题，`COL_W 300 / NODE_W 252 / ROW_H 170 / NODE_H 124` 天然不重叠），但**连线标签压卡片**：zustand 7/17、httpie 20/39、fastify 12/36 条边的标签矩形与节点矩形相交。所以 L2 的真问题是**边标签落位与走线**，不是分层或重叠；验收要按这个指标量前后。用户截图里那片糊字即此。
- **`open-challenge-check.mjs` 的 27 项断言只覆盖 fixture 开关路径**，真实 open 题进工件后（V0.4）这批断言的基准数据要换成 pack 驱动，否则会变成永真的演示检查。
- mock open 题是**静态 import 进 bundle** 的，生产包里始终带着 6 道演示题（604.90 kB 里含它）。PoC 阶段可接受，V1.0 若要给评委看「真实题」需考虑开关或剔除。
- `run-all` 的负载会让依赖动画收尾的断言变慢，脚本里还有若干固定 `sleep(450/500/600)`（`switch-matrix.mjs:55/64/68/73/82` 附近）。本轮只改了实际假红的那一条，其余没动；若将来再现假红，按同一口径改成有界轮询，**不要改成加大 sleep 或放宽判定**。

## 10. 下一步

- **用户验收 V0.2**（唯一剩余事项）。验收清单与操作路径见本轮 §8 与 `docs/ROADMAP.md` §2 V0.2；需要用户对「开放题以 fixture 演示、真实 open 题推迟 V0.4」这一偏离表态。
- 验收通过 → Qoder 提交 V0.2 检查点 → 派发 **L2 布局泛化**（Kimi K3.1 Pro，验收指标见 §9：标签压节点数 7/20/12 必须显著下降且节点互叠仍为 0，复跑 `node pipeline/.cache/l2-baseline.mjs` 给数）→ **L2.5 演示模式**（同一模型，必须晚于 L2）。
- 阶段 3 V0.3 本地地基顺序不变：L13 → L7 → L8 → L9 → L14 → L12 → L10 → L11。
- 「等平台侧」现存 3 条未结（V0.3 平台四步、双账号隔离、open 题已裁定推迟）。

## 11. 给 Qoder 的记忆更新

- **L3 已验收通过**（`c80f92e`）：open 题类型/判分纯函数在 `web/src/lib/openChallenges.ts`，6 道 mock 题 `fixture:true` 且 evidence 经源码逐条核验；schema/pipeline/工件零改动；`npm run verify` 现为 **8 脚本 / 207 断言**。
- **接口裁定**：`gradeOpen(answer, key, evidence) → {status:'pending'|'self-assessed', explanation, evidence, selfAssessment}` 是 V0.4 判分 Function 的**权威形状**，服务端只扩 `status` 枚举、不改参数与返回键名。
- **契约裁定**：`ChallengeType` **本轮不加 `'open'`**，真实 open 题与 challenges 段重跑、answer-key 下发一起放到 V0.4 做。V0.2 验收口径改为「开放题 UI 就绪 + fixture 演示」。
- **验证工具口径**：动画落定类断言必须轮询完整判定式（含 `opacity === '1'`）且有上限，不接受固定 sleep；`switch-matrix` 的 `rapid-mash-settled-map` 已按此改造，冷跑两次 207/207。
- **交接流程待改**：外部 agent 连续两轮漏写 PROGRESS 台账，下一轮派发前建议在 AGENTS.md「完成的定义」里补一条。
