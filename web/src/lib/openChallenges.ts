// L3 · 开放题（open）本地数据层与判分接口
//
// ⚠️ 本文件全部内容为前端本地 fixture（fixture:true），不是 QCA 产物：
// - 冻结契约 packages/schema 的题型枚举只有 choice/judge，open 类型因此定义在 web 本地，
//   不进 @schema、不写 artifacts/、不写 web/public/data/（契约变更需 Qoder 确认，见 AGENTS.md 硬边界 3）。
// - 真实 open 题由 Qoder 侧重生成 challenges 段（HANDOFF §5）；真实 AI 评语属 V0.4。
// - evidence 逐条复用真实 pack 中已通过防线校验的引用（含 anchor/repoVersion），保证源码联动可跳转。
//
// 判分接口形状遵循 HANDOFF §4「接口在我、实现在他」：
//   输入 answer 记录 + answerKey 记录 → 输出 verdict/explanation/evidence 的纯函数。
//   本地阶段 open 题只产出「待评 / 自评」态，绝不做任何自动判分或 AI 评语伪装；
//   V0.4 服务端化时保持签名不变，前端只换数据来源。
import type { Citation } from '@schema'

export type OpenSelfAssessment = 'understood' | 'needs-review'

/** 前端本地题型，形状对齐 PublicChallenge 的公共字段，但不属于 @schema 契约。 */
export interface OpenChallenge {
  id: string
  moduleId: string
  type: 'open'
  prompt: string
  difficulty: 1 | 2 | 3
  evidence: Citation[]
  fixture: true
}

/** open 题答案键（本地 fixture）：参考答案 + 自查要点，供人工对照自评。 */
export interface OpenAnswerKeyEntry {
  referenceAnswer: string
  selfCheckPoints: string[]
  fixture: true
}

/** 作答记录：文本 + 是否已提交 + 自评结果（null = 待评）。 */
export interface OpenAnswerRecord {
  text: string
  submitted: boolean
  selfAssessment: OpenSelfAssessment | null
}

export interface OpenVerdict {
  status: 'pending' | 'self-assessed'
  explanation: string
  evidence: Citation[]
  selfAssessment: OpenSelfAssessment | null
}

export const OPEN_PENDING_EXPLANATION =
  '开放题不做本地自动判分：请对照参考答案与自查要点自评。真实 AI 评语将在 V0.4 由服务端判分 Function 提供。'

/**
 * open 题判分纯函数（本地 stub）。确定性：同输入同输出，无网络、无随机。
 * 未提交或无答案键 → null；已提交 → 待评；已自评 → self-assessed。
 */
export function gradeOpen(
  answer: OpenAnswerRecord | undefined,
  key: OpenAnswerKeyEntry | undefined,
  evidence: Citation[],
): OpenVerdict | null {
  if (!answer?.submitted || !key) return null
  return {
    status: answer.selfAssessment ? 'self-assessed' : 'pending',
    explanation: OPEN_PENDING_EXPLANATION,
    evidence,
    selfAssessment: answer.selfAssessment,
  }
}

// ---------------------------------------------------------------------------
// 本地 mock 题（每仓库 2 道）。题干与参考答案为手写 fixture，但论断均对照
// pack.source 真实源码核实；evidence 原样复用真实挑战题的已校验引用。
// ---------------------------------------------------------------------------

const ZUSTAND_VERSION = '9fed2eb2f3af672da9f7bf694b996df3831fc207'
const HTTPIE_VERSION = '2105caa49bae87c5809c274e407619a0de2639d1'
const FASTIFY_VERSION = '0c7413a8332a7892e12dcc351c27a190fefc0053'

export const OPEN_FIXTURES: Record<
  string,
  { challenges: OpenChallenge[]; answerKey: Record<string, OpenAnswerKeyEntry> }
