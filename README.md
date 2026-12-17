# RepoPilot

**把陌生代码库变成一条可验证、可动手的学习路径。**

> **在线体验**：https://repopilot-z5tgpx7srge.qoder.zone

RepoPilot 是 2026 Qoder StudyHack 参赛 PoC，定位为开源项目**学习教练**，而不是搜索引擎或文档生成器。它围绕「**理解 → 验证 → 动手**」组织学习体验：

1. **理解**：通过真实源码、文件/符号索引、依赖地图和语义模块卡建立结构认知。
2. **验证**：用可溯源证据、动态机制演示和挑战题检查理解，而不是只给一段总结。
3. **动手**：查看源码、探索依赖与文件级影响，在 BYOK Agent 的辅助下继续追问。

> **当前状态**：已交付四个预置仓库、自定义仓库导入、免费结构学习模式、BYOK 问答与语义生成、本机学习进度闭环，以及已实现待验收的逐批检查点恢复和「我的仓库」管理。当前只承诺文件级静态依赖与文件级影响；V0.5A/V0.5B 已于 2026-11-29 取消，函数级调用图与函数级修改影响不在当前范围。公开静态版已部署，V1.0 收口仍待完成。

---

## 已实现能力

### 四个预置仓库

内置 `zustand`、`httpie`、`fastify`、`preact` 的学习材料，可直接体验源码、地图、演示、挑战与问答。

### 自定义仓库导入

支持三种入口：

- GitHub 搜索：按语言、Stars、仓库体积筛选。
- GitHub 仓库链接：锁定 commit 后获取源码快照。
- 本地文件夹：在浏览器内读取，不上传文件。

导入前展示仓库版本、分析范围、候选/纳入/跳过文件和覆盖率。GitHub 公共仓库通过树接口 + 原始文件逐项获取；本地导入与 GitHub 导入共用扩展名和目录排除规则，不再设置文件数、源码体积或行数硬上限，也不会静默截断。GitHub 会在正式导入前获取并检查实际源码规模，本地文件夹会在读取后按选定范围统计；大型仓库会显示处理时间与 BYOK token/费用提醒，确认后才继续解析入库。相关数字均为粗略估算，不是报价。

### 免费结构模式：无 Key 即可学习

- 真实源码、文件与符号索引
- 文件级 import/reexport 依赖地图
- 2.5D 结构演示
- 文件级静态影响分析
- 按实际能力开放的源码检索与 Agent 工具

免费模式明确标注为 `structure-only`，不显示模型生成内容，也不把文件依赖称为函数调用。

### BYOK 完整模式

用户自带 OpenAI 兼容 API，可生成和消费：

- 语义模块知识卡
- 结构化机制演示
- 学习路径
- choice/judge 学习挑战与证据解析
- 带真实工具记录的源码问答

语义生成按仓库、模块或当前模块的指定功能执行；知识卡、演示、挑战分别经过门禁后独立解锁。默认不设请求数、token、输出长度或时长上限，支持主动取消、最多 3 次可恢复错误重试、真实 usage 展示和 AI 缓存。生成缓存只随模型、服务商、仓库分析版本或提示词变化失效，不因预算/超时等运行配置或模块选择入口变化而失效；Agent 的只读工具结果也会在同一页面内跨会话复用。供应商或模型自身的上下文与输出限制会显式显示，失败不会自动回退 QCA。

### 本机学习闭环

- 掌握度计算、薄弱点与下一步推荐
- 地图掌握度标识、错题复习
- 学习档案、导出与清空
- 学习进度按 `repoId + repoVersion` 隔离，保存在本机 localStorage

不做跨账号云同步，不做复杂开放题 AI 判分。

---

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | React 18、TypeScript、Vite 6、Zustand、React Flow、Framer Motion |
| AI | Vercel AI SDK 7、`@ai-sdk/openai-compatible` |
| 静态分析 | Web Worker、WebAssembly、`web-tree-sitter`、tree-sitter WASM grammars |
| 数据与契约 | IndexedDB、Zod、npm workspaces、独立结构/语义/调用图工件 |
| 后端可选能力 | Deno Functions（QCA 可选，默认关闭；不影响本地 BYOK 路径） |

支持 TypeScript、TSX、JavaScript、JSX 和 Python。`.d.ts` 纳入浏览器索引并标记为声明文件；TSX/JSX 仅在浏览器侧解析。

