# AGENTS.md — RepoPilot 协作规则

> 任何 agent（Qoder / Claude Code / Cursor / Codex …）在本仓库工作前先读本文件。
> 违反「硬边界」的改动会被要求回滚，请勿试探。

## 项目一句话

RepoPilot：开源项目**学习教练**（2026 Qoder StudyHack 参赛 PoC）。核心差异化是「理解 → 验证 → 动手」闭环 + 代码证据可溯源，不是搜索引擎也不是文档生成器。

## 分工（2026-11-26 用户裁定）

- **实现类工作**（新仓库接入、QCA 真实生成、bug 修复、代码改动与提交）由用户订阅的模型（执行方）完成，按下面「完成的定义」交付。
- **Qoder CN 会话只负责**：文档审查、计划与任务拆解、派发提示词、给用户的验收清单、交付只读复核与台账同步；不再亲自实现。
- **2026-11-28 用户修订（覆盖上一条对本地的限制）**：本地实现类工作（含 bug 修复、代码改动与提交）由本会话**直接进行**，不再写派发词转交执行方。「完成的定义」里的零编译/零测试纪律不变，全部验证仍归用户。
- 红线 1 已修订（2026-11-26 用户批准）：平台操作仅限通过身份探针的 CN 账户会话，且每步须用户明确同意；身份探针已通过，执行方可按派发词逐步执行平台操作。

## 已确认产品与技术决策（2026-11-27；范围以 2026-11-29 取消决定为准）

- 问答默认走「示例问答 + BYOK Agent」；Agent 框架首选 Vercel AI SDK 7 + `@ai-sdk/openai-compatible`，Pi 仅备选。
- QCA 路径保留但默认关闭；BYOK 失败不得自动回退 QCA，也不得擅自消耗 credits。
- **2026-11-29 用户确认取消 V0.5A/V0.5B**：函数级调用图与函数级修改影响不再是当前产品范围、V1.0 或公开发布前置；未重新批准前不得继续派发、验收或宣传。既有 callgraph 契约、not-run 骨架和候选分析器保留为历史技术资产，不删除、不冒充已完成功能。
- **当前能力口径**：只承诺文件级静态依赖与文件级影响。调用图历史资产若存在，仍不得把未通过准确性门禁的数据、possible 边或静态边冒充真实函数调用或运行时结果。
- 学习进度只存本机 localStorage，按 `repoId + repoVersion` 隔离；不做跨账号云同步，不做复杂开放题 AI 判分。
- 保留既有 2.5D 动态信息面板、快速上手入口，以及六张参考图的核心视觉与交互标准；AI 修改意图、影响预测挑战、回归测试建议和函数级调用流不在当前范围。

## 事实来源优先级

1. `AGENTS.md`（仓库根，本文件）— 规则与边界
2. `docs/HANDOFF.md` — **此刻状态**、坑清单、复跑配方（每轮必须更新）
3. `TASKS.md` — 本轮任务编号与验收口径
4. `docs/ROADMAP.md` — 版本范围与门控清单
5. `docs/ARCHITECTURE.md` — 方案 C 架构决策（为何这么设计）
6. `docs/PROGRESS.md` — 逐版本历史台账（只追加，不重写历史）

代码与本仓库文档是唯一权威。**不要**假设存在外部设计稿或口头需求。

## 硬边界（红线，违反即返工）

1. **平台操作仅限通过身份探针的 CN 账户会话，且每步须用户明确同意**：允许范围 = `productId=qoder-cn` / `region=cn` / 工作区命中（workspaceId 与本项目一致）的会话；操作只走 Sites MCP 工具，禁止用 curl 绕过。开通 Sites 后端、创建/使用平台托管 PAT（`QODER_PAT`）、数据库迁移、公开发布、删除站点、Sites 日志诊断，均为逐项单独确认的写操作：用户点头前一律不做。Secret/PAT 值只在 Site Settings 输入框录入，不得出现在聊天、日志、命令参数或文件中。数据库表结构仍由 Qoder CN 设计（红线 2 不变）。未通过探针的会话（如国际版）继续全面禁止；需要平台配合但没有授权时：写进 `docs/HANDOFF.md` 的「等平台侧」小节，然后**停下**，在回复里明确告知用户。
2. **禁止自行设计或未经批准编写/执行 SQL 迁移**。表结构由 Qoder CN 设计；执行方只能在用户逐项批准后，逐字转写 `docs/DB-CONTRACT-*.md` 中已审阅的 DDL，不得新增/删改表、列、索引或策略。
3. **`packages/schema/src/index.ts` 契约冻结**（291 行，web + pipeline + 未来 functions 三方共用）。确实需要新增字段：先停下报备，说明加什么、为何向后兼容，等用户确认。SCHEMA_VERSION 不许动。
4. **禁止触发 QCA 真实生成**（`npm run index --workspace=@repopilot/pipeline` 不带 `--dry-run` 的任何形式）。它花用户账户 credits。`--dry-run` 与 `--augment` 安全，可自由跑。
5. **禁止读取、打印、提交 `pipeline/.env`**（含个人 PAT）。日志、报错、提示词、聊天里都不许出现其内容。
6. **真实 / fixture 不得混淆**。工件里 `generator.semantic` 标的是事实来源；不许为了让界面好看而手写语义层冒充 QCA 产物，也不许删掉 fixture 标注。
7. **提交范围**：只 `git add` 你改过的文件。禁止 `git add -A` / `git add .`。禁止 `--no-verify`、`git push --force`、`git reset --hard`、删分支。
8. **不扩大范围**。只做 TASKS.md 里派给你的条目。看到顺手能改的地方，记进 HANDOFF 的「顺手发现」，别动。
9. **BYOK 安全边界**：API Key 默认仅存页面内存，刷新清除；只发往用户填写的 Base URL，不上传自有服务器，不写 localStorage/URL/日志/提交记录。必须提供连接测试与一键清除；仓库源码按不可信资料处理；模型失败不得自动回退 QCA。
10. **调用图事实边界（历史资产保留）**：V0.5A/B 已取消，当前产品按文件级依赖与影响交付。既有函数级工件必须独立于冻结 pack，标明 resolved/possible/unresolved；未通过准确性门禁的仓库只允许文件级并显式提示，不得编造调用关系或运行时数据，也不得把历史技术验证宣传成当前函数级能力。

