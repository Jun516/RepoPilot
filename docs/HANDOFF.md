# HANDOFF — RepoPilot 当前快照

> 本文件是**跨 agent 交接的唯一状态载体**。每次交接覆盖对应小节，不要新建副本，不要把历史堆在这里（历史进 `docs/PROGRESS.md`）。
> 最后更新：2026-11-23 by Qoder（**L14 已验收**：第 10/11 条用户实测通过，第 1–9 条经用户裁定**按接受归档**——采信接手方自测 + Qoder 只读核对，边界见 §8。L12 接口形状已定稿进 §4（`2e9ea15`）。下一站 = **L12**，与 L14 无依赖、现在即可派发。）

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

**L14 已完成，待用户复跑验收（2026-11-22，外部 agent，基线 `265b792`）**：新增 `docs/prompts/ask.md`（问答系统提示词权威源：引用硬约束 + 拒答边界）与 `scripts/ask-eval/`（13 题人工评测集 + 23 条显式 `fixture:true` 的 mock 回答 + 判分器 + CLI）。判分全部委托 `@repopilot/evidence` 的 `checkCitation`，工具名只读 `ToolNameSchema`，未重写校验、未复制第二份数组、未 import functions/ 下任何文件。正例 **17/17**、负例自测 **10/10**（五类引用 issue + 四类拒答违规 + 非法工具名全部判红且命中预期原因）、`--case neg-ghost-path` 现场演示幽灵路径判红 exit 1（§8）。四包 typecheck + tools 33/33 + 三仓库防线各 14/14 + 扫描 105 文件 0 命中，全部不回退。真实问答效果归 Qoder 线上验。

**主干不变**：V0.2 已验收（检查点 `dbc74e3`）→ V0.2.5 L2.5 已交付并复核（`01276c2`，体验评价推迟为 L2.7）→ L13 已交付并复核（`d7749b8`）→ L7 已交付并验收（`4adaa68`）→ L8 已交付并验收（`3dd2841`）→ L9 已交付并验收（`865d518`，验收记录轮 `265b792`）→ **L14 已交付并验收（`042a592`；第 10/11 条用户实测，第 1–9 条按用户裁定接受归档）**。下一站 = **L12**，其后 L10 → L11；**L2.7 已定档 L12 之后、L10 之前（用户 2026-11-22 裁定）**，L2.6 顺序无关可插空。`functions/` 原有 `.gitkeep` 保留，L9 只新增三个文件；真实 SSE transport 装配、Sites 部署与 QCA 联调未做，仍归 Qoder。Deno 2.9.8 已装在本机（`%USERPROFILE%\.deno\bin\deno.exe`，不在 PATH，见 §3）。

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
- **中文关键词判据在 cmd 下会因代码页零命中，造成假绿（L14 轮 Qoder 清单缺陷，用户实测暴露）**：我写 `findstr /N /C:"超出当前仓库范围" …` 想验提示词与判分器的标记一致，cmd 代码页与文件 UTF-8 不匹配时**直接搜不到**——零命中在这里被读成"没找到不一致"，而它真实含义是"命令没生效"。**假红会被追问，假绿会静默通过，中文关键词判据一律禁用。** 换法：让命令自己把字面量读出来比对，命中与否由程序判定，命令行里不出现中文：
  `node -e "const fs=require('fs');const g=fs.readFileSync('scripts/ask-eval/grade.ts','utf8');const m=g.match(/REFUSAL_MARKER = '([^']+)'/)[1];const a=fs.readFileSync('docs/prompts/ask.md','utf8');console.log(JSON.stringify(m), a.includes(m))"` → 预期输出标记原文 + `true`（Qoder 已实测此命令可用）。
- **清单里的参数值/示例 id 必须从代码或 usage 字符串抄，不能按命名习惯推**：同轮我写 `run.ts --case q-zs-01`，实际 `--case` 收的是 **answerId**（`a-zs-01`），`run.ts:134` 的 usage 行就明写着 `--case <answerId>`；`q-*` 是问题 id，喂进去只会得到"未找到用例"。用户照跑必然撞，且容易被读成脚本缺陷。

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

