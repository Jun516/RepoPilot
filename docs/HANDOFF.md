# HANDOFF — RepoPilot 当前快照

> 本文件是**跨 agent 交接的唯一状态载体**。每次交接覆盖对应小节，不要新建副本，不要把历史堆在这里（历史进 `docs/PROGRESS.md`）。
> 最后更新：2026-11-23 by Qoder（**演示引擎化方案定稿轮**：用户提出 2.5D 演示的 4 个体验问题并给了参考站，Qoder 只读源码后裁定根因是「引擎与场景数据耦合 + 契约里没有动作概念」，把 L2.7 重写为「演示引擎化 + A/B 两类面板数据」、新增 L2.8「机制动作词汇表 + 能力探测 + 三级降级」，§4 补第五处接口形状（`DemoAction` / `PanelRow` / `DemoScene`）并冻结。**C 类运行时数据判定为离线无事实来源，已开平台事项（未结 5 条）**。L12 **已验收**：用户 cmd 亲跑必跑 4 条全绿。下一站 = **派发 L2.7**，提示词见本轮回复。）

---

## 1. 此刻状态

**版本**：V0.1 已用户验收（`7f1495a`）。V0.2 数据侧检查点 `73f4339`，其后外部 agent 已完成 L1 `b9dcf26` → L6 `19e583e` → L5 `621b315` → L5.5 `6f07993` → L4 `50f43fe` → L3 `c80f92e`，Qoder 在 `0a8d40c` 完成定向重生成对账与 L3 验收。**本轮以 `0a8d40c` 为交接基线完成 L2（边标签落位与走线泛化）**，提交以本轮 git log 为准。

**L12 已交付并验收（2026-11-23，外部 agent，基线 `2f33b8d`；必跑 4 条由用户 cmd 亲跑全绿，其余按用户裁定归档）**：新建 `functions/lib/coordinator/` 三个文件，逐字落地 §4 定稿类型与方法名；内存锁按 key 串行并在 `finally` 释放，内存意图库保存 pending/created、attempts 与时间戳。7 项 Deno 纯逻辑测试覆盖 withLock、三类资源并发首用各仅 1 次 create、create 超时后 probe 采纳、pending 命中/未命中两条对账路径，以及 create/probe 异常后的锁释放。现场演示输出 `createCalls:1`、`probeCalls:1`、返回与记录均为 `agent-probed-existing`。四包 typecheck、tools 33/33、三仓库防线各 14/14、扫描 108 文件 0 命中均通过；零 SQL、零网络、零平台调用，未改禁改文件。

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

**主干不变**：V0.2 已验收（检查点 `dbc74e3`）→ V0.2.5 L2.5 已交付并复核（`01276c2`，体验评价已由用户于 2026-11-23 给出，见下）→ L13 已交付并复核（`d7749b8`）→ L7 已交付并验收（`4adaa68`）→ L8 已交付并验收（`3dd2841`）→ L9 已交付并验收（`865d518`，验收记录轮 `265b792`）→ L14 已交付并验收（`042a592`；第 10/11 条用户实测，第 1–9 条按用户裁定接受归档）→ **L12 已交付并验收（`66944c0`；必跑 4 条用户 cmd 亲跑全绿 + Qoder 只读裁定四条语义真落地，其余条目按用户裁定归档；阶段 3 仅剩 L10 → L11）**。下一站 = **L2.7（演示引擎化 + A/B 面板同步，方案已定稿、待派发）**，其后 L2.8 → L10 → L11；L2.6 顺序无关可插空。`functions/` 原有 `.gitkeep` 与 L9 三个文件保留，L12 只新增 `functions/lib/coordinator/` 三个文件；真实 SSE transport、持久化协调器后端、Sites 部署与 QCA 联调未做，仍归 Qoder。Deno 2.9.8 已装在本机（`%USERPROFILE%\.deno\bin\deno.exe`，不在 PATH，见 §3）。

**L2.7 的输入已到位（2026-11-23 用户反馈，推翻上一轮「L2.7 不是可派发任务」的判定）**：用户给出 4 个具体体验问题——①节点漫游只是镜头移动、不代表机制在运行；②右侧面板缺动态反馈；③依赖固定模块、泛化不足；④信息密度高但缺焦点——并指定参考站 `designed-to-scale.vercel.app`，要求升级为「动态机制可视化系统」：引擎与场景数据解耦、通用视觉动作、面板同步、按源码证据区分结构/机制/真实运行并自动降级、保留源码跳转与 2D 地图。Qoder 只读源码后的裁定与 A/B/C 分层见 §4 第五处与 §7；关键偏离：**参考站的数字是作者为一套虚构教学系统手写的**，真实离线仓库没有等价事实来源，故 C 类（运行时计数）不做、已开平台事项，只落 A（结构计数）+ B（源码可读状态迁移）。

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
- **测试计数才是判据，退出码不是（2026-11-23 实测）**：`deno test --filter <不存在的名字>` 输出 `ok | 0 passed | 0 failed | 7 filtered out` 且 **exit 0**——"一个测试都没跑"和"全绿"在退出码上完全同形。cmd 代码页还会把中文测试名变成不匹配的串，所以**禁止用 `--filter` 单跑中文命名的测试**。清单里凡执行类判据，一律写成"`N passed / 0 failed`"这种可数的输出，别写"exit 0 即通过"。
- **必跑清单要一次给全、命令自包含，不要引用别人的条目编号**：L12 轮 Qoder 先只发了"我补的第 10–12 条"，又说"跑他 §8 的第 2 条"，用户手上没有那份表，回头问"第二条是哪个"。正确做法是把要跑的条目合并成一份完整清单（每条含命令原文 + 预期 + 红旗），并明写"其余按归档处理、不需要你跑"。**"必跑"的筛选依据是证据类型而非条数**：静态文本判据（名字、import 面）Qoder 只读即可核，可归档；执行类证据只有跑一次才有，尤其并发/时序断言容易写成"看着并发其实串行"（少一个 `await` 就退化成顺序执行），这类必须留下。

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

