# PROGRESS — RepoPilot

> 逐版本实施记录。每版记录：范围落地情况、真实/fixture 边界、验证证据、验收对照、遗留与下一步。
> 当前状态：**V0.1 已获用户验收**（2026-11-20 体验反馈「整体体验不错」+ Fix-1 复验确认），正式 Git 检查点已保存；**V0.2 启动中**，门控项（开发期 QCA 凭证 / Credits 小额验证）待用户单独确认。

---

## V0.1 — 真实交互页面（2026-11-20）

演示仓库：`pmndrs/zustand` @ `9fed2eb2f3af672da9f7bf694b996df3831fc207`（v5.1.0，16 个 src 文件 / 1,755 行）。

### 1. 范围落地

| ROADMAP V0.1 范围项 | 落地 |
|---|---|
| 冻结 `packages/schema` | ✅ zod 契约 `SCHEMA_VERSION='1'`：KnowledgePack / Citation / Challenge / 工具契约 / 协调记录 / 掌握度；web 与 pipeline 共用同一套类型（`@schema` alias / workspace 依赖） |
| React + Vite + TS 骨架 | ✅ React 18 + Vite 6 + TS 5.7；状态管理用 zustand 5（dogfooding 演示仓库本身） |
| 确定性部分真实 | ✅ web-tree-sitter 0.25（WASM，无原生模块）解析：243 符号（含 kind/行号/导出标记）、23 条 import/reexport 依赖边（含 typeOnly 判定）、16 文件清单、全文源码打包 |
| 语义层 fixture | ✅ 11 模块卡 / 11 图节点 + 10 图边 / 14 挑战题手工编写；pack 内 `generator.semantic='fixture-handwritten'`、每卡 `fixture:true`，顶栏常驻「语义层 fixture · V0.1」徽标 |
| 地图交互 | ✅ React Flow 11：缩放/平移/MiniMap/Controls/重置视图；自定义模块节点（分层着色、挑战进度、符号数）；自定义边（runtime 实线动画 / 类型契约虚线，标签避让节点） |
| 模块卡 → 源码联动 | ✅ 侧栏模块卡（讲解/关键事实/入口引用/关键符号）；引用 chip 与符号行点击 → 源码查看器对应行高亮 + 滚动居中 + 闪烁反馈 |
| 客户端挑战即时判分 | ✅ 14 题（选择/判断），点击即判、正误判定面板 + 解释 + 证据 chip 跳源码 + 重试；顶栏进度环与 scoreboard 同步；按模块过滤 |
| 本地预览、工件构建期打包 | ✅ `artifacts/zustand/9fed2eb/` 版本化工件；public pack 与 answer-key 分离下发（V0.1 判分在浏览器本地，界面已注明 V0.3 起迁服务端） |
| `docs/PROGRESS.md` + Git 版本管理 | ✅ 本文件；仓库已 `git init`（正式检查点 commit 待用户确认后保存） |

### 2. 真实 / fixture 边界（不冒充 AI）

- **真实（程序解析，可复跑）**：文件清单、符号表、依赖边、源码文本、所有引用的路径/行号/锚点校验。
- **fixture（手工语义层，V0.2 由 QCA 管线替换）**：模块划分与讲解文案、图布局、挑战题面与解释。每道题的证据引用仍逐条通过程序校验。
- 答案分离：`public-pack.json` 不含 answer/explanation；`answer-key.json` 独立文件（V0.1 客户端判分所需，契约形状已按服务端判分预留）。

### 3. 验证证据

**管线硬门禁**（`npm run index --workspace=@repopilot/pipeline`，每次生成必跑）：
- PASS 注入越界行号 → 拒绝；PASS 注入不存在路径 → 拒绝；PASS 注入错误锚点 → 拒绝；PASS 注入错误答案 → 拒绝；PASS 原始工件 → 通过。
- 校验内容：引用路径存在、行号界内、锚点文本落在 span 内、repoVersion 一致、keySymbols 与解析符号匹配、图完整性、答案合法性。

**静态检查**：pipeline / web `tsc --noEmit` 均通过；`vite build` 通过（js 581 kB / gzip 184 kB，css 36 kB / gzip 9.6 kB，字体本地自托管）。