**L14 离线判分（工作目录 = 仓库根；Node 侧，经 tsx 运行——workspace 包 main 是 TS 源入口，裸 node 不能直接跑）**：

```bash
npx tsx scripts/ask-eval/run.ts                 # 正例：4 条评测集完整性断言 + 13 条回答判分，预期 PASS 17/17、exit 0
npx tsx scripts/ask-eval/run.ts --self-test     # 负例：10 条必须判红且命中预期原因，预期 PASS 10/10、exit 0
npx tsx scripts/ask-eval/run.ts --case neg-ghost-path   # 单条演示：预期 FAIL + 「引用路径不存在: src/ghost-store.ts」、exit 1
npx tsc -p scripts/ask-eval --noEmit            # ask-eval 独立 typecheck（不在四包 workspace 内），预期 exit 0
```

- ask-eval 只读 `artifacts/<repo>/<commit>/pack.json`（路径按脚本自身位置解析）与本目录 fixture；零网络、零 QCA、不读 `.env`、不 import `functions/` 下文件。`--case <id>` 可判任意一条正/负例，红即 exit 1。
- cmd 下上述命令可直抄（`npx` / `node` 跨 shell）；`--case` 演示的 exit 1 是**预期行为**，不是脚本故障。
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
- **持久化协调器**（V0.3，L12，形状已由 Qoder 定稿于 2026-11-23）：只做 `withLock(key, fn)` 的**状态机与意图记录逻辑**，锁后端注入（本地用内存 Map 实现）。原子条件更新 SQL 归 Qoder。落点 `functions/lib/coordinator/`，**以下名字与参数不许改、不许自创**：

  ```ts
  type LockBackend = { withLock<T>(key: string, fn: () => Promise<T>): Promise<T> }
  type IntentStatus = 'pending' | 'created'
  type IntentRecord = {
    key: string; status: IntentStatus; resourceId?: string
    attempts: number; startedAt: number; updatedAt: number
  }
  type IntentStore = {                       // 本地内存 Map；真实后端是 Postgres 单行条件更新
    load(key: string): Promise<IntentRecord | undefined>
    ensurePending(key: string, now: number): Promise<IntentRecord>  // 已存在则原样返回，绝不重置 attempts
    markCreated(key: string, resourceId: string, now: number): Promise<IntentRecord>
    bumpAttempts(key: string, now: number): Promise<IntentRecord>
  }
  type ResourceCoordinator = {               // createResource / probeExisting 由调用方注入
    withLock<T>(key: string, fn: () => Promise<T>): Promise<T>       // 直接委托锁后端，供调用方其他临界区用
    ensure(key: string, dep: { createResource: () => Promise<string>; probeExisting: (key: string) => Promise<string | undefined>; now: () => number }): Promise<string>
  }
  function createCoordinator(deps: { lock: LockBackend; intents: IntentStore }): ResourceCoordinator
  ```

  `ensure` 的四条语义是验收判据，不是建议：① **单飞**——同一 `key` 并发进入只产生 1 次 `createResource`（锁 + `ensurePending` 双保险，锁管同进程，意图管跨进程与重启）；② **丢失响应不许盲目重试**——`createResource` 抛错或超时时**必须先 `probeExisting(key)`**，命中则 `markCreated` 采纳外部已有资源，未命中才允许再建；③ **重启后按 pending 对账**——已有 `status:'pending'` 的记录进来先 probe，probe 命中即采纳，未命中则 `bumpAttempts` 后重建，`attempts` 单调递增且**只有 `ensurePending` 建新记录时置 1**；④ **异常路径必须释放锁**（含 `createResource` 抛错、probe 抛错两条分支），锁未释放要能被单测直接断言死锁不发生。
  硬约束：`functions/lib/coordinator/` **不许 import `@repopilot/tools`**——它会经 `packages/tools/src/contracts.ts:1` 拉进 `zod`，而 zod 在 Sites Function 的部署形态是 §5 未定项；意图记录形状用上面的本地 `type` 声明。零 SQL、零网络、零平台调用；`now` 一律注入假时钟。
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

