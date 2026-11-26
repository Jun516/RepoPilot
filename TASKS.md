# TASKS — 可本地完成的任务清单

> 派发前必读 `AGENTS.md`（红线）与 `docs/HANDOFF.md`（坑与接口）。
> **当前状态（2026-11-26）**：L1–L14 已全部完成；L10 已签字（8571，PROGRESS §62），L11 已签字（8588，PROGRESS §68），L12–L14 已完成。**当前轮 = V0.3 平台第三步：Function 完整草稿（F1–F4）→ 发布（P1–P2）→ 真实 QCA（P3）→ 验收（A1）**。L15 起是储备，未获 Qoder 明确派发前不要做。
> **平台边界（2026-11-26 用户批准）**：仅限通过身份探针的 CN 账户会话、每步用户点头；执行方只按派发词逐字转写已审契约 DDL，不得自行设计/增删表结构；数据库结构由 Qoder CN 设计。
> 每条任务的"验收"是完成定义，缺一不算完成。

## 模型分档（订阅模型内选用；2026-11-26 起）

- **Kimi K3.1 Pro（0.95x）+ 推理强度「高」**：L2、L2.5、**L2.7、L2.8**、**L2.10、L2.11**、L5.5、L6、L7、L8、L9、L12 —— 需要架构判断、视觉质量、协议语义，或失败代价高的。
- **Qwen 4 Max（0.47x）**：L3、L4、L5、L10、L11、L13、L14 —— 规格清楚、结果可判对错的机械活。
- 判断依据不是价格而是**失败代价**：改错文案/接口能靠回归发现 → 便宜模型；改错编排、布局、协议 → 强模型。

---

## 当前派发 — V0.3 Function + 平台三步（2026-11-26，Qoder CN 定）

> 执行方先读 `AGENTS.md` / `docs/HANDOFF.md` / 本节。**执行模式（2026-11-26 用户裁定，取代逐条派发）**：F1–F4 允许在同一对话框内连续执行，做完一条直接做下一条，不需要等新派发词；每条仍独立完成「实现 → 编译门槛 → 更新 HANDOFF/PROGRESS → 单独 commit」，commit 后不停。**必须停下报备的例外**：要改冻结契约（`packages/schema`）、要新增依赖（F1 的 esbuild 除外）、需要平台写或真实 QCA、触碰本条的「明确不做」、同一错误两次修不好。P1–P3 不在连续执行范围，必须 CN 账户会话 + 用户逐项点头。测试全部归用户；执行方只跑编译门槛（见每条），不跑 verify/check/防线/puppeteer/dev/preview/mock。

### F1 · Function 可部署骨架 + 依赖打包

- **目标**：把 `functions/` 从“库 + fixture”变成可交给 `prepare_site` 的自包含目录；不接 DB/QCA。
- **落点**：`functions/index.ts`（平台入口，`Deno.serve`，只 import `./_qoder/backend.mjs` 与 `./app.mjs`）、`functions/app.ts`（可本地检查的纯 handler）、`scripts/build-functions.mjs`（esbuild 打包）、根 `package.json` 加 `build:functions` 脚本；不改 `packages/schema`。**部署目录 = `functions/dist/`（P1 的 `functionDirectory`）**：构建后根上必须有 `index.ts`（可由 `functions/index.ts` 原样拷入，写法保持类型擦除后仍是合法 JS/TS）、`app.mjs` bundle；`_qoder/` 只存在于平台注入侧，不落盘。
- **打包决策（默认 A，不得自行换）**：A 构建期 esbuild bundle（推荐；zod + `@repopilot/schema` + `@repopilot/tools` + `@repopilot/evidence` 进一个 `functions/dist/app.mjs`；部署目录无裸 `@repopilot/*`/`zod`/`node:` import；`_qoder/*` 保持 external）；B `npm:zod`（依赖 Deno npm 解析）；C 复制 zod 源（重复/漂移）。选 A；遇到 Deno 兼容问题停下报备，不静默切换。
- **验收**：`functions/index.ts` 存在且 `Deno.serve`；`npm run build:functions` 产出 bundle；部署目录 grep 无裸 workspace/zod 导入、无 `_qoder` 实体目录；`app.ts` 至少真实使用一次 `@repopilot/tools` 的 zod schema（不能全被 tree-shake）；本机有 Deno 则 `deno check functions/app.ts`，没有则在交付说明标注“未做 Deno 编译检查”；typecheck×2 + web build；不跑任何测试；HANDOFF/PROGRESS/commit。
- **明确不做**：不接 DB、不接 QCA、不改 web、不改 schema、不 prepare/publish、不读 `.env`。

### F2 · Function 业务骨架：auth + DB + coordinator + 静态 pack

- **目标**：`/api/health`、`/api/pack`、`/api/conversation` 等基础路由；`createSiteContext`/`requireUser`；六表读写 + coordinator 持久化；pack 从打包数据读。
- **落点**：`functions/app.ts`、`functions/lib/*`（适配层）；可复用 `functions/lib/coordinator/`；不改 `packages/schema`；不写 SQL。
- **验收**：路由同时支持 `/functions/v1/app/...` 与 `/app-d{32hex}/...`；chat 路由 `requireUser`，owner 只来自 SDK；六表只按 `docs/DB-CONTRACT-V0.3.md` 读写；无 DDL；coordinator 的锁/意图落库，unknown 不删除；稳定错误码；无 secret；typecheck×2 + web build；不跑测试。
- **明确不做**：不接 QCA、不改前端、不 prepare/publish、不改表结构。

### F3 · QCA transport + SSE + dispatch + evidence

- **目标**：真实 Managed chat 链路；官方资产优先；工具 dispatch/证据校验/重连/预算；不真实调用 QCA。
- **落点**：`functions/lib/qca-session.ts` 适配 + 官方 `cloud-agents.mjs`/`sse.mjs`/`sse-chat` 复制到 `functions/`；`QODER_PAT` 只在 Function 内 `Deno.env.get`；origin 从 `get_context.runtime.cloudAgents.apiOrigin` 的服务端配置取；模型服务端固定。
- **验收**：复用官方 SSE handler/transport；custom tool 事件 → 工具 → 证据校验 → `user.custom_tool_result`；重连/历史去重不重发；预算/配额；错误码稳定；mock 不进生产；`QODER_PAT` 不进 `secretNames`/前端/日志；不真实调用 QCA；typecheck×2 + build；不跑测试。
- **明确不做**：不在本地起真实 QCA、不 publish、不改 schema、不读 `.env`。

### F4 · 前端真实模式

- **目标**：AskView 从 mock 切到真实 `/functions/v1/app/api/...`；保留 dev mock 开关。
- **验收**：真实端点、SSE、引用 chip、加载/空/错误/重连；mock 只在 dev flag；无 secret；typecheck×2 + web build；不跑测试；HANDOFF/PROGRESS/commit。
- **明确不做**：不改 mock 契约、不改 schema、不 publish。

### P1 · 平台 Function 草稿（需用户逐项点头）

- **前置**：F1–F4 完成；CN 侧或同 CN 账户订阅会话；身份探针。
- **步骤**：`get_database_schema(refresh:true)` + 新 `requestId` → 新 `schemaRef`；`prepare_site` 带 `functionDirectory`、`databaseAccess: read_write`、同一 projectId；记录 actionId；不 publish。
- **验收**：探针通过；schemaRef 新鲜；draft ready；站点仍 private/未发布；actionId 落 HANDOFF；零 QCA/零 DML。
- **明确不做**：不发布、不改 DB、不真实 QCA。

### P2 · 公开发布（需用户逐项点头）

- **前置**：P1 draft ready；用户明确同意公开发布/公开访问。
- **步骤**：`publish_site` 用 P1 actionId；`get_publish_status`；`show_publish_confirmation`。
- **验收**：发布成功；站点可达；公开访问已确认；actionId/状态落 HANDOFF；零 QCA/零 DML。
- **明确不做**：不删除站点、不改 DB、不真实 QCA。

### P3 · 真实 QCA 联调 + 用户验收（需 credits 授权）

- **前置**：P2 发布；用户授权真实 QCA/credits；用户执行测试。
- **验收**：按 `docs/ROADMAP.md` V0.3 清单：10 问 ≥9/10 有效引用；仓库外拒答；无 key；缺 PAT 稳定错误；刷新/重连不重发；会话隔离；并发首用一套 Agent/Environment/Session；credits/延迟记录。
- **明确不做**：执行方不跑验收、不代报通过条数；失败另开修复轮。

### A1 · V0.3 验收台账

- **执行者**：CN + 用户。
- **验收**：用户实测结果回传后，更新 TASKS 状态、PROGRESS 验收记录、HANDOFF 下一步；不代跑测试、不猜断言总数。

---

## 第一梯队 — V0.2 收尾

### L1 · 浏览器验证脚本入库 ⚑ 第一个做

- **目标**：把验证能力从会话临时目录变成仓库资产，后续每条任务都能自证没改坏。
- **落点**：`scripts/verify/_raw/` 里已备好 14 个原始脚本（本次交接前从会话临时目录抢救入库）。整理进 `scripts/verify/`：保留仍有回归价值的 `three-repo-check` / `switch-matrix` / `repo-switch` / `learningpath-check` / `map-redesign-check` / `qca-check` / 移动端诊断类，废弃脚本删掉并在 HANDOFF 说明删了什么。
- **验收**：`npm run verify` 或 `node scripts/verify/<x>.mjs` 单条命令可跑；每条脚本输出 `PASS n/n` 且断言控制台错误为 0；脚本内不写死绝对路径（Edge 可执行路径走参数或环境变量）；截图输出到 gitignore 目录；`_raw/` 整理完即可删除。
- **备注**：断言条目以 `docs/PROGRESS.md` V0.1 §3 / V0.2 §6–8 为准。**不要为了让脚本通过而放宽断言。**

