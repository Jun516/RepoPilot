# HANDOFF — RepoPilot 当前快照

> 本文件是**跨 agent 交接的唯一状态载体**。每次交接覆盖对应小节，不要新建副本，不要把历史堆在这里（历史进 `docs/PROGRESS.md`）。
> 最后更新：2026-11-22 by 外部 agent（**V0.2 / L13 密钥泄漏静态扫描**本地交付：build 门禁已挂载，扫描自测 17/17，构建三态 0/1/0，10 脚本 / 261 断言全绿；等 Qoder 独立复核）。

---

## 1. 此刻状态

**版本**：V0.1 已用户验收（`7f1495a`）。V0.2 数据侧检查点 `73f4339`，其后外部 agent 已完成 L1 `b9dcf26` → L6 `19e583e` → L5 `621b315` → L5.5 `6f07993` → L4 `50f43fe` → L3 `c80f92e`，Qoder 在 `0a8d40c` 完成定向重生成对账与 L3 验收。**本轮以 `0a8d40c` 为交接基线完成 L2（边标签落位与走线泛化）**，提交以本轮 git log 为准。

**三仓库真实 QCA 工件已全部生成**（2026-11-21，非 fixture）：

| 仓库 | commit | 上下文 tokens | modules | 图边 | 挑战题 | learningPath | credits |
|---|---|---|---|---|---|---|---|
| zustand v5.1.0 | `9fed2eb` | 14,003 | 11 | 17 | 12（8 choice / 4 judge） | 11 步 | 5.66 |
| httpie 3.2.4 | `2105caa` | 59,960（跳过 6 文件） | 12 | 39 | 12（10 choice / 2 judge） | 12 步 | 8.57 |
| fastify v5.12.8 | `0c7413a` | 59,746（跳过 2 文件） | 11 | 36 | 11（10 choice / 1 judge） | 11 步 | 7.37 |

模型 `qfmodel`，三仓库均 1 次尝试通过、`finalIssues: []`，初次生成合计 **21.60 credits**；2026-11-22 定向重生成再花 9.07，**账本合计 30.67 credits**（`node scripts/cost-report.mjs` 为准）。工件在 `artifacts/<repo>/<commit>/`，前端数据已同步 `web/public/data/<repo>/`，仓库切换清单 `web/public/data/index.json`。

**L6 质量修复已完成（2026-11-22，Qoder 执行真实局部重生成）**：6 张高置信模块卡定向重跑（zustand `immer-middleware`；httpie `request-items,downloads,sessions-config`；fastify `request-lifecycle,request-reply`），合计 **9.07 credits**，累计账本 21.60 → **30.67**。逐字段核对：只有目标卡的 name/tagline/summary/details/entry/keySymbols 变化，`layer` 全未变，其余段字节级一致；已证实的 4 处错误（S1/S3/S4/S5）在新卡中都不复存在，未单独复核过的 S7/S8 新论断也已源码核实成立。详见 `docs/PROGRESS.md` §12。3 条「措辞可能误导」的待确认项（S2/S6/S9）**按决定不重生成**，避免把本来正确的卡片改差。

**L4 已完成**（commit `50f43fe`）：防线自测用例 9 → **14**，两条新口径（负例必须命中预期防线消息、前置缺失显式 FAIL 不跳过）见 `docs/PROGRESS.md` §11——**给 `validatePack` 加检查时不要改写既有 issue 消息文案**，否则自测会 FAIL。

**L2 已完成并经 Qoder 独立复核（`e71d571`）**：层序改为数据驱动（`BAND_ORDER` / `TOUR_ORDER` 硬编码数组已删除），三仓库节点互叠保持 0、标签压节点 7/20/12 全部清零。复核证据见 §8，遗留的标签可读性问题见 §9。

**V0.2 已完成并经用户人工验收（2026-11-22）**：L1–L6 + L2 全部交付并复核，ROADMAP §2 V0.2 五条验收清单逐项达成（见 `docs/PROGRESS.md` §16）。「每仓库 ≥8 题含 1–2 开放题」按已认可偏离执行——真实题全量在工件内（23 道 choice/judge），开放题以 fixture 演示，真实 open 题与 challenges 段重跑一并推到 V0.4。

