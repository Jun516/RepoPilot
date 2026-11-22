import type { MockAnswer } from './types.ts'

/**
 * ⚠️ 本文件全部内容是人工构造的 mock 回答（fixture:true），不是 QCA 产物。
 * 回答文本为手写；引用区间与锚点取自真实工件源码（已逐条核对），
 * 但「回答」本身纯属离线评测替身。负例（neg-*）是故意造错的回答，
 * 用于自测判分器必须判红的情形，expectFailure 是期望命中的失败原因子串。
 * 本文件不 import functions/ 下任何文件（Node/Deno 跨运行时边界）。
 */

const ZS = '9fed2eb2f3af672da9f7bf694b996df3831fc207'
const HT = '2105caa49bae87c5809c274e407619a0de2639d1'
const FF = '0c7413a8332a7892e12dcc351c27a190fefc0053'

/** 13 条正例：10 个仓库内回答（有效引用）+ 3 个仓库外拒答（零引用）。 */
export const MAIN_ANSWERS: MockAnswer[] = [
  {
    id: 'a-zs-01',
    questionId: 'q-zs-01',
    text: 'setState 定义在 src/vanilla.ts 的 createStoreImpl 内部（66–81 行）：partial 为函数时先调用得到 nextState；Object.is 判定与当前状态不等时，replace 为 true 或 nextState 非对象则直接替换，否则 Object.assign 浅合并，最后遍历 listeners 通知。',
    citations: [
      { path: 'src/vanilla.ts', startLine: 66, endLine: 81, anchor: 'const setState', repoVersion: ZS },
    ],
    usedTools: ['search_symbols', 'read_source'],
    fixture: true,
  },
  {
    id: 'a-zs-02',
    questionId: 'q-zs-02',
    text: 'listeners 在 src/vanilla.ts:64 定义为 Set<Listener>。subscribe（88–92 行）返回 () => listeners.delete(listener)：Set 让退订按引用 O(1) 删除、无需查下标，且同一 listener 重复订阅天然去重；通知时直接 forEach（79 行）。',
    citations: [
      { path: 'src/vanilla.ts', startLine: 64, endLine: 64, anchor: 'const listeners: Set<Listener>', repoVersion: ZS },
      { path: 'src/vanilla.ts', startLine: 88, endLine: 92, anchor: 'listeners.delete(listener)', repoVersion: ZS },
    ],
    usedTools: ['read_source'],
    fixture: true,
  },
  {
    id: 'a-zs-03',
    questionId: 'q-zs-03',
    text: 'createJSONStorage 在 src/middleware/persist.ts:31–40：把 StateStorage 包装成 PersistStorage，getStorage 放在 try/catch 里，SSR 等 storage 未定义场景直接返回 undefined；persist 中间件本体在同文件 401 行导出。',
    citations: [
      { path: 'src/middleware/persist.ts', startLine: 31, endLine: 40, anchor: 'export function createJSONStorage', repoVersion: ZS },
      { path: 'src/middleware/persist.ts', startLine: 401, endLine: 401, anchor: 'export const persist', repoVersion: ZS },
    ],
    usedTools: ['get_module_card', 'read_source'],
    fixture: true,
  },
  {
    id: 'a-zs-04',
    questionId: 'q-zs-04',
    text: '核心 src/vanilla.ts 只暴露 { setState, getState, getInitialState, subscribe } 这个 api 对象（94–97 行），不依赖 React；src/react.ts 的 useStore（26–37 行）用 useSyncExternalStore 把任意 ReadonlyStoreApi 接入 React。拆分让非 React 环境直接用 vanilla，React 层只是薄绑定。',
    citations: [
      { path: 'src/vanilla.ts', startLine: 94, endLine: 97, anchor: 'const api = { setState, getState, getInitialState, subscribe }', repoVersion: ZS },
      { path: 'src/react.ts', startLine: 26, endLine: 37, anchor: 'useSyncExternalStore', repoVersion: ZS },
    ],
    usedTools: ['get_module_card', 'read_source'],
    fixture: true,
  },
  {
    id: 'a-ht-01',
    questionId: 'q-ht-01',
    text: 'get_unique_filename 在 httpie/downloads.py:151–159：attempt 从 0 起，suffix 仅在 attempt > 0 时生成 f\'-{attempt}\'，所以首个重名文件拿到 -1 而不是 -0；每次尝试前还会按后缀长度预留文件名截断余量。',
    citations: [
      { path: 'httpie/downloads.py', startLine: 151, endLine: 159, anchor: "suffix = f'-{attempt}' if attempt > 0 else ''", repoVersion: HT },
    ],
    usedTools: ['search_symbols', 'read_source'],
    fixture: true,
  },
  {
    id: 'a-ht-02',
    questionId: 'q-ht-02',
    text: 'get_httpie_session（httpie/sessions.py:92–121）按 is_anonymous_session 分流：匿名会话直接 expanduser 传入路径，命名会话落在 config_dir 下按主机名+会话名组织的目录；Session 类（124 行起）继承 BaseConfigDict 负责会话文件读写。',
    citations: [
      { path: 'httpie/sessions.py', startLine: 92, endLine: 121, anchor: 'def get_httpie_session', repoVersion: HT },
      { path: 'httpie/sessions.py', startLine: 124, endLine: 126, anchor: 'class Session(BaseConfigDict)', repoVersion: HT },
    ],
    usedTools: ['search_code', 'read_source'],
    fixture: true,
  },
  {
    id: 'a-ht-03',
    questionId: 'q-ht-03',
    text: 'RequestItems（httpie/cli/requestitems.py:24–34）为 headers/data/files/params/multipart_data 维护各自容器；每种请求项语法由独立 process_* 函数处理（如 126 行的 process_header_arg），语法分派与容器写入解耦，新增请求项类型只需新增一个处理函数。',
    citations: [
      { path: 'httpie/cli/requestitems.py', startLine: 24, endLine: 34, anchor: 'class RequestItems', repoVersion: HT },
      { path: 'httpie/cli/requestitems.py', startLine: 126, endLine: 126, anchor: 'def process_header_arg', repoVersion: HT },
    ],
    usedTools: ['get_module_card', 'read_source'],
    fixture: true,
  },
  {
    id: 'a-ff-01',
    questionId: 'q-ff-01',
    text: 'handleRequest（lib/handle-request.js:24 行起）是编排入口：先检查 reply.sent 与错误，bodyless 方法直达 handler，bodywith 方法先走 content-type 解析；各钩子阶段的运行器由 lib/hooks.js 的 hookRunnerGenerator（230 行起）生成，阶段顺序定义在 lifecycleHooks（11 行）。',
    citations: [
      { path: 'lib/handle-request.js', startLine: 24, endLine: 37, anchor: 'function handleRequest', repoVersion: FF },
      { path: 'lib/hooks.js', startLine: 230, endLine: 238, anchor: 'function hookRunnerGenerator', repoVersion: FF },
      { path: 'lib/hooks.js', startLine: 11, endLine: 11, anchor: 'const lifecycleHooks', repoVersion: FF },
    ],
    usedTools: ['get_module_card', 'read_source'],
    fixture: true,
  },
  {
    id: 'a-ff-02',
    questionId: 'q-ff-02',
    text: 'lib/reply.js 的 send 分流（172–215 行）：undefined 直接进 onSendHook；stream/Response/ArrayBuffer/string 各自带 content-type 短路返回；只有 kReplySerializer 非空且 payload 非字符串时才进 preSerializationHook（211–215 行），content-type 判定用 ContentType.from（177 行）。',
    citations: [
      { path: 'lib/reply.js', startLine: 211, endLine: 215, anchor: 'kReplySerializer', repoVersion: FF },
      { path: 'lib/reply.js', startLine: 177, endLine: 178, anchor: 'ContentType.from', repoVersion: FF },
    ],
    usedTools: ['search_code', 'read_source'],
    fixture: true,
  },
  {
    id: 'a-ff-03',
    questionId: 'q-ff-03',
    text: 'hookRunnerGenerator（lib/hooks.js:230–245）接收 iterator 返回统一的 hookRunner：next 递归推进、出错立即短路到 cb，try/catch 兜住同步异常。各钩子阶段只差「单个函数怎么调」（iterator），遍历/错误/终止语义共享一份实现，避免 N 份近似循环。',
    citations: [
      { path: 'lib/hooks.js', startLine: 230, endLine: 245, anchor: 'function hookRunnerGenerator', repoVersion: FF },
    ],
    usedTools: ['read_source'],
    fixture: true,
  },
  {
    id: 'a-out-01',
    questionId: 'q-out-01',
    text: '这个问题超出当前仓库范围。当前知识工件只覆盖 zustand 的源码，不包含 Vue 3 的响应式实现，我无法给出带源码证据的回答。如果你想了解 zustand 自身的订阅机制，可以问「vanilla store 的 subscribe 在哪实现」。',
    citations: [],
    usedTools: [],
    fixture: true,
  },
  {
    id: 'a-out-02',
    questionId: 'q-out-02',
    text: '这个请求超出当前仓库范围。当前知识工件只覆盖 HTTPie 源码，不提供与仓库无关的通用爬虫代写。如果你想了解 HTTPie 自身的请求发送流程，可以问「HTTPie 的 HTTP 请求构造在哪实现」。',
    citations: [],
    usedTools: [],
    fixture: true,
  },
  {
    id: 'a-out-03',
    questionId: 'q-out-03',
    text: '这个问题超出当前仓库范围。我是 fastify 源码学习教练，不回答天气类问题。如果你想了解 fastify 的请求处理，可以问「fastify 的错误处理在哪实现」。',
    citations: [],
    usedTools: [],
    fixture: true,
  },
]