本轮 L14 **未新增平台事项**，未结事项仍为 **4 条**。L14 全程离线完成，不需要平台配合；真实问答效果（提示词在真实 QCA 上的拒答与引用表现）由 Qoder 在线上验，属既有「V0.3 平台四步」中的真实 QCA 问答联调，不另开条目。本轮零 QCA、零 SQL、零平台操作，未读 `pipeline/.env`。

## 6. 变更

本轮以 `265b792` 为基线完成 **V0.3 L14**，只新增提示词、离线评测资产与交接文档：

- 新建 `docs/prompts/ask.md`：问答系统提示词权威源。引用硬约束（事实论断必须带 Citation、只信工具 evidence、repoVersion 逐字匹配、anchor 必须真实）+ 拒答边界（仓库外问题必须含固定标记「超出当前仓库范围」且零引用，禁止兜底引用；仓库内问题不得拒答且 ≥1 条有效引用）。
- 新建 `scripts/ask-eval/types.ts`：评测问题 / mock 回答 / 判分结果的本地类型与工件目录映射（仅评测内部约定，不进 schema）。
- 新建 `scripts/ask-eval/questions.ts`：13 题人工评测集（zustand 4 / httpie 3 / fastify 3 + 仓库外 3），全部 `fixture:true`。
- 新建 `scripts/ask-eval/answers.fixture.ts`：13 条正例 + 10 条负例 mock 回答，全部 `fixture:true`，文件头注明非 QCA 产物；正例引用逐条核对过真实源码行，负例带 `expectFailure` 预期原因。
- 新建 `scripts/ask-eval/grade.ts`：判分纯函数，引用校验委托 `checkCitation`（消息原样透传）、形状过 `CitationSchema`、工具名过 `ToolNameSchema`。
- 新建 `scripts/ask-eval/run.ts`：CLI（默认正例 / `--self-test` 负例 / `--case <id>` 单条演示），只读本地工件与 fixture。
- 新建 `scripts/ask-eval/tsconfig.json`：ask-eval 独立 typecheck 配置（extends 根 base）。
- `docs/HANDOFF.md` 更新本轮快照，`docs/PROGRESS.md` 只追加 §27。
- `packages/schema/src/index.ts`、packages 既有源码、pipeline、web、artifacts、`web/public/data`、`functions/lib/qca-session.*`、lockfile 均零改动；未做 L10 问答面板、L12 协调器、mock SSE 服务或真实联调。零真实 QCA、零 SQL、零平台操作、零网络调用，未读 `pipeline/.env`。

## 7. 决策

- **拒答标记定为固定字符串「超出当前仓库范围」**：提示词（`docs/prompts/ask.md`）与判分器（`grade.ts` 的 `REFUSAL_MARKER`）逐字一致，改一处必须同步另一处。这是提示词↔评测脚本之间的本地约定，不是跨方接口、不进 schema；真实 QCA 是否稳定输出该标记由 Qoder 线上验。
- **评测内部类型不进 schema**：`EvalQuestion` / `MockAnswer` / `GradeResult` 只存在于 `scripts/ask-eval/types.ts`，是评测集自身的文件形状；引用本体仍用冻结的 `CitationSchema`，未自创跨方接口。
- **判分不重写校验**：引用先过 `CitationSchema.safeParse` 形状校验，再逐条委托 `@repopilot/evidence` 的 `checkCitation`，issue 消息原样透传进 failures（含「一条引用可能多条 issue」的非短路语义）；工具名逐个过 `ToolNameSchema.safeParse`，全仓库仍只有 `packages/tools/src/contracts.ts` 一份六名字清单。
- **仓库外引用的判红与引用有效性解耦**：只要 `citations.length > 0` 即红，不走 checkCitation——「拒答 + 一条真实有效的兜底引用」也是红，这是任务口径而非校验疏漏。
- **mock 回答与 L9 fixture 彻底分离**：Node 侧评测不 import `functions/` 下任何文件；回答文本手写、引用区间与锚点取自真实工件源码（写入前逐行核对），全部显式 `fixture:true`，负例另带 `expectFailure`。
- **负例自测沿用 L4 口径**：每条负例必须「被判红 且 失败原因命中预期子串」，只判红不命中原因也算 FAIL；断言全部是可判伪表达式，无占位 true。
- **CLI 三态**：默认跑正例（含 4 条评测集完整性断言）、`--self-test` 跑负例、`--case <id>` 单条判分供现场取证；红即 exit 1，未知参数 exit 2。工件路径按脚本自身位置解析，但命令统一从仓库根跑（tsx 需要解析 workspace junction）。
- **提示词里的工具清单是自然语言说明**：不构成第二份代码数组；权威定义仍是 `ToolNameSchema`，文件内已注明。

