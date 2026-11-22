# HANDOFF — RepoPilot 当前快照

> 本文件是**跨 agent 交接的唯一状态载体**。每次交接覆盖对应小节，不要新建副本，不要把历史堆在这里（历史进 `docs/PROGRESS.md`）。
> 最后更新：2026-11-22 by Qoder（**L9 已用户实测验收通过**，接手方 commit `865d518`：8 项取证全绿，两条接口裁定落地、五情形各有独立断言、`--allow-net` 未授予。Qoder 另修正了自己清单里一条会假红的判据写法（§2）。下一站 = **L14**，Qwen 4 Max 档。）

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

**L13 已完成并经 Qoder 独立复核（2026-11-22，接手方 commit `d7749b8`）**：`scripts/scan-secrets.mjs` 挂进 web build 之后。复核复现：扫描自测 **17/17**（6 类负例真拒绝且命中预期模式名、4 个真阴性、输出格式无原文泄漏、文件级用例、env 未读取、目录/锁排除、两态退出码、自身源码 0 命中）；构建三态本机重跑 **exit 0 / 1 / 0**（注入随机拼接假 PAT 后 npm 真失败，输出只有 `路径:行号:模式名`，用 `grep -F` 证明命中原文 0 次出现在终端输出里）；干净扫描 **86 文件 0 命中**，与按同一排除规则独立 `find` 复数 87 减去扫描器显式自排除的 1 个完全吻合；`pipeline/` 下跑 `node ../scripts/scan-secrets.mjs` 同样 PASS（工作目录无关成立）；全量 `npm run verify` **10/10 脚本、261/261 断言、exit 0、0 FAIL**；双 typecheck 通过；三仓库防线自测各 14/14。`git show --stat` 恰好 4 个文件，注入的临时文件从未进历史。

**L7 已完成并经用户终端实测验收通过（2026-11-22，接手方 commit `4adaa68`，基线 `2255405`）**：新建 `packages/tools/`，以 `createTools(pack)` 统一提供 `get_module_card` / `search_symbols` / `search_code` / `read_source` / `get_dependencies` / `get_architecture`。复用冻结 schema 的六个输入契约与 `ToolResult` 形状，在新包内补齐各工具输出 zod 契约；全部只读既有工件及 tree-sitter 解析产物，不 import 前端或 pipeline 调用方。三仓库真实工件测试 **33/33**，含 18 个「仓库×工具」契约/确定性子测与全部 **317 条依赖边**的导入语句证据检查；双 workspace + tools typecheck、三仓库防线各 **14/14** 全绿。未改 schema、web、pipeline、artifacts，未做 Deno 结论。

**L7 接口裁定（Qoder，只读代码取证，不涉回归）**：输入复用 `packages/schema/src/index.ts:218-236` 既有六个 `*Input`，输出用 `ToolResultSchema.extend({ data: … })` 收窄，**未自创信封、未动 291 行契约 → 通过**。两条修正已在 L8 落地（见 §6–§8）：① `DeterministicTool.execute` 第二参数由 `unknown` 改为 schema 已有的 `ToolContext`（第一参数保持 `unknown` 是对的——QCA 回传 JSON 必须运行时校验）；② **工具名的权威来源固定为 `ToolNameSchema`**（冻结 schema 里没有该枚举，这是全仓库唯一一份六名字清单），`functions/` 侧没有复制第二份数组，Deno 共享形态与代价见 §7。

**L8 已完成并经用户终端实测验收通过（2026-11-22，接手方 commit `3dd2841`，基线 `0a9ee0a`）**：新建 `@repopilot/evidence`，导出纯函数 `checkCitation(cite, where, pack)`，路径/repoVersion/行界/锚点校验与既有消息逐字不变；pipeline 改为收集该函数返回值。`DeterministicTool.execute` 第二参数已改为 `ToolContext`，输入仍为 `unknown` 且运行时 zod 校验保留；无效上下名单测仅以显式断言绕过静态类型。工具名仍只有 `ToolNameSchema` 一份；稳定错误码目前仍是内部 `string`，未导出联合类型。Deno 2.9.8 的 `check` 与真实 `checkCitation` 调用均在本机通过，原始命令与输出见 §8。

**L8 接口裁定（Qoder，只读 `packages/evidence/src/index.ts` 比对用户贴回的 diff 与 Deno 原始输出）**：
- **语义等价性成立**。五条消息模板逐字一致；三个提前返回点（路径不存在 `:13`、区间倒置 `:20`、行号越界 `:24`）与 **`repoVersion` 不匹配后继续查行界**（`:15-17` 无 return）全部对齐原闭包。最后这条是最容易在抽包时丢的非显然行为——若改成短路，`validatePack` 对同一引用只会报一条，防线口径就变了。
- **Deno 结论比接手方写的更收窄**：evidence 包只有 `import type`（`:1`），运行时**零 npm 依赖、零 zod**；`--node-modules-dir=none` 失败点在 `packages/tools/src/contracts.ts:1` 的 `import { z } from 'zod'`。所以平台侧第 4 条的问题不是「整个 workspace 能否部署」，而是「**zod 这一个依赖在 Sites Function 里怎么带**」。§5 已按此改写。
- **由此定两条 L9 接口形状（接口在我、实现在他）**：① `functions/lib/qca-session.*` 的环核心（会话、事件解析、去重、预算）不许在模块顶层建 fetch 或硬编码注册表，transport、工具注册表、证据校验都以工厂入参注入——这既是离线单测的必需条件，也让「zod 带不进 Sites」时只换装配点、不重写环；② 环里**每轮只校验本轮 `requires_action` 返回的引用**，不做全量批量校验（见 §9 的性能退化）。
- **不改 evidence 的导出面**：`checkCitation` 保持纯函数签名。若将来需要索引化批量校验，属新增导出，先停下报备。