- **L12 协调器离线跑法（工作目录 = 仓库根）**：

```bash
"$USERPROFILE/.deno/bin/deno.exe" check --cached-only functions/lib/coordinator/coordinator.test.ts
"$USERPROFILE/.deno/bin/deno.exe" test --cached-only functions/lib/coordinator/coordinator.test.ts
"$USERPROFILE/.deno/bin/deno.exe" lint functions/lib/coordinator/coordinator.ts functions/lib/coordinator/memory.ts functions/lib/coordinator/coordinator.test.ts
"$USERPROFILE/.deno/bin/deno.exe" fmt --check --no-semicolons --single-quote functions/lib/coordinator/coordinator.ts functions/lib/coordinator/memory.ts functions/lib/coordinator/coordinator.test.ts
```

  cmd 下同样换成 `"%USERPROFILE%\.deno\bin\deno.exe"`。L12 预期 **7 passed / 0 failed**；测试只用内存与 `node:assert/strict`，不需要 `--allow-read`，也不得添加 `--allow-net`。丢失响应用例会打印 `L12_LOST_RESPONSE_DEMO`，硬判据是 `createCalls:1` 且返回/记录 id 都来自 probe。
- 技术栈：`puppeteer-core`（根 devDependency）+ 系统 Edge（不下载 Chromium）。桌面 1440×900、移动 390×844。每条脚本输出 `PASS n/n`，控制台错误必须为 0，FAIL 即 exit 1。
- **dev server 自动启停**：5173 已在跑则复用；没跑则脚本自动起 vite dev 并在结束时结束进程树。
- 环境变量：`RP_EDGE_PATH` 指定 Edge 可执行路径（缺省自动探测常见安装位置）；`RP_BASE_URL` 指定外部前端地址（设置后不自动启停）。脚本内无写死绝对路径。
- 截图输出 `scripts/verify/.shots/`（已 gitignore）。
- **目录敏感**：`npm run verify` 与 `node scripts/cost-report.mjs` 只能在**仓库根**跑（用户实测在 `pipeline/` 下分别报 `Missing script: "verify"` 与 `MODULE_NOT_FOUND`，均非仓库缺陷）；只有 `npm run validate` 的工件路径相对 `pipeline/`。**例外：`scan-secrets.mjs` 工作目录无关**（仓库根按脚本自身位置解析，已在 `pipeline/` 下实测）；但 `npm run build --workspace=@repopilot/web` 仍须在仓库根。
- **断言基准数据驱动**：节点数/题数/步数/模块名/层序全部读真实 `pack.json`，工件重生成后无需改脚本。断言条目以 `docs/PROGRESS.md` V0.1 §3 / V0.2 §6–8 为准，**不要为了让脚本通过而放宽断言**。

## 4. 接口形状归 Qoder 定（"接口在我、实现在他"）

以下五处，**外部 agent 只填实现，不要自创接口**。形状有变动需求先停下报备：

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
- **演示引擎（V0.2.5，L2.7 / L2.8，形状由 Qoder 于 2026-11-23 定稿）**：落点 `web/src/lib/demo/`。**以下类型名、字段名、判别联合的分支名全部逐字实现，不许自创或增删分支**；要加动作种类先停下报备。这些类型**只在客户端**，不进 `packages/schema`、不进工件（红线 3）。

  ```ts
  // scene.ts
  export type DemoTier = 'mechanism' | 'structural' | 'narration'
  export type DemoEvidence = { cite: Citation; where: string }          // cite 必须过 checkCitation
  export type SymbolRef = { name: string; path: string; line: number; endLine: number }  // 直接取 RepoSymbol 字段
  export type DemoAction =
    | { kind: 'focus'; moduleId: string; neighbors: string[] }
    | { kind: 'flow'; edgeId?: string; fromModuleId: string; toModuleId: string; payloadLabel?: string }
    | { kind: 'invoke'; caller: SymbolRef; callee: SymbolRef; at: DemoEvidence }
    | { kind: 'stateDelta'; symbol: string; from: string; to: string; init: DemoEvidence; update: DemoEvidence }
    | { kind: 'branch'; at: DemoEvidence; arms: string[] }
    | { kind: 'expand'; moduleId: string; symbols: SymbolRef[] }
  export type PanelRow =
    | { kind: 'metrics'; label: string; value: number; cumulative?: boolean }   // A 类：结构量，现算，始终渲染
    | { kind: 'stateDelta'; text: string; init: DemoEvidence; update: DemoEvidence }  // B 类：条件渲染，宁缺毋滥
    | { kind: 'ops' | 'calls' | 'events' | 'structure'; text: string; evidence: DemoEvidence }
    | { kind: 'evidenceOnly'; text: string; evidence: DemoEvidence }
  export type DemoStep = {
    id: string; moduleId: string; title: string            // id/moduleId/title 来自 LearningStep，不许另造
    tier: DemoTier
    actions: DemoAction[]; panel: PanelRow[]
    camera: { focusModuleIds: string[]; zoom: number }      // 客户端派生
    durationMs: number                                      // 由 actions 数量推导，禁止写死常量
  }
  export type DemoScene = { repoCommit: string; steps: DemoStep[]; capabilities: DemoTier[] }
  export function buildScene(pack: PublicKnowledgePack): DemoScene   // derive/buildScene.ts 唯一入口
  ```

  **面板数据三层是硬口径，不是风格建议**：A 类 `metrics` 由 pack 结构 + 播放进度计算（fan-in/fan-out、涉及文件数、本步经过边数、已激活符号数/总数、累计经过边），**保证面板每步都在变**；B 类 `stateDelta` 仅当源码里真写着初始值字面量与显式赋值、且 `init`+`update` 两条证据都过 `checkCitation` 时出现，否则整行不渲染；**C 类运行时量（调用次数、耗时、命中率、队列深度、并发数）一律禁止**——离线仓库没有事实来源，显示即编造（红线 6）。参考站 `designed-to-scale.vercel.app` 的那些数字是作者虚构的教学系统属性，不可照搬其数值形态。
  引擎零仓库知识：`engine.tsx` / `panel.tsx` / `derive/*` 不得出现仓库名或层名字符串特判，能力差异靠 `derive/capabilities.ts` 探测 + 三级降级表达。真实运行追踪（跑仓库测试插桩取数）不属本地范围，见 §5。
