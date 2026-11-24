# HANDOFF — RepoPilot 当前快照

> 本文件是**跨 agent 交接的唯一状态载体**。每次交接覆盖对应小节，不要新建副本，不要把历史堆在这里（历史进 `docs/PROGRESS.md`）。
> 最后更新：2026-11-23 by Qoder CN（**V0.2.5 L2.7 已验收**：用户 cmd 亲跑必跑 4 条全绿——专项 `PASS 1290/1290` 且空 symbols 降级 `narrationSteps=11 / stateDeltaRows=0 / invokeRows=0 / flowAnimations=0 / consoleErrors=0`、全量逐行解析 `11 scripts 1551/1551` 且 0 FAIL、构建 `459 modules` + 扫描 `116 files 0 hits`、演示主观走查通过。CN 只读裁定：13 文件范围干净、§4 第五处逐字一致、引擎零仓库名命中、新脚本无永真断言、`challenges: []` 是纯类型绕行。**交付方 = Qoder 国际版实例（commit `803e7e8`），本地编码可交给它，平台侧永不可**。下一站 = **L2.8**（机制动作 + 能力探测 + 三级降级），其后 L10 → L11；未结平台事项仍 **5 条**。）
>
> 上一条（国际版 L2.7 本地实现轮原述）：客户端 scene/derive/engine/panel 解耦，八项可复算结构量、单跳焦点、完整上下文开关、RAF 平移缩放、真实源码跳转与移动端纵向滚动；只生成 focus/flow，stateEvents 空占位，不提前做 L2.8。改前全量 10 脚本/261 断言，改后 **11 脚本/1551 断言全绿**，逐项对账见 §8。

---

## 1. 此刻状态

**L2.7 开工基线（2026-11-23，Qoder 国际版）**：开工前现场执行 `git log --oneline -3`，输出依次为 `49ae180`、`3620277`、`66944c0`；`git rev-parse HEAD` 返回 **`49ae180f9fee69464eed018fe5642b9e62a06d47`**，`git status --short` 无输出。仅实施 L2.7 本地代码、构建与浏览器验收，不接手 CN 平台事项。

**当前 L2.7**：代码已拆分为冻结客户端契约、唯一指标计算、能力/状态探测、场景入口、SVG 引擎与面板；三仓库按原清单与加载路径取真实工件。八项结构量随步骤现算，B 行当前为 0，C 运行时量禁止出现。专项首跑发现移动端网格压缩导致外层不可滚动，已修为 max-content 行高；最终执行证据与改前/改后计数见 §8。用户复跑验收尚未发生。

**版本历史**：V0.1 已用户验收（`7f1495a`）。V0.2 的 L1–L6、L2 已验收，详细历史留在 PROGRESS；`0a8d40c` 是当时 L2 的交接基线，不是本轮基线。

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

**主干不变**：V0.2 已验收（检查点 `dbc74e3`）→ V0.2.5 L2.5 已交付并复核（`01276c2`，体验评价已由用户于 2026-11-23 给出，见下）→ L13 已交付并复核（`d7749b8`）→ L7 已交付并验收（`4adaa68`）→ L8 已交付并验收（`3dd2841`）→ L9 已交付并验收（`865d518`，验收记录轮 `265b792`）→ L14 已交付并验收（`042a592`；第 10/11 条用户实测，第 1–9 条按用户裁定接受归档）→ **L12 已交付并验收（`66944c0`；必跑 4 条用户 cmd 亲跑全绿 + Qoder 只读裁定四条语义真落地，其余条目按用户裁定归档；阶段 3 仅剩 L10 → L11）**。当前为 **L2.7 已交付并验收（交付方 = Qoder 国际版，commit `803e7e8`；必跑 4 条用户 cmd 亲跑全绿 + CN 只读裁定范围与形状，静态项按 CN 只读结果归档）**。下一站 = **L2.8**，其后 L10 → L11；L2.6 顺序无关可插空。`functions/` 原有 `.gitkeep` 与 L9 三个文件保留，L12 只新增 `functions/lib/coordinator/` 三个文件；真实 SSE transport、持久化协调器后端、Sites 部署与 QCA 联调未做，仍归 Qoder。Deno 2.9.8 已装在本机（`%USERPROFILE%\.deno\bin\deno.exe`，不在 PATH，见 §3）。

**L2.7 的输入已到位（2026-11-23 用户反馈，推翻上一轮「L2.7 不是可派发任务」的判定）**：用户给出 4 个具体体验问题——①节点漫游只是镜头移动、不代表机制在运行；②右侧面板缺动态反馈；③依赖固定模块、泛化不足；④信息密度高但缺焦点——并指定参考站 `designed-to-scale.vercel.app`，要求升级为「动态机制可视化系统」：引擎与场景数据解耦、通用视觉动作、面板同步、按源码证据区分结构/机制/真实运行并自动降级、保留源码跳转与 2D 地图。Qoder 只读源码后的裁定与 A/B/C 分层见 §4 第五处与 §7；关键偏离：**参考站的数字是作者为一套虚构教学系统手写的**，真实离线仓库没有等价事实来源，故 C 类（运行时计数）不做、已开平台事项，只落 A（结构计数）+ B（源码可读状态迁移）。

**关于 L17**：用户 2026-11-22 问「L13 之后是否直接进 L17」——**不是**。L17（判分逻辑服务端化预备）在 TASKS.md 属「储备（未派发）」段，前置条件是 **V0.3 联调通过 + Function 骨架定型**，两者都在 Qoder 平台侧（阶段 4）之后；现在派发动作等于让接手方自创接口，违反 HANDOFF §4「接口在我、实现在他」。