**L9 已完成并经用户终端实测验收通过（2026-11-22，接手方 commit `865d518`，基线 `398c931`）**：新建 `functions/lib/qca-session.ts` / `.fixtures.ts` / `.test.ts`，实现原始 SSE 解析、建会话与 prompt 发送、`agent.custom_tool_use` + `requires_action` 分派、L7 工具执行与 `outputSchema` 复检、本轮证据校验、`user.custom_tool_result` 同轮合并回填、历史去重恢复、迟到帧统计及轮数/时长双预算。transport / 工具注册表 / 证据校验均由工厂入参注入；工具名直接读 `ToolNameSchema`，校验器直接复用 `checkCitation`，未改 evidence 导出面。五类测试使用带事件 id、连接代次与到达顺序的手工契约 fixture，并调用真实 zustand 工件驱动的 L7 工具；没有发起真实网络或 QCA 调用，请求目标地址清单为 `[]`。

**L9 接口裁定（Qoder，只读用户贴回的 §8 原文与测试名清单，不涉回归）**：
- **两条接口形状裁定均已落地**。① `transport` / 工具注册表 / 证据校验全部从 `createQcaSessionRunner` 入参进入，模块内零 fetch、零硬编码 `createTools`；② 校验点只在 `requires_action` 分支且只校验本轮引用——§8 用「校验调用数等于本轮回填引用数、`where` 无重复」来证明没重扫前轮，这个断言形状很好，把「不做全量批量校验」变成了可判伪的数字。`@repopilot/evidence` 的导出面与纯函数签名未动。
- **我原先的疑虑不成立**：`5 passed (2 steps)` 里的 2 steps 是轮数/时长两个预算子测，五个顶层测试名齐备，超时重连与迟到帧各自独立成测。
- **超时重连的断言强度合格**：第二连接发送记录为 `[]` + prompt 逐字一致 + 工具只执行一次。这条防的是重复计费，是 L9 唯一真金白银的价值；如果他只断言「重连后拿到了结果」就会打回。
- **一处 Qoder 清单缺陷（不是交付缺陷）**：第 2 条判据我写成「`findstr allow-net` 无输出即通过」，但 HANDOFF 里有三行**禁止式表述**（「不要添加 `--allow-net`」等），全文级关键词搜索必然命中 → 假红。判据应限定在命令行本身，已记进 §2。
- **真实链路仍归 Qoder**：本地 fixture 通过不代表真实 SSE 分页/重连细节通过；§5 第 4 条（zod 在 Sites Function 的部署形态）与真实 transport 装配未结，不能被本地绿灯替代。

**主干不变**：V0.2 已验收（检查点 `dbc74e3`）→ V0.2.5 L2.5 已交付并复核（`01276c2`，体验评价推迟为 L2.7）→ L13 已交付并复核（`d7749b8`）→ L7 已交付并验收（`4adaa68`）→ L8 已交付并验收（`3dd2841`）→ **L9 已交付并验收（`865d518`）**。下一站 = **L14**，其后 L12 → L10 → L11；**L2.7 已定档 L12 之后、L10 之前（用户 2026-11-22 裁定）**，L2.6 顺序无关可插空。`functions/` 原有 `.gitkeep` 保留，L9 只新增三个文件；真实 SSE transport 装配、Sites 部署与 QCA 联调未做，仍归 Qoder。Deno 2.9.8 已装在本机（`%USERPROFILE%\.deno\bin\deno.exe`，不在 PATH，见 §3）。