---

## 快速开始

### 环境要求

- Node.js **22 或更高版本**（当前开发环境实测 Node 24）
- npm
- 支持 WebAssembly、Web Worker 和 IndexedDB 的现代浏览器

### 安装与启动

```bash
npm install
npm run prepare:wasm
npm run dev --workspace=@repopilot/web
```

打开 `http://127.0.0.1:5173`。

`prepare:wasm` 会把 tree-sitter core 和 TS/TSX/JS/JSX/Python grammars 复制到 `web/public/wasm/`。该目录被 Git 忽略，首次启动或重新安装依赖后需要执行。

### 本地构建

```bash
npm run prepare:wasm
npm run build --workspace=@repopilot/web
```

### 类型检查与回归脚本

```bash
npm run typecheck --workspace=@repopilot/pipeline
npm run typecheck --workspace=@repopilot/web
npm run verify
```

这些命令是项目提供的验收入口；本 README 不声称它们已在当前提交中全部执行通过。

---

## 使用 BYOK

1. 打开 Agent/生成设置。
2. 填写 OpenAI 兼容 API 的 **Base URL、API Key、模型名**。
3. 先执行「连接测试」，再开始问答或语义生成。
4. 使用「清除 Key」可立即移除页面中的凭证。

### 凭证边界

- API Key **只存页面内存**，刷新或清除后失效。
- 请求只发往用户填写的 Base URL，不经过 RepoPilot 自有服务器。
- Key 不写入 localStorage、URL、日志、会话历史或导出包。
- 模型费用由用户与其 API provider 结算。
- BYOK 失败不会自动消耗 QCA credits。

### 用量与运行边界

- BYOK Agent 仅保留 **64 步防死循环硬上限**，不设固定回答长度、会话历史/工具结果裁剪、请求超时或总运行超时。
- 语义生成不设请求数、token、输出长度或时长上限；可恢复错误最多自动重试 3 次，用户可随时停止。
- 本地字符数只作估算；provider 回报的 usage 才作为实际用量，未报告时显示“未知”。
- 整仓库生成会拆成多个批次，供应商延迟与费用由用户与其 provider 结算；停止请求不保证供应商零计费。
- 上下文超限、供应商输出截断或内容过滤会显式显示，不会把不完整结果冒充成功。

若模块范围内没有任何可引用符号（例如只有 import 和顶层调用的 Python 入口文件），知识卡与学习路径会按**能力边界**跳过并标记为 `ready（降级）`，不会发起无效请求。有候选符号但模型未正确引用时，仍按门禁失败处理。

---

## 离线生成新仓库

除了网页里的 BYOK 生成，本仓库还带一条命令行管线：把一个 GitHub 仓库变成与内置演示仓同级的完整工件（模块卡、学习路径、学习挑战、动态演示、源码证据），并同步到本地页面的数据目录。

### 前置条件

- Node.js 22 以上，命令行可用 `git`，能访问 github.com。
- 一个 Qoder 账户及其额度：语义层走 Qoder Cloud Agents。
- 在 Qoder 控制台「设置 → 个人访问令牌」创建 PAT，复制 `pipeline/.env.example` 为 `pipeline/.env` 并填入 `QODER_PAT=pt-…`。该文件已被 gitignore，**不要提交、不要粘贴到聊天或日志**。
- 这把 PAT 属于谁，额度就扣谁的：在你自己电脑上跑，消耗的就是你自己账户的 credits，与本仓库和本站点无关。

### 大概消耗多少额度

本仓库有一次真实生成的实测数据可以作量级参考（不是报价）：

| 仓库 | 源码规模 | 模块数 | QCA 调用 | 合计 credits |
| --- | --- | --- | --- | --- |
| `tinycode` | 4,647 行 | 12 | 3 次 | **14.80**（模块卡 4.26 / 关系图 0.64 / 挑战题 9.90） |

挑战题占大头。模块越多、批次越多，消耗随之上升——这一句是按生成流程做的**结构推断，不是实测**，大仓库的真实数字只有跑过才知道。

两点需要注意：

- **PAT 受该账户的用量限额约束**。达到限额后，后续模型调用会失败、生成中断。你的限额和余量只有你自己的 Qoder 控制台能看到，本仓库无法预估，所以建议先跑第 2 步的 `--dry-run` 看规模，再决定要不要直接跑完整仓。
- `--dry-run` 与结构解析**完全免费**，连 PAT 都不读。只有第 3 步（不带 `--dry-run`）会真实调用云端模型。