## 2. 坑清单（都是真踩过的，别重复踩）

- **国际版不能接本项目平台事项**：用户交接的只读探针结论为本实例 `region=global`、站点 API `openapi.qoder.sh`、名下 0 站点，与本项目 CN 平台账户（`productId=qoder-cn` / `region=cn` / `api.qoder.com.cn`）不同，故平台侧操作永不可交给国际版；判据是只读探针输出，不是工具是否可用。本轮未重跑平台探针，当前上下文无原始输出，不冒称本轮实测；§5 的「Qoder」「Qoder + 用户」均指 CN 会话。

- **两套边的端点域不同，别互推**（2026-11-23 L2.7 实测，CN 写判据时踩的）：`pack.depEdges` 的 `from/to` 是**文件路径**（`src/index.ts → src/vanilla.ts`），`pack.graph.edges` 的 `from/to` 是**模块 id**（`package-entrypoints → vanilla-store`）。所以「fan-in = depEdges 中 to===该模块 的计数」这种写法字面不可满足——必须先由模块的 `entry.path ∪ keySymbols[].path` 得到文件集再计数。L2.8 写 `invoke` 派生时同理：**调用事实只能来自源码 + `RepoSymbol.line/endLine`，不能来自任何一套边**。TASKS.md 的该条判据已按此更正。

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

**L2.7 新增第 11 条专项**：`scripts/verify/` 下 11 个可复跑回归脚本 + 共享库 `lib.mjs` + 总入口 `run-all.mjs`。十个旧脚本未改；改前/改后逐项实测见 §8。`_raw/` 已删除。