### L2 · mapLayout 分层规则泛化

- **目标**：三仓库地图布局都合理，而不是只有 zustand 好看。
- **落点**：`web/src/lib/mapLayout.ts`。
- **验收**：httpie（Python CLI，12 模块 / 39 边）与 fastify（插件式，11 模块 / 36 边）在 1440×900 下：层带划分可解释、无节点重叠、边交叉明显少于改动前、无标签压节点；移动 390×844 无横向溢出；zustand 布局不回退。附改动前后截图对比。
- **备注**：现在按"工具→绑定→中间件→核心"的 **zustand 层名**硬编码，对其他语言/架构风格会失效。层归类要基于数据（边的出入度、schema 里的 layer 字段）而非层名字符串匹配。

### L2.5 · V0.2.5 动态可视化演示模式（用户新增需求）

- **目标**：与现有架构地图并列、可自由切换的**分步演示视图**。参考 `https://designed-to-scale.vercel.app/` 的立体感 + 逐步讲解 + 交互动画。
- **落点**：新建组件（如 `web/src/components/DemoView.tsx` + `web/src/lib/isoLayout.ts`），顶栏加视图切换；数据只读 `pack.learningPath` + 模块卡 + 真实边 + evidence。
- **已定的三个岔路口**（如需改向由用户裁定，不要自行推翻）：
  1. **渲染方式**：新建独立 SVG 等轴测画布（2.5D，CSS/纯 SVG 变换），**不引入 three.js**，也不给 React Flow 容器加 skew。
  2. **不改 schema**：镜头景深、每步停留时长、旁白分段等演示专有值**第一版在客户端推导**，不进工件。若你认为某些值必须沉淀成数据，写进 HANDOFF「给 Qoder 的记忆更新」，别动契约。
  3. **不与 L2 共用 `computeLayout`**：演示视图自带坐标体系，只读同一份 pack 数据，避免两条任务改同一函数。
- **验收**：以 zustand 的**状态更新与订阅流程**为主线，实现播放 / 暂停 / 逐步推进 / 模块高亮 / 协作关系边动画 / 源码联动（点 evidence chip → 现有源码查看器定位行）；键盘 ←/→ 与时间轴跳步可用；退出回自由模式状态正确；**现有架构地图与挑战功能零改动**（回归由 L1 脚本证明）；浏览器实测 ≥15 项断言、0 控制台错误；移动端可用。
- **备注**：数据已就绪（三仓库 learningPath 全有），**不需要任何 QCA 调用**。做完先交用户亲自体验，是否扩展到 httpie/fastify 由用户定。

### L2.7 · 演示引擎化 + 面板同步（用户 2026-11-23 反馈重定义，原「演示体验优化」）

- **目标**：把 L2.5 的演示视图从「节点漫游」升级成**引擎 + 场景数据解耦**的可泛化系统，并让右侧面板**每一步都有同步变化的内容**。用户反馈的四条问题即本轮范围：① 像节点漫游不像机制运行；② 面板缺动态反馈（对比 `https://designed-to-scale.vercel.app/` 每步数据同步变化）；③ 过度依赖固定模块、缺泛化；④ 非当前步的节点/连线仍占大量空间、缺视觉焦点。
- **落点**：新建 `web/src/lib/demo/`（`scene.ts` / `engine.tsx` / `panel.tsx` / `derive/buildScene.ts` / `derive/metrics.ts`），`web/src/components/DemoView.tsx` 降级为容器（播放控制 + 焦点态），`DemoView.css` 相应调整。
- **面板数据分三层，本轮核心口径（用户已拍板「加 A + B」）**：
  - **A 类 = 结构量，始终渲染，保证面板永不静止**。由 pack 结构 + 播放进度计算：当前模块 fan-in/fan-out、涉及文件数、本步经过的依赖边数、已激活符号数 / 总符号数、累计走过的边。**变的是"图走到哪了"的计数，不是仓库的运行时数据**——这是它合法的根据。数值一律现算，禁止硬编码。
  - **B 类 = 源码可直读的状态转移，条件渲染**。只有源码里真写着初始值字面量与显式赋值时才出现（例：`{bears: 0}` → `set({bears: n + 1})`），且必须同时带 `init` 与 `update` 两条证据、都过 `checkCitation`。**宁缺毋滥：找不到就整行不渲染。**
  - **C 类 = 运行时量，禁止出现**：真实调用次数、耗时、命中率、队列深度、并发数等。离线仓库没有任何事实来源，显示即为编造（红线 6）。designed-to-scale 的那些数字是**作者虚构的教学系统**的属性，不是真实仓库的属性，不要照搬这类数值形态。
- **已定的四个岔路口**（改向需用户裁定，不要自行推翻）：
  1. 渲染仍是独立 SVG 等轴测画布，**不引入 three.js / framer-motion，零新增依赖**；动画用 SVG + CSS/RAF。
  2. **不改 `packages/schema`**：`Scene/Step/Action/PanelRow/camera/durationMs` 全是客户端派生类型，不进工件、不进 `PublicKnowledgePack`。标题与旁白文本仍来自 `learningPath`（QCA 产物），客户端只派生镜头、时长、动作、计数。
  3. **引擎零仓库知识**：`engine.tsx` / `panel.tsx` / `derive/*` 里不得出现任何仓库名或层名字符串特判；能力差异靠 `derive/capabilities.ts` 探测 + 降级表达。
  4. **不与 2D 架构地图共用代码**：不碰 `MapView.tsx` / `mapLayout.ts`（那是 L2.6 的文件面），只读同一份 pack。
- **接口形状归 Qoder 定**：`DemoTier` / `DemoAction` / `PanelRow` / `DemoStep` / `DemoScene` / `buildScene(pack)` 见 HANDOFF §4「演示引擎」，**逐字实现，不要自创类型名、字段名或判别联合的分支**。要加动作种类先停下报备。
- **验收**：
  - 三仓库（zustand / httpie / fastify）用**同一份引擎代码**跑通；切换视图与现有 2D 地图、挑战、源码查看零回退；`npm run build` 通过。
  - 面板每步都有 A 类数值变化（步进前后 `metrics` 行至少 2 项数值不同，可断言）；A 类数值与 pack 结构逐项可复算。**判据已由 L2.7 交付轮更正**：`depEdges` 的端点是**文件路径**（如 `src/index.ts → src/vanilla.ts`），不是模块 id，原写法「fan-in 等于 `depEdges` 中 `to===该模块` 的计数」字面不可满足。正确口径见 HANDOFF §7：模块文件集 `F = entry.path ∪ keySymbols[].path`，fan-in = count(to∈F)、fan-out = count(from∈F)，累计值用学习路径前缀的文件并集（可复算，不是会话点击历史）。`graph.edges` 的端点才是模块 id，只用于 focus 邻居与 flow 动画，两套边不得互推。
  - 视觉焦点：非当前步节点 opacity ≤ 0.2 且只保留 1 跳邻居；步间镜头是平移+缩放过渡而非跳变；提供「显示完整上下文」开关。
  - 源码跳转保留：画面与面板里的每个 chip 仍走现有 `CitationChip` → `SourceView` 定位，不新造跳转路径。
  - 移动端 390×844：面板与画布叠放顺序明确、无横向溢出。
  - **浏览器实测（puppeteer + 系统 Edge）≥20 项断言、0 控制台错误**，附三仓库各 1 张截图 + 1 张移动端。
  - 泛化取证：`findstr /S /I /R "zustand httpie fastify" web\src\lib\demo\*.ts*` **在渲染与派生逻辑中不得命中**（注释与测试 fixture 路径除外）。
- **备注**：纯本地零 credits，不需要 QCA 调用或重生成。本轮**不做** B 类动作的画面表现（`stateDelta`/`invoke`/`branch`/`expand` 的动画），那是 L2.8；本轮只做面板 `stateDelta` 行的探测接口占位（可先返回空数组），别提前实现。

### L2.8 · 机制动作词汇表 + 能力探测 + 三级降级（依赖 L2.7 的引擎）

- **目标**：补上「机制运行感」——画面里发生调用、状态变化、条件分支、结构展开，而不只是高亮与连线闪烁。
- **落点**：`web/src/lib/demo/derive/calls.ts`、`derive/stateEvents.ts`、`derive/capabilities.ts`、`engine.tsx` 的动作渲染分支。
- **数据来源（全部已在冻结 schema 内，零改动）**：`RepoSymbol` 带 `line`/`endLine`（`packages/schema/src/index.ts:31-38`）给出函数与类的真实区间；`pack.source`（`:177`）是 path→全文。两者合起来可静态派生「谁在哪一行调用了谁」「哪个符号的初始字面量是什么」「哪一行做了赋值」。`depEdges` 只有 `from/to/kind/typeOnly`、**没有调用语义**，所以结构层只能画 import/reexport 流。
- **动作种类**（照 §4 的 `DemoAction` 判别联合，不新增）：`focus` / `flow` / `invoke` / `stateDelta` / `branch` / `expand`。**每个动作必须携带 ≥1 条过 `checkCitation` 的证据**，拿不到就不生成该动作。
- **三级证据分层必须在 UI 上明示**：`mechanism`（源码派生的调用/赋值/分支）> `structural`（depEdges 流）> `narration`（只有镜头+高亮+旁白，明写「无行为证据」）。徽章不许省略。
- **误报三重护栏**（调用点扫描是启发式；`checkCitation` 只保证「这行真存在」，不保证「这行真是一次调用」）：① 被调名必须在 `pack.symbols` 名称表内；② 扫描限定在调用方 symbol 的 `line..endLine` 区间内；③ 面板显示的就是那一行源码原文，用户点 chip 即可自证。注释与字符串行必须剔除。
- **验收（两条假绿点必须现场演示）**：
  1. **降级演示**：构造一份 `symbols` 为空的假 pack 跑引擎，画面必须退到 `narration` 层、面板不得出现任何 `stateDelta` 或 `invoke` 行——若仍画出调用弧线即编造，打回。
  2. **不编造数值演示**：跑 httpie 与 fastify，面板**不得出现任何状态数值行**（其源码没有可读的全局状态字面量）；若造出 `bears: 0 → 1` 之类或给出运行时计数，即踩红线 6。
  3. zustand 机制层：至少一条 `invoke` 与一条 `stateDelta`，证据行号与源码逐字吻合（用户点 chip 自证）。
  4. 性能：`buildScene` 进入演示时算一次并 memo，**只扫当前步涉及的文件**，禁止动画帧内全库扫描；给出三仓库 scene 构建耗时实测。
  5. 不回退 L2.7 断言集，`npm run verify` 相关脚本条数不减少。