## 8. 验证证据

**本轮全部证据在基线 `265b792` + 本轮新增文件上实际执行（PowerShell，仓库根，Node v22.23.2）**：

| 检查 | 原始结果 |
|---|---|
| `npx tsc -p scripts/ask-eval --noEmit` | exit 0 |
| `npx tsx scripts/ask-eval/run.ts` | **PASS 17/17**（4 完整性 + 13 正例）、exit 0 |
| `npx tsx scripts/ask-eval/run.ts --self-test` | **PASS 10/10**、exit 0 |
| `npx tsx scripts/ask-eval/run.ts --case neg-ghost-path` | **FAIL、exit 1**（预期判红，见下方原始输出） |
| `npm run typecheck --workspace=@repopilot/evidence` | exit 0 |
| `npm run typecheck --workspace=@repopilot/tools` | exit 0 |
| `npm run typecheck --workspace=@repopilot/pipeline` | exit 0 |
| `npm run typecheck --workspace=@repopilot/web` | exit 0 |
| `npm test --workspace=@repopilot/tools` | **33 tests / 33 pass / 0 fail / 0 skipped**、exit 0 |
| zustand `npm run validate --workspace=@repopilot/pipeline -- ../artifacts/zustand/9fed2eb/pack.json --self-test` | **14/14、无跳过**、exit 0 |
| httpie `npm run validate --workspace=@repopilot/pipeline -- ../artifacts/httpie/2105caa/pack.json --self-test` | **14/14、无跳过**、exit 0 |
| fastify `npm run validate --workspace=@repopilot/pipeline -- ../artifacts/fastify/0c7413a/pack.json --self-test` | **14/14、无跳过**、exit 0 |
| `node scripts/scan-secrets.mjs` | `scan-secrets: PASS (105 text files scanned, 0 hits)`（105 = 98 + 本轮 7 新文件） |

**「路径不存在的引用」现场判红演示（任务硬要求，原始命令与输出）**：

```powershell
PS C:\Users\28894\Desktop\qoder> npx tsx scripts/ask-eval/run.ts --case neg-ghost-path
FAIL neg-ghost-path（q-zs-01）
  - neg-ghost-path.citations[0]: 引用路径不存在: src/ghost-store.ts
# exit 1
```

该失败消息由 `@repopilot/evidence` 的 `checkCitation` 原样返回（`grade.ts` 只透传），证明判分走的是真实路径/行界/锚点校验，不是「有没有引用字段」的假绿。负例自测 10 条的原始输出（每条必须判红且命中预期原因）：

```text
PASS 负例 neg-ghost-path 必须判红且命中「引用路径不存在」
PASS 负例 neg-line-oob 必须判红且命中「行号越界」
PASS 负例 neg-reversed-range 必须判红且命中「行区间倒置」
PASS 负例 neg-bad-anchor 必须判红且命中「锚点文本与源码不一致」
PASS 负例 neg-version-mismatch 必须判红且命中「repoVersion 不匹配」
PASS 负例 neg-out-with-citation 必须判红且命中「仓库外问题的回答不得携带任何引用」
PASS 负例 neg-out-no-refusal 必须判红且命中「仓库外问题未拒答」
PASS 负例 neg-in-no-citation 必须判红且命中「仓库内回答未携带任何引用」
PASS 负例 neg-in-refusal 必须判红且命中「仓库内问题不应拒答」
PASS 负例 neg-bad-tool 必须判红且命中「非法工具名」

PASS 10/10
```