**L2.5 已完成并经 Qoder 独立复核（2026-11-22，commit `01276c2`）**：新增独立 SVG 等轴测演示视图（`DemoView.tsx` + `isoLayout.ts` + `DemoView.css`），与架构地图并列切换；播放/暂停、逐步/键盘/时间轴导航、真实关系边动画、模块高亮、evidence 源码定位、退出自由地图及移动端均实测通过。复核结论：`git show --stat` 恰好 10 个允许文件、受保护路径零命中；`isoLayout.ts` / `DemoView.tsx` 无任何仓库名或层名特判；未 import `computeLayout`；`package.json` 零新增依赖；新专项 36 项断言为 pack 驱动硬判定。**只验收 zustand，httpie/fastify 未推广（按 TASKS 由用户定）**。**用户已明确表示主观体验评价推迟**，视觉优化列为 L2.7（见 §10）。

**L13 已完成本地交付（2026-11-22，外部 agent）**：新建 `scripts/scan-secrets.mjs` 挂进 web build 之后——命中只报「路径:行号:模式名」并使构建非 0 退出；`.env` 按路径排除、不读内容、不输出路径；拆分构造防自匹配。扫描自测 **17/17**，构建三态实测 exit 0/1/0（注入假 key 真被拒绝），全量回归 10 脚本 / 261 断言不回退。等 Qoder 独立复核。

**主干不变**：V0.2 已验收（检查点 `dbc74e3`）→ V0.2.5 L2.5 已交付并复核（`01276c2`，体验评价推迟为 L2.7）→ **阶段 3 V0.3 本地地基：L13 已交付待复核，其后 L2.7 / L2.6，再 L7**（严格串行，验收不过不进下一版）。`functions/` 目前仍是空目录（只有 `.gitkeep`），V0.3 才启用。

## 2. 坑清单（都是真踩过的，别重复踩）

- **`session.usage` 的 credits 在事件顶层，不是嵌套字段**。读错位置会得到 0 credits 的假账。见 `pipeline/src/qca.ts`。
- **超时后必须 `--resume <sessionId>` 复用会话**，重跑整段等于双倍计费。zustand 首轮 challenges 240s 超时就是靠这个救回来的。
- **大上下文（>30k tokens）自动生成参数已升档**：25 credits 预算 / 25 分钟轮询超时。小仓库维持 5 credits / 10 分钟。别把它调小。
- **`contextSkipped` 是质量风险点**：httpie 跳过 6 个文件（含 `sessions.py` / `uploads.py` / `utils.py`）、fastify 跳过 2 个。这些文件对应的模块卡内容可能缺证据支撑，**抽检时优先看它们**。
- **L6 已证实的后果**：跳过文件确实导致文案出错——S5（`sessions.py` 被跳过 → 工件漏写 `sessions/` 层级）、S4（`downloads.py` → 后缀写成 `-0`，实际首个是 `-1`）、S1（`immer.ts` → 把 `replace=true` 说成原样透传）。**上下文预算砍掉的文件，其模块卡不可信**。
- **`generation-report.contextSkipped` 的路径是有效的**（Qoder 实测：httpie 的 `httpie/ssl_.py`、`sessions.py`、`uploads.py`、`utils.py`、`plugins/builtin.py`、`plugins/manager.py` 与 fastify 的 `lib/validation.js`、`lib/wrap-thenable.js` 在 `.cache` 固定 commit 中均存在）。**L6 报告里的「2 条路径元数据异常」是接手方误读**（他比对的字符串 `httpie/ssl.py`、`lib/http-methods.js` 根本不在报告中），不要据此怀疑 report。
- **`r.ok('…', true)` 这类永真断言会把回归计数变成假账**：Qoder 复核 L2.5 时发现 5 条（`demo-mode-check.mjs:125/148` 新增 2 条，`learningpath-check.mjs:18`、`map-redesign-check.mjs:50/61` 早期遗留 3 条）。它们的判定实际由前面的 `waitForFunction` 兜着，所以**不是漏检**，但「261 断言」里有 5 条永远不会红。已全部改成可判伪的真实表达式并重跑（22/22、28/28、36/36 全绿，证明原判据本来就成立）。**今后写断言禁止占位 `true`**：判定已由 wait 兜住也要写成 `r.ok(label, await page.evaluate(...))`。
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
- **交接文档不是静态快照**：L13 轮进行中 Qoder 提交了复核轮 `a30e0ff`（更新 HANDOFF/PROGRESS），外部 agent 拿着开轮时的旧读取去 Edit 直接 miss。**编辑与提交前必须重读 HANDOFF/PROGRESS 当前全文**；基线若移动，回归证据也要在被提交的那棵树上重跑，别拿旧树的数字当新树证据。