**关于 L17**：用户 2026-11-22 问「L13 之后是否直接进 L17」——**不是**。L17（判分逻辑服务端化预备）在 TASKS.md 属「储备（未派发）」段，前置条件是 **V0.3 联调通过 + Function 骨架定型**，两者都在 Qoder 平台侧（阶段 4）之后；现在派发动作等于让接手方自创接口，违反 HANDOFF §4「接口在我、实现在他」。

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
- **Deno 本地可消费 npm workspace 的 TS 源入口，但依赖当前安装形态**：Deno 2.9.8 在仓库根经 `npm install --ignore-scripts` 生成 `@repopilot/*` junction 后，`deno check` / `deno run --cached-only` 均可直接解析 `main: ./src/index.ts`，无需构建产物；实际调用 `checkCitation` 与读取 `ToolNameSchema` 已通过。`--node-modules-dir=none --cached-only` 则在 tools 的 `zod` 解析处失败，所以**本地通过 ≠ functions 单独部署通过**；Sites 是否保留根 `node_modules` 必须平台确认，不能靠推断。**Qoder 收紧**：失败点只有 `packages/tools/src/contracts.ts:1` 的 `import { z } from 'zod'`，`@repopilot/evidence` 因只有 `import type` 而运行时零依赖——风险面是「zod 怎么带」而不是「整个 workspace 能不能部署」。
- **Deno 已装在本机但不在 PATH**（L8 用户授权安装）：可执行文件在 `%USERPROFILE%\.deno\bin\deno.exe`，cmd 里直接敲 `deno` 会报「不是内部或外部命令」，这不是仓库缺陷。取证与单测命令一律写全路径形式（见 §3）。
- **把闭包抽成共享函数时，最容易丢的是「哪几条检查不短路」**：`checkCitation` 里 `repoVersion` 不匹配后仍继续查行界，而路径不存在/区间倒置/行号越界三条各自 `return`。只比对消息文案是否逐字一致发现不了这种差异——要按原闭包的 `return` 位置逐行对齐，并确认负例断言的是「报几条」而不只是「报了什么」。
- **挑战题里没有 `open` 类型**（三仓库全 choice/judge）。V0.2 验收口径要"1–2 道开放题"，**补 open 题需要 QCA 重新生成 challenges 段 → 那是 Qoder 侧的活，不要自己手写题目冒充 QCA 产物**。本地能做的只有 UI 与判分接口。
- **局部重生成的真实成本不按卡片数线性缩放**。按 modules 段原价折算估的 2.5–3.5 credits 实际花到 **9.07**（zustand 0.71 / httpie 3.98 / fastify 4.38）——局部上下文打包的是「目标卡引用文件的全文 + 直接 import 邻居」，大仓库的邻居文件体积才是计费主体。**报价时按整段 modules 价的一半以上预留**。
- **`--augment` 不会重算已存在的 learningPath**（`index.ts` 里见 `pack.learningPath` 已有就打印「跳过」），所以改了模块卡 `name`/`entry` 之后学习路径步骤的标题与证据仍是旧副本，`--augment` 救不了。本轮用现成的 `buildLearningPath(pack.modules, pack.graph.edges)` 跑一次性脚本重算（脚本在 gitignore 的 `pipeline/.cache/sync-learning-path.ts`，未入库）。**今后若把这条同步固化，应做成 `--augment --force` 或并入 L5.5 合并流程，而不是手写步骤数据**。
- **`switch-matrix` 的 `rapid-mash-settled-map` 在全量并跑时会假红**：原实现是连点后 `sleep(900)` 再断言，而 `check` 要求 `opacity === '1'`（入场动画真正收尾）。单跑 3/3 通过、`run-all` 里连续失败——负载下 900ms 不够。已改成轮询完整落定条件（上限 4s，判定式与 `check` 一致，**不是放宽断言**）。**教训：固定 sleep 的动画断言只在单跑时验证过，等于没验证过。**
- **`scripts/verify/lib.mjs` 冷启动曾直接崩**：Windows + Node ≥ 22 下 `spawn('npm.cmd', …)` 不带 `shell:true` 会抛 `EINVAL`（`.cmd` 的 spawn 加固）。接手方当时 5173 端口已被占用，从没走到这条分支，所以这个缺陷没被发现。已修（`shell: process.platform === 'win32'`，参数全静态无注入面）。**教训：只在"服务已在跑"状态下验证过的脚本，等于没验证过自动起停那条路**。
- **交接文档不是静态快照**：L13 轮进行中 Qoder 提交了复核轮 `a30e0ff`（更新 HANDOFF/PROGRESS），外部 agent 拿着开轮时的旧读取去 Edit 直接 miss。**编辑与提交前必须重读 HANDOFF/PROGRESS 当前全文**；基线若移动，回归证据也要在被提交的那棵树上重跑，别拿旧树的数字当新树证据。
- **复核 `npm run verify` 时不要接 `tail`**（Qoder 本轮自己踩的）：每条脚本的 `PASS n/n` 在各自输出段里，截尾后只剩最后一条与汇总，「261/261」这个对外数字就变成无法自证的转述。要么重定向到文件再 `grep -oE "^PASS [0-9]+/[0-9]+$"` 求和，要么完整读输出。**汇总里的「10/10 脚本 exit 0」不等于断言数没减**。
- **不要从截图转述 commit hash**（L7 验收轮 Qoder 踩的）：接手方汇报里的 `4adaa68` 被 Qoder 读成 `4adaaa68` 并写进清单，用户照跑直接「不存在」。**取证清单里的 hash 一律让用户自己取**：第一条命令写 `git log --oneline -3`，后续条目引用「本轮 commit」而不是字面量。短 hash 长度也会变（7 位 vs 8 位），肉眼抄最不可靠。
- **给用户的取证命令必须是 Windows cmd 原生**：用户终端是 cmd，`grep` / `sed` / `awk` / heredoc 一律报「不是内部或外部命令」（L7 轮实测）。用 `findstr /N /R "^export"`、`findstr /N /I /C:"317" /C:"deepEqual"`、反斜杠路径；`git` / `npm` / `node` 本身跨 shell 可直抄。HANDOFF §3 登记的命令是 bash 形态，**照抄给用户必失败**，转写时换 shell 而不是换内容。
- **验收分工已变更（2026-11-22 用户裁定）**：回归取证、范围核对这类审核**由用户在终端执行**，Qoder 只出「命令 + 预期 + 红旗条件」清单，不再代跑并汇报"复核通过"。Qoder 保留的是**只读裁接口形状/契约越界**，且证据由用户贴过来。本轮 L7 即按此口径验收。
- **`DepEdge` 没有导入语句行号**：冻结契约只有 `from/to/kind/typeOnly`，工具层必须从工件 `source` 反查真实 import/reexport/require 语句；找不到就省略该条 `citation`，**禁止拿文件首行或模块入口冒充依赖证据**。当前三仓库 317 条边全部能定位，未来解析器支持新语句形式时要同步扩测试。
- **`createTools(pack)` 会解析完整工件并建立源码倒排索引**：同一仓库应由 dispatch 复用一个注册表，不要每次工具调用都重新 `createTools`；它只做只读派生，不持有会话状态。
- **QCA 只接收 `summary + evidence`，`data` 给程序用**：所以 `read_source` 的实际源码、`search_code` 的命中行等必须进 `summary`，不能只放在 `data` 里让模型看不到。
- **重连去重必须同时看 prompt 与 `custom_tool_use_id`**：只按「已经发过 prompt」去重会在 tool_result 响应丢失时重复执行工具；L9 先合并历史中的调用与结果，再决定是否补发，恢复流本身不新增发送。
- **Deno 离线证据是三条一起成立**：命令带 `--cached-only`、不授予 `--allow-net`、fixture transport 的请求目标地址清单为 `[]`。只写 `--cached-only` 能证明未拉远程模块，但不能替代网络权限与运行时空清单。
- **取证清单的判据要限定命中范围，不能做全文级关键词搜索**（L9 轮 Qoder 自己写的判据假红）：我写「`findstr /I /C:"allow-net" docs\HANDOFF.md` 无输出即通过」，结果命中 3 行——全是**禁止式表述**（「不要添加 `--allow-net`」「未授予 `--allow-net`」）。文档里凡是写过"不许 X"的地方，搜 X 必命中。正确写法：判据限定在**命令行本身**（只看命令块 / 只跑命令看有没有报权限错），或把判据写成「命中的行必须是禁止/未授予的表述」。**给用户数数的命令，先想一遍"正确状态会不会也命中"。**
- **`--allow-net` 缺省本身就是证据**：Deno 默认禁网，单测命令不带这个权限时任何真实 fetch 直接抛，比接手方自报的「请求目标地址清单 `[]`」更硬。以后验"零真实网络"优先看**命令里有没有授予网络权限**，清单只作旁证。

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

**L7/L8/L9 离线测试与类型检查（工作目录 = 仓库根）**：