- **备注**：同样零 credits、零 schema 改动。**真实运行追踪（跑仓库测试并插桩取数）不在本轮范围**，已记入 HANDOFF §5 平台侧。

### L2.9 · 相机 fit-to-content + 层级标签一致性（依赖 L2.8 已交付引擎；2026-11-24 由用户走查报出）

- **目标**：修掉走查两处缺陷，且**修法必须是仓库无关的算法**，不是给 zustand/httpie 调系数——否则载入随机仓库必复发。
- **落点（写死，只许改这些）**：`web/src/lib/demo/derive/buildScene.ts`、`web/src/lib/demo/engine.tsx`、`web/src/lib/isoLayout.ts`、`web/src/components/DemoView.css`、`scripts/verify/demo-mechanism-check.mjs`、`scripts/verify/demo-engine-check.mjs`、`docs/*`。要动别的文件先停下报备（L2.8 曾为合成夹具改了 `isoLayout.ts`，本轮因 fit-to-content 需要内容尺寸而**正式授权**，下轮不默认）。
- **缺陷 A：缩放不看内容**。现状 `buildScene.ts:137` `zoom: 1.8 - Math.min(neighbors.length, 12) * 0.04`（邻居越少放大越多）+ `engine.tsx:147` 再乘 `Math.max(1, Math.min(1.65, 600 / viewportWidth))`（600 是魔数）。要求：最终缩放由**实测内容包围盒 ÷ 实测视口**得出，`camera.zoom` 字段保留但降级为上限/偏好，删掉 600 与邻居数系数，`showContext` 走独立上限。
  - 判据写成不变量，不许写"某步看起来正常"：① 任意仓库任意步骤，本步渲染内容包围盒完整落在视口内（1px 容差）；② 合成极端夹具各 1 条断言——1 个符号 / 3 个 ≥60 字符超长名 / 0 邻居 / 12+ 邻居；③ `buildScene.ts` 与 `engine.tsx` 内不得再有 `neighbors.length` 参与 zoom 计算、不得出现 600 常量（grep 断言）。
- **缺陷 B：层级标签自相矛盾**。现状 tier 判定（`buildScene.ts:128`）不含 `expand`，机制带集合（`engine.tsx:139`）含 `expand`，导致 badge 写 `structural` 而画布挂「源码机制 · 源码启发式 · 非运行追踪」。**裁定：不改 tier 定义**（`expand` 的证据来自 `keySymbols` + `pack.symbols`，属结构层）。改标签渲染：带标题按卡的实际种类分组，只有 `invoke`/`stateDelta`/`branch` 卡才允许出现「源码机制」字样，`expand`/`flow` 卡标为「结构展开 · 来自模块关键符号」一类文案。
  - 判据：`tier !== 'mechanism'` 的步骤，DOM 内不得出现「源码机制」文本节点；三仓库逐步 + 合成夹具各断言一次。
- **不许回退**：L2.8 的 5709 条断言一条不减；`camera` 仍按 HANDOFF §4 形状（改语义不改形状）；`packages/schema`、`web/src/lib/demo/scene.ts`、`artifacts/` 零改动。
- **验收**：`npm run verify` 逐脚本 `PASS n/n` 求和 ≥ 5709 并单列新增条数；截图必须包含 **zustand 步 7、zustand 步 11、httpie 步 10** 这三张（用户报的具体位置，修没修好以这三张为准）+ 1 张移动端。
- **备注**：零 credits、零 schema 改动、零平台操作。

### L2.9R · 机制带卡宽恒定 + 镜头公式抽纯函数 + 画布高度收缩（L2.9 打回项；2026-11-24 用户走查报出）

- **判责与背景**：用户报「模块少了就自动把图片放大，且更多以前正常的步骤也出现了」。CN 定位根因在 CSS，不在镜头：`DemoView.css:100` 用 `repeat(auto-fit, minmax(min(100%,240px),1fr))` —— `auto-fit` 会塌缩空轨道并把剩余空间全部分给存在的卡，**卡越少每张越宽**；`:104` 又让 `.demo-action-svg { width: 100% }`，而 `:107` 的 `.demo-mechanism-label { font-size: 12px }` 是 **viewBox 单位**，于是倍率 = 卡内宽 ÷ 360：1 张卡在 1440 窗口是 2.67×、在 ~2500 窗口是 5.6×（12px 字画成约 67px）。L2.9 为修标签矛盾把机制带从 1 个 grid 拆成 2 个，单组卡数更少 → 每张更宽 → **回归被 L2.9 放大**。L2.9 交付的 fit-to-content 修的是画布镜头，与本缺陷无关，**保留不回滚**（CN 判据失误：未先读 CSS 就按 `camera.zoom` 反推现象；5959 条断言中没有任何一条测量卡片或卡内 SVG 尺寸，故脚本全绿而用户可见）。
- **目标（三条，必须同时满足"仓库无关"与"窗口宽度无关"）**：
  1. **卡宽与卡片数量解耦**：`.demo-mechanism-cards` → `repeat(auto-fill, 384px)` + `justify-content: start`（384 = 示意图 360 + 卡片左右内边距 24）；`.demo-action-svg` → `width: min(360px, 100%)`；示意图描边加 `vector-effect="non-scaling-stroke"`。
  2. **镜头公式抽成纯函数** `fitViewport(bounds, viewport, { minZoom, maxZoom, padding }) → { zoom, x, y }`，取值 **`maxZoom: 1` / `padding: 16` 是硬约束**；**`minZoom: 0.4` 是"可读下限告警阈值"，不是钳制下界**——实现必须是 `zoom = min(maxZoom, fitted)`，当 `fitted < minZoom` 时**仍返回 `fitted`**（包含优先，宁可文字小也不让内容溢出画布），同时把返回值里的 `belowReadableFloor` 置 `true` 供断言与后续提示使用；**禁止**写成 `Math.max(minZoom, fitted)`。**用户裁定：`maxZoom` 恒为 1，禁止任何放大**——画布内容是节点 + 文字标签，宁可留白也不放大文字换填充。DOM 侧只负责量 `getBBox()` 与写 `transform`，不得保留公式。
  3. **画布高度随内容收缩**：`showContext=false` 时 `.demo-canvas-wrap` 高度按本步内容包围盒比例（含 padding）计算，省下的竖向空间让给机制带（机制带才是信息密度高的区域，现被挤到需滚动）；`showContext=true` 保持现有 `flex: 1 0 280px`；移动端沿用现规则不收缩。
- **落点（写死，只许改这些）**：`web/src/components/DemoView.css`、`web/src/lib/demo/engine.tsx`、`web/src/lib/isoLayout.ts` 或新建 `web/src/lib/demo/camera.ts`（`fitViewport` 放哪二选一，写进 HANDOFF「决策」）、`scripts/verify/demo-mechanism-check.mjs`、`scripts/verify/demo-engine-check.mjs`、`docs/*`。要动别的文件先停下报备。**`packages/schema`、`web/src/lib/demo/scene.ts`、`artifacts/` 零改动**——`fitViewport` 是客户端函数，不进契约。
- **判据（写成不变量，不许写"某步看起来正常"）**：
  - **I1 示意图倍率恒定**：任意仓库任意步骤，窗口宽 1280 / 1440 / 1920 / 2560 四档下，`.demo-action-svg` 渲染宽 ÷ 其 viewBox 宽 ∈ **[0.90, 1.00]**；`.demo-mechanism-label` 实测字高 ∈ **[10.5, 12.6] px**。
  - **I2 与卡数无关**：同仓库内「1 张卡步骤」与「≥4 张卡步骤」的 `.demo-action-card` 渲染宽之差 ≤ 1px。
  - **I3 分组不得改变卡宽**（本回归的直接来源）：机制组与结构组各自独立跑 I1/I2，并断言两组卡宽相等、且等于拆分前单 grid 的等宽口径。
  - **I4 纯函数性质（不开浏览器，node 直跑）**：合成 bounds/viewport 组合穷举 ≥12 组，必须含 `bounds.width = 10× viewport.width`、`bounds = 1px`、`viewport.height = 0`（须返回不缩放而非 NaN/Infinity）、`bounds.width = 0`。两条硬不变量**互斥时包含优先**：
    - **I4a 包含**：内容非空时 `bounds.width × zoom ≤ viewport.width − 2×padding`，纵向同理，**无例外**。
    - **I4b 不放大**：`zoom ≤ maxZoom = 1` 恒成立。
    - `minZoom` 不参与钳制，只产出 `belowReadableFloor`。故 `bounds.width = 10× viewport.width` 这组的**正确输出是 `zoom ≈ 0.0999` + `belowReadableFloor = true`，不是 `0.4`**。
  - **I4c 输入域上界**（防止上述矛盾复发的事实依据）：断言真实调用路径上 `bounds.width ≤ layout.width`（`isoLayout.ts` 的 `ISO_VIEW_WIDTH = 1200`），并输出桌面 1280 / 1440 / 1920 / 2560 与移动 390 各档的 `fitted` 理论下界实测值。CN 粗算：桌面最窄档 1280 的下界约 0.69 > 0.4，即 `belowReadableFloor` **在桌面不可能触发**；只有移动端且本步可见内容横跨整个 1200 布局时才可能。执行方须用自己的实测数复核这个粗算，不一致就以实测为准并写进 HANDOFF「决策」。
  - **I5 禁止放大**：三仓库逐步实测 DOM scale ≤ 1（`showContext=false`）；出现任何 `z > 1` 即打回。
  - **I6 不回退**：L2.9 的 **5959 条断言一条不减**；zoom 相关旧断言可迁移语义，但必须逐条列出去向；`camera` 仍按 HANDOFF §4 形状（改语义不改形状）。