- **判分服务**（V0.4，L17）：**权威形状已由 L3 落地并冻结**——`gradeOpen(answer: OpenAnswerRecord | undefined, key: OpenAnswerKeyEntry | undefined, evidence: Citation[]) → OpenVerdict | null`，`OpenVerdict = { status: 'pending' | 'self-assessed', explanation, evidence, selfAssessment }`（`web/src/lib/openChallenges.ts`）。V0.4 服务端判分 Function **必须返回同一形状**，只把 `status` 扩成 `'pending' | 'self-assessed' | 'ai-graded'` 并填真实 explanation，前端不改组件签名。客观题判分同理仍是纯函数，服务端化时签名不变。`answer-key.json` 最终要从前端下发里摘掉，但**在 Qoder 侧 Function 就绪前不要摘**（摘了判分就没数据了）。

## 5. 等平台侧（Qoder 或被用户叫回时处理）

外部 agent 在此追加条目，格式 `- [ ] 事项 — 需要谁 — 阻塞了哪个任务`。

- [ ] V0.3 平台四步：开 Sites 后端 + 平台 PAT、DB 迁移、公开发布、真实 QCA 问答联调 — Qoder — 阻塞 V0.3 后半
- [ ] **Sites Function 里 zod 这一个 npm 依赖怎么带**（问题已由 Qoder 收窄，见 §1 裁定）：workspace 链接与 TS 源入口本地已实测可用，`@repopilot/evidence` 运行时零依赖，唯一未定项是 `packages/tools/src/contracts.ts:1` 的 `import { z } from 'zod'` 在部署形态下能否解析。若不能，按 §7 在「构建产物 / JSR / 自动生成复制」中定型 — Qoder — 阻塞 L9 真实 Function 部署，**不阻塞本地离线 L9**
- [ ] ~~httpie / fastify 各补 1–2 道 `open` 挑战题~~ — **Qoder 已裁定推迟到 V0.4**，且**用户已于 2026-11-22 明确接受该偏离**（「接受开放题以 fixture 演示过 V0.2、真实 open 题推到 V0.4」），V0.2 验收口径据此判定通过。理由：真实 open 题要同时改 `packages/schema` 的 `ChallengeType`（红线 3）与 `validate.ts` 的答案合法性检查，且 challenges 段只能整段重跑（约 8 credits），会把已人工核对过的 23 道题重排；V0.4 判分服务化时本来就要重做该段。**L3 UI 与判分接口已就绪**（挑战视图「展开开放题示例（fixture）」开关可体验）
- [ ] **open 题契约扩展拍板**：冻结 schema 的 `ChallengeTypeSchema` 枚举只有 choice/judge，真实 open 题进工件前需 Qoder 决定如何加 `open`（及参考答案在 answerKey 中的形状）；前端本地类型已对齐 PublicChallenge 公共字段，届时可平滑迁移 — Qoder — 阻塞上一条（真实 open 题重生成）
- [ ] 两个 Qoder 账号的进度隔离验证 — Qoder + 用户 — V0.4
- [ ] **真实运行追踪（C 类面板数据）需要平台侧插桩**：要像参考站那样显示调用次数、耗时、命中率、队列深度，必须在 Sites Function 沙箱里 clone 仓库后真的跑一遍测试/入口并采集遥测——涉及网络、执行他人代码、credits，属红线 1/4/6 的交叉区。离线包内**没有任何运行时事实来源**，所以 L2.7 只做 A（结构计数）+ B（源码可读的状态迁移），C 层先留桩不渲染。要推进需 Qoder 决定：是否在 V0.3+ 用 Function 跑受限采样，或干脆以「本产品只呈现可溯源的静态事实」作为定位 — Qoder — 阻塞 C 层，**不阻塞 L2.7/L2.8**
- [x] ~~用 L5.5 对 L6 高置信 6 张模块卡执行真实 `--modules` 局部重生成~~ — 2026-11-22 Qoder 已执行（9.07 credits，三仓库各 1 次调用，结果与源码复核见 `docs/PROGRESS.md` §12）
- [x] ~~工作区 13 个文件未提交真实重生成改动待对账~~（外部 agent L4 轮提出）— 2026-11-22 Qoder 已复核并提交（本轮 commit 见 §1 与 §6）