```bash
npm test --workspace=@repopilot/tools       # 33/33：三仓库×六工具 + 错误边界 + 全部 317 条依赖边
npm run typecheck --workspace=@repopilot/evidence
npm run typecheck --workspace=@repopilot/tools
npm run typecheck --workspace=@repopilot/pipeline
npm run typecheck --workspace=@repopilot/web
npm run validate --workspace=@repopilot/pipeline -- ../artifacts/zustand/9fed2eb/pack.json --self-test
npm run validate --workspace=@repopilot/pipeline -- ../artifacts/httpie/2105caa/pack.json --self-test
npm run validate --workspace=@repopilot/pipeline -- ../artifacts/fastify/0c7413a/pack.json --self-test
```

- L7 单测只读 `artifacts/<repo>/<commit>/pack.json` 与自身源码，不联网、不读取任何 `.env`；工件 URL 按测试文件自身位置解析，但 npm workspace 命令统一从**仓库根**执行。
- **Deno 侧跑法（L8 实测可用，L9 已落地）**：工作目录 = 仓库根，可执行文件不在 PATH，用全路径形式。

```bash
"$USERPROFILE/.deno/bin/deno.exe" --version                          # deno 2.9.8 / v8 15.0.245.2 / ts 6.0.3
"$USERPROFILE/.deno/bin/deno.exe" check --cached-only functions/lib/qca-session.test.ts
"$USERPROFILE/.deno/bin/deno.exe" test --cached-only --allow-read="artifacts/zustand/9fed2eb/pack.json" functions/lib/qca-session.test.ts
"$USERPROFILE/.deno/bin/deno.exe" lint functions/lib/qca-session.ts functions/lib/qca-session.fixtures.ts functions/lib/qca-session.test.ts
"$USERPROFILE/.deno/bin/deno.exe" fmt --check --no-semicolons --single-quote functions/lib/qca-session.ts functions/lib/qca-session.fixtures.ts functions/lib/qca-session.test.ts
```

  cmd 下把 `"$USERPROFILE/.deno/bin/deno.exe"` 换成 `"%USERPROFILE%\.deno\bin\deno.exe"`。L9 预期 **5 passed（2 steps）/ 0 failed**。`--cached-only` 必须保留；只给真实 zustand pack 的精确 `--allow-read=<路径>`，不要整段开 `--allow-read`，也不要添加 `--allow-net`。测试 transport 只回放本地 fixture，五个用例均断言 `requestTargets = []`。
- 技术栈：`puppeteer-core`（根 devDependency）+ 系统 Edge（不下载 Chromium）。桌面 1440×900、移动 390×844。每条脚本输出 `PASS n/n`，控制台错误必须为 0，FAIL 即 exit 1。
- **dev server 自动启停**：5173 已在跑则复用；没跑则脚本自动起 vite dev 并在结束时结束进程树。
- 环境变量：`RP_EDGE_PATH` 指定 Edge 可执行路径（缺省自动探测常见安装位置）；`RP_BASE_URL` 指定外部前端地址（设置后不自动启停）。脚本内无写死绝对路径。
- 截图输出 `scripts/verify/.shots/`（已 gitignore）。
- **目录敏感**：`npm run verify` 与 `node scripts/cost-report.mjs` 只能在**仓库根**跑（用户实测在 `pipeline/` 下分别报 `Missing script: "verify"` 与 `MODULE_NOT_FOUND`，均非仓库缺陷）；只有 `npm run validate` 的工件路径相对 `pipeline/`。**例外：`scan-secrets.mjs` 工作目录无关**（仓库根按脚本自身位置解析，已在 `pipeline/` 下实测）；但 `npm run build --workspace=@repopilot/web` 仍须在仓库根。
- **断言基准数据驱动**：节点数/题数/步数/模块名/层序全部读真实 `pack.json`，工件重生成后无需改脚本。断言条目以 `docs/PROGRESS.md` V0.1 §3 / V0.2 §6–8 为准，**不要为了让脚本通过而放宽断言**。

## 4. 接口形状归 Qoder 定（"接口在我、实现在他"）

以下四处，**外部 agent 只填实现，不要自创接口**。形状有变动需求先停下报备：

- **进度仓储**（V0.4，L20）：本地用 `localStorage` 实现，但必须实现在一层接口后面。真实 Postgres 表由 Qoder 侧设计。形状草案：`loadProfile(learnerId) / recordAttempt(learnerId, attempt) / getMastery(learnerId, moduleId)`—— learnerId 本地阶段用固定占位，将来换成 Qoder 登录态。
- **持久化协调器**（V0.3，L12）：只做 `withLock(key, fn)` 的**状态机与意图记录逻辑**，锁后端注入（本地用内存 Map 实现）。原子条件更新 SQL 归 Qoder。
- **QCA 会话环**（V0.3，L9，本地已按裁定落地）：`createQcaSessionRunner({ transport, tools, pack, checkCitation = checkCitation, now = Date.now, maxDurationMs = 60_000, streamTimeoutMs = 10_000, maxReconnects = 1 })` 返回 `{ run }`；`run({ prompt, context, sessionId?, title? })` 的轮数上限只取 `context.budget.maxToolRounds`。transport 必须提供 `createSession / sendEvents / getHistory / streamEvents`；恢复流收到原 prompt 仅作去重护栏，不代表再次发送。超时以 `QcaTransportTimeoutError` 通知环，环先查历史再恢复。上述时长、重连和时钟参数都在工厂入参层给默认值，**未新增 schema 字段**；真实 transport 的 URL、凭证、Agent/Environment 装配归 Qoder。
- **判分服务**（V0.4，L17）：**权威形状已由 L3 落地并冻结**——`gradeOpen(answer: OpenAnswerRecord | undefined, key: OpenAnswerKeyEntry | undefined, evidence: Citation[]) → OpenVerdict | null`，`OpenVerdict = { status: 'pending' | 'self-assessed', explanation, evidence, selfAssessment }`（`web/src/lib/openChallenges.ts`）。V0.4 服务端判分 Function **必须返回同一形状**，只把 `status` 扩成 `'pending' | 'self-assessed' | 'ai-graded'` 并填真实 explanation，前端不改组件签名。客观题判分同理仍是纯函数，服务端化时签名不变。`answer-key.json` 最终要从前端下发里摘掉，但**在 Qoder 侧 Function 就绪前不要摘**（摘了判分就没数据了）。

