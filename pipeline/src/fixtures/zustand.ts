import type { Challenge, GraphEdge, GraphNode, ModuleCard } from '@repopilot/schema'

// 语义层 fixture：V0.1 手工编写并逐条对照真实源码，V0.2 由 QCA 管线生成替换。
// 所有引用行号以 pmndrs/zustand v5.1.0（commit 9fed2eb）为准，校验器硬门禁保证一致。

export function zustandModules(repoVersion: string): ModuleCard[] {
  const c = (path: string, startLine: number, endLine: number, anchor?: string) => ({
    path,
    startLine,
    endLine,
    anchor,
    repoVersion,
  })
  return [
    {
      id: 'vanilla-core',
      name: 'Vanilla 核心',
      tagline: '与框架无关的状态容器：闭包 + 监听器集合',
      layer: 'core',
      summary:
        'zustand 的心脏。createStoreImpl 用一个闭包变量保存 state，用 Set 保存监听器，暴露 setState / getState / getInitialState / subscribe 四个 API。没有依赖、没有类、没有 this——整个核心不到 100 行。',
      details: [
        'setState 先用 Object.is 比较新旧状态，引用相同则直接跳过，不通知任何监听器。',
        '默认合并策略是 Object.assign 浅合并；传 replace:true 或新状态不是对象时整体替换。',
        'subscribe 返回一个取消函数，调用即从 Set 中删除监听器。',
        '初始化时立即执行 createState(setState, getState, api)，返回值成为 initialState。',
      ],
      entry: c('src/vanilla.ts', 60, 97, 'const createStoreImpl'),
      keySymbols: [
        { name: 'StoreApi', path: 'src/vanilla.ts', line: 9 },
        { name: 'createStoreImpl', path: 'src/vanilla.ts', line: 60 },
        { name: 'setState', path: 'src/vanilla.ts', line: 66 },
        { name: 'subscribe', path: 'src/vanilla.ts', line: 88 },
        { name: 'createStore', path: 'src/vanilla.ts', line: 99 },
      ],
      fixture: true,
    },
    {
      id: 'react-binding',
      name: 'React 绑定',
      tagline: 'useSyncExternalStore 把 store 接进 React',
      layer: 'binding',
      summary:
        'create() = createStore + useStore 的组合。useStore 通过 React 18 的 useSyncExternalStore 订阅 store，selector 决定组件消费哪一片状态；createImpl 再把 store API 直接挂到 hook 函数上，所以 useBearStore.getState() 也能用。',
      details: [
        'useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot) 保证并发渲染下的一致性。',
        '不传 selector 时使用 identity，返回整个 state 对象。',
        'Object.assign(useBoundStore, api) 让 hook 同时是 store API。',
        'src/index.ts 只有两行：re-export vanilla 与 react。',
      ],
      entry: c('src/react.ts', 26, 37, 'export function useStore<TState'),
      keySymbols: [
        { name: 'identity', path: 'src/react.ts', line: 16 },
        { name: 'useStore', path: 'src/react.ts', line: 26 },
        { name: 'createImpl', path: 'src/react.ts', line: 53 },
        { name: 'create', path: 'src/react.ts', line: 63 },
      ],
      fixture: true,
    },
    {
      id: 'traditional-binding',
      name: '传统等值绑定',
      tagline: '用 use-sync-external-store shim 支持自定义 equalityFn',
      layer: 'binding',
      summary:
        'v5 主绑定改用 useSyncExternalStore 后不再接受 equalityFn 参数；traditional.ts 保留了 v4 风格：基于 use-sync-external-store/shim/with-selector，允许传自定义相等函数，适合 selector 返回新对象又需要精确去重的场景。',
      details: [
        '依赖外部 shim：use-sync-external-store/shim/with-selector。',
        'useStoreWithEqualityFn 把 equalityFn 透传给 useSyncExternalStoreWithSelector。',
        'createWithEqualityFn 可设置默认 equalityFn。',
      ],
      entry: c('src/traditional.ts', 31, 45, 'export function useStoreWithEqualityFn<TState'),
      keySymbols: [
        { name: 'useStoreWithEqualityFn', path: 'src/traditional.ts', line: 31 },
        { name: 'createWithEqualityFnImpl', path: 'src/traditional.ts', line: 66 },
        { name: 'createWithEqualityFn', path: 'src/traditional.ts', line: 82 },
      ],
      fixture: true,
    },
    {
      id: 'shallow-utils',
      name: '浅比较工具',
      tagline: 'shallow + useShallow：selector 返回新对象也不重渲染',
      layer: 'utility',
      summary:
        'vanilla/shallow.ts 实现结构浅比较：先 Object.is，再比原型，Map/可迭代对象走 entries 比较，普通对象逐键 Object.is。react/shallow.ts 的 useShallow 用 useRef 缓存上一次结果，浅相等就复用旧引用，从而避免 useSyncExternalStore 因新引用触发重渲染。',
      details: [
        'shallow 对两个不同但内容相同的普通对象返回 true。',
        '原型不同直接判不相等。',
        'useShallow 用 useRef 而非 useMemo 缓存上一次结果。',
      ],
      entry: c('src/vanilla/shallow.ts', 48, 74, 'export function shallow'),
      keySymbols: [
        { name: 'compareEntries', path: 'src/vanilla/shallow.ts', line: 12 },
        { name: 'shallow', path: 'src/vanilla/shallow.ts', line: 48 },
        { name: 'useShallow', path: 'src/react/shallow.ts', line: 4 },
      ],
      fixture: true,
    },
    {
      id: 'mw-persist',
      name: 'persist 持久化',
      tagline: '状态写进 storage，刷新后自动水合',
      layer: 'middleware',
      summary:
        '包装 setState：每次更新后把 partialize 后的状态连同 version 写入 storage；启动时 hydrate 读回、校验版本、必要时 migrate，再 merge 进当前状态。默认 localStorage + JSON 序列化，支持异步 storage，并用自增版本号防止并发水合竞态。',
      details: [
        '默认 storage 是 createJSONStorage(() => window.localStorage)。',
        '写入内容包含 state 与 version 两个字段。',
        'hydrate 用自增 hydrationVersion 使旧的水合请求失效。',
        '版本不匹配且无 migrate 时只 console.error，不抛异常。',
        '水合结果通过 set(state, true) 整体替换当前状态。',
      ],
      entry: c('src/middleware/persist.ts', 176, 176, 'const persistImpl'),
      keySymbols: [
        { name: 'createJSONStorage', path: 'src/middleware/persist.ts', line: 31 },
        { name: 'persistImpl', path: 'src/middleware/persist.ts', line: 176 },
        { name: 'setItem', path: 'src/middleware/persist.ts', line: 210 },
        { name: 'hydrate', path: 'src/middleware/persist.ts', line: 242 },
        { name: 'persist', path: 'src/middleware/persist.ts', line: 401 },
      ],
      fixture: true,
    },
    {
      id: 'mw-devtools',
      name: 'devtools 调试',
      tagline: '接入 Redux DevTools 扩展，动作可回放',
      layer: 'middleware',
      summary:
        '把每次 setState 包装成带名字的动作发送给 Redux DevTools 扩展，支持时间旅行（从扩展 dispatch 回 store）。检测不到扩展时原样返回、不报错；生产构建默认关闭。',
      details: [
        '通过 window.__REDUX_DEVTOOLS_EXTENSION__ 获取连接器。',
        '无连接器时直接 return fn(set, get, api)，静默降级。',
        '包装后的 set 是 NamedSet，第三个参数可传动作名。',
      ],
      entry: c('src/middleware/devtools.ts', 237, 237, 'const devtoolsImpl'),
      keySymbols: [
        { name: 'NamedSet', path: 'src/middleware/devtools.ts', line: 151 },
        { name: 'devtoolsImpl', path: 'src/middleware/devtools.ts', line: 237 },
      ],
      fixture: true,
    },
    {
      id: 'mw-immer',
      name: 'immer 不可变更新',
      tagline: '用「可变写法」写不可变更新',
      layer: 'middleware',
      summary:
        '重写 store.setState：函数形式的 updater 交给 immer 的 produce 包装，于是可以直接 draft.count++ 而仍得到不可变的新状态。非函数 updater 原样透传。',
      details: [
        'produce 来自 immer 包。',
        "只包装函数 updater：typeof updater === 'function' ? produce(updater) : updater。",
        '通过替换 store.setState 生效，再交给原始 initializer。',
      ],
      entry: c('src/middleware/immer.ts', 73, 85, 'const immerImpl'),
      keySymbols: [
        { name: 'immerImpl', path: 'src/middleware/immer.ts', line: 73 },
        { name: 'immer', path: 'src/middleware/immer.ts', line: 87 },
      ],
      fixture: true,
    },
    {
      id: 'mw-redux',
      name: 'redux 风格',
      tagline: 'reducer + dispatch 的写法迁移',
      layer: 'middleware',
      summary:
        '给 store 增加 dispatch(action)：内部用 reducer(state, action) 计算新状态再走 set，同时标记 dispatchFromDevtools 让 devtools 中间件识别。适合从 Redux 迁移或偏好 action 描述变更的团队。',
      details: [
        'dispatch = set(state => reducer(state, action), false, action)。',
        'api.dispatchFromDevtools = true 是与 devtools 的约定。',
        '初始状态与 dispatch 一起返回。',
      ],
      entry: c('src/middleware/redux.ts', 39, 49, 'const reduxImpl'),
      keySymbols: [
        { name: 'reduxImpl', path: 'src/middleware/redux.ts', line: 39 },
        { name: 'redux', path: 'src/middleware/redux.ts', line: 50 },
      ],
      fixture: true,
    },
    {
      id: 'mw-subscribe',
      name: 'subscribeWithSelector',
      tagline: '按 selector 订阅状态切片',
      layer: 'middleware',
      summary:
        '重写 api.subscribe，支持 subscribe(selector, listener, { equalityFn, fireImmediately })：只有选中切片变化（默认 Object.is 比较）才触发监听器，避免整棵状态树的无关更新打扰订阅者。',
      details: [
        '默认 equalityFn 是 Object.is。',
        'fireImmediately 会立即以当前切片回调一次。',
        '不传 selector 时退化为原始 subscribe。',
      ],
      entry: c('src/middleware/subscribeWithSelector.ts', 46, 71, 'const subscribeWithSelectorImpl'),
      keySymbols: [
        { name: 'subscribeWithSelectorImpl', path: 'src/middleware/subscribeWithSelector.ts', line: 46 },
        { name: 'subscribeWithSelector', path: 'src/middleware/subscribeWithSelector.ts', line: 72 },
      ],
      fixture: true,
    },
    {
      id: 'mw-combine',
      name: 'combine 类型推断',
      tagline: 'initialState 与 creator 合并，自动推断类型',
      layer: 'middleware',
      summary:
        '把 initialState 和 creator 返回值 Object.assign 合并，免去手写状态类型注解。它更像类型工具而非运行时功能——运行时只有一行合并。',
      details: [
        '运行时实现仅一行：Object.assign({}, initialState, create(...args))。',
        '类型层面用 Write<T, U> 合并两侧类型。',
      ],
      entry: c('src/middleware/combine.ts', 5, 15, 'export function combine'),
      keySymbols: [{ name: 'combine', path: 'src/middleware/combine.ts', line: 5 }],
      fixture: true,
    },
    {
      id: 'mw-ssrsafe',
      name: 'ssrSafe（实验性）',
      tagline: 'SSR 期间禁止 setState',
      layer: 'middleware',
      summary:
        '实验性中间件：服务端渲染时把 setState 替换为抛错函数，防止在服务端意外修改共享 store；客户端原样执行。以 unstable_ssrSafe 名字导出。',
      details: [
        "isSSR 默认 typeof window === 'undefined'。",
        "SSR 时 setState 抛 'Cannot set state of Zustand store in SSR'。",
        '经 middleware.ts 以 unstable_ssrSafe 导出。',
      ],
      entry: c('src/middleware/ssrSafe.ts', 6, 25, 'export function ssrSafe'),
      keySymbols: [{ name: 'ssrSafe', path: 'src/middleware/ssrSafe.ts', line: 6 }],
      fixture: true,
    },
  ]
}