本轮 L12 **未新增平台事项**，未结事项仍为 **4 条**。L12 全程离线完成，不需要平台配合；真实 Postgres 单行条件更新、跨进程锁与持久化装配属于既有「V0.3 平台四步」的 DB/Function 工作，不另开条目。本轮零 QCA、零 SQL、零平台操作、零网络调用，未读 `pipeline/.env`。

**Qoder 方案定稿轮（2026-11-23，演示引擎化）** 新增 **1 条**（真实运行追踪需平台侧插桩），未结事项 **5 条**。该轮只改 `TASKS.md`（L2.7 重写 + L2.8 新增）与本文档 §1/§4/§5/§8/§10、`docs/PROGRESS.md` 追加节；零源码改动、零构建、零 QCA、零 SQL、零平台操作。

## 6. 变更

本轮以 `2f33b8d` 为基线完成 **V0.3 L12**，只新增协调器纯逻辑、内存后端与离线单测：

- 新建 `functions/lib/coordinator/coordinator.ts`：逐字声明 §4 定稿的 `LockBackend` / `IntentStatus` / `IntentRecord` / `IntentStore` / `ResourceCoordinator` 与 `createCoordinator`；`withLock` 直接委托注入后端，`ensure` 实现 created 快路径、pending 先 probe、未命中 bump 后重建、create 异常后 probe 采纳。
- 新建 `functions/lib/coordinator/memory.ts`：`MemoryLockBackend` 用按 key 的 Promise 尾链串行临界区并在 `finally` 释放；`MemoryIntentStore` 用 Map 保存意图，`ensurePending` 仅新建时把 attempts 置 1，已存在记录原样返回，`bumpAttempts` 单调 +1，`markCreated` 保留 attempts/startedAt。
- 新建 `functions/lib/coordinator/coordinator.test.ts`：7 项 Deno 测试，含 Agent/Environment/Session 三个 key 各 8 路并发、丢失响应现场演示、pending 命中/未命中、create/probe 异常后的锁释放；全部时钟为常量注入，无定时器、无真实时间。
- `docs/HANDOFF.md` 更新本轮快照与复跑配方，`docs/PROGRESS.md` 只追加 §30。
- `packages/schema/src/index.ts`、packages 既有源码、pipeline、web、artifacts、`web/public/data`、`functions/lib/qca-session.*`、lockfile 均零改动；未做 L2.7、L10、L11 或真实持久化/平台联调。零真实 QCA、零 SQL、零平台操作、零网络调用，未读 `pipeline/.env`。

## 7. 决策

- **接口只落在本地 TS 类型**：§4 的五个 type 与 `createCoordinator` 在 `coordinator.ts` 导出，名称、参数、返回类型不改；不进入冻结 schema，不引入 `@repopilot/tools` 或 zod。
- **created 记录不再 probe/create**：有 resourceId 就直接返回；若记录声称 created 却缺 resourceId，按状态损坏显式抛错，不盲目再建一套资源。
- **new 与 restarted pending 分开走**：无记录时 `ensurePending(now)` 建 attempts=1 后直接 create；已有 pending 时必须先 probe，命中 `markCreated` 采纳，未命中才 `bumpAttempts(now)` 再 create。
- **只有 createResource 的异常进入丢失响应对账**：create 抛错/超时后调用一次 `probeExisting(key)`；命中即采纳并返回 probe id，未命中原错抛出。`markCreated` 自身异常不被误归类为 create 失败，也不会因此重复 create。
- **内存记录防外部篡改**：IntentStore 读写均返回浅拷贝；`bumpAttempts` 只接受 pending，保留 startedAt 并只更新 attempts/updatedAt；`markCreated` 保留 attempts 与 startedAt。
- **锁释放由 finally 保证**：同 key 的等待者挂在前一个 Promise 尾链上，fn 成功或异常都 release；create 异常与 probe 异常两项测试都在随后直接进入同 key 临界区，证明没有死锁。
- **测试不碰真实时间、文件与网络**：所有 `now` 都是测试常量；并发测试用手动 deferred 控制临界区，无 sleep；Deno test 不授予 read/net/env/run 权限。

## 8. 验证证据

**本轮全部证据在基线 `2f33b8d` + 本轮新增代码上实际执行（PowerShell，仓库根）**：