- **验收**：`npm run verify` 逐脚本 `PASS n/n` 求和 ≥ 5959 并单列本轮新增条数。截图必须包含 **zustand 步 1（只有 1 张 expand 卡的极端）、zustand 步 7、zustand 步 10（3 机制卡 + 2 结构卡）、httpie 步 10** 四张桌面，**外加 1 张 2560 宽窗口截图**（用户实际宽度——本缺陷在 1440 下只有 2.67×，脚本抓不到，2560 才是判据现场），以及 1 张 390×844 移动端。
- **备注**：零 credits、零 schema 改动、零平台操作。**本轮不做**：留白的另两种解法（旁白进画布空白区、把已走过节点纳入视野）——后者与 L2.7「非当前步 opacity ≤ 0.2 且只保留 1 跳邻居」的焦点规则冲突，需用户另行裁定，不要自行实现。

### L2.10 · 相机居中回归 + 画布高度不再钳死字高 + 回退布局归一化（L2.9R 打回项；2026-11-25 用户走查报出，含原 L2.9S 范围）

- **判责与背景**：用户走查报「上方演示只占右边一小部分，左边和中间大片空白，有无完整上下文都一样」。CN 只读复核定位两条独立根因，**都不在卡片几何上**（卡宽已修好）：
  1. **居中回归**：`web/src/lib/demo/camera.ts:49-50` 写 `x: viewportWidth / 2 - (x + width / 2) * zoom`，把可视窗口当成**原点在 (0,0)** 的矩形；而 `web/src/lib/demo/engine.tsx:186` 传进去的是 `{width: viewport.width / viewScale, height: viewport.height / viewScale}` —— viewBox 空间里**以 (600,310) 为中心**的矩形尺寸，原点被丢掉。L2.9 被删掉的那行 `layout.width / 2 - centerX * zoom` 是正确的，L2.9R 抽纯函数时把它改坏了。2560 窗口实测偏移约 +797px，方向正好把内容推向右侧。
  2. **高度常量钳死 px/unit**：`engine.tsx:27` `CANVAS_MAX_HEIGHT_PX = 280` 使画布元素约 2136×280，SVG `meet` 取 `k = min(2136/1200, 280/620) = 0.4516`（受高钳制），于是 1200 单位的全布局只画 542px = **画布宽的 25%**，节点名 `12.5 × 0.4516 ≈ 5.6px`。留白与字小是同一个常量的两个症状，**不是镜头问题**（`maxZoom=1` 不动）。
- **目标（三条，必须同时满足"仓库无关"与"窗口宽度无关"）**：
  1. **修居中，并把视口形状定死成 viewBox 空间矩形**：`camera.ts` 的 `CameraViewport` 改为 `{ x, y, width, height }`（viewBox 单位），`fitViewport` 内部 `const centerX = viewport.x + viewport.width / 2`、返回 `x = centerX - (bounds.x + bounds.width / 2) * zoom`（y 同理）；`engine.tsx` 传 `{ x: (layout.width - w) / 2, y: (layout.height - h) / 2, width: w, height: h }`。**`zoom = min(maxZoom, fitted)`、`maxZoom = 1`、`padding = 16`（viewBox 单位）、`minZoom` 只产出 `belowReadableFloor` 这四条语义不得动**，退化输入（`viewport.height = 0`、`bounds.width = 0`）仍须返回有限值。
  2. **画布高度从常量上限改为比例上限 + 可读下限，两态共用同一函数**：`fitCanvasHeight` 的 `maxHeight` 参数形状不变（纯函数不读 DOM），由 `engine.tsx` 按 `window.innerHeight` 计算后传入：`CANVAS_MAX_HEIGHT_RATIO = 0.45`、`CANVAS_MIN_READABLE_HEIGHT_PX = 420`、`CANVAS_DESKTOP_HEIGHT_CAP_PX = 660`，取 `clamp(natural, 420, min(660, 0.45 × innerHeight))`。**`showContext=true` 与单跳走同一个高度函数与同一组 clamp，差别只在 `natural` 的 bbox 来源**（完整上下文 = 全布局包围盒，单跳 = 本步内容包围盒）；`DemoView.css:95` 的 `flex: 1 0 280px; min-height: 280px` 本轮**正式授权修改**——该规则在有机制带的滚动 stage 里 `grow` 分不到自由空间，完整上下文的画布实际停在 280px，`k = 280/620 = 0.4516`、字高约 5.6px。移动端 390 档沿用现规则（270px）：移动端是**宽度绑定**（`k = min(358/1200, 270/620) = 0.298`），改高度不改变 `k`，任何高度规则都救不了它，另记 §9 待裁定。
  3. **回退 L2.9R 为满足 I4c 而改生产者的两处**（原 L2.9S，用户已裁定要做）：① `isoLayout.ts:58-78` 的等比归一化删除，`rawLeft/rawRight/offsetX/offsetY` 那套整体回到直接用 `ORIGIN_X/ORIGIN_Y` 布局，`IsoNodeLayout.scale` 字段**连同 `engine.tsx:286-295` 里所有 `* node.scale` 一起删掉**（不留恒 1 的乘数）；② `engine.tsx:8-19` `nameLines` 的 `clip` 11 字省略号截断去掉，恢复完整名称（两行换行规则保留）。宽内容由相机 `fitted < 1` 包含回来，**不靠缩小节点**。
- **落点（写死，只许改这些）**：`web/src/lib/demo/camera.ts`、`web/src/lib/demo/engine.tsx`、`web/src/lib/isoLayout.ts`、`web/src/components/DemoView.css`、`scripts/verify/demo-engine-check.mjs`、`scripts/verify/demo-mechanism-check.mjs`、`docs/*`。要动别的文件先停下报备。**`packages/schema`、`web/src/lib/demo/scene.ts`、`artifacts/`、`AGENTS.md` 零改动**。
- **判据（写成不变量，不许写"某步看起来正常"）**：
  - **I8 居中（本轮核心新增）**：三仓库 × 桌面 1280/1440/1920/2560 四档 × `showContext` 两态，本步渲染内容包围盒的**屏幕中心与画布元素中心的偏差 ≤ 8px**。必须用页面坐标（`getBoundingClientRect`）判，不许用 `camera` 的局部坐标自证。
  - **I9 可读下限（2026-11-25 由执行方报出互斥后改写）**：桌面四档 × 三仓库逐步 × **两态 `showContext`**，`.demo-node-name` 实测屏幕字高在 `innerHeight ≥ 1200` 的档为**硬红线 ≥ 9px**；`innerHeight < 1200` 的档（含 verify 默认 1440×900）硬红线改为「clamp 已生效且画布高度 ≥ 420px」，字高只作信息值输出。**矮视口下 420 下限与 0.45 比例互斥时下限优先**（与「包含优先于 `minZoom`」同型裁定）。原写法「`showContext=true` 时全布局渲染宽 ≥ 画布元素宽的 55%」**作废删除**，不是豁免：占比 = `k × 1200 / clientW`、字高 = `12.5 × k`，两条同源，同时留会在部分档位出现"一条过一条不过"的矛盾，只保留直接对应用户"看不清"的字高那条。移动端不适用 I9（宽度绑定，见目标 2）。这三条是"只占一小部分"的直接判据，L2.9R 的 6436 条里没有任何一条测过。
  - **I7 跨仓库字高相等**（原 L2.9S 判据）：同窗口档下三仓库 `.demo-node-name` 的 computed font-size 相等（回退归一化后应为固定 12.5 viewBox 单位 × k，实测差值 ≤ 0.05px）。
  - **I4c 改写**：旧断言「真实调用路径上 `bounds.width ≤ layout.width`」**作废并删除**，替为「`bounds` 允许超出 viewBox，须由合成夹具证明相机把它包含回来」——至少 `bounds.width = 1.44 × 1200 = 1728` 与 `bounds.height = 1.4 × 620 = 868` 两组，仍走 I4a 包含无例外、I4b `zoom ≤ 1`；`belowReadableFloor` 只作标记不参与钳制。真实路径改为输出各仓库实测最大 bounds 与是否越界（信息断言，不作红线）。
  - **I6 不回退**：L2.9R 的 **6436 条断言一条不减**；I1/I2/I3（卡宽）与 I5（DOM scale ≤ 1）原样保留；居中相关的旧断言可迁移语义但必须逐条列出去向；`camera` 仍按 HANDOFF §4 形状（改语义不改形状）。
- **明确不做**：不放开 `zoom > 1`（用户裁定仍生效）；不做「让 `isoLayout` 列距随画布宽高比横向铺展」——那会把布局变成窗口宽度的函数、破坏可复现性，已记 HANDOFF §9 待用户另行裁定；不做 L2.11 的方向化焦点。
- **验收**：`npm run verify` 逐脚本 `PASS n/n` 求和 ≥ 6436 并单列本轮新增条数；`npm run typecheck` 两个 workspace + `npm run build` 通过；防线自测 14/14 不减少。截图必含 **zustand 步 7、httpie 步 10、httpie 完整上下文（证越界内容被相机包含而非缩小）、2560 宽窗口一张、390×844 移动端一张**，另附 I8 偏差实测数值表（三仓库 × 四档）。
- **备注**：零 credits、零 schema 改动、零平台操作。**模型：Kimi K3.1 Pro 0.95x + 推理强度「高」**（判断型：本轮要改判据 I4c 并迁移旧断言，不是机械活）。