**浏览器实测**（puppeteer-core + 系统 Edge，桌面 1440×900 与移动 390×844；脚本与截图存于会话临时目录，不入库）：
- 桌面：地图 11 节点渲染 → 点击节点出模块卡 → 「查看源码」高亮 L60–97（38 行）并滚动居中 → 符号 pill 跳 `createStore` L99–100 → 挑战 14 题 → z01 答对（verdict good + 证据 `src/vanilla.ts:64`）→ z02 答错（verdict bad + 解释）→ 证据 chip 跳 L73–80 → 重试重置 → 进度环 1/14 → 模块过滤剩 2 题。
- 移动：地图可用、模块卡底部弹层（top 342 / bottom 832，vh 844 内）、挑战单列、源码文件抽屉开合；全页无横向溢出。
- 控制台 / page error：**0**。重复交互（重试、切视图、再判分）状态稳定。
- 目检截图修复 3 处：① `const` 符号 kind 误判为 variable（tree-sitter 匿名关键字节点，改 `firstChild` 判定，120 个 const 恢复）；② 汇入边标签重叠/被节点卡遮挡（自定义边组件，标签统一置于源节点上方引出段）；③ 移动端 HUD 过大遮地图（≤640px 紧凑化、隐藏提示行）。修复后重跑全流程复验通过。

### 4. 人工验收对照（ROADMAP V0.1 清单）

- [x] 本地预览可打开真实交互页面；地图缩放/平移/点击跳转源码全流程可用（自验）。
- [x] 每个图节点都能跳到真实源码位置（入口引用均过校验；自验逐节点数据核对）。
- [x] 客户端客观题可作答并即时判分，同答案同结果（自验含重试一致性）。
- [x] schema 冻结，前端/管线共用同一套类型（Function 目录 V0.3 启用时复用同一包）。
- [x] 移动端可看（自验：三视图 + 抽屉/弹层无溢出）。
- [x] fixture 语义层有明确标注（顶栏徽标 + 模块卡脚注 + pack generator 字段）。
- [ ] **用户亲自体验确认** ← 当前等待项。

### 5. 预览方式

```bash
npm install                 # 首次（已装过可跳过）
npm run dev --workspace=@repopilot/web
# 打开 http://127.0.0.1:5173
```

生产构建预览：`npm run build --workspace=@repopilot/web && npm run preview --workspace=@repopilot/web`（http://127.0.0.1:4173）。
重新生成工件：`npm run index --workspace=@repopilot/pipeline`（含硬门禁与注入自测）。

### 6. 已知限制（有意为之，非缺陷）

- 判分在浏览器本地（V0.1 无后端）；answer-key 随静态资源下发，界面与本文均已披露，V0.3 迁服务端 Function。
- 语义层为 fixture；单仓库；无问答/掌握度持久化（V0.3/V0.4）。
- 移动端为「可用」级适配（ROADMAP 明确不专项优化）。

### 7. 下一步

V0.1 已验收（2026-11-20），正式 Git 检查点已保存。进入 V0.2（离线索引管线 + QCA 真实工件，替换 fixture 语义层）。
V0.2 前置确认门（**逐项单独确认后才执行**）：开发期 QCA 凭证（个人 PAT，仅本地 `pipeline/.env`）、Credits 消耗（先 zustand 单仓库小额验证并记录用量，再扩到 3 仓库）。

### 8. 缺陷修复记录

**Fix-1（2026-11-20，用户体验反馈）：挑战筛选后切换视图主体空白**
- 现象：学习挑战中把筛选从「全部」切到某模块后，再切学习地图/源码浏览，页面主体空白。
- 定位（复现脚本对照实验）：切换后旧挑战视图 exit 动画已跑到 opacity 0，但 `AnimatePresence mode="wait"` 的 exit 完成回调不触发 → 旧 DOM 常驻、新视图永不挂载；控制台无错误（非崩溃）。触发条件为题卡 `motion.article layout` 的投影节点：筛选导致题卡卸载/重挂载后，exit 子树内的 layout 投影阻塞 presence 完成（framer-motion 11 `layout` + `mode="wait"` 的已知问题类）。未改筛选的对照组切换正常。
- 修复：移除题卡的 `layout` 投影动画（[ChallengesView.tsx](../web/src/components/ChallengesView.tsx)），保留入场 spring 与判定面板高度动画；视图切换动画不变。
- 验证：切换矩阵 **54/54 通过**——5 种筛选 × 3 轮「挑战→地图→源码」循环、非默认筛选下判分后 6 次往复切换（判定状态保留）、80ms 间隔 7 连点压力后落定、移动端筛选后切地图；原全流程回归复跑全绿、0 控制台错误；`tsc --noEmit` 与 `vite build` 通过。
- 体验取舍：筛选切换/判定展开时兄弟题卡由平滑位移改为即时重排（入场动画保留），换取视图切换的确定性稳定。