| 检查 | 原始结果 |
|---|---|
| `& "$env:USERPROFILE\.deno\bin\deno.exe" check --cached-only functions/lib/coordinator/coordinator.test.ts` | `Check functions/lib/coordinator/coordinator.test.ts`、exit 0 |
| `& "$env:USERPROFILE\.deno\bin\deno.exe" test --cached-only functions/lib/coordinator/coordinator.test.ts` | **7 passed / 0 failed**、exit 0；完整原始输出见下 |
| `& "$env:USERPROFILE\.deno\bin\deno.exe" lint functions/lib/coordinator/coordinator.ts functions/lib/coordinator/memory.ts functions/lib/coordinator/coordinator.test.ts` | `Checked 3 files`、exit 0 |
| `& "$env:USERPROFILE\.deno\bin\deno.exe" fmt --check --no-semicolons --single-quote functions/lib/coordinator/coordinator.ts functions/lib/coordinator/memory.ts functions/lib/coordinator/coordinator.test.ts` | `Checked 3 files`、exit 0 |
| `npm run typecheck --workspace=@repopilot/evidence` | exit 0 |
| `npm run typecheck --workspace=@repopilot/tools` | exit 0 |
| `npm run typecheck --workspace=@repopilot/pipeline` | exit 0 |
| `npm run typecheck --workspace=@repopilot/web` | exit 0 |
| `npm test --workspace=@repopilot/tools` | **33 tests / 33 pass / 0 fail / 0 skipped**、exit 0 |
| zustand `npm run validate --workspace=@repopilot/pipeline -- ../artifacts/zustand/9fed2eb/pack.json --self-test` | **14/14、无跳过**、exit 0 |
| httpie `npm run validate --workspace=@repopilot/pipeline -- ../artifacts/httpie/2105caa/pack.json --self-test` | **14/14、无跳过**、exit 0 |
| fastify `npm run validate --workspace=@repopilot/pipeline -- ../artifacts/fastify/0c7413a/pack.json --self-test` | **14/14、无跳过**、exit 0 |
| `node scripts/scan-secrets.mjs` | `scan-secrets: PASS (108 text files scanned, 0 hits)`（108 = L14 的 105 + 本轮 3 个新代码文件） |

**Deno 测试原始命令与输出（含任务要求的丢失响应现场演示）**：

```powershell
PS C:\Users\28894\Desktop\qoder> & "$env:USERPROFILE\.deno\bin\deno.exe" test --cached-only functions/lib/coordinator/coordinator.test.ts
Check functions/lib/coordinator/coordinator.test.ts
running 7 tests from ./functions/lib/coordinator/coordinator.test.ts
L12 withLock：直接委托锁后端，同 key 临界区串行 ... ok (580µs)
L12 ensure ①：并发首用只产生一套 Agent/Environment/Session ... ok (392µs)
L12 ensure ②：丢失响应现场演示——create 仅 1 次并采纳 probe id ...
------- output -------
L12_LOST_RESPONSE_DEMO {"createCalls":1,"probeCalls":1,"returnedId":"agent-probed-existing","adoptedResourceId":"agent-probed-existing","attempts":1}
----- output end -----
L12 ensure ②：丢失响应现场演示——create 仅 1 次并采纳 probe id ... ok (490µs)
L12 ensure ②④：create 抛错且 probe 未命中时原错抛出并释放锁 ... ok (146µs)
L12 ensure ③：已有 pending 先 probe，命中即采纳且不 bump、不重建 ... ok (89µs)
L12 ensure ③：pending probe 未命中才 bump 后重建，attempts 单调递增 ... ok (102µs)
L12 ensure ④：已有 pending 的 probe 抛错时释放锁且不 bump、不重建 ... ok (118µs)

ok | 7 passed | 0 failed (8ms)
# exit 0
```

演示用假后端让第一次也是唯一一次 `createResource` 以 `TimeoutError` 拒绝，`probeExisting` 返回 `agent-probed-existing`。测试不仅断言最终 id，还断言 **createCalls=1、probeCalls=1、record.resourceId 等于 probe id、attempts=1**；随后用同一 key 再 ensure 一次，create/probe 计数仍都不增加，排除「第二次盲建碰巧成功」的假绿。

- **离线证据**：Deno test 带 `--cached-only`，未授予 `--allow-net`、`--allow-read` 或其他权限；协调器目录只有本地相对 import 与测试内置的 `node:assert/strict`，没有 `@repopilot/tools`、zod、fetch、URL、SQL 或 `Date.now`。所有资源与意图均在内存中。
- **异常放锁证据**：create 抛错且 probe 未命中、已有 pending 的 probe 抛错是两个独立用例；两者都在异常后再次 `withLock` 同一 key 并断言返回 `lock-released`，不是只看错误文案。
- **attempts 证据**：并发首用与丢失响应用例均为 1；预置 pending 经 1 → 2 后，probe 未命中再 ensure 变为 3；probe 命中和 probe 抛错均不 bump。
- **不做 puppeteer / web build 的理由**：本轮未改 `web/`、前端数据或调用方，派发明确不动前端；浏览器实测不适用，web typecheck 已证明类型未受影响，不以 Deno/Node 结果冒充浏览器证据。
- **范围与红线**：只新增 `functions/lib/coordinator/` 三个文件并更新两份文档；schema、pipeline、packages 既有源码、web、artifacts、`functions/lib/qca-session.*`、lockfile 零改动；零真实 QCA、零 SQL、零平台操作、零网络调用，未读 `pipeline/.env`。

**用户复跑取证清单（cmd 原生，仓库根；按既定分工由用户执行）**：

