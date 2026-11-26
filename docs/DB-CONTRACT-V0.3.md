# RepoPilot V0.3 数据库表结构契约（function_backend）

> 状态：设计契约，2026-11-26；**用户已审阅通过，六表已 apply（migrationId `01a217ed-4da9-7913-af36-45590a138e52`，见 HANDOFF §8.42）**。本文不含可执行 SQL、不授权迁移、不改 `packages/schema`。
> 依据：`docs/ARCHITECTURE.md` §5、`packages/schema/src/index.ts:238-278`（冻结）、Sites 技能 0.5.20 的 `function-backend.md` / `database-migration.md` / `database.md`。
> 分工：CN 定结构与不变量 → 执行方按契约生成 DDL、经 Sites MCP 提交 plan → 用户逐项点头 → 执行方 apply → CN 只读复核。

## 1. 范围

V0.3 只建六张表：`conversation` / `message` / `resource_binding` / `session_intent` / `message_intent` / `lock_lease`。

- **不在本批**：V0.4 的 `learner_profile` / `module_mastery` / `challenge_attempt`；搜索缓存表；Storage 对象；任何种子数据。
- **不改**：`packages/schema`、`SCHEMA_VERSION`、前端契约。本文只定义 Function 内部持久化形状，逻辑记录仍以冻结 zod 为准。
- **不包含**：Function 实现、发布、QCA 调用。迁移本身零 credits、零公开访问。

## 2. 平台硬约束（决定表形状）

来自 0.5.20 技能文档，不是猜测：

- 表必须落在 `app` schema；迁移只接受 `CREATE TABLE app.<table>`、`ALTER TABLE ... ADD COLUMN`、普通 `CREATE INDEX ... ON app.<table> (columns)`。
- **不支持** `CHECK`、触发器、自定义函数 / RPC、`GRANT`、RLS 语句、表达式 / 部分索引、数组、`varchar(n)`、无时区 `timestamp`；`accessPolicies` 在 `function_backend` 下固定为 `[]`。
- 每批最多 **20 条语句**（含 `CREATE INDEX`）；索引只能写普通列名，不能带 `ASC/DESC` 或 schema 限定名。
- 平台 RLS 只隔离 Tenant；**站点内用户所有权由 Function 的 `requireUser` 谓词强制**，不信任浏览器提交的 owner。
- Function 拿平台注入的 Supabase SDK 访问库；**多次 SDK 调用不是一个事务**，不能把「先查租约再写另一行」当成原子 fencing。

因此本契约固定三条设计原则：

1. 枚举值一律 `text`，由 Function 用冻结 zod 校验，不依赖数据库 `CHECK`。
2. 数组一律 `jsonb`，由 Function 校验形状；不用 Postgres 数组。
3. 需要 fencing 的行**自带 `lease_token`**，被保护的写在同一行的条件更新里校验它；不假装跨行调用是原子的。

## 3. 总览

| 表 | 主键 | 所有者 | 用途 | 冻结契约映射 |
|---|---|---|---|---|
| `app.conversation` | `id` | `owner_id` | 一次学习对话 | 无 zod，V0.3 新增逻辑记录 |
| `app.message` | `id` | `owner_id` | 最终用户/助手消息 | 无 zod，V0.3 新增逻辑记录 |
| `app.resource_binding` | `(scope, kind)` | 站点级 | QCA Agent / Environment 绑定 | `ResourceBindingSchema` |
| `app.session_intent` | `(owner_id, app_conversation_id)` | `owner_id` | 云会话与事件游标 | `SessionIntentSchema` |
| `app.message_intent` | `(owner_id, app_request_id)` | `owner_id` | 单请求幂等与投递结果 | `MessageIntentSchema` |
| `app.lock_lease` | `lock_key` | 站点级 | 协调器租约与 fencing 计数 | `LockLeaseSchema` |

逻辑枚举（DB 只存 text，Function 校验）：

- `intent_state`：`pending` / `creating` / `ready` / `failed` / `unknown`（冻结 `IntentStateSchema`）。
- `delivery_outcome`：`accepted` / `rejected` / `unknown`（冻结 `MessageIntentSchema`）。
- `role`：`user` / `assistant`。
- `kind`：`agent` / `environment`。

## 4. 表定义

### 4.1 `app.conversation`

| 列 | 类型 | 空/默认 | 语义 |
|---|---|---|---|
| `id` | `uuid` | PK；默认 `gen_random_uuid()` 仅兜底 | Function 用 `crypto.randomUUID()` 生成 |
| `owner_id` | `text` | NOT NULL | `requireUser` 注入的用户 id，唯一 owner 来源 |
| `repo_id` | `text` | NOT NULL | 仓库 id，如 `zustand` |
| `repo_version` | `text` | NOT NULL | 当前 pack 的 `repo.commit`；问答前服务端校验 |
| `title` | `text` | NOT NULL | 1–200 字符；Function 截断首问生成 |
| `created_at` | `timestamptz` | NOT NULL，默认 `now()` | UTC |
| `updated_at` | `timestamptz` | NOT NULL，默认 `now()` | 有新消息时 Function 显式更新 |