### L2.11 · 邻居亮度分层 + 双向亮边（依赖 L2.10 已交付并签字）

- **背景（用户 2026-11-25 亲跑 L2.10 全部 11 条全绿后的人工反馈，两条）**：① 「动态演示中大部分步骤只有主题模块亮，其余模块都不亮，即使显示完整上下文也是这样」——希望**不显示完整上下文时与主体有关的模块微亮、无关模块不显示；显示完整上下文时无关模块保持不亮**；② 「主体模块的路线只有输出路线亮，输入到主体模块的路线是暗的，不像学习地图显示那么全」，举例 zustand 第 4 步，但明说不代表只有这一步有问题（实测确认是算法缺陷、非仓库差异，见下）。
- **根因（CN 只读定位，两条都在派生层与 CSS，不在布局与相机）**：
  1. 节点只有两档且**邻居与无关在 DOM 上不可区分**：`engine.tsx:277` 类名是 `active ? 'is-active' : 'is-neighbor'`，非当前节点**全部**叫 `is-neighbor`；`DemoView.css:175` 单一 `opacity: 0.16`，落在米白卡片上肉眼等于不亮。（用户要的「无关模块不显示」这半条**已成立**：`engine.tsx:274` 单跳模式 `visible = showContext || visibleIds.has(id)`，无关节点 `display:none`——本轮只需加断言钉住，不需实现。）
  2. 亮边集合只从出边来：`engine.tsx:161` `activeEdgeIds = flows.map(a => a.edgeId)`，而 flow 在 `buildScene.ts:95` 只取 `depEdges.filter(paths.has(edge.from))`、`:101` 再 `edges.find(from === 本模块 && to === 目标)`，两次都只匹配出边 → 入边永远拿不到 `.is-active`（`DemoView.css:158` honey 0.95 + 箭头 + pulse），只剩基础 `.demo-edge` 的 0.26。而 `neighbors`（`buildScene.ts:86-87`）与边可见性（`engine.tsx:255-256`）**本来就是双向的**，几何已在画布上。
- **实测输入域**（CN 离线探针 `scripts/verify/.shots/edge-direction-probe.mjs` 读 `artifacts/zustand/9fed2eb/pack.json`，零 QCA、零浏览器；`rel` = `relationEdgeIds` 命中的 graph 边）：

  | 步骤 | 模块 | graph 出边 | graph 入边 | 现在亮边 | 应有亮边 | depIn |
  |---|---|---:|---:|---:|---:|---:|
  | 1 | 核心 Store（vanilla） | 0 | **9** | **0** | 9 | 12 |
  | 4 | devtools 时间旅行调试 | 1 | 2 | 1 | 3 | 2 |
  | 7 | redux 风格 dispatch | 2 | 1 | 2 | 3 | 1 |
  | 11 | 包入口与导出聚合 | 8 | 0 | 8 | 8 | 0 |
  | 3 / 5 | 传统 API / Immer 中间件 | 1 / 1 | **0 / 0** | 1 / 1 | 1 / 1 | 0 / **12** |

  第 1 步是极端例（9 条入边全暗、一条亮边都没有）；第 3、5、11 步 graph 入边天然为 0，**不是缺陷**；第 5 步 depIn=12 但 graph 入边=0，说明文件级引用与模块级边**不同源**。
- **目标 1 · 三档亮度**：节点渲染暴露可判的关系档（建议 `data-relation="focus|neighbor|other"`，命名可调但必须可断言），CSS 分三档 **focus = 1 / neighbor = 0.55（用户 2026-11-25 拍定）/ other = 0.16**。单跳模式无关节点仍 `display:none`；完整上下文模式无关节点保持 0.16、邻居微亮。**亮度只由 `graph.edges` 端点与当前步推导，不许按仓库/层/模块名特判。**
- **目标 2 · 双向亮边**：静态亮边底集改为 `focus.relationEdgeIds`（= `buildScene.ts:85-86` 现有 `edges` 的 id，白送），不再只从 flow 动作取；箭头方向按 `edge.from/to` 画，不翻转。入边的 pulse 动画**仅当**反向 `depEdges` 取证成功**且 graph 上确有对应模块边**时才生成，文案「被依赖 · 工件结构关系，非调用事实」，chip 指向**引用方**文件的 import 行并过 `checkCitation`。接口按 HANDOFF §4「L2.11 接口增补」两处：`focus.relationEdgeIds: string[]`、`flow.direction: 'in' | 'out'`（必填）。
  - **入边 flow 的生成条件与端点（2026-11-25 CN 补，防 J6 静默破）**：反向取证成功**且** graph 上确有对应模块边时才 push flow，且此时 `edgeId` **必填**——无 edgeId 的反向 flow 会经 `engine.tsx:163-164` 掉进机制带、改变 `cards.length`，正是 J6 要抓的红线；拿不到 graph 边就**不生成**，也不许新造边（明确不做 ①）。`fromModuleId`/`toModuleId` 一律按 graph 边真实端点填（引用方 → 主体），`direction` 只作语义标记，**不翻转端点**——`panel.tsx:75-78` 的 `from → to` 读法依赖这一点，翻转即谎报方向（红线 6）。
- **落点**：`web/src/lib/demo/scene.ts`（**本轮正式授权**，只加 §4 那两个字段）、`web/src/lib/demo/derive/buildScene.ts`（`:85-87` 与 `:95-105`）、`web/src/lib/demo/engine.tsx`（`:159-164`、`:252-268`、`:274-280`）、`web/src/components/DemoView.css`（`:157-158`、`:175`、`:177`）、`scripts/verify/demo-engine-check.mjs`（`:738` 迁移 + 新增分档与双向判据）、`scripts/verify/demo-mechanism-check.mjs`（**2026-11-25 CN 两轮补授权**：亮度分档若触到 I5/I7 则同步；另允许迁移 `:378` 一条 structure 证据路径断言（拆成两条，原语义保留）与 `:1137-1138` 的读取集口径——入边取证天然要读邻居模块的文件，原落点没覆盖，属同一处不变量的两个站点。`:367` stateDelta、`:398` branch、`:402` expand 三处 `files.has` **零改动**）、`scripts/verify/demo-mode-check.mjs`（**2026-11-25 CN 补授权**：J4 落地后 `:96` 首步亮边期望必然 0→9，原落点清单漏了它，属立项词缺陷而非实现问题。**允许改动面仅限**：`:67-79` 的 `mappedEdgesAt`/`dependenciesAt` 两个 oracle helper 改为双向，及 `:96`、`:97`、`:122`、`:123`、`:150` **五条**断言的期望值与 label 措辞；该脚本其余 31 条零改动）。**只动这些**；要动别的先停下报备。
- **判据（逐条可判对错）**：
  - **J1 三档**：`data-relation` 三档的 computed opacity 分别 = 1 / 0.55 / 0.16（±0.01）；`other` 档不得高于 0.16（L2.7 上限不回退）。
  - **J2 单跳隐藏**：`showContext=false` 时非 focus 非 neighbor 节点 `display:none` 且 `data-visible="false"`——钉住现状，不许改成渲染后调 0。
  - **J3 全图可区分**：`showContext=true` 时 neighbor 与 other 在 DOM 上必须可区分（属性或类名），且 other 仍 0.16。旧判据「所有可见非当前节点 opacity=.16」的语义**迁移**到这里，不许直接删。
  - **J4 双向亮边全等**：`[data-edge-id][data-active="true"]` 的 id 集合**等于**该步 `relationEdgeIds`，三仓库逐步全等（是子集即红）。夹具计数：zustand 第 1 步 9、第 4 步 3、第 11 步 8、第 3 步 1、第 5 步 1。
  - **J5 入边证据（2026-11-25 CN 按执行方提问重写，原文「flow 必须带 `where`」作废）**：证据**不加第三个字段**，复用既有 `PanelRow`——每条 `direction:'in'` 的 flow 必须配一条 `kind:'structure'` 行，其 `evidence.cite.path` = **引用方**文件（= 反向 depEdge 的 `from`）、`evidence.where` 前缀 `dependency:`，且 `checkCitation` 零错误；渲染由 `panel.tsx:57-61` 白送（CitationChip 已按 `row.evidence.cite` 出 chip）。**红旗**：把路径行号塞进 `payloadLabel` 冒充证据、或 `cite.path` 填成主体模块自己的文件。
  - **J5c 文案口径（原「不得出现『调用』字样」作废——它与指定文案「非调用事实」自相矛盾）**：`direction:'in'` 的 flow 文案必须**同时含子串**「被依赖」与「非调用事实」；**断言只判子串、不判整串**（标点漂移会造成假红）。另禁止肯定式表述：正则黑名单 `/运行时|实际调用|真实调用|调用链|调用顺序|调用次数|执行过/`。**out 边文案维持 L2.10 现串（含「非调用事实」），不许为对称去改 out 文案**——那会把 `demo-mechanism-check.mjs` 的 out 断言拖进本轮。
  - **J5d 入边归属与非空覆盖（2026-11-25 CN 离线探针实测后定，`scripts/verify/.shots/in-edge-owner-probe.mjs`）**：入边 flow 的引用方文件**必须属于 graph 上那条入边的邻居模块**（∈ 该模块 `entry.path` 或 `keySymbols[].path`）；不属于就**不生成 flow**——chip 与 `fromModuleId` 指向不同模块就是谎报来源（红线 6）。实测 zustand：第 1 步 depIn 12 / 归属邻居 11 / 可生成 11；第 5 步 depIn 12 但 graph 入边 0 → **必须 0 条**（这条同时钉死「不许为入边造模块边」）；第 2、10 步引用方文件不属任何邻居模块 → 0 条；第 3、11 步 depIn 0。**因此 J5 不许写成空真**：另加正向覆盖断言——zustand 第 1 步入边 flow ≥ 1，且第 5 步入边 flow === 0。
  - **J5e pulse 上限口径**：入边侧沿用与出边对称的 `.slice(0, 4)` **独立预算**（不与出边共享），故 zustand 第 1 步 pulse = min(4, 11) = 4 而亮边 = 9，**两者本就不等**；`demo-mode-check.mjs:97` 的期望值必须按 cap 复算，不许写成 `pulses === activeEdges`，也不许放宽成 `<=`。
  - **J6 机制带不变**：三仓库逐步 `cards.length`（`engine.tsx:163-164`）与 L2.10 基线逐步骤相等——防「无 edgeId 的反向 flow 掉进机制带」这条静默内容变化。
  - **J7 零特判**：`web/src/lib/demo/` 渲染与派生逻辑 grep 仓库名 0 命中；方向只能来自 graph 端点。
  - **J8 不许硬判入边存在**：期望值写成「亮边数 = 现场复算的 graph 度数」，第 3/5/11 步期望入边 0。**禁止**写「每步必须 ≥1 条入边」这类会逼伪造的硬指标。