```bash
npm run verify                              # 全量：11 脚本 1551 项断言；逐项对账见 §8，不要截尾
node scripts/verify/qca-check.mjs           # 单条冒烟（zustand，7 项）
node scripts/verify/three-repo-check.mjs    # 三仓库全量 42 项；可传 repo id 只跑部分
node scripts/verify/repo-switch.mjs         # 仓库切换专项 15 项（zustand↔httpie）
node scripts/verify/switch-matrix.mjs       # Fix-1 视图切换矩阵 55 项
node scripts/verify/learningpath-check.mjs  # 导览逐步走完 learningPath 22 项
node scripts/verify/map-redesign-check.mjs  # 分层地图 + 导览交互 28 项
node scripts/verify/demo-mode-check.mjs     # L2.5 独立演示 + 源码联动 + 移动端 36 项
node scripts/verify/demo-engine-check.mjs   # L2.7 三仓库逐步指标/焦点/镜头/测试替身，1290 项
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

**离线探针（10 秒级、不起浏览器，接手型/中断型取证首选）**：`web/.vite/l28-probe.ts`（`.vite/` 已 gitignore，**不是交付物**，删了不影响任何脚本）用 `tsx` 直接调 `buildScene` 读三仓库工件，一次输出 capabilities、逐步层级分布、`invoke`/`stateDelta` 计数、空 `symbols` 降级结果、首算耗时与真实证据行样例。

```bash
cd web && ../node_modules/.bin/tsx .vite/l28-probe.ts
```

红旗：三行 JSON 少一行 = 该仓库工件路径或 commit 目录变了；`Cannot find package '@schema'` = 没在 `web/` 下跑（tsconfig paths 按文件位置解析）。**探针只证明派生层，DOM 渲染/徽章/chip 点击三项仍必须走 `npm run verify`**——别拿它当验收替身。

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

**L2.7 本轮未新增平台事项，未结仍为 5 条**（上述已划线推迟项不重复计数）。本节「Qoder」「Qoder + 用户」均指项目 CN 账户里的会话，不是国际版实例；国际版不可接手这些事项。本地开发与浏览器验证不受此限制。本轮零 QCA、零 SQL、零平台调用、零 credits，未读 `pipeline/.env`。

## 6. 变更

本轮以现场 HEAD `49ae180f9fee69464eed018fe5642b9e62a06d47` 为基线实施 **V0.2.5 L2.7**：

- 新建 `web/src/lib/demo/scene.ts`：逐字落地 §4 的全部类型、六个动作分支与 PanelRow 分支；不进入 schema 或工件。
- 新建 `derive/buildScene.ts` / `derive/metrics.ts` / `derive/capabilities.ts` / `derive/stateEvents.ts`（均在 demo 目录）：`buildScene(pack)` 唯一场景入口，A 类计数只有 metrics 一处实现；能力探测与空状态探测占位，本轮仅生成 focus/flow。
- 新建 `web/src/lib/demo/engine.tsx` / `panel.tsx`：SVG 等轴测渲染、RAF 平移缩放、1 跳邻居焦点、八项结构计数、能力徽章、真实/fixture 来源标记、画布和面板均使用 CitationChip。
- 修改 `web/src/components/DemoView.tsx` / `DemoView.css`：容器只管播放、跳步、焦点与完整上下文开关；移动端画布→控制→面板纵向排列，窄屏镜头适配，遵循减少动态效果设置。
- 新增浏览器专项 `scripts/verify/demo-engine-check.mjs`，挂入 `scripts/verify/run-all.mjs`；既有十个回归脚本不改，不删断言。假 pack 只存在该测试脚本的内存测试宿主，不写公开数据、不替换正常 App 数据源。
- `docs/HANDOFF.md` 覆盖本轮状态，`docs/PROGRESS.md` 只追加 §33；不改 AGENTS.md、TASKS.md、schema、MapView/mapLayout/isoLayout、store、packages、pipeline、functions、工件、数据目录、依赖清单或 lockfile。零平台调用、零 SQL、零 QCA、零 credits，未读取 `pipeline/.env`；浏览器仅访问本机开发服务。


## 7. 决策

- **场景契约与计算分离**：`scene.ts` 只声明客户端类型，`buildScene(pack)` 派生后由 DemoView `useMemo([pack])` 复用；播放帧只插值镜头，不扫描源码或重算全库。`durationMs = 1600 + actions.length * 420`，是演示停留时长，不是仓库执行耗时。
- **A 类唯一实现**：`deriveMetrics(pack, stepIndex)` 在 `derive/metrics.ts`；模块文件集 F = entry.path ∪ keySymbols[].path，fan-in=count(to∈F)，fan-out=count(from∈F)，本步边=count(from∈F OR to∈F)，内部边在本步边数中不重复；当前符号=count(path∈F)，总符号=pack.symbols.length。累计值使用学习路径前缀文件并集，因此回退和跳步可复算，不是会话点击历史。
- **图边不冒充依赖或调用**：保留 learningPath.relationEdgeIds 对应的工件结构关系动画，以免破坏既有演示；图边 label 不作为调用证据或 metrics 来源，flow 的 UI 明写「工件结构关系 · 非调用事实」。依赖计数独立读取 depEdges，二者没有一对一保证。
- **能力只承诺已实现层**：有 symbols、depEdges 与图关系时支持 structural/narration；当前步无关系或 symbols 为空时为 narration，徽章可见且写「无行为证据」。本轮不宣称 mechanism 能力；invoke/stateDelta/branch/expand 只声明，不生成画面动作。
- **B 类宁缺毋滥**：`deriveStateEvents()` 返回空数组；面板预留「源码中可见的赋值」行，场景入口要求 init/update 各经 checkCitation 才能保留。本轮三仓库皆 0 状态值行，不以 mock 数字填空。
- **checkCitation 不做强制类型断言**：现有校验器接受 RepoKnowledgePack，但不读取 challenges；派生入口使用 `{ ...pack, challenges: [] }` 作为临时校验视图（仅内存），不填假答案、不改导出签名或真实工件。每条 evidenceOnly 均过真实 checkCitation，画布/面板使用同一证据。
- **焦点与上下文**：默认仅当前模块与关系 1 跳邻居可见，其余节点保留 DOM 但 display:none/aria-hidden，不占可视画布；非当前节点 opacity=0.16，完整上下文开关恢复全图。RAF 从当前实际位置插值到新目标，快速跳步取消前帧；移动窄屏加近景缩放，减少动态效果时直接落定。
- **国际/CN 身份不互换**：§5 事项留给 CN 会话，国际版只交付本地代码；不重新调用平台探针，也不以没有来源的历史会话 id 推断账户关系。

## 8. 验证证据

**L2.7 开发自测（2026-11-23，国际版，本机 Git Bash 调度 Node/npm + 系统 Edge）**：基线是 §1 的现场 HEAD；下列命令均在仓库根实际执行，不把开发自测冒充用户验收。命令使用 cmd 可直接执行的形式，validate 参数相对 pipeline 工作目录。旧 L12 证据保存在 PROGRESS §30/31。

### 8.1 实际命令与可数输出

| 命令原文 | 现场结果 |
|---|---|
| `npm run verify`（改应用源码前） | **PASS 10/10 scripts；10 条 PASS n/n 求和 261/261**，完整输出未截尾 |
| `node scripts/verify/demo-mode-check.mjs` | **PASS 36/36**；desktop/mobile console errors 均 0，既有判据未修改 |
| `node scripts/verify/demo-engine-check.mjs` | 首跑 **1289/1290**，唯一失败为 mobile 外层不可滚动；移动端 grid 后两行改为 max-content，原断言未放宽；重跑 **PASS 1290/1290**，3 页 console/pageerror 均 **0** |
| `npm run verify`（改后） | **PASS 11/11 scripts；11 条 PASS n/n 求和 1551/1551**，0 FAIL；既有 261 条全部保留，新专项 1290 条 |
| `npm run typecheck --workspace=@repopilot/web` | `tsc --noEmit`，0 类型错误 |
| `npm run typecheck --workspace=@repopilot/pipeline` | `tsc --noEmit`，0 类型错误 |
| `npm run typecheck --workspace=@repopilot/evidence` | `tsc --noEmit`，0 类型错误 |
| `npm run typecheck --workspace=@repopilot/tools` | `tsc --noEmit`，0 类型错误 |
| `npm run build --workspace=@repopilot/web` | **459 modules transformed**；扫描门禁 **116 text files scanned, 0 hits** |
| `npm test --workspace=@repopilot/tools` | **33 tests / 33 pass / 0 fail / 0 skipped** |
| `npm run validate --workspace=@repopilot/pipeline -- "..\artifacts\zustand\9fed2eb\pack.json" --self-test` | **14/14，无跳过**；11 模块 / 12 挑战 / 16 文件 |
| `npm run validate --workspace=@repopilot/pipeline -- "..\artifacts\httpie\2105caa\pack.json" --self-test` | **14/14，无跳过**；12 模块 / 12 挑战 / 78 文件 |
| `npm run validate --workspace=@repopilot/pipeline -- "..\artifacts\fastify\0c7413a\pack.json" --self-test` | **14/14，无跳过**；11 模块 / 11 挑战 / 32 文件 |
| `node "scripts\scan-secrets.mjs" --self-test` | **scan-secrets self-test: PASS 17/17** |

### 8.2 全量回归逐脚本对账

| 脚本 | 改前 PASS | 改后 PASS |
|---|---:|---:|
| qca-check | 7/7 | 7/7 |
| three-repo-check | 42/42 | 42/42 |
| repo-switch | 15/15 | 15/15 |
| switch-matrix | 55/55 | 55/55 |
| learningpath-check | 22/22 | 22/22 |
| map-redesign-check | 28/28 | 28/28 |
| demo-mode-check | 36/36 | 36/36 |
| demo-engine-check（新增） | — | 1290/1290 |
| layout-overlap-check | 18/18 | 18/18 |
| mobile-overflow-check | 11/11 | 11/11 |
| open-challenge-check | 27/27 | 27/27 |
| **脚本数 / 断言数** | **10 / 261** | **11 / 1551** |

十个既有脚本与共享库 lib.mjs 零修改；run-all 只登记新增专项。完整日志在已忽略的 `scripts\verify\.shots\l2.7-verify-before.log` / `l2.7-verify-after.log`，两次均完整运行、没有截尾，截图同目录；不提交图片/日志，不以截图取代断言。

**实际执行过的日志求和命令（cmd 可直抄）**：

```cmd
node -e "const fs=require('fs'),p=require('path');for(const phase of ['before','after']){const m=fs.readFileSync(p.join('scripts','verify','.shots','l2.7-verify-'+phase+'.log'),'utf8').split(/\r?\n/).map(s=>s.match(/^PASS (\d+)\/(\d+)$/)).filter(Boolean);console.log(phase,m.length,'scripts',m.reduce((n,x)=>n+Number(x[1]),0),'passed',m.reduce((n,x)=>n+Number(x[2]),0),'total')}"
```

```text
before 10 scripts 261 passed 261 total
after 11 scripts 1551 passed 1551 total
```

两次各脚本汇总全部为 PASS；改后 **0 FAIL**、全部浏览器错误检查为 0。全量中的空 symbols 再次输出 11 步 narration、stateDeltaRows/invokeRows/flowAnimations/consoleErrors 均 0，与专项单跑一致。

专项成功输出逐行统计的实际覆盖（不是由 pack 数量猜测）：

| 真实仓库 | 八项计数逐步复算 | 相邻步 ≥2 项变化 | 实际点击 chip → SourceView | 捕获 RAF 中间态 |
|---|---:|---:|---:|---:|
| zustand | 11 步 | 10 对 | 22 次 | 1 组 |
| httpie | 12 步 | 11 对 | 24 次 | 1 组 |
| fastify | 11 步 | 10 对 | 22 次 | 1 组 |

所有步都测完整上下文开/关、单跳集合、透明度与活动关系精确匹配；面板和画布每枚 chip 都实际跳转到原 Citation 的精确路径和高亮行区间。

### 8.3 空 symbols 必须实际进引擎

专项直接动态 import 真实 buildScene 与 DemoView，把内存 symbols=[] 副本挂到隔离 React root，逐步读取 DOM/badge/动作/行/动画/数值；不是只检查 if 分支。副本与测试宿主醒目标注 **TEST DOUBLE / NOT REAL ARTIFACT**，semantic=mock、每张模块卡 fixture=true。真实 App 的 pack 引用、完整 store、输入、localStorage/sessionStorage 在测试前后逐字不变，宿主卸载后不留调试入口；不写 web\public\data，不混入真实数据源。

**实际执行** `node scripts/verify/demo-engine-check.mjs`，输出 `PASS 1290/1290`；同次输出的原始 JSON 含全部 11 步 observations（完整保存于 `scripts\verify\.shots\l2.7-demo-engine-passed.log`）。从该 JSON 提取的可数汇总如下，不是预期值：

```json
{"label":"TEST DOUBLE / NOT REAL ARTIFACT","case":"empty-symbols","sourceRepo":"zustand","sourceCommit":"9fed2eb2f3af672da9f7bf694b996df3831fc207","steps":11,"narrationSteps":11,"stateDeltaRows":0,"invokeRows":0,"flowAnimations":0,"symbolTriplesAllZero":true,"consoleErrors":0}
```

11 步均只生成 focus，画布 0 flow 路径/动画，3 类符号值（本步/总数/累计）每步均为 0；A 类其余计数仍由独立 oracle 复算并比对 scene + DOM + 显示文本。三真实仓库共 34 步均无 B 类状态行、invoke 或 C 类运行量。另测无效 path/version/range/anchor 被真实 checkCitation 拒绝、缺 learningPath/空 steps 的显式空态，全部通过。移动端修复后实测 `scrollTop=1228, scrollHeight=2039, height=784, visible=true, reachable=true`，不是仅暂停动画或隐藏溢出的假绿。

首轮失败日志保留在 `scripts\verify\.shots\l2.7-demo-engine-first-failed.log`，最终类型/构建/tools/防线输出保留在 `scripts\verify\.shots\l2.7-offline-checks.log`；本机日志和截图已忽略，不进入 commit。

### 8.4 四张截图

- scripts\verify\.shots\demo-engine-zustand.png — 真实 QCA 工件，桌面 1440×900。
- scripts\verify\.shots\demo-engine-httpie.png — 真实 QCA 工件，桌面 1440×900。
- scripts\verify\.shots\demo-engine-fastify.png — 真实 QCA 工件，桌面 1440×900。
- scripts\verify\.shots\demo-engine-mobile.png — 390×844，无横向溢出；滚到底的证据由实际滚动量 + 末尾 chip 可见性与命中检测证明，不只看截图。

### 8.5 用户必跑清单（cmd 原生、自包含）

以下是**本轮待用户复跑验收**的完整清单，不引用上一位 agent 的编号；开发自测不是用户已验收。工作目录 C:\Users\28894\Desktop\qoder，Node ≥22，已有 npm 依赖与系统 Edge。截图/日志均在本机，不上传平台。

| # | 完整命令或操作 | 预期 | 红旗 |
|---|---|---|---|
| 1 | `git log --oneline -3`<br>`git show --stat HEAD`<br>`git status --short`（逐条执行） | 本轮提交前缀 V0.2.5 L2.7，恰好 13 文件（demo 新增 7、DemoView 两个、专项/总入口两个、文档两个），工作树干净 | 文件数或前缀不符、出现 schema/平台/工件/依赖等禁改路径 |
| 2 | `npm run verify` | 全部脚本 PASS，精确条数按 §8.2；空 symbols JSON 有 11 步 narration、0 状态行/调用行/flow 动画、0 consoleErrors；每页 console/pageerror=0 | 任一 FAIL、旧脚本断言减少、只有 exit 0 而无可数输出、假 pack 出现在正常 App 数据源 |
| 3 | `npm run dev --workspace=@repopilot/web`；在终端打印的本地地址打开动态演示（结束用 Ctrl+C） | 三个真实仓库均可播放/前后跳步/源码跳转；相邻步 ≥2 项结构量变化、非当前透明度 ≤0.2、1 跳焦点与完整上下文可切换、镜头非瞬切；390×844 可滚动到底且控件不遮挡 | 面板数字静止、假运行量、缺引用、焦点/面板不同步、移动端横向溢出或底部不可达 |

**归档项，不要求用户重复跑**：§8.1 的四包 typecheck、web build/扫描门禁、tools 33/33、三仓库各 14/14、扫描自测 17/17，以及下面的静态范围检查；必要时可用各行完整命令复现。专项已纳入必跑 #2，无需再单独执行；只排查专项时用 node scripts\verify\demo-engine-check.mjs。

| 静态核对（cmd） | 预期 | 红旗 |
|---|---|---|
| `findstr /S /I /R "zustand httpie fastify" web\src\lib\demo\*.ts*` | **实测 0 行**（原生 findstr 无命中时 exit 1 为预期；另用下方递归命令证实实际查到 7 文件） | engine/panel/derive 出现仓库特判，或文件数不符导致空搜索假绿 |
| `git diff HEAD^ HEAD --name-only -- AGENTS.md TASKS.md packages pipeline functions artifacts web\public\data web\src\components\MapView.tsx web\src\lib\mapLayout.ts web\src\lib\isoLayout.ts web\src\store.ts package.json web\package.json package-lock.json` | 0 路径 | 任何受保护路径变化 |
| `git diff HEAD^ HEAD -- scripts\verify\run-all.mjs` | 仅添加 demo-engine-check.mjs 一条登记 | 删除旧脚本、改旧判据或放宽失败退出行为 |

递归文件计数命令亦已实际执行，输出 **DEMO_FILES 7**：

```cmd
node -e "const fs=require('fs'),p=require('path');const d=p.join('web','src','lib','demo');const f=fs.readdirSync(d,{recursive:true}).filter(n=>n.endsWith('.ts')||n.endsWith('.tsx'));console.log('DEMO_FILES',f.length);if(f.length!==7)process.exitCode=1"
```

本轮提交前用 `git diff` 的工作树对照复查禁改范围（0 路径），并核对 **PROGRESS_APPEND_ONLY true / HANDOFF_SECTION_4_UNCHANGED true**；表中 HEAD^→HEAD 是提交后的同一检查。

本清单无中文 findstr 判据、无 grep/sed/awk/heredoc，不以“exit 0”替代测试数；不触发 QCA 真实生成、平台工具、SQL、发布或账号探针。

### 8.6 用户实测结果（2026-11-23，Qoder CN 合并后的必跑 4 条，用户 cmd 亲跑）

| # | 必跑项 | 用户证据 | 判 |
|---|---|---|---|
| ① | 专项 + 空 symbols 降级（唯一不可归档的执行证据） | 末行 `PASS 1290/1290`；降级日志 `narrationSteps=11`、`stateDeltaRows=0`、`invokeRows=0`、`flowAnimations=0`、`consoleErrors=0` | ✅ |
| ② | 全量回归计数（逐行解析，不信 exit code） | 11 个脚本 PASS 行，求和 **1551 / 1551**，FAIL 行 0；脚本清单含 `demo-engine-check`，无删减 | ✅ |
| ③ | 构建 + 扫描门禁 | `✓ 459 modules transformed`；`scan-secrets: PASS (116 text files scanned, 0 hits)` | ✅ |
| ④ | 演示主观走查（三仓库播放/跳步/面板同步/焦点/镜头过渡/源码跳转/移动端） | 通过。**注：用户只给了结论、未附具体观感描述**，故本轮不据此调整 L2.8 的验收口径，L2.8 交付后走查项要逐条写清看到什么 | ✅ |

**Qoder CN 只读裁定（本轮由 CN 执行，属接口/范围裁决，不是代跑验收）**：

- **范围干净**：`git show --stat 803e7e8` = 恰好 13 文件；`MapView.tsx` / `mapLayout.ts` / `packages/schema` / `artifacts` / `web\public\data` / `package.json` / `pipeline` / `functions` **零出现**；`run-all.mjs` 只 +1 行登记新专项，旧脚本与 `lib.mjs` 未改。
- **§4 第五处逐字一致**：`web/src/lib/demo/scene.ts` 的 `DemoTier` / `DemoEvidence` / `SymbolRef` / `DemoAction`（六分支全声明）/ `PanelRow` / `DemoStep` / `DemoScene` 与 §4 完全相同，无自创字段或分支。
- **降级是真分支不是文案**：`derive/capabilities.ts` 里 `pack.symbols.length === 0 → ['narration']`；`derive/stateEvents.ts` 返回 `[]`（本轮占位，未提前实现 L2.8）；`derive/metrics.ts` 是 A 类唯一实现处。
- **引擎零仓库知识**：`grep -rn -iE "zustand|httpie|fastify" web/src/lib/demo/ web/src/components/DemoView.tsx` → **零命中**。
- **断言诚实化未回退**：新专项 70 个 `ok(` 判定站点，**无一处 `, true)` 永真占位**（L2.5 那轮的坑没重犯）；1290 条来自循环覆盖（34 步逐项复算 + 31 组相邻步 + 68 次真实 chip 跳转 + 11 步降级）。
- **两处技术判断经 CN 复核成立**：① `checkCitation` 只读 `pack.files` / `pack.repo` / `pack.source`，**不读 challenges**，故 `{ ...pack, challenges: [] }` 是纯类型绕行、不改校验语义；② `depEdges` 端点确为文件路径、`graph.edges` 端点为模块 id，他对 A 类判据的修正是必要的（原判据是 CN 写错，已更正 TASKS.md 并记进 §2）。
- **AGENTS.md 命令表计数已由 CN 同步**：`npm run verify` 从过期的「8 脚本 / 207 断言」改为「11 脚本 / 1551 断言」（他按指令只报 §9 未自行改规则文件，计数同步归 CN）。

### 8.7 国际版 L2.8 中断快照的接手前基线（2026-11-24，CN 离线实测，非用户验收）

快照 = `cc4d177`（12 文件 / 1610 新增 / 62 删除），消息明写「中断快照（积分耗尽，未验收）」。国际版会话 `8fdd1a31` 在 CN 端点未注册（`CHAT_SESSION_NOT_FOUND`），以下结论全部取自仓库实物。

**编译三门（CN 亲跑，秒级）**：`typecheck web` 11.8s 通过；`typecheck pipeline` 6.7s 通过；`build web` 4.3s 通过 + `scan-secrets: PASS (119 text files scanned, 0 hits)`（116→119 是新增源文件所致）。

**离线探针**（`web/.vite/l28-probe.ts`，`.vite/` 已 gitignore、不进快照；命令 `cd web && ../node_modules/.bin/tsx .vite/l28-probe.ts`，约 10 秒，不起浏览器）直接调 `buildScene` 读三仓库工件：

| 仓库 | symbols | buildScene 首算 | capabilities | 步骤层级分布 | invoke | stateDelta 面板行 | 空 symbols |
|---|---|---|---|---|---|---|---|
| zustand | 243 | 23.4 ms | mechanism+structural+narration | 9 mech / 2 struct | 11 | **1** | narration，0 invoke/stateDelta |
| httpie | 1563 | 70.1 ms | 同上 | 11 mech / 1 struct | 22 | **5** | 同上 |
| fastify | 874 | 89.4 ms | 同上 | 11 mech | 22 | **5** | 同上 |

- **假绿点①（空 symbols 降级）离线已证**：三仓库清空 `pack.symbols` 后全部退 `narration`，`invoke`+`stateDelta` 计数为 **0**。L2.7 建的通道没被改回 structural。浏览器轮只需复现 DOM/徽章层。
- **TASKS L2.8 剩余任务 4（构建耗时）与任务 5 的证据块已由本探针回答**：真实 stateDelta 样例——httpie `httpie/downloads.py:113 ext = '.txt'` → `:118 ext = '.html'`；fastify `lib/reply.js:775 let errorLogged = false` → `:782 errorLogged = true`（另 `:843/:847 sourceOpen true→false`）；zustand `src/middleware/devtools.ts:640 let inDefaultValue = false` → `:649 inDefaultValue = true`。这些原文取自 `pack.source`，能进面板即已过 `checkCitation`。
- **CN 上一条判据自我更正**：`demo-mechanism-check.mjs:475` 硬要求每仓库 `records.length >= 1`，我先前判它"会逼执行方编造"。实测真实证据就有 1/5/5，**该断言今天不红**，性质从「打回项」降为「泛化隐患」（换一个真没有可读状态赋值的仓库就会硬失败）。仍建议按裁定③改成条件式 + 降级断言，但优先级低于浏览器回归。
- **待查（探针答不了，必须浏览器）**：`npm run verify` 一轮的真实条数（1551 基线是否守住）；`demo-engine-check.mjs:657` 的 `same(state.panelChips, labels)`（labels 只来自 learningStep）与 mechanism chip 是否冲突；截图 4 张。
- **范围自查**：`packages/schema` / `artifacts` / `pipeline` / `functions` / `MapView.tsx` / `mapLayout.ts` 在 `cc4d177` 中零出现，契约未动 ✓；`grep -rn -iE "zustand|httpie|fastify" web/src/lib/demo/` 零命中 ✓。

## 9. 顺手发现

- **L2.7 开工回归计数与 AGENTS 命令表不符**：2026-11-23 在现场 HEAD `49ae180f9fee69464eed018fe5642b9e62a06d47`、应用源码未修改时完整执行 `npm run verify`，实测 **10/10 脚本、261/261 断言**（7+42+15+55+22+28+36+18+11+27）；AGENTS.md 命令表仍写 8/207。本轮仅报备，不修改 AGENTS.md，不删减或放宽既有断言。
- **L2.7 计数口径纠偏**：`depEdges.from/to` 实际是文件路径，不是模块 id（`pipeline/src/parse.ts` 的 `collectEdges`）。模块文件集仅取 `entry.path` 与 `keySymbols[].path` 去重；fan-in/out 分别统计 to/from 落在集合中的边，内部边可分别贡献两个方向；“经过边”用 OR 每条只计一次。`graph.edges` 是 QCA 叙述关系，不能把其数量混成解析依赖计数，更不能推出调用事实。本轮不改 schema 或工件。

- **本轮 L2.7 没有范围外修复**：L2.6 标签通道、L13 扫描门禁边界、mock open 题静态进 bundle 等遗留问题均未处理；以下协调器问题保留为 L12 历史约束。
- **内存后端不冒充持久化/多进程证据**：L12 仅证明同进程按 key 单飞、预置 pending 的对账状态机与异常放锁；Postgres 原子条件更新、跨进程互斥、真实重启恢复仍需 Qoder 平台后端装配后验证，归 §5 既有事项。
- **created 缺 resourceId 是需要后端守住的完整性约束**：本地状态机选择显式抛错而不是重建；真实 IntentStore 应保证 created 必有 id，避免状态损坏时制造第二套资源。
- **真实 transport 与 zod 部署形态仍未结**：L9/L14 的既有平台边界没有因 L12 本地绿灯而改变；本轮没有修改或扩散这些路径。

**Qoder 方案定稿轮（演示引擎化）只读源码时的发现（未处理，仅记录）**：

- **`RepoSymbolSchema`（`packages/schema/src/index.ts:31-38`）已带 `line`/`endLine`**，但 `ModuleCardSchema.keySymbols`（`:64-74`）只落 `{name,path,line}`，**丢掉 `endLine`**。演示要做「函数体高亮 / 调用区间」只能从 `pack.symbols` 反查 span，不能指望卡片。**L2.7 的 `SymbolRef` 因此自带 `endLine`，不去动契约**（红线 3）。
- **`DepEdgeSchema`（`:41-46`）只有 `kind:'import'|'reexport'` + `typeOnly`，没有「谁调用谁」**；`GraphEdgeSchema`（`:85-91`）有 `label?` 但它是叙述文本，不是调用事实。所以任何 `invoke` 动作必须由源码 + 符号跨度解析得出，**绝不能从依赖边编造**——这是 L2.8 存在的根因。
- **`pack.source`（`:177`）是 `z.record(string,string)` 的 path→全文**，意味着状态迁移取证（初始字面量 + 显式赋值）在本地离线即可完成，**零 credits**。这是 B 类数据能落地的唯一原因。
- **方案定稿时 DemoView 的 360 行耦合问题已由 L2.7 拆分处理**：现在容器使用 memo 场景；isoLayout 原样复用。MapView/mapLayout 仍属 L2.6 文件面，本轮没有修改。
- **`checkCitation` 只证明引用落在真实 commit 的路径与行区间内，不证明该段代码支持结论**（L14 §8 已划边界）。故 B 类状态行只能表述为「源码中可见的赋值」，UI 文案写成「运行时值」就是越线。

## 10. 下一步

- **L2.7 已验收（2026-11-23，用户必跑 4 条全绿 + CN 只读裁定，证据见 §8.6）**：交付方是 **Qoder 国际版实例**，本地编码类任务可以交给它（额度独立、能跑 shell 与浏览器），平台侧仍归 CN。走这条路要付的代价：**两个实例的记忆不互通**，所以 §11 是 CN 同步的唯一通道，且它开工期间 CN 不要再改文档——本轮实测出现过它两次读取之间 §4 行号漂移（`49ae180` 提交落在中间），它自己发现并重读，没被骗，但下次并发提交仍可能让它的基线中途换。
- **下一站 = L2.8，执行方改为豆包新会话**（国际版积分 2026-11-24 见底，其未完成工作已锁进快照 `cc4d177`，接手前基线见 §8.7）。任务本身：真实源码派生的 `invoke` / `stateDelta` / `branch` / `expand`、机制层证据、三级降级徽章、误报三重护栏。**豆包只需补 §8.7「待查」那三项**（一轮 `npm run verify`、657 断言冲突判定、4 张截图），派生逻辑与 R1–R4 负例已到位，不许因看不懂就重写。
- **L2.8 判据两次更正的落点（执行方必读，别按旧版做）**：① L2.7 的「本轮禁止机制动作」「chip 只能来自 learningStep」是按轮划范围的限定，L2.8 起**迁移为逐条校验**——合法 chip 集 = 该步 `learningStep.evidence` ∪ 该步动作自带 `evidence`，且都过 `checkCitation`；不许简化成"只要过 checkCitation 就行"。② 「httpie 与 fastify 面板 0 条状态值行」是 CN 凭假设写的、**已作废**（实测它们有 5/5 条真实双引用 stateDelta）；替它的是仓库无关的正反对照：正向逐条双引用 + 合成 pack 负例 R1 init-only / R2 update-only / R3a 缺源 / R3b 越界 / R4 同行赋值伪装。
- **不变量三条不许迁移掉**：空 symbols → narration 且 0 条 invoke/stateDelta；C 类运行时量（调用次数/耗时/命中率/队列深度/并发数）一律禁止；`depEdges` 端点是文件路径、`graph.edges` 端点是模块 id，两套边都不得当作调用证据，`invoke` 只能来自 `pack.source` + `RepoSymbol.line/endLine`（`KeySymbolRef` 没有 `endLine` 是有意的，去 `pack.symbols` 按 name+path 反查）。
- **其后 L10 → L11**；L10 开工前须确认 L2.7/L2.8 已交付或用户明确放弃签字，L2.6 可另派但不混入本轮；L17 仍需 V0.3 联调与 Function 骨架定型。
- **L12 已验收的历史不重做**：单飞只证明同进程，内存状态机不证明真实持久化/跨进程锁；历史证据见 PROGRESS §30/31。
- **平台未结仍 5 条且全部留给 CN 会话**：国际版不处理 Sites/QCA/数据库/日志诊断等；C 类运行时数字仍禁止以离线 mock 冒充。

## 11. 给 Qoder 的记忆更新

- **身份边界是永久约束**：§5 所有 Qoder 标签都指 CN 账户会话，不是国际版；用户交接的探针结论为国际版 region=global / openapi.qoder.sh / 0 站点，本轮未重跑探针、不伪称有原始输出。国际版只做本地代码与验证，不能动任何平台资源；没有证据来源的历史会话 id 已撤回。
- **L2.7 的入口与文件面**：`web/src/lib/demo/derive/buildScene.ts` 的 `buildScene(pack)` 为唯一入口，DemoView 用 memo 保持场景稳定；`scene.ts` 的类型和六个动作分支逐字按 §4 声明，不进 schema/工件。engine/panel/derive 零仓库或层名特判，isoLayout 原样复用，MapView/mapLayout 不碰。
- **A 类唯一实现是 derive/metrics.ts**：文件范围只取模块 entry/keySymbols 引用路径去重。depEdges 的端点是文件路径，不能直接拿模块 ID 比较；fan-in/out 是集合内 to/from 的条数，本步边是 OR 去重计数。激活符号只指这些文件里的静态符号，不代表函数执行。
- **累计值 = 学习路径前缀并集**：跳步、回退按当前 index 重算，与点击次数无关；同一依赖边、同一符号在累计值里只计一次。新专项使用原始 pack 数组独立复算 scene 与 DOM 显示值，不拿 deriveMetrics 当自己的 oracle。
- **graph 与 depEdges 不混淆**：旧 relationEdgeIds 的结构连线保留，但明确「工件结构关系 · 非调用事实」，不显示 label 为调用结论，也不把图边数冒充依赖计数。L2.8 做 invoke 必须另从真实源码与符号跨度取证。
- **本轮实际只有 focus/flow**：stateEvents 返回空数组，三仓库 0 条 B 类状态行；mechanism 分支只是类型保留，不因 symbols 非空就宣称机制证据。symbols=[] 时每一步仅 focus，tier/capabilities 降至 narration，UI 明写「无行为证据」。
- **B/C 边界仍冻结**：B 未来仅渲染「源码中可见的赋值」，init/update 双引用要过 checkCitation；C 的调用次数/耗时/命中率/队列深度/并发数永不凭空生成。演示 duration 按动作数派生，是播放器时长而非仓库运行耗时。
- **引用校验适配不填假答案**：checkCitation 的输入类型是 RepoKnowledgePack，实际不读 challenges；使用只存在内存的 `{...pack, challenges: []}` 校验视图，未改 evidence 导出、schema 或真实 pack。画布和面板均用现有 CitationChip → SourceView。
- **视觉焦点规则**：默认保留当前 + 1 跳邻居，非当前 opacity=0.16，远端 display:none/aria-hidden/tabIndex=-1；DOM 节点仍保留以兼容既有数据完整性断言。完整上下文恢复全图；650ms RAF 平移缩放，快速跳步从当前插值位置续接并取消旧帧；减少动态效果设置受尊重。
- **假 pack 的隔离规则**：只在 scripts/verify/demo-engine-check.mjs 内存里，用 mock/fixture + 醒目 TEST DOUBLE 标记挂到隔离 React root；不替换正常 App pack、不写 storage、不写 web/public/data。无效 citation、缺失 learningPath 测试同样隔离。
- **基线必须现场取数**：本轮开工 HEAD=`49ae180f9fee69464eed018fe5642b9e62a06d47`，改前 verify 为 10 脚本/261 断言，AGENTS 的 8/207 过时，已在 §9 报备但不改 AGENTS；改后实测数字与完整 cmd 清单统一以 §8 为准，不凭 exit 0 猜测用例数。
- **后续与平台**：本轮只 L2.7；待用户验收后再派 L2.8，其后 L10→L11，L2.6 可另派，L17 仍属储备。平台未结仍 5 条，国际版不接手；L12 的历史验收与边界保存在 PROGRESS §30/31。


**CN 补充（2026-11-23 L2.7 验收轮）——上一条的「待用户验收」已失效：**

- **L2.7 已验收**（用户 cmd 亲跑必跑 4 条全绿，逐条见 §8.6）：`PASS 1290/1290`、空 symbols 降级五计数全 0/11、全量 `11 scripts 1551/1551` 且 0 FAIL、构建 `459 modules` + 扫描 `116 files 0 hits`、主观走查通过。交付 commit `803e7e8`，回接基线前移到该轮的 CN 记录轮 commit。
- **执行方可以是 Qoder 国际版**（新口径，此前只写过豆包）：额度与 CN 独立、能跑本机 shell 与浏览器、原生读 AGENTS.md，所以红线不必每条重贴但仍建议在派发消息里带上。**平台侧永不可交给它**（账户/域名不同，落错账号不可逆，见 §2 第一条）。
- **代价是记忆不互通**：它的裁定只能靠 §11 回传给 CN，且**两个实例不要并发改文档/提交**——本轮它读到过 §4 行号在两次读取之间漂移（CN 的 `49ae180` 提交落在中间），它选择重读而非信旧值，属正确处理，但并发提交仍是已知风险。
- **A 类判据以交付方定义为准**：`F = entry.path ∪ keySymbols[].path`，fan-in = count(to∈F)。CN 原写在 TASKS.md 的「`to===该模块`」不可满足，已更正；**L2.8 的 `invoke` 取证不得用任何一套边**。
- **AGENTS.md 命令表计数已由 CN 同步**为「11 脚本 / 1551 断言」——规则文件的计数同步是 CN 的责任，不该指望接手方改。