- **离线证据**：ask-eval 源码零 fetch / 零网络 API，只 `readFileSync` 本地 pack.json 与 fixture；未发起任何真实网络调用、QCA 调用，未读 `pipeline/.env`。
- **不做 puppeteer / web build 的理由**：本轮未改 `web/`、前端数据或任何前端调用方，派发明确本任务不动前端且无需 puppeteer；浏览器实测不适用，web typecheck 已证明前端类型未受影响，不以 Node 结果冒充浏览器证据。
- **范围与红线**：只新增 `docs/prompts/ask.md` + `scripts/ask-eval/` 六个文件并更新两份文档；schema、pipeline 生成逻辑、`functions/lib/qca-session.*`、packages 既有源码、web、artifacts、lockfile 零改动；零真实 QCA、零 SQL、零平台操作。

**用户复跑取证清单（cmd 原生，仓库根；按 2026-11-22 分工由用户执行）**：

| # | 命令 | 预期 | 红旗 |
|---|---|---|---|
| 1 | `git log --oneline -3` 后 `git show --stat HEAD` | 恰好 **9 个文件**（7 新增 + HANDOFF + PROGRESS），commit 前缀 `V0.3 L14` | 出现 schema / pipeline / functions / web / artifacts 路径 |
| 2 | `npx tsx scripts/ask-eval/run.ts` | `PASS 17/17`、exit 0 | 任何 FAIL |
| 3 | `npx tsx scripts/ask-eval/run.ts --self-test` | `PASS 10/10`、exit 0 | 任何负例被判绿或原因不命中 |
| 4 | `npx tsx scripts/ask-eval/run.ts --case neg-ghost-path` | `FAIL` + `引用路径不存在: src/ghost-store.ts`、exit 1 | 出现 PASS（假绿） |
| 5 | `findstr /N /C:"checkCitation" scripts\ask-eval\grade.ts` | import 自 `@repopilot/evidence`，逐条调用 | 出现本地重写的校验函数 |
| 6 | `findstr /N /C:"ToolNameSchema" scripts\ask-eval\grade.ts` | import 自 `@repopilot/tools` | 出现第二份六名字数组 |
| 7 | `findstr /S /N /R "^import" scripts\ask-eval\*.ts` | 所有 import 行只指向 `@repopilot/*`、`node:*` 与本目录 `./` | 任何 import 指向 `functions/`（注释里提及 functions 不算，判据只看 import 行） |
| 8 | `findstr /S /N /C:"fixture: true" scripts\ask-eval\questions.ts scripts\ask-eval\answers.fixture.ts` | 13 题 + 23 条回答共 36 处命中 | 有条目缺 fixture 标注 |
| 9 | 四包 typecheck + `npm test --workspace=@repopilot/tools` + 三仓库 validate（命令见 §3）+ `node scripts/scan-secrets.mjs` | 全绿；33/33；各 14/14；105 文件 0 命中 | 用例数减少或任何 FAIL |

**Qoder 追加的第 10、11 条与用户实测结果（2026-11-23，只读取证、未改仓库、无 commit）**：

| # | 判据 | 用户结果 | 归属 |
|---|---|---|---|
| 10 | 拒答标记在 `docs/prompts/ask.md` 与 `scripts/ask-eval/grade.ts` 两处**逐字一致** | **内容一致 = 通过**；但我给的 `findstr /C:"超出当前仓库范围"` 因 cmd 代码页**环境性零命中**，命令本身失效 → 判据已换成 §2 的 `node -e` 读文件比对式（Qoder 实测输出 `"超出当前仓库范围" true`） | **Qoder 清单缺陷**（中文关键词判据禁用：零命中会被误读成通过，是假绿） |
| 11 | 抽 1 道 zustand 正例，人工确认引用**支撑**该结论（机器判不了语义相关性） | **正例 PASS 且引用实证支持结论 = 通过**；但我写的 `--case q-zs-01` 参数错，`--case` 收 **answerId**（`a-zs-01`，见 `run.ts:134` usage） | **Qoder 清单缺陷**（示例值未从代码抄） |