- 主键 `id`；索引 `conversation_owner_updated_idx (owner_id, updated_at)` 供「我的对话」倒序列表。
- 不限制同一 owner 对同一仓库的对话数。
- 删除对话时由 Function 先删 `message` / `session_intent` / `message_intent` 再删本行；V0.3 不提供批量删除。

### 4.2 `app.message`

| 列 | 类型 | 空/默认 | 语义 |
|---|---|---|---|
| `id` | `uuid` | PK；默认 `gen_random_uuid()` 仅兜底 | Function 生成 |
| `owner_id` | `text` | NOT NULL | 必须等于所属 conversation 的 `owner_id`（Function 写入前校验） |
| `conversation_id` | `uuid` | NOT NULL，引用 `app.conversation(id)` | 所属对话 |
| `request_id` | `uuid` | NOT NULL | 客户端一次提问的幂等 id；同一轮 user/assistant 共用 |
| `role` | `text` | NOT NULL | `user` / `assistant` |
| `content` | `text` | NOT NULL | 最终投影文本；用户原文或助手终稿；Function 限长 |
| `citations` | `jsonb` | NOT NULL | `Citation[]`；assistant 只存已校验引用，user 存 `[]` |
| `created_at` | `timestamptz` | NOT NULL，默认 `now()` | UTC |

- 主键 `id`；`UNIQUE (conversation_id, request_id, role)`：一轮请求最多一条 user、一条 assistant。
- 索引 `message_conversation_created_idx (conversation_id, created_at)` 供按时间读整段对话；排序以 `(created_at, id)` 稳定化。
- **不保存 SSE token 帧**，只保存终稿与最终引用；断流重连靠 QCA 历史与会话意图，不靠消息表回放。
- 平台对复合外键支持不确定，故只建单列 `conversation_id` 外键；`owner_id` 一致性是 Function 不变量（插入前先用 owner 过滤查 conversation）。

### 4.3 `app.resource_binding`

| 列 | 类型 | 空/默认 | 语义 |
|---|---|---|---|
| `scope` | `text` | NOT NULL | V0.3 固定 `site`；未来可 `user:<id>` |
| `kind` | `text` | NOT NULL | `agent` / `environment` |
| `config_fingerprint` | `text` | NOT NULL | 模型/工具配置的 sha-256；配置变化必须换绑定 |
| `resource_id` | `text` | NULL | QCA 资源 id；`ready` 时必填 |
| `pinned_version` | `text` | NULL | QCA 返回的固定版本 |
| `intent_state` | `text` | NOT NULL | 五态枚举 |
| `lease_token` | `bigint` | NOT NULL | **内部列**，不暴露给前端；插入时 Function 写 0，取得租约后 CAS 写入新 token |
| `created_at` | `timestamptz` | NOT NULL，默认 `now()` | UTC |
| `updated_at` | `timestamptz` | NOT NULL，默认 `now()` | Function 显式更新 |

- 主键 `(scope, kind)`；每个资源键最多一行。
- `ready` ⇒ `resource_id` 非空；`failed`/`unknown` 可空。
- **永不删除 unknown 记录**；丢失响应先 probe 已有资源，再决定 adopt 或继续。
- `lease_token` 是内部 fencing 列，不属于 `ResourceBindingSchema`；Function 读出后映射时丢弃。

### 4.4 `app.session_intent`

| 列 | 类型 | 空/默认 | 语义 |
|---|---|---|---|
| `owner_id` | `text` | NOT NULL | 用户 id |
| `app_conversation_id` | `uuid` | NOT NULL，引用 `app.conversation(id)` | 应用侧对话 |
| `cloud_session_id` | `text` | NULL | QCA 云会话 id；`ready` 时必填 |
| `binding_ref` | `text` | NOT NULL | 资源引用，格式 `<scope>:<kind>`，如 `site:agent` |
| `last_event_id` | `text` | NULL | 已确认的最后 QCA 事件 id；只前进，不回退 |
| `intent_state` | `text` | NOT NULL | 五态枚举 |
| `lease_token` | `bigint` | NOT NULL | 内部 fencing 列，同 4.3 |
| `created_at` | `timestamptz` | NOT NULL，默认 `now()` | UTC |
| `updated_at` | `timestamptz` | NOT NULL，默认 `now()` | Function 显式更新 |