| # | 命令 | 预期 | 红旗 |
|---|---|---|---|
| 1 | `git log --oneline -3` 后 `git show --stat HEAD` | 恰好 **5 个文件**（协调器 3 个新增 + HANDOFF + PROGRESS），commit 前缀 `V0.3 L12` | 出现 schema / pipeline / packages / web / artifacts / qca-session / lockfile 路径 |
| 2 | `"%USERPROFILE%\.deno\bin\deno.exe" test --cached-only functions/lib/coordinator/coordinator.test.ts` | **7 passed / 0 failed**、exit 0；演示 JSON 为 `createCalls:1`、`probeCalls:1`，返回与采纳 id 均为 `agent-probed-existing` | 任何 failed；createCalls 不为 1；只拿到 id 但计数/记录不符；命令授予 `--allow-net` |
| 3 | `"%USERPROFILE%\.deno\bin\deno.exe" check --cached-only functions/lib/coordinator/coordinator.test.ts` | 输出 Check 行、exit 0 | 类型错误、需要联网拉取依赖 |
| 4 | `"%USERPROFILE%\.deno\bin\deno.exe" lint functions/lib/coordinator/coordinator.ts functions/lib/coordinator/memory.ts functions/lib/coordinator/coordinator.test.ts`<br>`"%USERPROFILE%\.deno\bin\deno.exe" fmt --check --no-semicolons --single-quote functions/lib/coordinator/coordinator.ts functions/lib/coordinator/memory.ts functions/lib/coordinator/coordinator.test.ts` | 两者均 `Checked 3 files`、exit 0 | lint problem 或 fmt diff |
| 5 | `findstr /S /N /R "^import" functions\lib\coordinator\*.ts` | 恰好 4 行：测试的 `node:assert/strict` + 三个本目录相对 import | 出现 `@repopilot/tools`、zod、npm/JSR/URL import 或 functions 外依赖 |
| 6 | `findstr /S /N /C:"Date.now" /C:"fetch(" /C:"http://" /C:"https://" functions\lib\coordinator\*.ts` | **无输出**（findstr 未命中时 exit 1，此处为预期） | 任何命中；说明可能引入真实时钟或网络面 |
| 7 | 四包 typecheck + `npm test --workspace=@repopilot/tools` + 三仓库 validate（命令见 §3） | 全绿；33/33、0 skipped；各 14/14、无跳过 | 用例数减少、任何 FAIL 或跳过 |
| 8 | `node scripts/scan-secrets.mjs` | `PASS (108 text files scanned, 0 hits)` | 命中数非 0；文件数低于 108 提示新文件未进扫描面 |
| 9 | `git diff HEAD^ HEAD --name-only -- packages/schema packages web pipeline artifacts functions/lib/qca-session.ts functions/lib/qca-session.fixtures.ts functions/lib/qca-session.test.ts package-lock.json` | **无输出** | 任何路径输出，均为禁改范围越界 |

**Qoder 合并后的必跑清单与用户实测结果（2026-11-23，4 条全部 ✅，用户 cmd 亲跑）**：

| # | 判据 | 用户证据 |
|---|---|---|
| 1 | `deno test --cached-only` 执行证据 | `ok \| 7 passed \| 0 failed`；`L12_LOST_RESPONSE_DEMO` 行 JSON 逐字达标，**`createCalls=1` 不重复建资源** |
| 2 | 七个测试名 + 语义编号齐全 | 恰好 7 行 `Deno.test(`；①`:49`、②`:88`+`:133`、③`:165`+`:197`、④`:133`+`:232`；`:133` 是 ②④ 组合用例，③ 两条分别覆盖「probe 命中即采纳不 bump」与「未命中才 bump 重建」两分支 |
| 3 | §4 六个导出名逐字一致 | 六出口命中 `:1/:5/:7/:16/:27/:46`；另用 `findstr /R "^export"` 全量枚举 `coordinator.ts`，输出与这六行**完全相同** → 无 §4 未列的自创公开接口 |
| 4 | attempts 不变量 | 全文件仅 2 行命中：`:22 attempts: 1`（ensurePending 新建）、`:57 existing.attempts + 1`（bumpAttempts），无第三处赋值或重置 |

**Qoder 只读裁定（L12 通过、无返工）**：`ensure` 四条语义是真落地而非形状对齐——`coordinator.ts:80-93` 的 `catch` 里第一件事是 `probeExisting`，命中即 `markCreated` 采纳、未命中才 `throw createError`（**没有盲目重试 create**）；`:61-71` pending 先 probe、未命中才 `bumpAttempts`；整段包在 `lock.withLock(key, …)` 内；`memory.ts:80` 用 `finally` 释放、`:15-17` 对已存在记录原样返回不重置 attempts、`:50-52` 对 `created` 记录 bump 直接抛错。`createdResourceId` 在 `status!=='created'` 或 id 缺失时抛错而非返回 `undefined`，属状态不变量守卫。**import 面 4 行、零 `@repopilot/*`**，即 coordinator 不经 `packages/tools/src/contracts.ts:1` 的 zod，§5 那条部署未定项对 L12 不适用（tools 侧仍未定）。

**其余条目（他清单 #1、#3–#9：文件数、`deno check`/lint/fmt、四包 typecheck、tools 33/33、三仓库各 14/14、扫描 108 文件、越界 diff）按用户裁定归档**——均为幂等、可事后重跑，且静态部分 Qoder 已只读核过。