## 3. 验证复跑配方

**L1 已入库，L2 新增第 9 条，L2.5 新增第 10 条**：`scripts/verify/` 下 10 个可复跑回归脚本 + 共享库 `lib.mjs` + 总入口 `run-all.mjs`。`_raw/` 已删除。

```bash
npm run verify                              # 全量：10 脚本 261 项断言（约 4 分钟）
node scripts/verify/qca-check.mjs           # 单条冒烟（zustand，7 项）
node scripts/verify/three-repo-check.mjs    # 三仓库全量 42 项；可传 repo id 只跑部分
node scripts/verify/repo-switch.mjs         # 仓库切换专项 15 项（zustand↔httpie）
node scripts/verify/switch-matrix.mjs       # Fix-1 视图切换矩阵 55 项
node scripts/verify/learningpath-check.mjs  # 导览逐步走完 learningPath 22 项
node scripts/verify/map-redesign-check.mjs  # 分层地图 + 导览交互 28 项
node scripts/verify/demo-mode-check.mjs     # L2.5 独立演示 + 源码联动 + 移动端 36 项
node scripts/verify/layout-overlap-check.mjs # L2 三仓库节点/标签矩形 + httpie 移动端 18 项
node scripts/verify/mobile-overflow-check.mjs # 移动端瞬时溢出（t0/t300/t1200）11 项
node scripts/verify/open-challenge-check.mjs # L3 开放题专项 27 项（桌面 23 + 移动 4）
```

**L13 新增（build 门禁与扫描自测，不是 verify 脚本）**：

```bash
node scripts/scan-secrets.mjs               # 密钥扫描：任意工作目录均可（仓库根按脚本自身位置解析）；命中 exit 1
node scripts/scan-secrets.mjs --self-test   # 扫描防线自测 17 例：同上，工作目录无关
npm run build --workspace=@repopilot/web    # 仓库根：vite build + 扫描门禁；命中只报位置并非 0 退出
```

- 技术栈：`puppeteer-core`（根 devDependency）+ 系统 Edge（不下载 Chromium）。桌面 1440×900、移动 390×844。每条脚本输出 `PASS n/n`，控制台错误必须为 0，FAIL 即 exit 1。
- **dev server 自动启停**：5173 已在跑则复用；没跑则脚本自动起 vite dev 并在结束时结束进程树。
- 环境变量：`RP_EDGE_PATH` 指定 Edge 可执行路径（缺省自动探测常见安装位置）；`RP_BASE_URL` 指定外部前端地址（设置后不自动启停）。脚本内无写死绝对路径。
- 截图输出 `scripts/verify/.shots/`（已 gitignore）。
- **目录敏感**：`npm run verify` 与 `node scripts/cost-report.mjs` 只能在**仓库根**跑（用户实测在 `pipeline/` 下分别报 `Missing script: "verify"` 与 `MODULE_NOT_FOUND`，均非仓库缺陷）；只有 `npm run validate` 的工件路径相对 `pipeline/`。**例外：`scan-secrets.mjs` 工作目录无关**（仓库根按脚本自身位置解析，已在 `pipeline/` 下实测）；但 `npm run build --workspace=@repopilot/web` 仍须在仓库根。
- **断言基准数据驱动**：节点数/题数/步数/模块名/层序全部读真实 `pack.json`，工件重生成后无需改脚本。断言条目以 `docs/PROGRESS.md` V0.1 §3 / V0.2 §6–8 为准，**不要为了让脚本通过而放宽断言**。