- 主键 `(owner_id, app_conversation_id)`；`UNIQUE (owner_id, cloud_session_id)` 防止同一用户把两个对话绑到同一云会话（`cloud_session_id` 为 NULL 时不受限）。
- 一个 app 对话最多一个云会话；`ready` ⇒ `cloud_session_id` 非空。
- 重连只更新 `last_event_id`，不重置为 NULL；不因租约过期删除本行。

### 4.5 `app.message_intent`

| 列 | 类型 | 空/默认 | 语义 |
|---|---|---|---|
| `owner_id` | `text` | NOT NULL | 用户 id |
| `app_request_id` | `uuid` | NOT NULL | 客户端请求 UUID |
| `conversation_id` | `uuid` | NOT NULL，引用 `app.conversation(id)` | 所属对话 |
| `fingerprint` | `text` | NOT NULL | 归一化 prompt + repoVersion + 上下文的 sha-256 |
| `accepted_event_ids` | `jsonb` | NOT NULL | 字符串数组；插入时 Function 写 `[]`，完成后写已消费事件 id |
| `delivery_outcome` | `text` | NOT NULL | `accepted` / `rejected` / `unknown` |
| `created_at` | `timestamptz` | NOT NULL，默认 `now()` | UTC |
| `updated_at` | `timestamptz` | NOT NULL，默认 `now()` | Function 显式更新 |

- 主键 `(owner_id, app_request_id)`；索引 `message_intent_conversation_idx (conversation_id, created_at)` 供按对话对账。
- 同一 key + 同一 fingerprint：返回已有结果，不重发 prompt；同一 key + 不同 fingerprint：应用层冲突（409），不覆盖。
- `unknown` 是合法持久状态；只在拿到 QCA 历史/终态后改为 `accepted` 或 `rejected`，不自动重试写。
- `accepted_event_ids` 用 jsonb 数组而非 Postgres 数组；只增不减，完成后一次性写全量也允许。

### 4.6 `app.lock_lease`

| 列 | 类型 | 空/默认 | 语义 |
|---|---|---|---|
| `lock_key` | `text` | PK | 命名空间化的锁键，见 §6 |
| `holder` | `text` | NOT NULL | 每次获取生成的随机 UUID（不是用户 id） |
| `expires_at` | `timestamptz` | NOT NULL | 租约到期；比较用 UTC |
| `fencing_token` | `bigint` | NOT NULL | 从 1 起，每次成功获取 +1；单调 |
| `updated_at` | `timestamptz` | NOT NULL，默认 `now()` | Function 显式更新 |

- 主键 `lock_key`；不建额外索引。
- **释放 = 把 `expires_at` 置为当前时间，不删除行**，保证 fencing token 不被重置。
- 未知意图/租约过期都不删除记录；先对账再决定。

## 5. 索引与迁移形状

本批共 **9 条语句**（6 张表 + 3 个索引），远低于 20 条上限：

1. `app.conversation`
2. `conversation_owner_updated_idx (owner_id, updated_at)`
3. `app.message`
4. `message_conversation_created_idx (conversation_id, created_at)`
5. `app.resource_binding`
6. `app.session_intent`
7. `app.message_intent`
8. `message_intent_conversation_idx (conversation_id, created_at)`
9. `app.lock_lease`

迁移输入硬口径：

- `accessPolicies: []`（`function_backend` 由平台生成固定私有策略；不加 `GRANT`/RLS/公开读）。
- 全部使用 `app.` 前缀；索引名不带 schema；索引只用普通列名。
- 无 `CHECK`、无触发器、无函数/RPC、无扩展、无 `ON DELETE` 级联、无种子数据、无 DML。
- 类型只用 `uuid` / `text` / `bigint` / `timestamptz` / `jsonb` / `boolean`（本批不用 boolean）。
- 新表默认值只用 `now()` 与 `gen_random_uuid()`；UUID 默认仅兜底，Function 自己生成 id。

## 6. 所有权、身份与安全不变量

1. `owner_id` **只能**来自 Function 的 `requireUser` 上下文；忽略浏览器提交的任何 owner/userId 字段。
2. 所有用户数据读取都带 `owner_id` 过滤；写子表前先用 `(id, owner_id)` 查 conversation，确认归属。
3. 平台 RLS 只隔离 Tenant；V0.3 不添加 per-user RLS/GRANT，用户隔离由 Function 谓词承担。`accessPolicies` 固定 `[]`。
4. 浏览器不得直连数据库；只走同源 `/functions/v1/app`。不把数据库 URL、`QODER_DATABASE`、`QODER_PAT` 写进前端、日志或错误响应。
5. DB 不存 PAT/Secret；`QODER_PAT` 只在 Function 进程内读取。
6. 错误只回稳定应用码；不回 SQL、provider 原文、记录内容或凭证。

## 7. 并发、幂等与 fencing（平台无事务）

平台明确：多次 SDK 调用不是一个事务；「先读租约再写别的行」不构成原子 fencing。契约要求：

