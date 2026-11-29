import type { Citation } from '@schema'

// 无 Key 示例问答库（V0.3A B4）。标注 curated-example：内容来自真实工件与源码，不冒充 QCA 或实时 Agent。
// 每条引用带 path/startLine/endLine/anchor/repoVersion，展示前用当前 pack 逐条 checkCitation。
// 引用由真实 pack 的模块入口与关键符号派生，repoVersion 对应各仓库 repo.commit；不出现虚构统计/运行时量。

export interface ExampleTurn {
  question: string
  answer: string
  citations: Citation[]
}

export interface ExampleConversation {
  id: string
  repoId: string
  title: string
  turns: ExampleTurn[]
}

export const EXAMPLE_CONVERSATIONS: ExampleConversation[] = [
  {
    "id": "ex-zustand-vanilla",
    "repoId": "zustand",
    "title": "核心 store 如何保存与广播状态",
    "turns": [
      {
        "question": "zustand 的核心 store 是怎么保存状态和通知订阅者的？",
        "answer": "核心在 src/vanilla.ts 的 createStore：它用一个变量保存 state、一个 Set 保存监听者。setState 先用 Object.is 比较新旧状态，未变化就直接返回、不触发监听；变化时按 replace 语义合并或替换，再依次通知监听者。subscribe 返回一个闭包用于退订。StateCreator 规定 (set, get, api) 签名，整个核心不含任何框架代码，因此 React、Vue 或纯 JS 都能复用。",
        "citations": [
          {
            "path": "src/vanilla.ts",
            "startLine": 99,
            "endLine": 100,
            "anchor": "export const createStore = ((createState) =>",
            "repoVersion": "9fed2eb2f3af672da9f7bf694b996df3831fc207"
          },
          {
            "path": "src/vanilla.ts",
            "startLine": 28,
            "endLine": 37,
            "repoVersion": "9fed2eb2f3af672da9f7bf694b996df3831fc207",
            "anchor": "export type StateCreator<"
          }
        ]
      }
    ]
  },
  {
    "id": "ex-zustand-react",
    "repoId": "zustand",
    "title": "useStore 如何避免并发撕裂",
    "turns": [
      {
        "question": "useStore 如何避免 React 并发渲染下的状态撕裂？",
        "answer": "src/react.ts 的 useStore 调用 React.useSyncExternalStore，把 api.subscribe 作为订阅源、selector(api.getState()) 作为快照，并以 getInitialState 作为服务端快照，从而保证订阅与渲染快照一致、规避撕裂。selector 默认 identity，无选择器时订阅整份状态。create 先 createStore 得到 api，再用 Object.assign 把 getState/subscribe 挂到 hook 上，所以返回值既能当 hook 又能读状态。",
        "citations": [
          {
            "path": "src/react.ts",
            "startLine": 26,
            "endLine": 37,
            "anchor": "  const slice = React.useSyncExternalStore(",
            "repoVersion": "9fed2eb2f3af672da9f7bf694b996df3831fc207"
          },
          {
            "path": "src/react.ts",
            "startLine": 63,
            "endLine": 64,
            "repoVersion": "9fed2eb2f3af672da9f7bf694b996df3831fc207",
            "anchor": "export const create = (<T>(createState: StateCreator<T, [], []> | undefined) =>"
          }
        ]
      }
    ]
  },
  {
    "id": "ex-httpie-items",
    "repoId": "httpie",
    "title": "请求项语法的解析分流",
    "turns": [
      {
        "question": "HTTPie 的命令行请求项（如 Name:Value、k=v、@file）是怎么被解析分流的？",
        "answer": "httpie/cli/requestitems.py 的 RequestItems 是请求项语法的解析核心。from_args 按每一项的分隔符（: 头部、== 查询参数、= 数据、@ 文件等）查 rules 表，匹配处理函数与目标字典，把原始字符串分流进 headers、params、data、files 等容器。构造函数初始化这些容器，并在 JSON 模式下选用 RequestJSONDataDict。这样富语法被拆解为构造 HTTP 请求所需的结构化数据。",
        "citations": [
          {
            "path": "httpie/cli/requestitems.py",
            "startLine": 24,
            "endLine": 34,
            "anchor": "class RequestItems:",
            "repoVersion": "2105caa49bae87c5809c274e407619a0de2639d1"
          },
          {
            "path": "httpie/cli/requestitems.py",
            "startLine": 126,
            "endLine": 127,
            "repoVersion": "2105caa49bae87c5809c274e407619a0de2639d1",
            "anchor": "def process_header_arg(arg: KeyValueArg) -> Optional[str]:"
          }
        ]
      }
    ]
  },
  {
    "id": "ex-httpie-client",
    "repoId": "httpie",
    "title": "请求构造与先打印后发送",
    "turns": [
      {
        "question": "HTTPie 是怎么构造并发送请求、又能先打印请求再发送的？",
        "answer": "httpie/client.py 的 collect_messages 是请求侧中枢生成器：先按需载入 session（合并 header/cookie/auth），再用 make_request_kwargs 把 header、body、params 组装成 requests.Request，准备好后逐个 yield 请求；若非 --offline 才真正发送，处理重定向、压缩与过期 cookie，最后 yield 响应并保存 session。正因为先 yield 请求，上层 core.program 能在发送前就打印出请求。",
        "citations": [
          {
            "path": "httpie/client.py",
            "startLine": 43,
            "endLine": 48,
            "anchor": "def collect_messages(",
            "repoVersion": "2105caa49bae87c5809c274e407619a0de2639d1"
          },
          {
            "path": "httpie/client.py",
            "startLine": 325,
            "endLine": 374,
            "repoVersion": "2105caa49bae87c5809c274e407619a0de2639d1",
            "anchor": "def make_request_kwargs("
          }
        ]
      }
    ]
  },
  {
    "id": "ex-fastify-routing",
    "repoId": "fastify",
    "title": "路由注册匹配与性能来源",
    "turns": [
      {
        "question": "Fastify 的路由是怎么注册和匹配的？性能来源是什么？",
        "answer": "lib/route.js 的 buildRouting 用 find-my-way 构建前缀树路由器。route() 校验并规范化方法、URL 与配置后，为每条路由创建独占的 Context（承载 hooks、schema 与 parser），再注册进路由器；它还为 GET 自动生成 HEAD 路由、拼接插件前缀，并在 preReady 阶段绑定生命周期钩子、编译 schema。请求命中后构造 Request/Reply 进入生命周期。前缀树匹配与每路由 Context 是其性能与封装的基础。",
        "citations": [
          {
            "path": "lib/route.js",
            "startLine": 78,
            "endLine": 115,
            "anchor": "function buildRouting (options) {",
            "repoVersion": "0c7413a8332a7892e12dcc351c27a190fefc0053"
          },
          {
            "path": "lib/head-route.js",
            "startLine": 36,
            "endLine": 41,
            "repoVersion": "0c7413a8332a7892e12dcc351c27a190fefc0053",
            "anchor": "function parseHeadOnSendHandlers (onSendHandlers) {"
          }
        ]
      }
    ]
  },
  {
    "id": "ex-fastify-hooks",
    "repoId": "fastify",
    "title": "钩子存储执行与作用域隔离",
    "turns": [
      {
        "question": "Fastify 的钩子是怎么存储和执行的？插件作用域如何隔离？",
        "answer": "lib/hooks.js 的 Hooks 容器为每个生命周期钩子（onRequest、preHandler、onSend、onError 等）各维护一个数组。add 先 validate 钩子名与处理函数再 push。buildHooks 用 slice 复制父级钩子，从而在插件派生作用域时维持封装隔离。runner 逐个调用钩子，兼容 done 回调、async/Promise 与 reply.sent 提前结束；onSend/preSerialization 还传递可替换载荷。插件与中间件生态几乎都建立在这套机制上。",
        "citations": [
          {
            "path": "lib/hooks.js",
            "startLine": 40,
            "endLine": 75,
            "anchor": "function Hooks () {",
            "repoVersion": "0c7413a8332a7892e12dcc351c27a190fefc0053"
          },
          {
            "path": "lib/hooks.js",
            "startLine": 73,
            "endLine": 91,
            "repoVersion": "0c7413a8332a7892e12dcc351c27a190fefc0053",
            "anchor": "function buildHooks (h) {"
          },
          {
            "path": "lib/hooks.js",
            "startLine": 230,
            "endLine": 266,
            "repoVersion": "0c7413a8332a7892e12dcc351c27a190fefc0053",
            "anchor": "function hookRunnerGenerator (iterator) {"
          }
        ]
      }
    ]
  },
  {
    "id": "ex-preact-vdom",
    "repoId": "preact",
    "title": "createElement 如何生成 VNode",
    "turns": [
      {
        "question": "Preact 的 createElement 是怎么把 JSX 变成虚拟节点的？",
        "answer": "src/create-element.js 的 createElement 先从 props 中剥离 key 与 ref（ref 仅对非函数组件保留），再把多余参数归一成 children（多于 3 个参数时用 slice 收集），最后交给 createVNode 以固定字段顺序分配对象。固定形状让 V8 对象类型一致、后续 diff 能快速比对。Fragment 直接返回 children，createPortal 用 _parentDom 记住目标容器。",
        "citations": [
          {
            "path": "src/create-element.js",
            "startLine": 16,
            "endLine": 31,
            "anchor": "export function createElement(type, props, children) {",
            "repoVersion": "c95929dd5bac761906626d27b484d9e82e2ba273"
          },
          {
            "path": "src/create-element.js",
            "startLine": 82,
            "endLine": 106,
            "repoVersion": "c95929dd5bac761906626d27b484d9e82e2ba273",
            "anchor": "export function createVNode(type, props, key, ref, original) {"
          }
        ]
      }
    ]
  },
  {
    "id": "ex-preact-schedule",
    "repoId": "preact",
    "title": "setState 为何异步批量渲染",
    "turns": [
      {
        "question": "Preact 的 setState 为什么是异步批量渲染的？",
        "answer": "src/component.js 的 BaseComponent 提供 setState 与 forceUpdate：它们只把状态合并进 _nextState、置 COMPONENT_DIRTY 并把组件压入 rerenderQueue，由 enqueueRender 通过可覆写的 debounceRendering（默认 queueMicrotask）在微任务里异步批量消费。队列按 vnode._depth 排序，保证父组件先于子组件渲染以合并更新。因此 setState 不会立即重渲染，真正渲染发生在微任务中。",
        "citations": [
          {
            "path": "src/component.js",
            "startLine": 20,
            "endLine": 24,
            "anchor": "export function BaseComponent(props, context) {",
            "repoVersion": "c95929dd5bac761906626d27b484d9e82e2ba273"
          },
          {
            "path": "src/component.js",
            "startLine": 204,
            "endLine": 215,
            "repoVersion": "c95929dd5bac761906626d27b484d9e82e2ba273",
            "anchor": "export function enqueueRender(c) {"
          }
        ]
      }
    ]
  },
  {
    "id": "ex-zustand-persist",
    "repoId": "zustand",
    "title": "persist 中间件如何写回与恢复状态",
    "turns": [
      {
        "question": "persist 中间件是怎么把状态写进 storage，又是怎么在启动时恢复的？",
        "answer": "入口是 src/middleware/persist.ts 的 persistImpl：形状是 (config, baseOptions) => (set, get, api) => …，也就是包在用户 creator 外面的工厂，本身不自己建 store。它先定义 setItem —— 用 options.partialize 挑出要持久化的字段，再调用 storage.setItem(options.name, { state, version })；紧接着接管 api.setState 并包装传给 config 的 set，所以每次状态更新都会顺带写回。恢复走 hydrate()：以 storage.getItem(options.name) 拿到已存快照，若版本号与 options.version 不同且有 options.migrate 就迁移（没有 migrate 会 console.error 并放弃），否则直接用存下来的 state；随后 options.merge(存储状态, 当前状态) 决定合并策略再 set。想核对具体分支，点击引用即可跳到源码行。",
        "citations": [
          {
            "path": "src/middleware/persist.ts",
            "startLine": 176,
            "endLine": 177,
            "anchor": "const persistImpl: PersistImpl = (config, baseOptions) => (set, get, api) => {",
            "repoVersion": "9fed2eb2f3af672da9f7bf694b996df3831fc207"
          },
          {
            "path": "src/middleware/persist.ts",
            "startLine": 210,
            "endLine": 223,
            "anchor": "const setItem = () => {",
            "repoVersion": "9fed2eb2f3af672da9f7bf694b996df3831fc207"
          },
          {
            "path": "src/middleware/persist.ts",
            "startLine": 259,
            "endLine": 266,
            "anchor": "return toThenable(storage.getItem.bind(storage))(options.name)",
            "repoVersion": "9fed2eb2f3af672da9f7bf694b996df3831fc207"
          }
        ]
      }
    ]
  },
  {
    "id": "ex-httpie-output",
    "repoId": "httpie",
    "title": "响应输出如何按插件流水线格式化",
    "turns": [
      {
        "question": "httpie 打印响应时，格式化与上色是在哪里串起来的？",
        "answer": "分两层。httpie/output/processing.py 的 Formatting 是委托者：__init__ 接收 groups（要启用哪几组处理器），从 plugin_manager.get_formatters_grouped() 取出该组的插件类，实例化后只保留 p.enabled 的插件放进 enabled_plugins；format_headers / format_body / format_metadata 都是同一个套路——把文本依次交给每个插件，后一个吃前一个的输出，format_body 还额外要求 is_valid_mime(mime) 才走插件。httpie/output/writer.py 的 build_output_stream_for_message 负责输出侧：按 output_options.kind 选 HTTPRequest 还是 HTTPResponse，再让 get_stream_type_and_kwargs 决定用哪个 stream 类与参数，最后 yield from 逐块产出字节。所以要改「显示成什么样」，先看这两处而不是 client.py。",
        "citations": [
          {
            "path": "httpie/output/processing.py",
            "startLine": 29,
            "endLine": 42,
            "anchor": "def __init__(self, groups: List[str], env=Environment(), **kwargs):",
            "repoVersion": "2105caa49bae87c5809c274e407619a0de2639d1"
          },
          {
            "path": "httpie/output/processing.py",
            "startLine": 49,
            "endLine": 53,
            "anchor": "def format_body(self, content: str, mime: str) -> str:",
            "repoVersion": "2105caa49bae87c5809c274e407619a0de2639d1"
          },
          {
            "path": "httpie/output/writer.py",
            "startLine": 122,
            "endLine": 145,
            "anchor": "def build_output_stream_for_message(",
            "repoVersion": "2105caa49bae87c5809c274e407619a0de2639d1"
          }
        ]
      }
    ]
  },
  {
    "id": "ex-fastify-lifecycle",
    "repoId": "fastify",
    "title": "请求从入口到用户 handler 的链路",
    "turns": [
      {
        "question": "一个请求进来后，fastify 是怎么一步步走到我写的 handler 的？",
        "answer": "看 lib/handle-request.js 就够串起来。handleRequest(err, request, reply) 是这一段的入口：reply.sent 已为 true 直接返回；err 非空则置 reply[kReplyIsError] 并 reply.send(err) 走错误分支；随后按 request.method 落在 bodyless 还是 bodywith 集合决定后续处理，再进入 handler。往下是钩子顺序：preValidation → 校验 → preHandler，代码里显式判断 request[kRouteContext].preHandler !== null，有才用 preHandlerHookRunner 跑，没有就直接 preHandlerCallback，所以未注册 preHandler 的路由不会进入钩子运行器，直接进下一步。最后一棒是 preHandlerCallbackInner：context = request[kRouteContext]，try 里 result = context.handler(request, reply) 才是你注册路由时传的那个 handler；同步抛错会设 store.error、发错误事件再 reply.send(err) 转成错误响应。",
        "citations": [
          {
            "path": "lib/handle-request.js",
            "startLine": 24,
            "endLine": 30,
            "anchor": "function handleRequest (err, request, reply) {",
            "repoVersion": "0c7413a8332a7892e12dcc351c27a190fefc0053"
          },
          {
            "path": "lib/handle-request.js",
            "startLine": 136,
            "endLine": 145,
            "anchor": "if (request[kRouteContext].preHandler !== null) {",
            "repoVersion": "0c7413a8332a7892e12dcc351c27a190fefc0053"
          },
          {
            "path": "lib/handle-request.js",
            "startLine": 171,
            "endLine": 190,
            "anchor": "function preHandlerCallbackInner (err, request, reply, store) {",
            "repoVersion": "0c7413a8332a7892e12dcc351c27a190fefc0053"
          }
        ]
      }
    ]
  },
  {
    "id": "ex-preact-diff",
    "repoId": "preact",
    "title": "子节点 diff 何时复用、何时销毁",
    "turns": [
      {
        "question": "diff 一列子节点时，preact 凭什么决定复用旧节点还是把它销毁？",
        "answer": "匹配发生在 src/diff/children.js。constructNewChildrenArray 阶段已经把每个新 vnode 匹配到的旧下标写进 childVNode._index（没匹配到就是 -1），所以 diffChildren 里用 (~childVNode._index && oldChildren[childVNode._index]) || EMPTY_OBJ 取旧节点——取不到就拿 EMPTY_OBJ，等于按「全新挂载」处理。匹配上的旧 vnode 会被打上 MATCHED 标记；收尾时如果还有剩余旧节点，就遍历 oldChildren，把没有 MATCHED 的调 unmount 销毁 DOM（顺便把 oldDom 指针挪到下一个兄弟，避免插入位置错乱）。真正复用 DOM 的地方在 src/diff/index.js：newType 不是函数（即普通元素）时，直接把 oldVNode._dom 作为第一个参数传给 diffElementNodes，让它在同一个 DOM 节点上改属性，而不是删了重建。这就是为什么列表项的 key 决定命运：匹配上旧节点的走复用，没匹配上的进上面那个 unmount 分支被销毁。",
        "citations": [
          {
            "path": "src/diff/children.js",
            "startLine": 90,
            "endLine": 95,
            "anchor": "(~childVNode._index && oldChildren[childVNode._index]) || EMPTY_OBJ;",
            "repoVersion": "c95929dd5bac761906626d27b484d9e82e2ba273"
          },
          {
            "path": "src/diff/children.js",
            "startLine": 359,
            "endLine": 368,
            "anchor": "if (oldVNode && !(oldVNode._flags & MATCHED)) {",
            "repoVersion": "c95929dd5bac761906626d27b484d9e82e2ba273"
          },
          {
            "path": "src/diff/index.js",
            "startLine": 426,
            "endLine": 429,
            "anchor": "oldDom = newVNode._dom = diffElementNodes(",
            "repoVersion": "c95929dd5bac761906626d27b484d9e82e2ba273"
          }
        ]
      }
    ]
  }
]

export function getExamples(repoId: string): ExampleConversation[] {
  return EXAMPLE_CONVERSATIONS.filter((conversation) => conversation.repoId === repoId)
}