## 5. 等平台侧（Qoder 或被用户叫回时处理）

外部 agent 在此追加条目，格式 `- [ ] 事项 — 需要谁 — 阻塞了哪个任务`。

- [ ] V0.3 平台四步：开 Sites 后端 + 平台 PAT、DB 迁移、公开发布、真实 QCA 问答联调 — Qoder — 阻塞 V0.3 后半
- [ ] **Sites Function 里 zod 这一个 npm 依赖怎么带**（问题已由 Qoder 收窄，见 §1 裁定）：workspace 链接与 TS 源入口本地已实测可用，`@repopilot/evidence` 运行时零依赖，唯一未定项是 `packages/tools/src/contracts.ts:1` 的 `import { z } from 'zod'` 在部署形态下能否解析。若不能，按 §7 在「构建产物 / JSR / 自动生成复制」中定型 — Qoder — 阻塞 L9 真实 Function 部署，**不阻塞本地离线 L9**
- [ ] ~~httpie / fastify 各补 1–2 道 `open` 挑战题~~ — **Qoder 已裁定推迟到 V0.4**，且**用户已于 2026-11-22 明确接受该偏离**（「接受开放题以 fixture 演示过 V0.2、真实 open 题推到 V0.4」），V0.2 验收口径据此判定通过。理由：真实 open 题要同时改 `packages/schema` 的 `ChallengeType`（红线 3）与 `validate.ts` 的答案合法性检查，且 challenges 段只能整段重跑（约 8 credits），会把已人工核对过的 23 道题重排；V0.4 判分服务化时本来就要重做该段。**L3 UI 与判分接口已就绪**（挑战视图「展开开放题示例（fixture）」开关可体验）
- [ ] **open 题契约扩展拍板**：冻结 schema 的 `ChallengeTypeSchema` 枚举只有 choice/judge，真实 open 题进工件前需 Qoder 决定如何加 `open`（及参考答案在 answerKey 中的形状）；前端本地类型已对齐 PublicChallenge 公共字段，届时可平滑迁移 — Qoder — 阻塞上一条（真实 open 题重生成）
- [ ] 两个 Qoder 账号的进度隔离验证 — Qoder + 用户 — V0.4
- [x] ~~用 L5.5 对 L6 高置信 6 张模块卡执行真实 `--modules` 局部重生成~~ — 2026-11-22 Qoder 已执行（9.07 credits，三仓库各 1 次调用，结果与源码复核见 `docs/PROGRESS.md` §12）
- [x] ~~工作区 13 个文件未提交真实重生成改动待对账~~（外部 agent L4 轮提出）— 2026-11-22 Qoder 已复核并提交（本轮 commit 见 §1 与 §6）

本轮 L9 **未新增平台事项**，未结事项仍为 **4 条**；本地离线 L9 不需要平台配合即可完成，全程未执行任何平台操作。真实 transport 的 URL/凭证与 Agent/Environment 装配、Sites Function 部署及真实 QCA 问答联调仍归 Qoder，且以上述 zod 部署形态确认为前置；本轮只交付离线环与 fixture，不声称真实链路已联调。

## 6. 变更

本轮以 `398c931` 为基线完成 **V0.3 L9**，只新增会话环、离线 fixture/测试与交接文档：

- 新建 `functions/lib/qca-session.ts`：导出注入式 `createQcaSessionRunner`、原始 SSE block/stream 解析器、transport 与事件契约、超时错误及运行结果；实现建会话 → prompt → requires_action 分派 → 工具执行/输出复检 → 本轮证据校验 → 同轮回填的闭环。
- 历史恢复按事件 id、prompt 与 `custom_tool_use_id` 去重；重复/恢复后迟到帧分别记录 `duplicate_event_id` / `late_after_resume`；轮数取 `ToolContext.budget.maxToolRounds`，总时长与流读取超时由工厂参数控制，中止后不回填新结果。
- 新建 `functions/lib/qca-session.fixtures.ts`：六组明确标注 `fixture:true` 的手工契约事件流，保留原始 SSE 文本、事件 id、连接代次和 `arrivalOrder`，只描述会话形状，不包含伪造语义工件。
- 新建 `functions/lib/qca-session.test.ts`：五类顶层测试加轮数/时长两个预算子测；使用真实 `artifacts/zustand/9fed2eb/pack.json` 创建并复用 L7 注册表，断言同轮合并、逐引用校验、重连零新增发送、迟到帧原因和预算后零回填。
- `docs/HANDOFF.md` 更新本轮快照，`docs/PROGRESS.md` 只追加 §25。
- `packages/schema/src/index.ts`、packages 下既有源码、pipeline、web、artifacts、`web/public/data`、lockfile 均零改动；未做 L10 问答面板、mock SSE 服务或真实联调。零真实 QCA、零 SQL、零平台操作，未读 `pipeline/.env`。
- **Qoder 记录轮（本轮）**：只改 `docs/HANDOFF.md`（§1 L9 验收结论与接口裁定、§2 两条取证判据坑、§8 用户实测表、§10 下一站 L14 口径、§11 记忆条目）与 `docs/PROGRESS.md`（追加 §26）。零代码改动、零 QCA、零 SQL、零平台操作，未读 `pipeline/.env`。

## 7. 决策