export function zustandGraph(): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes: GraphNode[] = [
    { id: 'vanilla-core', moduleId: 'vanilla-core', x: 520, y: 0 },
    { id: 'react-binding', moduleId: 'react-binding', x: 120, y: 250 },
    { id: 'traditional-binding', moduleId: 'traditional-binding', x: 430, y: 250 },
    { id: 'shallow-utils', moduleId: 'shallow-utils', x: 760, y: 250 },
    { id: 'mw-persist', moduleId: 'mw-persist', x: 0, y: 540 },
    { id: 'mw-devtools', moduleId: 'mw-devtools', x: 290, y: 540 },
    { id: 'mw-immer', moduleId: 'mw-immer', x: 580, y: 540 },
    { id: 'mw-redux', moduleId: 'mw-redux', x: 870, y: 540 },
    { id: 'mw-subscribe', moduleId: 'mw-subscribe', x: 145, y: 800 },
    { id: 'mw-combine', moduleId: 'mw-combine', x: 435, y: 800 },
    { id: 'mw-ssrsafe', moduleId: 'mw-ssrsafe', x: 725, y: 800 },
  ]
  const e = (from: string, to: string, typeOnly: boolean, label?: string): GraphEdge => ({
    id: `${from}->${to}`,
    from,
    to,
    label,
    typeOnly,
  })
  const edges: GraphEdge[] = [
    e('react-binding', 'vanilla-core', false, 'createStore'),
    e('traditional-binding', 'vanilla-core', false, 'createStore'),
    e('mw-persist', 'vanilla-core', true, 'StoreMutators'),
    e('mw-devtools', 'vanilla-core', true, 'StoreMutators'),
    e('mw-immer', 'vanilla-core', true, 'StoreMutators'),
    e('mw-redux', 'vanilla-core', true, 'StoreMutators'),
    e('mw-redux', 'mw-devtools', true, 'NamedSet'),
    e('mw-subscribe', 'vanilla-core', true, 'StoreMutators'),
    e('mw-combine', 'vanilla-core', true, 'StateCreator'),
    e('mw-ssrsafe', 'vanilla-core', true, 'StateCreator'),
  ]
  return { nodes, edges }
}