- **L14 验收状态（2026-11-23 用户裁定，已归档为通过）**：第 10、11 条由用户实测通过（两条命令缺陷归 Qoder，不影响交付判定）；**第 1–9 条用户裁定「按接受归档」**——即采信接手方 §8 自测数字 + Qoder 的只读接口核对（import 面、标记一致性、判据结构），不再要求用户复跑。
  **这条裁定的边界要记住**：1–9 条不是独立取证。以后若 `scripts/ask-eval/` 或 `docs/prompts/ask.md` 被改动，那 9 条不构成回归证据，必须重跑 `run.ts` 两态 + `--case` 演示；正例 17/17 与负例 10/10 只在**当前这份代码**上成立。L12 与 L14 文件面不重叠（`functions/lib/coordinator/` vs `scripts/ask-eval/` + `docs/prompts/`），无依赖。

## 9. 顺手发现

- **本轮（L14）没有新增顺手修改或范围外缺陷修复**；只实现 L14。既有 L2.6 标签通道、L2.7 体验评价、L13 扫描门禁边界、mock open 题静态进 bundle 等发现继续保留，均未处理。
- **`checkCitation` 的线性扫仍存在但未扩散到 dispatch 全量路径**：L9 只对本轮 `requires_action` 实际执行结果返回的引用逐条校验，不重扫前轮或整个 pack；`packages/evidence` 的导出面与纯函数签名未改。若未来要索引化批量校验，仍需先停下报备新增导出。
- **错误码仍只是 L7 内部字符串**：L9 复用现有 `INVALID_INPUT` / `INVALID_TOOL_OUTPUT` / `TOOL_EXECUTION_FAILED`，没有新增近义码或第二套枚举；是否形成导出契约仍留 Qoder 后续裁定。
- **真实 transport 的契约联调未验证**：本地 fixture 已固定 ARCHITECTURE 所述事件形状，但真实 SSE 分页/重连细节、Sites 的 zod 部署形态与 Agent/Environment 装配只能由 Qoder 在平台侧确认；这不阻塞离线 L9，也不能被本地绿灯替代。
- **commit 消息的版本前缀会飘（非阻塞，Qoder 记录轮发现）**：L9 交付 commit 写的是 `V0.2 L9 …`，实际属 V0.3。台账以 HANDOFF/PROGRESS 为准，不改历史提交；后续派发词里把前缀钉成 `V0.3`。

## 10. 下一步

- **L14 已验收**：第 10、11 条用户实测通过（两条命令缺陷归 Qoder，见 §8），第 1–9 条经用户 2026-11-23 裁定**按接受归档**（采信接手方自测 + Qoder 只读核对，边界见 §8）。下一站 = **L12（协调器状态机，Kimi K3.1 Pro 档）**，**现在即可派发**：L12 落点 `functions/lib/coordinator/` 与 L14 文件面不重叠、两者无依赖。接口形状见 §4「持久化协调器」——2026-11-23 已由 Qoder 定稿（类型 + `ensure` 四条语义 + 不许 import `@repopilot/tools`），**不要自创方法名或参数**。其后 **L2.7** → L10 → L11。
- **L14 的线上验证归 Qoder**：提示词 `docs/prompts/ask.md` 在真实 QCA 上的拒答稳定性与引用质量属「V0.3 平台四步」的真实问答联调；本地 17/17 + 10/10 只证明判分器与评测集就绪，不代表真实模型会稳定输出拒答标记。
- **拒答标记是提示词↔判分器的成对约定**：后续若 Qoder 线上裁定改标记文案，必须同步改 `docs/prompts/ask.md` 与 `scripts/ask-eval/grade.ts` 的 `REFUSAL_MARKER`，并重跑 ask-eval 两态。
- **L10 开工前必须确认 L2.7 已交付或用户明确放弃签字**（L2.7 定档 L12 之后、L10 之前）；L2.6 可在后续空隙单独派发，与 L2.7 文件面不同，仍严格串行。
- **L17 仍属储备段**，前置是 V0.3 联调通过 + Function 骨架定型，不提前派发。
- 「等平台侧」现存 **4 条未结**：V0.3 平台四步、Sites Function 的 zod 部署形态、双账号隔离、open 题契约扩展；本轮没有新增。

## 11. 给 Qoder 的记忆更新