- **环核心只依赖注入接口**：`transport` / `tools` / `checkCitation` 均从 `createQcaSessionRunner` 入参进入；证据校验缺省值是直接 import 的共享 `checkCitation`，模块内没有 fetch、origin、凭证或工具注册表硬编码。
- **SSE 以事件 id 为恢复游标**：解析器兼容跨 chunk block、CRLF、多行 data 与注释心跳；fixture 的 `arrivalOrder` 只控制回放顺序，不伪造为 QCA 数据字段。
- **历史去重覆盖两类发送**：历史 `user.message` 与当前 prompt 精确匹配时不重发 prompt；历史 `user.custom_tool_result.custom_tool_use_id` 已覆盖的调用不重复执行、不重复回填。同一 `requires_action` 的多个新结果放在一个 `events` 数组。
- **QCA 回填只含 `summary + evidence`**：每个工具结果先经注册表对应 `outputSchema.safeParse` 复检，`data` 不进 QCA content；无效引用只剔除当前条目并记录 `evidenceIssues`，不做全量 pack 批量校验，也不改 evidence 导出面。
- **错误码复用 L7 既有内部字符串**：环只使用 `INVALID_INPUT` / `INVALID_TOOL_OUTPUT` / `TOOL_EXECUTION_FAILED`，未另造近义码或导出第二套错误码枚举。
- **预算按唯一 action 轮计数**：轮数上限取 `context.budget.maxToolRounds`，重试同一组 call id 不重复计轮；`maxDurationMs=60_000`、`streamTimeoutMs=10_000`、`maxReconnects=1` 为工厂默认值，`now=Date.now` 可注入以便确定性测试。轮数或时长耗尽均返回 `budget_exhausted` 并停止后续回填。
- **fixture 与真实数据边界**：fixture 只模拟 QCA 传输事件；工具与证据使用真实 zustand pack，测试进程共享一个 `createTools(pack)` 注册表，未为测试手写模块卡、源码或语义层。
- **Deno 结论仍分本地与部署两层**：当前 monorepo 的 TS 源入口已由 L9 测试再次证明可用；Sites 独立部署的 zod 解析仍未证明，真实 transport 与部署不在本轮范围内。

## 8. 验证证据

**Node / 防线回归（仓库根，均在本轮最终代码上实际执行）**：

| 检查 | 原始结果 |
|---|---|
| `npm run typecheck --workspace=@repopilot/evidence` | exit 0 |
| `npm run typecheck --workspace=@repopilot/tools` | exit 0 |
| `npm run typecheck --workspace=@repopilot/pipeline` | exit 0 |
| `npm run typecheck --workspace=@repopilot/web` | exit 0 |
| `npm test --workspace=@repopilot/tools` | **33/33、0 fail、0 skipped、exit 0** |
| zustand `npm run validate --workspace=@repopilot/pipeline -- ../artifacts/zustand/9fed2eb/pack.json --self-test` | **14/14、无跳过、exit 0** |
| httpie `npm run validate --workspace=@repopilot/pipeline -- ../artifacts/httpie/2105caa/pack.json --self-test` | **14/14、无跳过、exit 0** |
| fastify `npm run validate --workspace=@repopilot/pipeline -- ../artifacts/fastify/0c7413a/pack.json --self-test` | **14/14、无跳过、exit 0** |
| `node scripts/scan-secrets.mjs` | `scan-secrets: PASS (98 text files scanned, 0 hits)` |

**Deno L9 实测（PowerShell，仓库根）**：`check --cached-only functions/lib/qca-session.test.ts` exit 0；`lint` 三个新文件 exit 0；`fmt --check --no-semicolons --single-quote` exit 0。单测原始命令：

```powershell
& "$env:USERPROFILE\.deno\bin\deno.exe" test --cached-only --allow-read="artifacts/zustand/9fed2eb/pack.json" "functions\lib\qca-session.test.ts"
```

原始结果（测试名与计数完整，单条耗时略）：

```text
Check functions/lib/qca-session.test.ts
running 5 tests from ./functions/lib/qca-session.test.ts
L9 正常一轮：建会话、发送一次 prompt、解析终态 ... ok
L9 工具多轮：同轮合并回填、逐结果复检、只校验本轮引用 ... ok
L9 超时重连：先查历史，同 prompt 恢复且不新增发送或重复执行 ... ok
L9 迟到帧：按历史事件 id 丢弃并记录计数与原因 ... ok
L9 预算耗尽：轮数与时长中止后均不再回填新 tool_result ...
  maxToolRounds：第二轮不执行、不回填 ... ok
  maxDurationMs：工具返回后已超预算，不回填首轮结果 ... ok
L9 预算耗尽：轮数与时长中止后均不再回填新 tool_result ... ok

ok | 5 passed (2 steps) | 0 failed
```

五情形的关键独立断言：

1. **正常一轮**：一次 create、一次 prompt、零工具调用，终态文本精确匹配。
2. **工具多轮**：两轮分别执行 2 个与 1 个真实 L7 工具；首轮两个结果合并回填；payload 键只有 `summary/evidence`；校验调用数等于本轮回填引用数且 `where` 无重复，证明没有把前轮引用重新全量校验。
3. **超时重连**：首次 tool_result 已进历史但响应丢失；第二次 stream 请求的 prompt 与第一次完全一致，第二连接发送记录为 `[]`，工具只执行一次，prompt/tool_result 各只有一条发送记录。
4. **迟到帧**：`droppedFrames` 恰好 1 条，值为 `{ eventId: 'fixture-late-old', reason: 'late_after_resume' }`；旧文本不被重复或替换，恢复历史已有 prompt 所以零新增 prompt。
5. **预算耗尽**：`maxToolRounds=1` 时第二轮工具未执行且只有首轮一条结果；注入时钟越过 `maxDurationMs` 后首轮结果也不回填。两者均返回 `budget_exhausted` 并带对应原因。

**发起过的请求目标地址清单：`[]`。** 五个顶层测试及两个预算子测都断言 fixture transport 的 `requestTargets` 为空；命令保留 `--cached-only`，只授予上述 pack 文件的精确读权限，未授予 `--allow-net`，未执行任何真实网络调用、QCA 调用或「试一次」请求。

- **不做 puppeteer / web build 的理由**：本轮未改 `web/`、前端数据或任何前端调用方，派发明确本任务不动前端且无需 puppeteer；浏览器实测不适用，web typecheck 已证明前端类型未受影响，不以 Node/Deno 结果冒充浏览器证据。
- **范围与红线**：只新增 `functions/lib/qca-session.*` 三个文件并更新两份文档；schema、web、pipeline、packages 既有源码、artifacts、lockfile 零改动；零真实 QCA、零 SQL、零平台操作，未读取 `pipeline/.env`。
- **验收状态**：以下 8 项由用户在 cmd 终端复跑取证（2026-11-22，基线 `398c931..HEAD`，HEAD = `865d518`），**L9 验收通过、无返工**。