export function zustandChallenges(repoVersion: string): Challenge[] {
  const c = (path: string, startLine: number, endLine: number, anchor?: string) => ({
    path,
    startLine,
    endLine,
    anchor,
    repoVersion,
  })
  const opts = (...texts: string[]) => texts.map((text, i) => ({ id: String.fromCharCode(65 + i), text }))
  return [
    {
      id: 'z01',
      moduleId: 'vanilla-core',
      type: 'choice',
      prompt: 'zustand 的 vanilla store 用什么数据结构保存订阅监听器？',
      options: opts('Array（数组）', 'Set（集合）', 'Map（键值映射）', 'WeakMap（弱键映射）'),
      answer: 'B',
      explanation:
        'createStoreImpl 内 const listeners: Set<Listener> = new Set()。subscribe 向 Set 添加监听器，退订函数将其删除，setState 用 forEach 通知。',
      evidence: [c('src/vanilla.ts', 64, 64, 'const listeners: Set<Listener> = new Set()')],
      difficulty: 1,
      fixture: true,
    },
    {
      id: 'z02',
      moduleId: 'vanilla-core',
      type: 'judge',
      prompt: 'setState 时若新状态与旧状态 Object.is 相等，zustand 仍会通知所有监听器。',
      answer: 'false',
      explanation:
        '恰好相反：if (!Object.is(nextState, state)) 不成立时整个更新分支被跳过，不合并、不通知。这是 zustand 避免无效渲染的第一道闸门。',
      evidence: [c('src/vanilla.ts', 73, 80, 'if (!Object.is(nextState, state))')],
      difficulty: 2,
      fixture: true,
    },
    {
      id: 'z03',
      moduleId: 'vanilla-core',
      type: 'choice',
      prompt: '默认情况下 setState({ count: 1 }) 如何合并进已有状态？',
      options: opts('深递归合并', 'Object.assign 浅合并', '整体替换旧状态', '交给 immer produce'),
      answer: 'B',
      explanation:
        '未传 replace 且新状态是对象时，走 Object.assign({}, state, nextState) 浅合并；只有 replace:true 或新状态非对象才整体替换。',
      evidence: [c('src/vanilla.ts', 75, 78, 'Object.assign({}, state, nextState)')],
      difficulty: 2,
      fixture: true,
    },
    {
      id: 'z04',
      moduleId: 'react-binding',
      type: 'choice',
      prompt: 'useStore 借助哪个 React API 订阅外部 store？',
      options: opts('useEffect + useState', 'useSyncExternalStore', 'useReducer', 'useContext'),
      answer: 'B',
      explanation:
        'useStore 调用 React.useSyncExternalStore(api.subscribe, getSnapshot, getServerSnapshot)，这是 React 18 为外部状态源提供的官方订阅原语，保证并发渲染一致性。',
      evidence: [c('src/react.ts', 30, 34, 'React.useSyncExternalStore')],
      difficulty: 1,
      fixture: true,
    },
    {
      id: 'z05',
      moduleId: 'react-binding',
      type: 'judge',
      prompt: 'create() 返回的 hook 上可以直接调用 getState() / setState() 等 store API。',
      answer: 'true',
      explanation:
        'createImpl 里 Object.assign(useBoundStore, api) 把整个 store API 挂到 hook 函数上，所以 useBearStore.getState() 与 useBearStore(selector) 都合法。',
      evidence: [c('src/react.ts', 56, 58, 'Object.assign(useBoundStore, api)')],
      difficulty: 2,
      fixture: true,
    },
    {
      id: 'z06',
      moduleId: 'shallow-utils',
      type: 'choice',
      prompt: 'useShallow 用什么缓存上一次 selector 的结果？',
      options: opts('useMemo', 'useRef', 'useState', '模块级 WeakMap'),
      answer: 'B',
      explanation:
        'const prev = React.useRef<U>(undefined)。每次调用比较 shallow(prev.current, next)，浅相等就复用旧引用，避免 useSyncExternalStore 把新引用当成变化。',
      evidence: [c('src/react/shallow.ts', 5, 5, 'React.useRef<U>(undefined)')],
      difficulty: 2,
      fixture: true,
    },
    {
      id: 'z07',
      moduleId: 'shallow-utils',
      type: 'judge',
      prompt: 'shallow({}, {}) 对两个不同的空对象字面量返回 true。',
      answer: 'true',
      explanation:
        'Object.is 失败后进入对象分支：原型相同、都无 entries，compareEntries 比较两个 size 为 0 的 Map，循环不执行直接返回 true。浅比较只看结构，不看引用。',
      evidence: [c('src/vanilla/shallow.ts', 48, 74, 'export function shallow')],
      difficulty: 3,
      fixture: true,
    },
    {
      id: 'z08',
      moduleId: 'mw-persist',
      type: 'choice',
      prompt: 'persist 中间件默认使用哪种存储？',
      options: opts('sessionStorage', 'localStorage', 'IndexedDB', 'Cookie'),
      answer: 'B',
      explanation:
        'persistImpl 的默认 options：storage: createJSONStorage(() => window.localStorage)。可以通过 storage 选项换成任意同步/异步存储。',
      evidence: [c('src/middleware/persist.ts', 179, 179, 'window.localStorage')],
      difficulty: 1,
      fixture: true,
    },
    {
      id: 'z09',
      moduleId: 'mw-persist',
      type: 'judge',
      prompt: '持久化状态版本不匹配且未提供 migrate 时，persist 会抛出异常中断水合。',
      answer: 'false',
      explanation:
        '源码只 console.error("State loaded from storage couldn\'t be migrated...")，随后按未迁移处理继续流程，不抛异常。这是「降级而非崩溃」的设计。',
      evidence: [c('src/middleware/persist.ts', 263, 279, "couldn't be migrated")],
      difficulty: 3,
      fixture: true,
    },
    {
      id: 'z10',
      moduleId: 'mw-devtools',
      type: 'judge',
      prompt: '未检测到 Redux DevTools 扩展时，devtools 中间件会抛出错误。',
      answer: 'false',
      explanation:
        'if (!extensionConnector) { return fn(set, get, api) }——检测不到扩展就原样执行 initializer，静默降级， store 功能完全不受影响。',
      evidence: [c('src/middleware/devtools.ts', 258, 260, 'if (!extensionConnector)')],
      difficulty: 2,
      fixture: true,
    },
    {
      id: 'z11',
      moduleId: 'mw-immer',
      type: 'choice',
      prompt: 'immer 中间件如何处理函数形式的 updater？',
      options: opts('直接执行该函数', '用 immer 的 produce 包装', 'JSON 序列化克隆', 'Object.freeze 冻结'),
      answer: 'B',
      explanation:
        "store.setState 被重写：typeof updater === 'function' ? produce(updater) : updater。函数 updater 变成 immer recipe，可以用可变写法产出不可变结果。",
      evidence: [c('src/middleware/immer.ts', 76, 81, 'produce(updater as any)')],
      difficulty: 2,
      fixture: true,
    },
    {
      id: 'z12',
      moduleId: 'mw-redux',
      type: 'choice',
      prompt: 'redux 中间件的 dispatch(action) 内部做什么？',
      options: opts(
        '用 reducer(state, action) 计算新状态后调用 set',
        '直接替换整个 state',
        '只向 DevTools 发送动作',
        '触发 subscribe 监听器',
      ),
      answer: 'A',
      explanation:
        'api.dispatch = (action) => { set((state) => reducer(state, action), false, action); return action }。reducer 负责计算，set 负责落地，动作名传给 devtools。',
      evidence: [c('src/middleware/redux.ts', 42, 45, 'reducer(state, action)')],
      difficulty: 2,
      fixture: true,
    },
    {
      id: 'z13',
      moduleId: 'mw-subscribe',
      type: 'judge',
      prompt: 'subscribeWithSelector 未指定 equalityFn 时，默认用 Object.is 比较选中切片。',
      answer: 'true',
      explanation:
        'const equalityFn = options?.equalityFn || Object.is。切片引用不变就不触发监听器；需要结构比较时可显式传 shallow。',
      evidence: [c('src/middleware/subscribeWithSelector.ts', 54, 54, 'options?.equalityFn || Object.is')],
      difficulty: 2,
      fixture: true,
    },
    {
      id: 'z14',
      moduleId: 'traditional-binding',
      type: 'choice',
      prompt: 'traditional.ts 的 useStoreWithEqualityFn 基于哪个外部 shim？',
      options: opts(
        'use-sync-external-store/shim/with-selector',
        'react-dom/server',
        'scheduler',
        'redux',
      ),
      answer: 'A',
      explanation:
        "import useSyncExternalStoreExports from 'use-sync-external-store/shim/with-selector'。该 shim 提供带 selector + equalityFn 的订阅能力，是 v4 行为的保留入口。",
      evidence: [c('src/traditional.ts', 2, 2, 'use-sync-external-store/shim/with-selector')],
      difficulty: 3,
      fixture: true,
    },
  ]
}