## 4. 接口形状归 Qoder 定（"接口在我、实现在他"）

以下三处，**外部 agent 只填实现，不要自创接口**。形状有变动需求先停下报备：

- **进度仓储**（V0.4，L20）：本地用 `localStorage` 实现，但必须实现在一层接口后面。真实 Postgres 表由 Qoder 侧设计。形状草案：`loadProfile(learnerId) / recordAttempt(learnerId, attempt) / getMastery(learnerId, moduleId)`—— learnerId 本地阶段用固定占位，将来换成 Qoder 登录态。
- **持久化协调器**（V0.3，L12）：只做 `withLock(key, fn)` 的**状态机与意图记录逻辑**，锁后端注入（本地用内存 Map 实现）。原子条件更新 SQL 归 Qoder。
- **判分服务**（V0.4，L17）：**权威形状已由 L3 落地并冻结**——`gradeOpen(answer: OpenAnswerRecord | undefined, key: OpenAnswerKeyEntry | undefined, evidence: Citation[]) → OpenVerdict | null`，`OpenVerdict = { status: 'pending' | 'self-assessed', explanation, evidence, selfAssessment }`（`web/src/lib/openChallenges.ts`）。V0.4 服务端判分 Function **必须返回同一形状**，只把 `status` 扩成 `'pending' | 'self-assessed' | 'ai-graded'` 并填真实 explanation，前端不改组件签名。客观题判分同理仍是纯函数，服务端化时签名不变。`answer-key.json` 最终要从前端下发里摘掉，但**在 Qoder 侧 Function 就绪前不要摘**（摘了判分就没数据了）。

## 5. 等平台侧（Qoder 或被用户叫回时处理）

外部 agent 在此追加条目，格式 `- [ ] 事项 — 需要谁 — 阻塞了哪个任务`。

- [ ] V0.3 平台四步：开 Sites 后端 + 平台 PAT、DB 迁移、公开发布、真实 QCA 问答联调 — Qoder — 阻塞 V0.3 后半
- [ ] ~~httpie / fastify 各补 1–2 道 `open` 挑战题~~ — **Qoder 已裁定推迟到 V0.4**，且**用户已于 2026-11-22 明确接受该偏离**（「接受开放题以 fixture 演示过 V0.2、真实 open 题推到 V0.4」），V0.2 验收口径据此判定通过。理由：真实 open 题要同时改 `packages/schema` 的 `ChallengeType`（红线 3）与 `validate.ts` 的答案合法性检查，且 challenges 段只能整段重跑（约 8 credits），会把已人工核对过的 23 道题重排；V0.4 判分服务化时本来就要重做该段。**L3 UI 与判分接口已就绪**（挑战视图「展开开放题示例（fixture）」开关可体验）
- [ ] **open 题契约扩展拍板**：冻结 schema 的 `ChallengeTypeSchema` 枚举只有 choice/judge，真实 open 题进工件前需 Qoder 决定如何加 `open`（及参考答案在 answerKey 中的形状）；前端本地类型已对齐 PublicChallenge 公共字段，届时可平滑迁移 — Qoder — 阻塞上一条（真实 open 题重生成）
- [ ] 两个 Qoder 账号的进度隔离验证 — Qoder + 用户 — V0.4
- [x] ~~用 L5.5 对 L6 高置信 6 张模块卡执行真实 `--modules` 局部重生成~~ — 2026-11-22 Qoder 已执行（9.07 credits，三仓库各 1 次调用，结果与源码复核见 `docs/PROGRESS.md` §12）
- [x] ~~工作区 13 个文件未提交真实重生成改动待对账~~（外部 agent L4 轮提出）— 2026-11-22 Qoder 已复核并提交（本轮 commit 见 §1 与 §6）

## 6. 变更