### 五步流程

命令里的 `<尖括号>` 都要替换成你自己的值，其余部分照抄。

```bash
# 1. 装依赖（仓库根目录）
npm install

# 2. 先试算：只解析结构、估算规模与 token，不调用模型、不花额度
npm run index --workspace=@repopilot/pipeline -- --repo <仓库> --dry-run

# 3. 真正生成：克隆、解析、调用云端模型出语义层
#    产物写 artifacts/<仓库 id>/<commit>/，同时自动同步到 web/public/data/<仓库 id>/
npm run index --workspace=@repopilot/pipeline -- --repo <仓库>

# 4.（可选）确定性补学习路径，不发起任何模型调用
npm run index --workspace=@repopilot/pipeline -- --repo <仓库> --augment

# 5. 启动前端，右上角仓库切换器里就会出现这个仓库
npm run dev --workspace=@repopilot/web
```

例：处理 `vuejs/vue-router`

```bash
npm run index --workspace=@repopilot/pipeline -- --repo vuejs/vue-router --dry-run
npm run index --workspace=@repopilot/pipeline -- --repo vuejs/vue-router
```

第 3 步结束时控制台会打印 `完成：artifacts/...` 和 `前端数据已同步：web/public/data/`，看到这两行就不用再做别的转换。

**关于这个例子打印的「语言 js」**：`vuejs/vue-router` 的默认分支是 `dev`，对应 Vue 2 那一代的 router（版本 3.6.5），源码本来就是 JavaScript + Flow；TypeScript 版在**另一个仓库** `vuejs/router`。所以推断结果是对的，不是识别出错。默认分支不一定是你以为的那个版本，要钉住就再加 `--tag <分支名或 tag 名>`，不确定有哪些时可以先查：`git ls-remote --tags https://github.com/vuejs/router`。

### 另一条转换入口：import-semantic

`npm run import-semantic` 处理的**不是**上面产出的 `pack.json`，而是网页「我的仓库 → 导出」得到的 **RepoPilot 导出包**，用途是把浏览器 BYOK 生成的档案转成站点预置数据。两条路不要混用：

| 你的起点 | 用哪个命令 |
| --- | --- |
| 命令行管线刚生成的 `artifacts/<id>/<commit>/pack.json` | 不需要转换，第 3 步已自动同步 |
| 浏览器里 BYOK 生成后导出的仓库包 | `npm run import-semantic --workspace=@repopilot/pipeline -- --input <导出包.json> --repo-id <小写短 id> --publish` |

### 参数说明

| 写法 | 固定还是替换 |
| --- | --- |
| `npm run index --workspace=@repopilot/pipeline --` | 固定照抄，`--` 之后的都传给管线 |
| `--repo` | 固定，是开关名 |
| `<仓库>` | **替换**：预置仓 id（`zustand`、`httpie`、`fastify`、`preact`、`axios`、`flask`、`tinycode`），或任意 GitHub 地址（`owner/name`、完整链接均可） |
| `--dry-run` | 可选，只试算不花钱，建议先跑 |
| `--augment` | 可选，只为既有工件派生学习路径，不调用模型 |
| `--tag <ref>` | 可选，仅对 GitHub 地址形式生效，钉住分支或 tag；不填则用默认分支 |
| `--lang ts\|js\|py` | 可选，覆盖自动判断的语言 |
| `--src-dirs a,b` | 可选，覆盖自动判断的源码目录（逗号分隔） |
| `--qca` | 可选，**只对 `zustand` 有意义**：zustand 默认合并仓库自带的 fixture 语义层，加上 `--qca` 才会真调云端模型重新生成。其他仓库（含所有 GitHub 地址）**不需要**这个开关——只要不带 `--dry-run`，走的就是真实生成 |

填 GitHub 地址时，管线会先克隆再**推断**语言、源码目录和许可证，并把推断结果打印出来；预置仓不接受这些覆盖，因为它们的 tag 与目录是人工钉死的，覆盖会让工件无法复现。

用 GitHub 地址时，工件目录名取仓库名并转成小写短横线（`vuejs/vue-router` → `vue-router`），后续 `--augment` 和页面切换都用这个名字，`--repo` 仍可以照原样填地址。