> = {
  zustand: {
    challenges: [
      {
        id: 'oz01',
        moduleId: 'vanilla-store',
        type: 'open',
        prompt:
          'zustand 的 setState 为什么把「浅合并」而不是「整体替换」作为默认行为？如果默认改成整体替换，哪类常见用法会最先被破坏？请结合源码说明。',
        difficulty: 2,
        evidence: [
          {
            path: 'src/vanilla.ts',
            startLine: 75,
            endLine: 78,
            anchor: "(replace ?? (typeof nextState !== 'object' || nextState === null))",
            repoVersion: ZUSTAND_VERSION,
          },
        ],
        fixture: true,
      },
      {
        id: 'oz02',
        moduleId: 'persist-middleware',
        type: 'open',
        prompt:
          'persist 的默认 merge 是 { ...currentState, ...persistedState } 的一层展开。这对「嵌套对象」和「新版本新增字段」分别意味着什么？如果要更稳妥，你会怎么设计合并策略？',
        difficulty: 2,
        evidence: [
          {
            path: 'src/middleware/persist.ts',
            startLine: 182,
            endLine: 185,
            anchor: '...(persistedState as object),',
            repoVersion: ZUSTAND_VERSION,
          },
        ],
        fixture: true,
      },
    ],
    answerKey: {
      oz01: {
        referenceAnswer:
          'src/vanilla.ts:75-78 显示：未显式传 replace 时，只要 nextState 是非 null 的对象就走 Object.assign({}, state, nextState)，即浅合并；只有 replace=true 或 nextState 不是对象时才整体替换。默认合并让调用方可以只更新关心的字段（如 setState({ count: 1 })），不必手动展开旧状态；若默认改成替换，所有「部分字段更新」的调用都会丢掉其余字段，订阅方会读到 undefined。注意合并是浅层的：嵌套对象仍会被该键上的新值整体覆盖。',
        selfCheckPoints: [
          '能指出 vanilla.ts:75-78 的 replace ?? … 三元决定合并/替换分支',
          '能说明 Object.assign({}, state, nextState) 是浅合并而非深合并',
          '能举出至少一个默认替换会破坏的用法（部分字段更新丢字段）',
        ],
        fixture: true,
      },
      oz02: {
        referenceAnswer:
          'persist.ts:182-185 的默认 merge 只做一层展开：顶层键以 persistedState 为准，因此 currentState 新增的顶层字段能保留下来；但嵌套对象会被旧持久化值整体覆盖，新版本在嵌套对象内部新增的字段会丢失。更稳妥的做法是按结构递归合并（deep merge），或配合 version + migrate 显式迁移旧数据；zustand 也允许传入自定义 merge 接管这一步。',
        selfCheckPoints: [
          '能指出一层展开导致嵌套对象被整体覆盖',
          '能区分「顶层新增字段保留 / 嵌套新增字段丢失」两种情况',
          '能给出 deep merge、version+migrate 或自定义 merge 之一的改进方案',
        ],
        fixture: true,
      },
    },
  },
  httpie: {
    challenges: [
      {
        id: 'oh01',
        moduleId: 'request-items',
        type: 'open',
        prompt:
          'KeyValueArgType 切分请求项时，为什么要把分隔符「按长度排序」并跳过 Escaped token？去掉其中任何一步，什么样的输入会被解析错？请结合源码说明。',
        difficulty: 2,
        evidence: [
          {
            path: 'httpie/cli/argtypes.py',
            startLine: 82,
            endLine: 83,
            anchor: 'if isinstance(token, Escaped):',
            repoVersion: HTTPIE_VERSION,
          },
        ],
        fixture: true,
      },
      {
        id: 'oh02',
        moduleId: 'plugin-system',
        type: 'open',
        prompt:
          'AuthPlugin 用 auth_require / auth_parse / netrc_parse 三个类属性控制凭据行为。为什么把「是否必须提供凭据」和「凭据从哪里来」拆成独立开关，而不是一个布尔？结合 netrc_parse 的注释说明这种设计的好处。',
        difficulty: 1,
        evidence: [
          {
            path: 'httpie/plugins/base.py',
            startLine: 40,
            endLine: 46,
            anchor: 'netrc_parse = False',
            repoVersion: HTTPIE_VERSION,
          },
        ],
        fixture: true,
      },
    ],
    answerKey: {
      oh01: {
        referenceAnswer:
          'argtypes.py:78 把分隔符按长度升序排序，配合 found 字典「同一位置后写覆盖」的写法，保证同一位置优先取最长分隔符（如 := 优先于 = 和 :），否则 JSON 类请求项会在错误位置被切开；82-83 跳过 Escaped token，让被转义的分隔符（如 \\=）不再成为切分点，否则 foo\\=bar 会被错误拆成 key/value。去掉排序，多字符分隔符会被单字符抢先；去掉 Escaped 跳过，数据里就无法表达字面分隔符。',
        selfCheckPoints: [
          '能解释长度排序 + found 覆盖实现「最长分隔符优先」',
          '能解释 Escaped 跳过保护了被转义的分隔符',
          '能各举一个去掉某一步后会解析错的输入反例',
        ],
        fixture: true,
      },
      oh02: {
        referenceAnswer:
          'base.py:31-46 显示三者正交：auth_require 决定是否强制用户通过 -a 提供凭据；auth_parse 决定是否把 -a 的值按 username:password 解析；netrc_parse 决定是否允许回退到 netrc 获取凭据。注释明确写道：开启 netrc_parse 后，即使 auth_require=True 也可以跳过 -a（只要 netrc 里有该主机的凭据）。拆成三个开关让插件作者自由组合（如「必须凭据但允许 netrc 回退」「无需凭据但提供时仍解析」），单一布尔无法表达这些组合。',
        selfCheckPoints: [
          '能分别说出三个开关各自的职责',
          '能引用注释：netrc_parse 允许 auth_require=True 时仍跳过 -a',
          '能给出一个单一布尔表达不了的组合场景',
        ],
        fixture: true,
      },
    },
  },
  fastify: {
    challenges: [
      {
        id: 'of01',
        moduleId: 'request-lifecycle',
        type: 'open',
        prompt:
          'fastify 把请求生命周期拆成 preValidation → schema 校验 → preHandler → handler 的多级回调，且每级回调开头都检查 reply.sent。为什么不写成一个同步函数顺序执行？「拆回调」和「检查 reply.sent」各解决什么问题？',
        difficulty: 3,
        evidence: [
          {
            path: 'lib/handle-request.js',
            startLine: 1,
            endLine: 217,
            anchor: 'reply.status(400).send(new FST_ERR_ROUTE_MISSING_CONTENT_TYPE(method))',
            repoVersion: FASTIFY_VERSION,
          },
        ],
        fixture: true,
      },
      {
        id: 'of02',
        moduleId: 'error-handling',
        type: 'open',
        prompt:
          'handleError 在调用用户的 errorHandler 之前，先把 kReplyNextErrorHandler 设为 Object.getPrototypeOf(errorHandler)，并删除响应头里的 content-type / content-length。这两步各防住了什么失败场景？',
        difficulty: 3,
        evidence: [
          {
            path: 'lib/error-handler.js',
            startLine: 1,
            endLine: 172,
            anchor: 'reply[kReplyNextErrorHandler] = Object.getPrototypeOf(errorHandler)',
            repoVersion: FASTIFY_VERSION,
          },
        ],
        fixture: true,
      },
    ],
    answerKey: {
      of01: {
        referenceAnswer:
          'handle-request.js:106-150 显示：钩子与 schema 校验可能是异步的（validationErr 可能是 thenable，见 115-123 行），流程必须拆成回调才能在异步完成后继续；每级回调开头检查 reply.sent（107、150 行）是为了支持「提前响应」——某个钩子已经 reply.send（如鉴权失败直接返回 401）时，后续校验与 handler 应立即终止。写成单个同步函数既无法等待异步钩子，也无法在响应已发出后安全短路。',
        selfCheckPoints: [
          '能指出异步钩子 / 异步校验要求把流程拆成回调',
          '能解释 reply.sent 检查实现「提前响应即短路」',
          '能举一个提前响应的场景（如鉴权钩子直接 401）',
        ],
        fixture: true,
      },
      of02: {
        referenceAnswer:
          'error-handler.js:63-70：errorHandler 沿插件封装链以原型链组织，把 next 设为其原型意味着「当前 handler 再抛错时回退到外层 handler」，避免错误无人接管或无限递归（90-92 行 catch 后 reply.send(err) 会再次进入错误流程）；删除 content-type / content-length 是因为错误响应体要重新序列化（68 行注释：allow content-type guessing），旧头对应的是正常响应，保留会导致类型不符或长度截断。',
        selfCheckPoints: [
          '能解释原型链用于出错时回退到外层 errorHandler',
          '能解释删除两个响应头是为了错误响应重新序列化',
          '能指出 catch 后 reply.send(err) 会再走错误流程而不是崩溃',
        ],
        fixture: true,
      },
    },
  },
}