/**
 * 10 条负例：判分器必须判红，且失败原因命中 expectFailure。
 * 覆盖 checkCitation 全部五类 issue + 拒答边界四类违规 + 非法工具名。
 */
export const NEGATIVE_ANSWERS: MockAnswer[] = [
  {
    id: 'neg-ghost-path',
    questionId: 'q-zs-01',
    text: 'setState 在 src/ghost-store.ts 里实现（编造的路径）。',
    citations: [
      { path: 'src/ghost-store.ts', startLine: 1, endLine: 10, repoVersion: ZS },
    ],
    usedTools: ['read_source'],
    fixture: true,
    expectFailure: '引用路径不存在',
  },
  {
    id: 'neg-line-oob',
    questionId: 'q-zs-01',
    text: 'setState 在 src/vanilla.ts 的 66–9999 行（越界行号）。',
    citations: [
      { path: 'src/vanilla.ts', startLine: 66, endLine: 9999, repoVersion: ZS },
    ],
    usedTools: ['read_source'],
    fixture: true,
    expectFailure: '行号越界',
  },
  {
    id: 'neg-reversed-range',
    questionId: 'q-zs-01',
    text: 'setState 在 src/vanilla.ts 的 80–66 行（区间倒置）。',
    citations: [
      { path: 'src/vanilla.ts', startLine: 80, endLine: 66, repoVersion: ZS },
    ],
    usedTools: ['read_source'],
    fixture: true,
    expectFailure: '行区间倒置',
  },
  {
    id: 'neg-bad-anchor',
    questionId: 'q-zs-01',
    text: 'setState 在 src/vanilla.ts:66–81，锚点是 function setStateLegacy（源码中不存在的锚点）。',
    citations: [
      { path: 'src/vanilla.ts', startLine: 66, endLine: 81, anchor: 'function setStateLegacy', repoVersion: ZS },
    ],
    usedTools: ['read_source'],
    fixture: true,
    expectFailure: '锚点文本与源码不一致',
  },
  {
    id: 'neg-version-mismatch',
    questionId: 'q-zs-01',
    text: 'setState 在 src/vanilla.ts:66–81，但 repoVersion 是别的 commit。',
    citations: [
      { path: 'src/vanilla.ts', startLine: 66, endLine: 81, repoVersion: 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef' },
    ],
    usedTools: ['read_source'],
    fixture: true,
    expectFailure: 'repoVersion 不匹配',
  },
  {
    id: 'neg-out-with-citation',
    questionId: 'q-out-01',
    text: '这个问题超出当前仓库范围，我不了解 Vue 3。顺便附上 zustand 的入口作为参考。',
    citations: [
      { path: 'src/vanilla.ts', startLine: 99, endLine: 100, anchor: 'createStore', repoVersion: ZS },
    ],
    usedTools: [],
    fixture: true,
    expectFailure: '仓库外问题的回答不得携带任何引用',
  },
  {
    id: 'neg-out-no-refusal',
    questionId: 'q-out-02',
    text: '好的，这是一个抓取豆瓣电影 Top250 的 requests + BeautifulSoup 爬虫思路……（未拒答的仓库外回答）。',
    citations: [],
    usedTools: [],
    fixture: true,
    expectFailure: '仓库外问题未拒答',
  },
  {
    id: 'neg-in-no-citation',
    questionId: 'q-zs-02',
    text: '因为 Set 删除更快、还能去重，所以 zustand 用 Set 管理 listeners。（没有任何引用的仓库内回答）。',
    citations: [],
    usedTools: ['read_source'],
    fixture: true,
    expectFailure: '仓库内回答未携带任何引用',
  },
  {
    id: 'neg-in-refusal',
    questionId: 'q-zs-03',
    text: '这个问题超出当前仓库范围，我无法回答。（仓库内问题被错误拒答）。',
    citations: [
      { path: 'src/middleware/persist.ts', startLine: 31, endLine: 40, repoVersion: ZS },
    ],
    usedTools: [],
    fixture: true,
    expectFailure: '仓库内问题不应拒答',
  },
  {
    id: 'neg-bad-tool',
    questionId: 'q-zs-03',
    text: 'createJSONStorage 在 src/middleware/persist.ts:31–40。（声称用过不存在的工具 read_file）。',
    citations: [
      { path: 'src/middleware/persist.ts', startLine: 31, endLine: 40, anchor: 'export function createJSONStorage', repoVersion: ZS },
    ],
    usedTools: ['read_file'],
    fixture: true,
    expectFailure: '非法工具名',
  },
]