- **明确不做**：① 不给「graph 上无模块边」的文件级引用新造边或动布局；② 不放开 `zoom > 1`；③ 不复活 `node.scale` / `isoLayout` 归一化 / 名称截断（L2.10 刚回退）；④ 不碰 `MapView.tsx` / `mapLayout.ts` / `store.ts` / `packages/schema` / `SCHEMA_VERSION`；⑤ 不承诺修好矮视口 900 档字高（约 8.47px，是 meet 因子 `k` 的物理限制）与 2560 宽屏留白；⑥ 不把任何边动画说成运行时调用（红线 6）；⑦ L2.10 遗留的「横向铺展消除留白」仍待用户另行裁定，不许顺手做。
- **验收**：**全量 `npm run verify` 自本轮起不再是执行方的交付项**（用户 2026-11-25 裁定：全量放在他自己的「测试清单」环节或上线前跑；本轮已派发的部分照跑完即可，不作废）。执行方改为只跑受影响的三个 demo 脚本并逐脚本报条数。`demo-engine-check.mjs:738` 旧判据的迁移逐条列去向；**`demo-mode-check.mjs` 那 5 条同样逐条列**，且**迁移后的 oracle 必须从 `pack.json` 现场复算**——亮边期望 = `pack.learningPath.steps[i].relationEdgeIds` ∩ graph 中与该步 moduleId 相端的边；pulse 期望 = 出边取证成功集 **∪** 入边反向取证成功且 graph 有对应模块边集（`dependenciesAt` 语义扩展，不是把 `:97` 放宽成 `pulses <= activeEdges`）。**禁止** import `buildScene` 或从 DOM 反推期望值：那是同义反复，改坏实现也照样绿。两个 workspace `typecheck` + `npm run build --workspace=@repopilot/web` 通过；防线自测 14/14 不减少；截图必含 **zustand 第 1 步（0→9 亮边的极端例）、第 4 步（1→3）、一张 `showContext=true` 证邻居微亮而无关仍暗、2560 宽一档、390×844 移动端一张**；浏览器 console/pageerror 0。
- **备注**：零 credits、零 schema 改动、零平台操作。**模型：Kimi K3.1 Pro 0.95x + 推理强度「高」**（要迁移 L2.7 单档焦点判据 + 定 DOM 分档形状，属判断型）。

### L3 · 开放题（`open`）UI 与判分接口

- **目标**：让界面能承载主观题。**题目数据不由你生成**——补 open 题需要 QCA 重生成，属 Qoder 侧（见 HANDOFF「等平台侧」）。
- **落点**：`web/src/components/ChallengesView.tsx`、`web/src/store.ts`。
- **验收**：用本地 mock 的 open 题（标注 `fixture:true`，不写进 `artifacts/`）跑通：作答输入 → 参考答案对照 → 自评/待评态；不接 QCA 时界面不报错、不冒充真实评语；现有 choice/judge 全量回归通过。
- **备注**：真实评语在 V0.4，本地阶段**不要**做任何看起来像 AI 判分的东西。

### L4 · 防线注入用例扩展到多仓库

- **落点**：`pipeline/src/validate.ts`（231 行）及其自测入口。
- **验收**：`npm run validate` 用例数 > 9 且全绿；httpie / fastify 工件各覆盖：幽灵路径、越界行号、错误锚点、learningPath 漏覆盖模块、幽灵关系边；负例必须真被拒绝（不是被跳过）。
- **备注**：这是项目的可信度核心，**绝不允许削弱断言换绿灯**。

### L5 · 生成成本台账脚本化

- **落点**：新建 `scripts/cost-report.mjs`。
- **验收**：读 `artifacts/*/*/generation-report.json`，输出每仓库每段（modules/graph/challenges）credits、上下文 tokens、跳过文件数、attempts、合计；与 `docs/PROGRESS.md` V0.2 §6 手工记的 zustand 5.66 一致。
- **备注**：解析时注意 usage 字段在事件顶层（HANDOFF 坑清单第 1 条）。

### L5.5 · 模块卡局部重生成能力（为 L6 质量修复铺路）　**模型：Kimi K3.1 Pro**

- **背景**：L6 抽检在 34 张模块卡里发现 9 条可疑项，Qoder 已源码复核**成立 4 条真实事实错误**（S1 immer / S3 headers 容器类名 / S4 下载后缀 / S5 会话路径层级）。整段重跑 modules 会重复计费且会改掉本来正确的 25 张卡，因此需要"只重跑指定模块"的能力。（L6 附带的「2 条 report 路径异常」经复核是误报，不必处理。）
- **目标**：CLI 支持 `--modules <id,id,...>`，只重跑指定模块卡并合并回既有工件。
- **落点**：`pipeline/src/generate.ts`、`pipeline/src/index.ts`（CLI 参数）。
- **验收**：
  - `--modules immer-middleware --dry-run` 能列出将被重生成的模块 id、其上下文文件清单与预估 token，**不发起任何请求**；
  - 合并语义：同 id 模块卡被替换，**其余模块卡与所有其他段字节级不变**（用 diff 证明）；
  - 合并后仍走全量校验 + 防线自测，用例数不减少且全绿；
  - 传入不存在的模块 id → 明确报错退出，不得静默跳过；
  - `generator.semantic` 与 `indexedAt` 的刷新规则写进 HANDOFF「决策」，不许悄悄改元数据。
- **红线**：**真实 QCA 调用由 Qoder 执行**。你只能用 `--dry-run` 验证，不得为了"看效果"跑不带 `--dry-run` 的命令（硬边界 4）。
- **备注**：不许为了省事把整段重跑包装成"局部重生成"——那等于没做这条任务。

### L6 · 三仓库前端回归 + 抽检报告

- **落点**：不改代码，产报告进 `docs/PROGRESS.md` V0.2 新增小节。
- **验收**：三工件下地图/模块卡/挑战/源码跳转/学习路径全量实测（用 L1 脚本），逐条给通过数；**质量抽检**：逐模块卡核对"讲解是否与真实源码一致"，**优先查 httpie 被跳过的 6 个文件与 fastify 被跳过的 2 个文件相关模块**，发现事实错误列出清单（不要自行改工件文案）。
- **备注**：这是 ROADMAP 标的全项目最大风险点，报告比代码重要。发现错误 → 报给用户，由 Qoder 决定重生成。

---

## 第二梯队 — V0.3 本地地基（对 mock 做，不联网）

### L7 · 6 个确定性工具统一实现

- **落点**：新建 `packages/tools/`（zod 契约 + 实现 + 单测）。
- **工具**：`get_module_card` / `search_symbols` / `search_code` / `read_source` / `get_dependencies` / `get_architecture`。
- **验收**：全部读既有工件与解析产物，输入输出有 zod 契约、有单测；同一套实现在 Node 下可跑（Deno 兼容性属 L8）；工具层不 import 前端代码。
- **备注**：现在这些逻辑散在 pipeline 与 web 两处，是 dispatch 的地基。**返回内容必须带 file:line**，无证据的字段不要编。

### L8 · 引用校验器抽共享包 + Deno 可行性验证 ⚑ 优先

- **落点**：新建 `packages/evidence/`，从 `pipeline/src/validate.ts` 抽出 `checkCitation`（路径/版本/行界/锚点）。
- **验收**：pipeline 改为引用该包且 9/9+ 仍全绿；**并给出一份 Deno 结论**：`functions/` 能否直接 import npm workspace 包（`main: ./src/index.ts` 无构建产物这种形态在 Deno 下的实际表现），若不能，写清替代方案（发布成 jsr / 构建产物 / 复制到 functions）与代价。
- **备注**：结论进 HANDOFF「给 Qoder 的记忆更新」。这是 V0.3 最大的技术未知点，**它比 L9–L14 都重要**。

### L9 · QCA 会话客户端 + dispatch 环（离线，对录制 fixture）

- **落点**：新建 `functions/lib/qca-session.*`。
- **范围**：建会话 → 发送 prompt → 收 `agent.custom_tool_use` + `requires_action` → 调 L7 工具 → 证据校验 → `user.custom_tool_result` 回填；超时先查历史去重再决定重试；每请求最大轮数与时长预算。
- **验收**：用**录制的 SSE 事件流 fixture** 单测覆盖：正常一轮、工具多轮、超时重连不重发、迟到帧丢弃、预算耗尽中止。**不发起任何真实网络调用。**
- **备注**：真实链路联调归 Qoder。fixture 自己造，形状按 `docs/ARCHITECTURE.md` 的 QCA 契约。