本轮为 **V0.2 / L13 密钥泄漏静态扫描**，实际起点 `a30e0ff`（派发基线 `01276c2` + Qoder 的 L2.5 复核轮，工作区干净）：

- 新建 `scripts/scan-secrets.mjs`（纯 Node 标准库，零新依赖）：6 类模式（qoder-pat / github-pat / aws-access-key / openai-style-key / generic-secret-assignment / private-key-header）；命中只打印「相对路径:行号:模式名」并 exit 1；`--self-test` 17 例（L4 口径）。
- `web/package.json`：`build` 改为 `vite build && node ../scripts/scan-secrets.mjs`（唯一挂载点改动，根 package.json 未动）。
- `docs/HANDOFF.md`（头部 / §1 / §2 / §3 / §6–§11）、`docs/PROGRESS.md` 追加 §19。
- web/src、schema、pipeline/src、artifacts、web/public/data、既有 verify 脚本零改动；零 QCA、零 SQL、零平台操作，未读 pipeline/.env。

## 7. 决策

- **挂载点选 web/package.json**：任务要求「web build 之后」；workspace 脚本 cwd 在 web/，`../scripts/scan-secrets.mjs` 成立。扫描器用 `import.meta.url` 按自身位置解析仓库根，**扫描本身工作目录无关**（已在 pipeline/ 下实测）。
- **build 门禁语义**：build 成功 = vite build 成功且扫描干净。扫描失败时 dist 已留在盘上但 exit 非 0——这是门禁行为不是缺陷，不要为「修」它把扫描挪到 vite 之前或降级成警告。
- **防自匹配选「拆分构造」**：模式字面量在源码中以拼接片段存在，扫描器自身源码 0 命中（自测第 17 例实证）；文件级扫描另显式排除自身文件作双保险。**不选 fixture 目录方案**：那会把假 key 形态的文件永久留在仓库里制造审计噪音；自测负例全部为内存字符串，文件级用例建在系统临时目录、用后即删，不入库。
- **排除全部按路径/文件名规则，不依赖内容**：目录 node_modules / .git / dist / build / .vite / .deno / coverage / .shots / .cache；锁文件 package-lock.json / yarn.lock / pnpm-lock.yaml；二进制扩展名 + NUL 嗅探。**`.env` / `.env.*`（含 example）按文件名直接跳过，不打开内容，路径不出现在任何输出**（自测用 readFiles 读取清单断言）。artifacts/ 与 web/public/data/ 正常扫。
- **误报控制由自测锁定**：长度阈值（PAT≥8、ghp≥8、AKIA≥12、sk≥16、赋值值≥12）+ 占位豁免（your-/my-/example/placeholder/changeme/redacted/连续 5 个 x/模板与尖括号占位）。真实仓库实测 86 个文本文件 0 命中。
- **输出纪律**：命中原文不进终端、日志、HANDOFF、PROGRESS、commit message；注入测试的假 key 也用随机拼接生成，命令与输出中不出现连续字面量。

## 8. 验证证据

- **扫描自测**：`node scripts/scan-secrets.mjs --self-test` = **17/17**，exit 0。6 类负例全部命中**预期模式名**（真拒绝、非跳过）；4 个真阴性（短前缀 / your- 占位 / example 占位 / 词内前缀）；输出格式与行号、文件级负例、env 未读取、目录/锁排除、两态退出码、自身源码 0 命中。前置缺失显式 FAIL；用例数门禁 ≥17。
- **干净仓库扫描**：`node scripts/scan-secrets.mjs` = **86 个文本文件、0 命中、exit 0**；用 PowerShell 按同一排除规则独立复数 = 86（含 artifacts 13、web 34），覆盖一致无漏扫。
- **构建三态**（仓库根，`npm run build --workspace=@repopilot/web`）：
  - 态 A 干净：vite build 成功（主 JS 618.34 kB 与基线一致）+ `scan-secrets: PASS (86 text files scanned, 0 hits)`，**exit 0**；
  - 态 B 注入：仓库根造未跟踪 `tmp-injected-key.txt`（随机拼接假 PAT），扫描只打印 `tmp-injected-key.txt:1:qoder-pat` 与 `scan-secrets: FAIL 1 hit(s)`，npm **exit 1**；
  - 态 C 移除：删除临时文件后 **exit 0** 恢复；`git status` 只剩本轮改动文件，`git log -- tmp-injected-key.txt` 为空 = 从未进历史。