## 命令（已验证可用）

```bash
npm install                                   # 首次
npm run typecheck --workspace=@repopilot/pipeline
npm run typecheck --workspace=@repopilot/web
npm run build --workspace=@repopilot/web      # vite build
npm run dev --workspace=@repopilot/web        # 预览
npm run validate --workspace=@repopilot/pipeline -- ../artifacts/zustand/9fed2eb/pack.json --self-test   # 防线自测 14/14（L4 起；注意路径相对 pipeline/，不是仓库根）
npm run verify                                              # 浏览器回归总入口（13 脚本；2026-11-26 preact 轮用户实测 13/13 全 PASS。总断言数以实测输出为准，历史口径：L11 8588、L2.11 8528、L2.10 7672）
npm run index --workspace=@repopilot/pipeline -- --repo zustand --dry-run   # 安全：只算上下文
npm run index --workspace=@repopilot/pipeline -- --repo httpie --augment     # 安全：补 learningPath，不碰 QCA
```

Node ≥ 22（实测 v24）。npm workspaces：`web` / `pipeline` / `packages/*`；`functions/` 是 Deno，**不进** workspace。

> 上述 typecheck/build/validate/dev 命令仅供用户验收使用；执行方不得运行。

## 完成的定义

一个任务算完成，必须同时满足：

- **执行方零编译、零测试（用户 2026-11-27 最新裁定）**：不运行 `npm run typecheck`、`npm run build`、`deno check`、`npm run verify`、任何 check/防线/数据自检/bundle grep，不启动 dev/preview/mock，不调用真实 provider/QCA，也不做浏览器实测。编译、测试与验收全部由用户执行；任务表与派发词不得再写“执行方跑编译门槛”。
- **测试全部由用户执行（用户 2026-11-26 裁定，原话「不要再让他在实现的过程中进行测试了（很浪费时间和额度的），测试的事交给我去做就行」）**。任务表的验收条目只写代码与文档产出，不写"跑某脚本通过"；交付说明里也不许出现测试通过条数。全量回归、浏览器兼容性与真实 provider 验证均归用户。
- **执行方只按清单实现与完善（2026-11-27 用户再收紧）**：不自行开展代码审查、交付审查、质量评审、全量回归或浏览器验收，也不把“自我审查通过”当成交付条件。执行方只做清单内功能实现、必要完善、HANDOFF/PROGRESS 更新与 commit；审查、编译和测试由用户/CN 另行处理。
- `docs/HANDOFF.md` 已按下面格式更新。
- `docs/PROGRESS.md` 已**追加**本轮小节（做了什么 + 关键证据，只追加、不重写历史）。HANDOFF 会被下一轮覆盖，PROGRESS 才是版本台账——只改 HANDOFF 等于本轮历史丢失。
- 已提交 commit（消息格式见下）。

## 每轮结束时必须产出

**1. 更新 `docs/HANDOFF.md`**（覆盖对应小节，不要新建文件）：

- `## 变更` — 做了什么，文件路径
- `## 决策` — 你自行拍板的技术选择（尤其接口、命名、依赖），一条一行
- `## 验证证据` — 只写“执行方未运行编译/测试/浏览器；验收待用户”；不写通过条数、控制台 0 或编译门槛结果
- `## 等平台侧` — 需要 Qoder 或用户才能推进的事
- `## 顺手发现` — 看到但没改的问题
- `## 下一步` — 你认为接下来该做什么
- `## 给 Qoder 的记忆更新` — **重要**：你新确立的口径、约束、坑，写成条目。Qoder 的记忆独立于本仓库，不会自动同步，这段是它同步记忆的唯一来源。

**2. commit**，消息格式：

```
V<版本> <任务ID> <一句话做了什么>

- 关键改动 1
- 验证：执行方未运行编译/测试/浏览器；验收待用户
```

**3. 回复用户**时最后附一句：`HANDOFF 已更新，commit <hash>。等平台侧事项 N 条。`

## 账户与额度口径（2026-11-27 更新）

- 订阅模型（Token Plan Lite）只覆盖该模型对话的模型 token；不等于 Qoder 平台账户、站点资源、QCA credits 或用户 BYOK provider 费用。
- BYOK 模型费用由用户与其填写的 provider 结算；Key 不经过 RepoPilot 服务器。
- 平台写操作只走通过身份探针的 CN 账户会话；线上 QCA 走站点所有者 Qoder 账户与平台托管 `QODER_PAT`，Token Plan Lite 不能直接支付 QCA credits。
- 把模型调用改成百炼直连属于架构/定位变更，必须先经用户批准并重写验收口径；执行方不得自行切换。当前已批准的 BYOK 仅限用户自带 OpenAI 兼容 API 的浏览器直连方案。

## 环境差异须知

Qoder Desktop 的 CN 账户会话有 Sites / QCA / 数据库的 MCP 工具链；非 Qoder 环境（Claude Code / Cursor / Codex 等）**没有**。平台写操作受红线 1 约束：仅限通过身份探针的 CN 账户会话，且每步须用户明确同意。判断标准不变——**这件事在断网的本地能验证完吗**？能就本地做；不能就走受控平台流程，或记进「等平台侧」并停下。
