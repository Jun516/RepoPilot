# TASKS — 可本地完成的任务清单

> 派发前必读 `AGENTS.md`（红线）与 `docs/HANDOFF.md`（坑与接口）。
> **本轮派发范围：L1 → L14。** L15 起是储备，未获 Qoder 明确派发前不要做。
> 每条任务的"验收"是完成定义，缺一不算完成。

## 模型分档（豆包 agent 内选用）

- **Kimi K3.1 Pro（0.95x）+ 推理强度「高」**：L2、L2.5、L5.5、L6、L7、L8、L9、L12 —— 需要架构判断、视觉质量、协议语义，或失败代价高的。
- **Qwen 4 Max（0.47x）**：L3、L4、L5、L10、L11、L13、L14 —— 规格清楚、结果可判对错的机械活。
- 判断依据不是价格而是**失败代价**：改错文案/接口能靠回归发现 → 便宜模型；改错编排、布局、协议 → 强模型。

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

### L10 · 问答面板 + mock SSE

- **落点**：新建 `web/src/components/AskView.tsx`、`scripts/mock-sse.mjs`。
- **验收**：流式渲染、会话列表、重连不重发 prompt、切换会话时丢弃迟到帧不污染新视图；断网/错误态有清晰呈现；现有三视图与 L2.5 不回退。

### L11 · 回答内引用 → 源码联动

- **落点**：复用 `web/src/components/CitationChip.tsx` / `SourceView.tsx`。
- **验收**：点回答里的引用 chip 跳到正确文件与行区间并高亮（沿用现有联动）；引用不存在/校验失败时有降级提示，不白屏。

### L12 · 协调器状态机（不含 SQL）

- **落点**：新建 `functions/lib/coordinator/`。
- **验收**：`withLock(key, fn)` + 意图记录 + 丢失响应对账的**纯逻辑**单测通过（内存实现，锁后端注入）；并发首用只产生一套 Agent/Environment/Session；**接口形状遵循 HANDOFF §4，不要自创**。

### L13 · 密钥泄漏静态扫描

- **落点**：新建 `scripts/scan-secrets.mjs`，挂进 web `build` 后。
- **验收**：能扫出 `pt-` 形态 PAT、通用 key 模式；故意注入一个假 key 时构建失败；`pipeline/.env` 不在扫描范围也不被读取内容（只按路径规则排除）。

### L14 · 拒答边界 + 标准问题测试集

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

## 明确不要做

QCA 真实生成 · Sites 后端与 PAT · 数据库迁移（写与执行） · 公开发布 · 改 `packages/schema` · 读 `.env` · 手写语义层冒充 QCA 产物 · 扩大任务范围。