**L9 用户实测验收（cmd，仓库根）**：

| # | 取证动作 | 用户实测结果 |
|---|---|---|
| 1 | `git show --stat HEAD` | 恰好 **5 个文件**（`functions/lib/` 三个新增 + HANDOFF + PROGRESS），受保护路径零命中 |
| 2 | `findstr /N /I /C:"allow-net" docs\HANDOFF.md` | 登记与实跑命令均**无** `--allow-net`，红旗未触发；3 处命中全是禁止式表述 → **Qoder 判据写法缺陷，非交付缺陷**（见 §2） |
| 3 | `deno test --cached-only --allow-read=… functions\lib\qca-session.test.ts` | **五测试名齐备**，`5 passed (2 steps) / 0 failed`；2 steps 属轮数/时长两个预算子测，重连与迟到帧各自独立成测 |
| 4 | 读「超时重连」断言 | prompt 逐字一致（`:248-251`）、二次连接零发送（`:256-260`）、工具不重执行（`:253`），无空调断言 |
| 5 | `findstr /S /N /I /C:"fetch" /C:"transport" /C:"registry" functions\lib\*.ts` | transport / 注册表 / `checkCitation` 全在工厂入参；实现零 fetch、零硬编码 `createTools` |
| 6 | `findstr /S /N /C:"checkCitation" functions\lib\*.ts` | 校验点在 `requires_action` 分支、只校验本轮引用（`:372-376`） |
| 7 | 四包 typecheck + tools 33/33 + 三仓库 validate + 扫描 | 全绿；扫描 **98 文件 0 命中**，且 98 = 95 + 新增 3 个文件，与第 1 条吻合 |
| 8 | `findstr /N /R "^## " docs\PROGRESS.md` | 末尾 §25 = L9 小节；HANDOFF §3 已登记 deno 全路径跑法与 cwd |

## 9. 顺手发现

- **本轮没有新增顺手修改或范围外缺陷修复**；只实现 L9。既有 L2.6 标签通道、L2.7 体验评价、L13 扫描门禁边界、mock open 题静态进 bundle 等发现继续保留，均未处理。
- **`checkCitation` 的线性扫仍存在但未扩散到 dispatch 全量路径**：L9 只对本轮 `requires_action` 实际执行结果返回的引用逐条校验，不重扫前轮或整个 pack；`packages/evidence` 的导出面与纯函数签名未改。若未来要索引化批量校验，仍需先停下报备新增导出。
- **错误码仍只是 L7 内部字符串**：L9 复用现有 `INVALID_INPUT` / `INVALID_TOOL_OUTPUT` / `TOOL_EXECUTION_FAILED`，没有新增近义码或第二套枚举；是否形成导出契约仍留 Qoder 后续裁定。
- **真实 transport 的契约联调未验证**：本地 fixture 已固定 ARCHITECTURE 所述事件形状，但真实 SSE 分页/重连细节、Sites 的 zod 部署形态与 Agent/Environment 装配只能由 Qoder 在平台侧确认；这不阻塞离线 L9，也不能被本地绿灯替代。
- **commit 消息的版本前缀会飘（非阻塞，Qoder 记录轮发现）**：L9 交付 commit 写的是 `V0.2 L9 …`，实际属 V0.3。台账以 HANDOFF/PROGRESS 为准，不改历史提交；后续派发词里把前缀钉成 `V0.3`。

## 10. 下一步

- **下一站 = L14（拒答边界 + 标准问题测试集），Qwen 4 Max 档**（规格清楚、结果可判对错，属机械活）。顺序 L14 → L12 → L10 → L11，L2.7 插在 L12 后。L9 已验收，其资产（`createQcaSessionRunner` / fixture transport）对 L14 只作**形状参考**。
- **L14 只做提示词文件 + `scripts/ask-eval/`**：10 个三仓库标准问题 + 3 个仓库外问题，在离线工件与 mock 回答上核对「回答携带有效引用」与拒答。三条硬口径：① 判分必须复用 `@repopilot/evidence` 的 `checkCitation`，不许重写校验、不许复制工具名数组；② 判分脚本要能判红**引用不成立**（路径/行界/锚点）与**仓库外问题里出现的任何引用**，只验"有没有引用"是假绿；③ 拒答用例期望「拒答 + 零引用」，不是「拒答 + 一条兜底引用」。
- **跨运行时坑（Qoder 补）**：`scripts/ask-eval/` 跑在 Node，`functions/lib/*` 跑在 Deno，**不许为了复用 fixture 让 Node 脚本 import functions 下的文件**。mock 回答放 `scripts/ask-eval/` 自己的 fixture 里并显式标注 fixture；断言口径与 L9 的 `requestTargets = []` 保持一致（离线、零网络、零 QCA）。
- **L9 的真实联调不归后续本地任务自行补做**：Qoder 负责真实 transport、Agent/Environment、Sites 部署与 QCA 问答联调，且先确认 zod 在 Sites Function 的部署形态；本地 fixture 通过不代表真实链路通过。
- **L17 仍属储备段**，前置是 V0.3 联调通过 + Function 骨架定型，不提前派发。
- **L2.7 仍定在 L12 之后、L10 之前**；L10 开工前必须确认 L2.7 已交付或用户明确放弃签字。
- **L2.6 可在后续空隙单独派发**：与 L2.7 文件面不同，仍严格串行。
- 「等平台侧」现存 **4 条未结**：V0.3 平台四步、Sites Function 的 zod 部署形态、双账号隔离、open 题契约扩展；本轮没有新增。

## 11. 给 Qoder 的记忆更新