- **工作目录无关**：`pipeline/` 下跑 `node ..\scripts\scan-secrets.mjs` 同样 PASS 86 文件。
- **全量回归**：`npm run verify` 冷启动 **10/10 脚本、261/261 断言**，exit 0、0 FAIL（在含 `a30e0ff` 诚实化断言的当前树上重跑）。
- **静态与防线**：双 workspace typecheck 通过；zustand / httpie / fastify `npm run validate ... --self-test` 各 **14/14**，负例均真实拒绝、无跳过，用例数未减少。

## 9. 顺手发现

- **交接文档会在轮次中途被 Qoder 更新**：本轮开轮读取的 HANDOFF 是复核前版本，编辑时 Qoder 已提交 `a30e0ff`（5 条永真断言诚实化 + PROGRESS §18），首次 Edit 直接 miss。已重读当前全文再改，并在当前树上重跑全量 verify。**编辑与提交前重读交接文档**应成为固定动作（已入 §2 坑清单）。
- **generic-secret-assignment 理论上可能对散文中的长引号值误报**：三仓库真实工件实测 0 命中；将来工件重生成若引入新证据触发误报，应调阈值/豁免并同步自测，**不许把 artifacts/ 或 web/public/data/ 排除出扫描**。
- 本轮无越界改动。既有发现继续有效（L2.6 标签通道、L2.7 体验评价、mock open 题静态进 bundle、若干旧脚本固定 sleep），均未扩大范围处理。

## 10. 下一步

- **Qoder 独立复核 L13**：重跑 `scan-secrets --self-test`、构建三态（自己注入假 key 验证非 0 退出）、全量 verify，核对 `git show --stat` 恰好 4 个文件。
- **L2.7 演示视图体验优化**（用户推迟的主观评价，含是否推广 httpie/fastify）→ **L2.6 标签通道可读性**，两者仍独立。
- 阶段 3 V0.3 本地地基剩余顺序：L7 → L8 → L9 → L14 → L12 → L10 → L11（L13 已完成）。
- 「等平台侧」现存 **3 条未结**：V0.3 平台四步、双账号隔离、open 题契约扩展；本轮没有新增平台依赖。

## 11. 给 Qoder 的记忆更新

- **L13 已本地交付**：web build = `vite build && node ../scripts/scan-secrets.mjs`；扫描自测 **17/17** 是新防线基线——今后加模式不许减用例数，负例必须命中预期模式名，前置缺失显式 FAIL。
- **扫描输出纪律是硬约束**：命中只报「路径:行号:模式名」；`.env` 按路径排除、不读、不输出；模式字面量必须拆分构造，新增模式先过「自身源码 0 命中」用例。注入测试的假 key 用随机拼接生成，不把连续字面量写进命令/日志/文档。
- **扫描器工作目录无关**（按自身位置解析根），与 verify/cost-report 不同；但 `npm run build --workspace=@repopilot/web` 仍须在仓库根跑。
- **工件重生成后 build 会自动重扫 artifacts/ 与 web/public/data/**；误报时调阈值/豁免并同步自测，不许排除这两个目录、不许把门禁降级成警告换绿灯。
- **交接并发坑**：Qoder 可能在外部 agent 轮次中途更新 HANDOFF/PROGRESS 并提交（本轮 `a30e0ff`）；外部 agent 编辑前须重读当前全文，回归证据要在被提交的树上重跑。
- **L2.5 既有口径不变**：演示坐标/状态边界、数据口径、SMIL 暂停、禁 framer-motion `layout`、第四 tab 移动口径、回归断言禁令（禁止 `r.ok(label, true)` 占位）继续有效，见 PROGRESS §17/§18。
- 平台侧未结事项仍为 3 条；本轮零 QCA、零 SQL、零平台操作，未读 `.env`。