本清单**没有中文 `findstr` 判据**：中文测试名和演示字段由 Deno 自己打印，通过与否看 exit code、英文汇总和 JSON 数值，不把 cmd 的中文零命中当成通过；所有示例 id 均逐字取自测试代码。

## 9. 顺手发现

- **本轮（L12）没有新增范围外修改或缺陷修复**；既有 L2.6 标签通道、L2.7 体验评价、L13 扫描门禁边界、mock open 题静态进 bundle 等发现继续保留，均未处理。
- **内存后端不冒充持久化/多进程证据**：本轮证明的是同进程按 key 单飞、预置 pending 的对账状态机与异常放锁；Postgres 原子条件更新、跨进程互斥、真实重启恢复仍需 Qoder 平台后端装配后验证，归 §5 既有事项。
- **created 缺 resourceId 是需要后端守住的完整性约束**：本地状态机选择显式抛错而不是重建；真实 IntentStore 应保证 created 必有 id，避免状态损坏时制造第二套资源。
- **真实 transport 与 zod 部署形态仍未结**：L9/L14 的既有平台边界没有因 L12 本地绿灯而改变；本轮没有修改或扩散这些路径。

**Qoder 方案定稿轮（演示引擎化）只读源码时的发现（未处理，仅记录）**：

- **`RepoSymbolSchema`（`packages/schema/src/index.ts:31-38`）已带 `line`/`endLine`**，但 `ModuleCardSchema.keySymbols`（`:64-74`）只落 `{name,path,line}`，**丢掉 `endLine`**。演示要做「函数体高亮 / 调用区间」只能从 `pack.symbols` 反查 span，不能指望卡片。**L2.7 的 `SymbolRef` 因此自带 `endLine`，不去动契约**（红线 3）。
- **`DepEdgeSchema`（`:41-46`）只有 `kind:'import'|'reexport'` + `typeOnly`，没有「谁调用谁」**；`GraphEdgeSchema`（`:85-91`）有 `label?` 但它是叙述文本，不是调用事实。所以任何 `invoke` 动作必须由源码 + 符号跨度解析得出，**绝不能从依赖边编造**——这是 L2.8 存在的根因。
- **`pack.source`（`:177`）是 `z.record(string,string)` 的 path→全文**，意味着状态迁移取证（初始字面量 + 显式赋值）在本地离线即可完成，**零 credits**。这是 B 类数据能落地的唯一原因。
- **`DemoView.tsx` 现在 360 行，步骤直接读 `pack.learningPath?.steps ?? []`**，引擎与场景耦合在同一文件；`isoLayout.ts`（92 行）是纯函数可原样复用。**拆分时别碰 `MapView.tsx`（387 行）/ `mapLayout.ts`（251 行）**——那是 L2.6 的文件面。
- **`checkCitation` 只证明引用落在真实 commit 的路径与行区间内，不证明该段代码支持结论**（L14 §8 已划边界）。故 B 类状态行只能表述为「源码中可见的赋值」，UI 文案写成「运行时值」就是越线。

## 10. 下一步

- **L12 已验收（2026-11-23 用户 cmd 亲跑必跑 4 条全绿，证据见 §8）**：`7 passed`、`createCalls=1` 且采纳 probe id、§4 六出口逐字一致（`^export` 全量枚举无额外公开接口）、attempts 仅两处赋值。Qoder 只读裁定四条语义真落地、import 面零 `@repopilot/*`。**验收口径的边界要记住**：单飞是**同进程**证据，跨进程互斥与真实重启恢复未证明（见 §9），内存 Map 测试不能写成线上持久化已完成。
- **L2.7 的输入已于 2026-11-23 到位**（上一条的「先体验再派发」前置已满足）：用户给出 4 个体验问题 + 参考站 + 泛化要求，Qoder 据此把 TASKS.md 的 L2.7 重写为「演示引擎化 + A/B 面板同步」并新增 L2.8「机制动作词汇表 + 能力探测 + 三级降级」，§4 补第五处接口形状。**派发顺序 = L2.7 → L2.8**（L2.8 依赖 L2.7 的引擎解耦，不可并行）。其后 **L10 → L11**；L10 开工前必须确认 L2.7/L2.8 已交付或用户明确放弃签字，L2.6 可在后续空隙单独派发。
- **持久化协调器装配归 Qoder**：真实 Agent/Environment/Session 的 create/probe、Postgres 条件更新与跨进程锁不在本地 L12 范围；不能把内存 Map 测试写成线上持久化已完成。
- **L17 仍属储备段**，前置是 V0.3 联调通过 + Function 骨架定型，不提前派发。
- **「真实运行追踪」不在 L2.7/L2.8 范围**：C 类面板数据（调用次数、耗时、命中率）离线无事实来源，已在 §5 开独立事项；若用户后续坚持要这个观感，讨论的是平台侧插桩方案而不是让前端 agent 造数。
- 「等平台侧」现存 **5 条未结**：V0.3 平台四步、Sites Function 的 zod 部署形态、双账号隔离、open 题契约扩展、真实运行追踪需平台插桩（本轮新增）。

## 11. 给 Qoder 的记忆更新