### 7.1 锁获取/释放

- 获取：先 `insert`（`fencing_token = 1`）；唯一键冲突则读当前行。若已过期，用**单条条件更新**按 `(lock_key, fencing_token, expires_at)` 精确匹配旧值，写新 holder/expiry/token+1，并检查返回行数 = 1；0 行则重读重试（有界）。
- 释放：按 `(lock_key, holder, fencing_token)` 条件更新 `expires_at = now()`；不删除行。
- 0 行返回一律视为「租约已被取代」，不得当成成功。

### 7.2 被保护写必须自带 fencing

- `resource_binding` 与 `session_intent` 的每次状态迁移都是**单行条件更新**，条件里同时带 `lease_token`；新 holder 取得 token T 后先 CAS 写入 T，之后所有写都 `.eq('lease_token', T)`。
- 旧 holder 的写因 token 不匹配而 0 行；这就是「被保护的写在同一原子操作里拒绝过期租约」。
- `lease_token` 只做内部并发控制，不进入冻结 zod 记录、不返回前端。

### 7.3 幂等

- **消息**：先插 `message_intent`（主键冲突则读旧行比 fingerprint：同则复用，异则 409）；再插 user message（唯一键 `conversation_id + request_id + role`）；QCA 结束后插 assistant message 并更新 outcome。响应丢失按原 request id 读回，不重发 prompt。
- **会话**：按 `session:<owner_id>:<conversation_id>` 加锁；创建云会话后 CAS `session_intent` 的 `cloud_session_id` 与 `intent_state`；超时先查 QCA 历史，再决定 adopt。
- **资源**：按 `resource:<scope>:<kind>` 加锁；`pending → creating → ready` 用单行 CAS；创建超时先 probe，存在则 adopt（L12 语义）。
- **unknown 不删除**：租约过期、响应丢失、进程重启都保留行与 token；对账后再迁移。

## 8. 逻辑记录到列的映射（冻结 zod 不变）

| 冻结字段 | 列 |
|---|---|
| `ResourceBinding.scope/kind/configFingerprint/resourceId/pinnedVersion/intentState` | `resource_binding` 同名列；`lease_token` 为内部附加列，不映射 |
| `SessionIntent.userId/appConversationId/cloudSessionId/bindingRef/lastEventId/intentState` | `owner_id` / `app_conversation_id` / `cloud_session_id` / `binding_ref` / `last_event_id` / `intent_state`；`lease_token` 内部 |
| `MessageIntent.appRequestId/fingerprint/acceptedEventIds/deliveryOutcome` | `app_request_id` / `fingerprint` / `accepted_event_ids`(jsonb) / `delivery_outcome` |
| `LockLease.key/holder/expiresAt/fencingToken` | `lock_key` / `holder` / `expires_at` / `fencing_token` |

`Conversation`/`Message` 在冻结包里没有 zod 定义，是本契约新增的 Function 内部记录；前端只经 API 形状消费，不直接依赖表名。

## 9. 执行方交付口径（2026-11-26 已执行，apply 完成）

> 执行结果与平台复核见 HANDOFF §8.42；以下保留当时的交付口径。红线 2 的现行解释：表结构由 CN 在本契约定稿，执行方只做契约到平台 DDL 的语法转写与提交，不得自行设计或增删结构。

1. 先生成 DDL（只按本契约，不增删表/列/约束），提交 `create_database_migration` plan：预期 9 条语句、`accessPolicies: []`、无 DML。
2. **停在 plan，给用户看 SQL、changes、policies**；用户点头后才 `apply_database_migration`（原 planRef），轮询 Operation，再 `get_database_schema(refresh:true)` 并核对六表/三索引/列类型。
3. 本步只做迁移：不 prepare Function、不发布、不跑 QCA、零 credits；`get_database_schema` 当前 `stale=true`，先 refresh 再建 plan。
4. 平台若拒绝任一构造（如复合主键/唯一约束/引用/表名），**停下报告 exact validation_reason**，不得静默改写结构；由 CN 复核后换新 plan。

## 10. 待平台验证的风险点

> 2026-11-26 更新：复合主键/复合唯一约束、`app.message` 表名、单列 `REFERENCES` 均已被平台接受（见 HANDOFF §8.42）；余下仅 Supabase SDK 条件更新返回受影响行数需在 Function 运行时确认。

- Supabase SDK 条件更新返回受影响行数（平台文档说可做 compare-and-set，但需在真实运行时确认）。
- 复合主键 / 复合唯一约束是否在受限 DDL 子集内；若拒绝，回到 CN 改契约。
- `app.message` 表名与单列 `REFERENCES` 是否被接受；若拒绝，不自行改复数名或删外键。
- `jsonb` 列由 Function 写 `[]`，不使用 JSONB 默认值（默认值白名单未列 jsonb）。