- **L9 已交付并验收通过（2026-11-22，接手方 commit `865d518`，基线 `398c931`）**：8 项取证由用户在 cmd 实测全绿，Qoder 只读裁定两条接口形状落地、五情形各有独立断言、重连断言强度合格 → 无返工。**交接基线现为 `865d518` 之后的 Qoder 记录轮 commit**（hash 让用户 `git log --oneline -3` 自取）。只新增 `functions/lib/qca-session.ts` / `.fixtures.ts` / `.test.ts` 和两份文档；未做 L10、真实 transport 或平台联调。
- **验「零真实网络」优先看权限而不是看自报清单**：Deno 默认禁网，单测命令不带 `--allow-net` 时任何真实 fetch 直接抛——这是结构性证据，比接手方打印的 `requestTargets = []` 更硬，两者一起才完整。**写取证判据时先想一遍「正确状态会不会也命中这个搜索」**：HANDOFF 里凡写过"不许 X"的地方，全文搜 X 必命中（L9 轮我就因此造了个假红）。
- **L9 权威接口与默认值**：`createQcaSessionRunner({ transport, tools, pack, checkCitation?, now?, maxDurationMs?, streamTimeoutMs?, maxReconnects? })` 返回 `{ run }`；三项运行依赖可注入，默认时长为 60s / 单次流读取 10s / 重连 1 次。轮数只读 `ToolContext.budget.maxToolRounds`，未改 schema。
- **恢复与中止语义**：tool_result 响应丢失后先查历史，按 prompt 与 `custom_tool_use_id` 去重；恢复流携带原 prompt 只是护栏，不新增发送。迟到重复帧记录 `late_after_resume`；轮数或时长耗尽返回 `budget_exhausted`，不再回填新结果。
- **fixture 不是 QCA 产物**：六组事件流是依 ARCHITECTURE 手工构造的录制形状，含 `fixture:true`、SSE id、连接代次与 `arrivalOrder`；真实数据只来自既有 zustand pack。测试共享一个 L7 注册表，证据校验只覆盖本轮引用。
- **引用校验的权威入口与语义**：`@repopilot/evidence` 的 `checkCitation(cite, where, pack): EvidenceIssue[]` 是纯函数、运行时零 npm 依赖（只有 `import type`）。它返回问题数组，**每条引用可能 0 条、1 条或多条问题**（`repoVersion` 不匹配不短路），调用方不得假设「一条引用只出一条问题」。pipeline 用 `issues.push(...)` 收集，三仓库防线仍各 **14/14**。
- **Deno 实测结论（不是推断）**：Deno **2.9.8** 在当前 monorepo 经 `npm install --ignore-scripts` 后，能直接 import 并执行 `main: ./src/index.ts`、无构建产物的 `@repopilot/evidence` / `@repopilot/tools` / `@repopilot/schema`；`deno check --cached-only` 与真实 `checkCitation` 调用均 exit 0，原始命令/输出见 §8。不要先构建或复制，本地 L9 可直接共享。**Deno 已装在本机** `%USERPROFILE%\.deno\bin\deno.exe`，**不在 PATH**，cmd 里直接敲 `deno` 必失败；跑法配方已入 §3。
- **部署未定项已由 Qoder 收窄**：不是「整个 workspace 能否部署」，而是「`packages/tools/src/contracts.ts:1` 的 `import { z } from 'zod'` 在 Sites Function 里能否解析」。所以 L9 的环核心必须把 transport / 注册表 / 证据校验做成注入依赖，让 zod 只出现在装配层——这样换部署形态不用重写环。
- **本地成功的必要边界（不得写成线上已兼容）**：workspace 包靠根 `node_modules/@repopilot/*` Junction 被 Deno 解析；`--node-modules-dir=none --cached-only` 实测 exit 1。**若 Sites 不支持当前形态**，优先从同一 TS 权威源生成 JS 构建产物；JSR 需把 private 包转为公开发布并维护版本；复制到 functions 漂移风险最大，只能自动生成 + 一致性门禁，手工复制（尤其另写一份工具名数组）明确不采用。`ToolNameSchema` 始终只有 `packages/tools/src/contracts.ts` 这一份权威定义。
- **三条 tools 修正已完成**：`execute(input: unknown, context: ToolContext)` 已落到接口与实现，运行时 `ToolContextSchema` 校验保留，单测 33/33；工具名未复制；稳定错误码确认是内部 `string`，**没有导出联合类型**，本轮只说明未改。
- **L9 验证基线**：Deno `5 passed (2 steps) / 0 failed`，lint 与 fmt check 通过；evidence/tools/pipeline/web typecheck 全绿；tools 33/33；三仓库 validate 各 14/14；扫描 **98 文件 0 命中**；请求目标地址清单 `[]`；无前端改动故不做 puppeteer/web build。
- **验收分工（2026-11-22 用户裁定，长期有效）**：回归取证与范围核对由**用户在 cmd 终端跑**，Qoder 只出「命令 + 预期 + 红旗」清单；Qoder 保留只读裁接口形状，证据由用户贴。给用户的命令一律 cmd 原生（`findstr`、反斜杠路径），commit hash 让用户 `git log --oneline -3` 自取。
- **file:line 是硬口径**：源码/命中行必须进 summary；依赖证据从真实导入语句反查，找不到就缺省；架构 graph 边没有独立引用时不编。当前三仓库 **317/317** 条依赖边有实证，后续改 parser 必须保住这条全边测试。
- **L13 既有防线不变**：web build = `vite build && node ../scripts/scan-secrets.mjs`；扫描自测 **17/17**，命中只报「路径:行号:模式名」，`.env` 按路径排除、不读、不输出；新增模式先过自身源码 0 命中。
- **交接并发坑**：Qoder 可能在外部 agent 轮次中途更新 HANDOFF/PROGRESS 并提交；外部 agent 编辑与提交前须重读当前全文，回归证据要在被提交的树上重跑。
- **派发顺序护栏**：阶段 3 走 L7 → L8 → L9 → L14 → L12 → L10 → L11；**L15+ 全部是储备段，V0.3 联调与 Function 骨架定型前不派**。L2.7 在 L12 后、L10 前，L2.6 可插空。
- 平台侧未结事项现为 **4 条**；本轮零 QCA、零 SQL、零平台操作，未读 `.env`。Deno 安装由用户明确授权，未拉取 JSR。