- **L12 已交付、待用户复跑验收（2026-11-23，外部 agent，基线 `2f33b8d`）**：新增 `functions/lib/coordinator/coordinator.ts` / `memory.ts` / `coordinator.test.ts`，另更新 HANDOFF 与追加 PROGRESS §30，共 5 文件；commit 前缀 **V0.3 L12**。
- **接口形状没有漂移**：§4 的 `LockBackend` / `IntentStatus` / `IntentRecord` / `IntentStore` / `ResourceCoordinator` / `createCoordinator` 均为本地声明，方法名与参数逐字保留；目录不 import `@repopilot/tools`，零 zod、零 schema 改动。
- **ensure 状态机口径**：created 有 id 直接返回；无记录 ensurePending（仅这里 attempts=1）；已有 pending 必须先 probe，命中 markCreated 采纳、未命中 bump 后才 create；create 抛错/超时必须先 probe，命中采纳、未命中抛原错；created 缺 id 显式抛错，不盲建。
- **丢失响应的硬证据**：测试假后端第一次 create 以 TimeoutError 拒绝、probe 返回 `agent-probed-existing`；输出 `createCalls:1 / probeCalls:1`，返回 id 与记录 id 均为 probe id，随后再次 ensure 计数不增。以后验收不能只断言「最终拿到 id」。
- **放锁与 attempts 都有独立断言**：create 异常、pending probe 异常后都能立即 withLock 同 key；并发首用 attempts=1，预置 pending 1 → 2 → probe 未命中重建后 3，probe 命中/抛错不 bump。
- **内存实现的证据边界**：MemoryLockBackend 只证同进程互斥，MemoryIntentStore 只证本地状态转换与预置 pending 对账；真实 Postgres 原子条件更新、跨进程锁、重启恢复及 Agent/Environment/Session 装配仍归 Qoder，不写成平台已验证。
- **Deno 跑法**：cwd = 仓库根，`%USERPROFILE%\.deno\bin\deno.exe` 全路径；`check/test` 均带 `--cached-only`，test 不需要 read/net/env/run 权限；lint + fmt --check 各 Checked 3 files，测试 7 passed / 0 failed。
- **不回退证据**：evidence/tools/pipeline/web typecheck 全 exit 0；tools 33/33、0 skipped；三仓库防线各 14/14；扫描 108 文件 0 命中（105 + 3）。未改前端，不做 puppeteer/web build。
- **复跑清单口径**：§8 已给 cmd 原生「命令 + 预期 + 红旗」；没有中文 findstr 判据，示例 id 从测试代码逐字复制。验零网络看 Deno 未授予 `--allow-net`，不要在 HANDOFF 全文搜禁止词。
- **交接与排期**：编辑/提交前重读 HANDOFF/PROGRESS 并核对 HEAD；L12 后 = L2.7 → L10 → L11，L2.6 可插空，L15+ 储备段不提前派。平台侧未结仍为 **4 条**，本轮零 QCA、零 SQL、零平台操作、零网络调用，未读 `.env`。

**Qoder 补充（2026-11-23 演示引擎化方案定稿轮）——以上条目的排期与条数已被本轮覆盖：**

- **L12 状态 = 已验收**（用户 cmd 亲跑必跑 4 条全绿 + Qoder 只读裁定）；上一条的「待复跑」与「4 条未结」不再成立，现为 **5 条**。
- **L2.7 已从「体验评价待办」改为可派发编码任务**：TASKS.md 里重写为「演示引擎化 + A/B 面板同步」，新增 L2.8「机制动作词汇表 + 能力探测 + 三级降级」；派发顺序 L2.7 → L2.8，L2.8 硬依赖 L2.7 的引擎解耦。
- **演示面板数据分 A/B/C 三类（核心新口径，见 §4 第五处）**：A = 由 pack + 播放进度算出的结构计数（fan-in/out、触达文件数、本步跨越边数、累计边数），任何仓库都有，永远渲染；B = 源码可读的状态迁移（初始字面量 + 显式赋值，两条 citation 都要过 `checkCitation`），有条件渲染、**宁缺毋滥**；C = 运行时量（调用次数/耗时/命中率/队列深度）**禁止渲染**——离线包无事实来源，写出来就是红线 6。
- **参考站不能作为验收基准**：`designed-to-scale.vercel.app` 面板上的数字是作者为一套**虚构**教学系统手写的，不是从真实仓库推出来的。以后同类参考站提「它每步数字都在变」，回答方式是 A/B/C 分层，不是照抄观感。
- **演示引擎必须零仓库知识**：`web/src/lib/demo/` 下渲染与推导逻辑不得出现 `zustand`/`httpie`/`fastify` 字面量分支（L2.7 用 `findstr /S /I /R` 取证）；新仓库接进来只要 pack 合规就该自动出场景。
- **动作词汇表是封闭联合**：`focus / flow / invoke / stateDelta / branch / expand` 六种，新增种类必须先改 §4 再实现；三级 `mechanism > structural > narration` 必须在 UI 上有可见 badge，降级要用户看得见。
- **两个假绿防线**：空 `symbols` 的伪 pack 必须降到 narration（不许停在 structural 装样子）；httpie/fastify 必须 0 条 B 类状态值行。这两项只能靠 puppeteer 实跑取证，静态读代码抓不到。
- **不动的文件面**：`MapView.tsx`(387) / `mapLayout.ts`(251) 属 L2.6，`isoLayout.ts`(92，纯函数) 原样复用；`packages/schema/src/index.ts` 零改动（红线 3）——`SymbolRef.endLine` 是演示层自己的类型，不是契约字段。