### L10 · 问答面板 + mock SSE（V0.3 本地地基第一项；2026-11-26 立项扩写）　✅ 已完成（2026-11-26 用户签字，基线 8571；见 PROGRESS §62）

- **背景**：问答面板是 V0.3「本地地基」的第一块。本轮**只做 UI 与流式骨架、对 mock 服务**，不接任何真实模型/QCA（零 credits）。判据重心不是"回答得像不像"，而是**流式/重连/切会话三种时序下不丢帧、不重发、不串台**——这三类只有执行类证据能验，静态读代码抓不到。
- **落点（写死 9 文件，只动这些）**：① 新建 `web/src/components/AskView.tsx`；② 新建 `scripts/mock-sse.mjs`；③ 新建 `scripts/verify/ask-check.mjs`；④ `web/src/store.ts` —— **只**在 `View` union（`:11`）加 `'ask'`，消息/会话状态不进全局 store；⑤ `web/src/components/TopBar.tsx` —— TABS（`:5-10`，现有 4 项 map/demo/source/challenges **顺序不动**）**末尾追加第 5 项**「问答」；⑥ `web/src/App.tsx` —— 渲染分支（`:68-71`）加 `view === 'ask'`；⑦ `web/src/styles.css` —— AskView 样式；⑧ 根 `package.json` —— 加 `"mock:sse": "node scripts/mock-sse.mjs"`，**零新依赖**；⑨ `scripts/verify/run-all.mjs` —— 挂进总入口。**只动这些**；要动别的先停下报备。
- **mock SSE 契约（接口在我，照填实现）**：
  - `GET http://127.0.0.1:8787/ask?requestId=<id>&prompt=<text>` → `text/event-stream`；帧 `id: N`（从 1 递增）+ `event: token` + `data: {"text":"..."}`，共 **12 帧**、间隔 120ms，最后 `event: done` 后关闭。
  - 重连带 `Last-Event-ID: N` → **不递增 prompt 计数**，从 N+1 回放剩余帧，不重新生成。
  - `GET /stats` → `{ "promptsReceived": 0, "connections": 0, "reconnects": 0 }`；`reconnects` 只统计带 `Last-Event-ID` 的连接。
  - CORS 白名单：`http://127.0.0.1:5173`、`http://localhost:5173`、`http://127.0.0.1:4173`；监听固定 `127.0.0.1`，不监听 `0.0.0.0`。
  - 服务只回**固定脚本**（12 帧为固定文本切片），不解析 prompt 内容、不连任何模型。
- **前端语义**：会话列表在内存（刷新即失）；消息 `status ∈ streaming|done|interrupted|error`；流式帧按 **sessionId 归属**写入对应会话、只是不在当前视图渲染（切到 B 时不丢 A 的数据、也不污染 B）；面板常驻「mock · 非真实模型」标识。**「重连不重发」的口径**：原生 EventSource 重连必然复用同一 URL，prompt 留在 query 里是正常行为；判据是「服务端只对**不带 `Last-Event-ID`** 的连接计 prompt 并生成帧」+「前端不主动二次发起带 prompt 的新请求」，不是把 prompt 从 URL 里抹掉（EventSource 做不到，也不该做）。`interrupted` 可留在类型里，但本轮 J1–J6 不依赖它，**不要为实现它加自定义重试上限**。
- **判据（J1–J6）**：
  - **J1 流式**：至少 3 个中途快照字符数严格递增；终态 assistant 文本 === 12 帧 `text` 拼接全等。
  - **J2 重连不重发（2026-11-26 CN 本地探针实测定稿，`scripts/verify/.shots/sse-cut-probe.mjs`，gitignored 可复跑）**：**断流手段 = 流中途 `stopMock()` 杀掉 mock 进程 → `startMock()`**（真实故障语义、纯测试侧编排、零钩子）。四条实测物理事实，前三种手段作废：① `page.setOfflineMode` / `emulateNetworkConditions` 的 offline 只拦**新发起**请求，掐不断在途流；② `window.stop()` 与 CDP `Page.stopLoading` 把 EventSource 置为 `readyState=2 CLOSED`，**不触发重连**；③ CDP `Fetch` 在 Response 阶段 pause 会扣住响应体（页面 0 帧 → `Last-Event-ID` 为空），`fulfillRequest` 截断亦不可靠（实测仍交付 12 帧）；④ **服务端 RST（`socket.destroy()`）或 FIN（`res.end()`）中途断流 → 浏览器原生重连，携带的 `Last-Event-ID` 精确等于「页面已派发帧数」（实测 4），续传后 12 帧完整、无重复**。**判据**：掐断瞬间页面已派发帧数 K ∈ `[1,11]`；重启后的 mock 实例记录首个带 `Last-Event-ID` 连接的 header 值 **=== K**；**新实例** `promptsReceived === 0` 且 `reconnects ≥ 1`（续传不得被计成新 prompt，此条比原判据更强）；终态文本与 12 帧拼接全等；DOM 恰 1 user + 1 assistant；该阶段 `navCount` 不变（零 reload）。**前端不变量（原规格缺这条，本轮补）**：已向页面交付过至少一帧后遇错**不得** `es.close()`，让浏览器原生重连跑完；只有从未收到任何帧的连接失败才 close 并进错误态（J4 的防无限重试依赖这条）。仍禁止：给 mock 加断流端点/参数钩子、把 EventSource 挂 window、手动 new 第二个 EventSource。15s 内仍观察不到重连 → 停下报备。
  - **J3 迟到帧隔离**：A 流式中切 B 并发问；A 期间 B 的文本长度只随 B 的帧单调变化；回 A 后 A 的 12 帧完整。
  - **J4 错误态**：mock 未启动时显示错误文案 + 重试按钮，不白屏。**「console 0」口径（2026-11-26 修正；原判据自相矛盾——既要连接被拒、又要被拒产生的日志为零）**：`pageerror` 全程 `=== 0`，不豁免；`console error` 的豁免是闭集——**只**豁免 origin 精确等于 `http://127.0.0.1:8787` 的浏览器网络日志，且**只**在「J4（mock 未启动）」与「J2（测试主动掐断）」这两个故意制造失败的阶段计入豁免；其余任何来源（含应用自身 `console.error`，其 `location().url` 是页面 origin 而非 mock）与其余任何阶段的 mock-origin 错误一律判红。J4 仍须正向断言错误文案与重试按钮可见，不许因豁免而放过错误态。
  - **J5 mock 标识与零伪造**：badge 可见且文案含「mock」与「非真实模型」；**闭集判据**——抽出 `web/src` 与 `scripts/mock-sse.mjs` 中所有 http(s) URL 的主机名，必须 ⊆ `{127.0.0.1, localhost}`；已知真实模型域名黑名单（openai / anthropic / dashscope / ark.cn-beijing.volces.com / api.deepseek 等）只作第二道，不许只做枚举。
  - **J6 非回退**：**全部 4 个既有 tab**（map/demo/source/challenges）仍可切换、演示模式仍能进入；既有断言零消失（受影响脚本自证，全量归用户）。390px 下的 5 tab 溢出由 `mobile-overflow-check.mjs` 守。
- **明确不做**：① 不接真实模型/QCA/credits；② 不做持久化；③ 不做 markdown 富文本（citation chip 留 L11）；④ **不把源码内容发给 mock 服务**（避免伪造检索）；⑤ 不改 schema/`SCHEMA_VERSION`/pipeline/functions/artifacts；⑥ 不做多轮上下文压缩；⑦ 不动演示层（L2.11 刚签字）。
- **已知风险预授权**：第 5 个 tab 可能让 390px tab 条横向溢出 → **在 CSS 侧修**（gap/字号），不许改 `mobile-overflow-check` 的阈值；新增 `ask-check.mjs` 会抬高全局计数，交付时记新基线（8528 → 8528+本轮新增）。
- **验收（收尾统一跑一次；实现中途不跑任何验证脚本，无改前预跑、无中途回归）**：代码全部写完后一次性跑 `node scripts/verify/ask-check.mjs` 与两个受影响导航脚本（`mobile-overflow-check`、`layout-overlap-check`），各自全绿并报条数；两个 workspace `typecheck`、`npm run build --workspace=@repopilot/web`、防线 14/14、迁移清单逐条列；**全量 `npm run verify` 归用户的测试清单环节，不派给执行方**。
- **备注**：零 credits、零 schema 改动、零平台操作、零新依赖。**模型：Qwen 4 Max 0.47x**（规格清楚、结果可判对错；时序判据已给死）。

### L11 · 回答内引用 → 源码联动（V0.3 本地地基第二项；2026-11-26 立项扩写）　✅ 已完成（2026-11-26 用户签字，基线 8588；见 PROGRESS §68）