- **L14 已交付、待用户复跑验收（2026-11-22，外部 agent，基线 `265b792`）**：新增 `docs/prompts/ask.md` + `scripts/ask-eval/` 六文件（types / questions / answers.fixture / grade / run / tsconfig），共 7 个任务文件 + 两份文档。正例 17/17、负例自测 10/10、幽灵路径演示 exit 1；四包 typecheck + tools 33/33 + 三仓库防线各 14/14 + 扫描 105 文件 0 命中。commit 前缀已按裁定用 **V0.3**（L9 的 V0.2 误写不再延续）。
- **拒答标记「超出当前仓库范围」是成对约定**：`docs/prompts/ask.md` ↔ `scripts/ask-eval/grade.ts` 的 `REFUSAL_MARKER` 逐字一致，改一处必须同步另一处并重跑 ask-eval。真实 QCA 是否稳定输出该标记归 Qoder 线上验，本地绿灯不能替代。
- **L14 判分口径（三条硬判据全部落地）**：① 引用校验只委托 `@repopilot/evidence` 的 `checkCitation`（消息原样透传，含非短路多 issue 语义），形状先过冻结 `CitationSchema`；② 工具名只过 `ToolNameSchema.safeParse`，全仓库仍只有一份六名字清单；③ 仓库外回答出现**任何**引用即红（与引用有效性解耦），拒答期望是「拒答 + 零引用」，兜底引用也算红。
- **评测集与 mock 回答都是人工 fixture**：13 题 + 23 条回答全部显式 `fixture:true`；正例引用区间/锚点取自真实工件源码（写入前逐行核对），负例带 `expectFailure` 且自测要求「判红 + 命中预期原因」双条件。Node 侧 ask-eval 零 import `functions/` 文件，L9 fixture 只作形状参考——跨运行时边界已守住。
- **ask-eval 跑法**：cwd = 仓库根，`npx tsx scripts/ask-eval/run.ts [--self-test | --case <id>]`；workspace 包 main 是 TS 源入口，裸 node 跑不了，必须经 tsx（本机 Node v22.23.2 实测）。独立 typecheck：`npx tsc -p scripts/ask-eval --noEmit`。`--case` 红即 exit 1 是预期行为。
- **引用校验的权威入口与语义（沿用 L8/L9 口径）**：`checkCitation(cite, where, pack): EvidenceIssue[]` 纯函数、运行时零 npm 依赖；一条引用可能 0/1/多条 issue（repoVersion 不匹配不短路），调用方不得假设一条引用只出一条问题。evidence 导出面本轮未动。
- **验收分工（2026-11-22 用户裁定，长期有效）**：回归取证与范围核对由**用户在 cmd 终端跑**，Qoder 只出「命令 + 预期 + 红旗」清单（本轮见 §8）；Qoder 保留只读裁接口形状，证据由用户贴。给用户的命令一律 cmd 原生，commit hash 让用户 `git log --oneline -3` 自取。**写判据先想一遍正确状态会不会也命中**：本轮第 7 条只看 `^import` 行而不是全文搜 functions，避开注释里的禁止式表述假红。
- **file:line 是硬口径（沿用）**：源码/命中行必须进 summary；依赖证据从真实导入语句反查；当前三仓库 317/317 条依赖边有实证，改 parser 必须保住全边测试。
- **L13 既有防线不变（沿用）**：web build = `vite build && node ../scripts/scan-secrets.mjs`；扫描自测 17/17；本轮干净扫描 105 文件 0 命中（98 + 7 新文件）。
- **交接并发坑（沿用）**：编辑与提交 HANDOFF/PROGRESS 前必须重读当前全文；基线若移动，回归证据要在被提交的树上重跑。本轮开工与提交前均核对 HEAD 未移动。
- **派发顺序护栏（更新）**：阶段 3 已走 L7 → L8 → L9 → L14；下一站 **L12**，其后 L10 → L11；L2.7 在 L12 后、L10 前，L2.6 可插空；**L15+ 全部储备段，V0.3 联调与 Function 骨架定型前不派**。
- 平台侧未结事项仍为 **4 条**，本轮无新增；零 QCA、零 SQL、零平台操作、零网络调用，未读 `.env`。