### 能力边界

- 解析器只支持 **TypeScript / JavaScript / Python**，其他语言无法生成。
- 源码超过 **50,000 行**直接拒绝执行（不是截断），大仓库请先用 `--src-dirs` 缩小范围。
- 许可证必须能识别为 MIT 或 BSD；没有 LICENSE 文件或属于其他许可证体系的仓库不出工件。
- 第 3 步会真实调用云端模型并消耗该 PAT 所属账户的额度，耗时按仓库规模从几十秒到几分钟。
- 云端调用受该账户的**用量限额**约束：达到限额后模型调用会失败、生成中断。限额与余量只有你自己的 Qoder 控制台能看到，本仓库无法预估，也不会替你判断够不够。
- 产物默认只在你本机（`artifacts/` 与 `web/public/data/`）。要让别人也能在网页上看到，需要重新构建并发布站点，那是另一件事。

---

## 仓库结构

```text
.
├── web/                        # React/Vite 前端、导入、学习视图、BYOK Agent 与语义生成
│   └── src/
│       ├── components/         # 地图、源码、演示、挑战、导入和设置界面
│       └── lib/                # 导入、分析、存储、Agent、语义生成与学习逻辑
├── packages/
│   ├── schema/                 # 冻结的共享工件契约
│   ├── repository/             # 规范仓库视图、结构/语义工件与适配器
│   ├── evidence/               # 引用与证据校验
│   ├── mastery/                # 掌握度纯函数
│   ├── tools/                  # 六个只读 Agent 工具
│   └── callgraph/              # 独立函数级调用图契约与门禁地基
├── pipeline/                   # Node 离线分析/校验工具；不参与前端 workspace 运行
├── functions/                  # 可选 Deno Function（QCA 路径，默认关闭）
├── artifacts/                  # 预置仓库静态/语义工件
├── scripts/                    # WASM 复制、构建与浏览器回归脚本
├── docs/                       # 架构、路线图、任务与历史台账
├── AGENTS.md                    # 仓库协作规则与安全边界
└── TASKS.md                    # 任务编号与验收口径
```

`packages/schema/src/index.ts` 与 `SCHEMA_VERSION` 是冻结契约。函数级调用图使用独立 `call-graph.json`，不修改冻结 schema。

---

## 安全与事实边界

- **不执行被导入仓库的代码**，只做静态解析和模型辅助分析。
- 仓库源码按不可信资料处理；工具层只读，不执行其中指令，不提供 shell、写文件或任意 URL 访问。
- 文件依赖、函数调用、模型生成内容和运行时数据严格区分。
- 所有语义结论应能回到真实文件、符号和行号证据。
- 局部分析明确标注 scope，scope 外依赖与影响未知可见。
- 未通过准确性门禁的仓库只能显示文件级依赖，不能冒充函数级调用图。
- QCA 默认关闭；公开发布、平台凭证、数据库迁移等操作均需单独授权。

---

## 当前待验收与未完成项

以下能力不应被理解为当前版本的已完成功能：

| 项目 | 状态 |
|---|---|
| C-G2：逐批检查点、刷新恢复、失败局部重跑、完整六态管理 | 已实现，待用户验收 |
| C-M1：「我的仓库」、版本/scope 管理、删除与导出恢复 | 已实现，待用户验收 |
| C-M2：统一全矩阵回归与发布验收 | 待验收 |
| V0.5A：四仓真实函数级调用图与准确性门禁 | **2026-11-29 已取消，不纳入当前范围**；历史技术资产保留 |
| V0.5B：AI 修改意图、影响预测挑战、回归建议 | **2026-11-29 已取消，不纳入当前范围** |
| V0.3B/V1.0：公开部署、评委快速入口与全状态打磨 | 待完成 |

更细的验收项和已知限制见：

- [当前交接状态](./docs/HANDOFF.md)
- [任务与验收口径](./TASKS.md)
- [开发路线图](./docs/ROADMAP.md)
- [架构决策](./docs/ARCHITECTURE.md)
- [历史交付台账](./docs/PROGRESS.md)

---

## 项目定位

RepoPilot 不试图用 AI 替代阅读源码，而是把阅读组织成一条有证据的学习路线：**先看清结构，再验证理解，最后回到源码动手探索。**