- **背景**：L10 的 mock 回答只声明「不检索源码」。L11 补上「可验证引用 → 源码联动」闭环：回答完成事件携带固定引用表，点 chip 复用既有 `openSource` 联动跳到 SourceView 精确行区间高亮；引用失效时有就地降级提示、不白屏。判据重心 = 引用零伪造（用服务端真实 pack 校验）+ 点击联动全等 + 降级不跳转。
- **执行方（2026-11-26 变更）**：豆包额度不足退出，**本轮起执行方 = Qoder CN 本仓库**（用户千问 token plan 接回 Qoder）。AGENTS.md 红线不变。**测试纪律（用户 2026-11-26 当日裁定）**：执行方不跑任何测试——不跑 ask-check / mobile-overflow / layout-overlap / 防线 / 全量 verify，实现中途也不起 dev/preview/mock 手测；测试全部归用户。执行方只负责写代码与文档，收尾跑一次 typecheck×2 + web build 作编译门槛。
- **接口变更（三处，接口在我，照填不发挥）**：
  1. `GET /ask` 增加 `repo=<repoId>` query 参数（前端在发送消息时取 store 当前 `repoId`）；缺省或未知 repoId → 空引用表，不报错。其余契约（12 帧 / 120ms / id 递增 / `event: token` / `event: done` / CORS 三白名单 / 监听地址 / `/stats` 计数口径）**全部不动**。
  2. `done` 事件 payload 从 `{}` 扩为 `{"citations":[{"path","startLine","endLine","anchor"?}]}`（不带 repoVersion）。前端解析后用**当前 pack 的 `repo.commit`** 盖章成完整 `Citation` 再送 `@repopilot/evidence` 的 `checkCitation`；盖章后路径/行界/锚点三项仍是实质校验，版本项在本场景是同义反复，**不当作证据**。
  3. 第 12 帧文案改为「真实问答由平台侧在后续版本接入。以下引用为固定示例，点击可跳转对应源码。」帧数 / 间隔 / id / 事件名不变；ask-check 用 `import { FRAMES }` 做全等断言，会自动跟随。
- **mock 固定引用表（2026-11-26 已逐条对照 `artifacts/<repo>/<sha>/pack.json` 的 lineCount 与 source 原文核实；写死不要改；J7 会再校一遍）**：

  | repo | path | 行区间 | anchor |
  |---|---|---|---|
  | zustand | `src/middleware/persist.ts` | 31–34 | `export function createJSONStorage<S, R = unknown>(` |
  | zustand | `src/middleware/immer.ts` | 73–73 | `const immerImpl: ImmerImpl = (initializer) => (set, get, store) => {` |
  | httpie | `httpie/cli/argparser.py` | 138–145 | `class HTTPieArgumentParser(BaseHTTPieArgumentParser):` |
  | httpie | `httpie/cli/argtypes.py` | 202–210 | `def parse_format_options(s: str, defaults: Optional[dict]) -> dict:` |
  | fastify | `lib/decorate.js` | 19–34 | `function decorate (instance, name, fn, dependencies) {` |
  | fastify | `lib/error-handler.js` | 30–33 | `function handleError (reply, error, cb) {` |

  mock 只从这张表回放，不读 artifacts、不解析 prompt 内容、不加任何查询/断流钩子。
- **落点（6 文件，只动这些）**：
  ① `scripts/mock-sse.mjs` —— repo 参数 + 上表 + done payload + 第 12 帧文案；
  ② `web/src/components/AskView.tsx` —— 消息模型加 `citations`；done 时解析、盖章、`checkCitation`；有效 → chip（复用 `.cite-chip` 样式类与 `citationLabel`，**不改 CitationChip 组件**），无效/校验失败 → 就地降级提示（含 issue 原文）；点击 chip 时用**当前** pack 再校验一次，通过才 `openSource`，失败则就地提示且不跳转。**chip 与降级提示渲染在 `.ask-msg-text` 之外（兄弟节点）**，不得改变既有 J1 对回答文本的全等读取；
  ③ `web/package.json` —— dependencies 加 `"@repopilot/evidence": "*"`（workspace 内包，零外部新依赖；lockfile 增链接条目，属授权）；
  ④ `web/src/styles.css` —— chip 行与降级提示样式；
  ⑤ `scripts/verify/ask-check.mjs` —— 新增 J7–J10 组断言，既有 43 条零改动；
  ⑥ `docs/HANDOFF.md` + `docs/PROGRESS.md`。
  `CitationChip.tsx` / `SourceView.tsx` / `CodePane.tsx` / `store.ts` **不动**。
- **判据（J7–J10）**：
  - **J7 引用零伪造**：对 zustand / httpie / fastify 分别 fetch `/data/<repo>/pack.json`，把 mock 为该 repo 发出的每条引用（补该 pack 的 `repo.commit` 后）过 `checkCitation` → 每条 0 issue（6 条逐条成条）。用服务端真实工件校 mock 表，非同义反复。
  - **J8 渲染**：zustand 完成一轮问答后，助手消息内 citation chip 恰 2 个；chip 文本含 `path:startLine`；回答文本含「固定示例」字样。
  - **J9 联动**：点第 1 条 chip → 视图切到 source；`.source-path` 文本 === 引用路径；`.code-line.hl` 的 `data-line` 集合 === `[startLine..endLine]`（逐行比对，DOM 属性为准）；`navCount` 不变。
  - **J10 降级**：zustand 回答完成后切仓库到 httpie → 点该 chip → **不跳转**（`.ask-view` 仍在、`.source-view` 未出现 = `openSource` 未被调用）、消息内出现降级提示且文案含 `引用路径不存在: src/middleware/persist.ts`、console/pageerror 0。
  - **防空真**：J8 必须从 DOM 数 chip；J9 必须同时断言路径与行区间（只判视图切换不算过）；J10 必须断言「未跳转」这一效果（视图未变），不能只断言提示文案存在。
- **明确不做**：① 不做 markdown 富文本；② 不改 CitationChip / SourceView / CodePane / store；③ 不给 mock 加断流 / 坏引用 / 查询钩子；④ mock 不读 artifacts、不解析 prompt；⑤ 不接真实检索 / QCA / credits；⑥ 不改 schema / `SCHEMA_VERSION` / pipeline / functions / artifacts。
- **已知风险预授权**：① 新增 `@repopilot/evidence` 为 web 依赖会改 `package-lock.json`（仅 workspace 链接条目）；② 帧 12 文案变化会改变 `FULL_TEXT`，既有断言一律以 `FRAMES` 为源——若发现按旧文案写死的断言属实现错误（改为引用 `FRAMES`，不许把文案改回去）；③ 换仓库后旧回答的 chip 属预期降级路径，不是 bug。
- **验收（用户 2026-11-26 裁定：测试全部由用户执行）**：执行方**不跑任何验证/回归脚本**——ask-check、mobile-overflow-check、layout-overlap-check、防线自测、全量 verify 一律不跑，实现中途也不起 dev/preview/mock 手测。只允许收尾跑一次 `typecheck`（双 workspace）与 `npm run build --workspace=@repopilot/web` 作编译门槛。J7–J10 判据写进脚本供用户实测；交付说明里不报测试条数，只交代码、文档与改动清单。基线（8571 + 本轮新增）由用户实测后确认。
- **备注**：零 credits、零平台操作、零 schema 改动。若 artifacts 重新生成（如第 4 个随机仓库），引用表与 J7 需同步复核。

### L12 · 协调器状态机（不含 SQL）　✅ 已完成（2026-11-23，用户验收见 PROGRESS §30–31）

- **落点**：新建 `functions/lib/coordinator/`。
- **验收**：`withLock(key, fn)` + 意图记录 + 丢失响应对账的**纯逻辑**单测通过（内存实现，锁后端注入）；并发首用只产生一套 Agent/Environment/Session；**接口形状遵循 HANDOFF §4，不要自创**。

### L13 · 密钥泄漏静态扫描　✅ 已完成（2026-11-22，见 PROGRESS §19–20）

- **落点**：新建 `scripts/scan-secrets.mjs`，挂进 web `build` 后。
- **验收**：能扫出 `pt-` 形态 PAT、通用 key 模式；故意注入一个假 key 时构建失败；`pipeline/.env` 不在扫描范围也不被读取内容（只按路径规则排除）。

### L14 · 拒答边界 + 标准问题测试集　✅ 已完成（2026-11-22，用户裁定归档见 PROGRESS §27–29）

- **落点**：提示词文件 + `scripts/ask-eval/`。
- **验收**：10 个覆盖三仓库的标准问题（"X 在哪实现"/"Y 为什么这样设计"）+ 3 个仓库外问题；判分脚本能自动核对"回答携带有效引用"（复用 L8 的 `checkCitation`）；在离线工件 + mock 回答上跑通；仓库外问题期望拒答且不编造引用。
- **备注**：真实问答效果由 Qoder 在线上验。脚本先备好即可。

---

## 储备（未派发，等 V0.3 联调通过后由 Qoder 重新界定接口）

| # | 任务 | 为何暂不做 |
|---|---|---|
| L15 | 掌握度状态机 `packages/mastery/` | 依赖 V0.4 DB 表形状 |
| L16 | 地图按掌握度着色 + 薄弱点 | 同上，且与 L2/L2.5 同文件 |
| L17 | 判分逻辑服务端化预备 | 接口需 Function 骨架定型后定 |
| L18–L21 | 开放题评语 UI / 配额熔断 / 进度替身 / 匿名→登录引导 | 替身接口归 Qoder 定（HANDOFF §4） |
| L22–L27 | GitHub 搜索客户端 / 比较卡 / 影响可达集 / 影响高亮视图 / 运行指导提取器与页 | V0.5 本身在 ROADMAP 可裁剪，提前铺地基风险最大 |
| L28–L32 | 错误态空态 / 首屏引导 / 性能视觉 / 演示兜底 / 参赛材料一致性 | V1.0，最后整块交 |

## 明确不要做（2026-11-26 修订）

- 执行方不得自行发起平台写操作；平台四步（prepare/publish/真实 QCA）必须由通过身份探针的 CN 账户会话、按派发词、每步用户点头后执行。
- 不得自行设计/新增/删改数据库表结构；只能逐字转写 `docs/DB-CONTRACT-*.md` 已审阅的 DDL，且 apply 前用户点头。
- 不得自行公开发布、删除站点、做 Sites 日志诊断（均需单独确认）。
- 不得改 `packages/schema` / `SCHEMA_VERSION`；不得读 `.env`；不得手写语义层冒充 QCA 产物；不得扩大任务范围。
- QCA 真实生成仍需用户单独授权；`--dry-run` / `--augment` 除外。
