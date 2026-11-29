// L10/L11 问答面板 + F4 真实模式 + V0.3A B3 三模式。
// 构建期开关 VITE_ASK_MOCK=1 → 本地 mock SSE（12 帧固定脚本，契约冻结，ask-check 用）；
// 默认构建 = 三模式：示例（默认，curated）/ BYOK Agent（主真实路径）/ QCA（可选，默认关闭）。
// QCA 路径保留 F4：同源 /functions/v1/app/api（官方 chat handler + 自有 conversations 路由）。
// 会话/消息状态局部于本文件模块作用域：不进全局 store；真实模式会话 id = 服务端 conversation uuid。
// 真实模式快照为替换语义（DB 终稿 + 草稿 overlay），重连不重复文本；引用在终态后经详情路由取回。
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import type { Citation } from '@schema'
import { citationLabel, useApp } from '../store'
import { validateCitation } from '../lib/askCitations'
import { ExampleMode } from './ask/ExampleMode'
import { ByokMode } from './ask/ByokMode'

export type AskMode = 'example' | 'byok' | 'qca'

const MODES: { id: AskMode; label: string }[] = [
  { id: 'example', label: '示例' },
  { id: 'byok', label: 'BYOK Agent' },
  { id: 'qca', label: 'QCA（可选）' },
]

const MODE_HINT: Record<AskMode, string> = {
  example: '示例对话：来自真实工件的预置问答，非实时模型，无需 Key。',
  byok: 'BYOK Agent：浏览器直连你填写的服务商，工具只读取证，Key 仅存页面内存。',
  qca: 'QCA（可选，默认关闭）：需站点 Function 部署并登录；BYOK 失败不会自动切到此模式。',
}

export type AskMessageStatus = 'streaming' | 'done' | 'interrupted' | 'error'

interface AskCitation {
  cite: Citation
  issues: string[]
}

interface AskMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  status: AskMessageStatus
  citations?: AskCitation[]
  errorCode?: string
}

interface AskSession {
  id: string
  title: string
  messages: AskMessage[]
}

interface AskState {
  sessions: AskSession[]
  activeId: string
}

const ASK_MOCK = import.meta.env.VITE_ASK_MOCK === '1'
const MOCK_ASK_BASE = 'http://127.0.0.1:8787/ask'
const REAL_BASE = '/functions/v1/app/api'

let seq = 1
let state: AskState = ASK_MOCK
  ? { sessions: [{ id: 'ask-s1', title: '会话 1', messages: [] }], activeId: 'ask-s1' }
  : { sessions: [], activeId: '' }

const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
const getSnapshot = () => state
function emit(next: AskState) {
  state = next
  for (const fn of listeners) fn()
}

/** 按 sessionId + messageId 定位写入，与当前活跃会话完全解耦（J3 隔离的关键）。 */
function patchMessage(sessionId: string, messageId: string, patch: (m: AskMessage) => AskMessage) {
  emit({
    ...state,
    sessions: state.sessions.map((s) =>
      s.id !== sessionId ? s : { ...s, messages: s.messages.map((m) => (m.id === messageId ? patch(m) : m)) },
    ),
  })
}

function patchSession(sessionId: string, patch: (s: AskSession) => AskSession) {
  emit({ ...state, sessions: state.sessions.map((s) => (s.id === sessionId ? patch(s) : s)) })
}

interface LiveStream {
  es: EventSource
  opened: boolean
}
const live = new Map<string, LiveStream>()

// ---------- mock 传输（VITE_ASK_MOCK=1；契约与 L10/L11 逐字一致） ----------

function startMockStream(sessionId: string, messageId: string, prompt: string) {
  const requestId = `req-${++seq}-${Date.now()}`
  const repoId = useApp.getState().repoId
  const url = `${MOCK_ASK_BASE}?requestId=${encodeURIComponent(requestId)}&prompt=${encodeURIComponent(prompt)}&repo=${encodeURIComponent(repoId)}`
  const es = new EventSource(url)
  const entry: LiveStream = { es, opened: false }
  live.set(requestId, entry)

  es.addEventListener('token', (ev) => {
    entry.opened = true
    try {
      const data = JSON.parse((ev as MessageEvent).data) as { text?: string }
      if (typeof data.text === 'string') {
        patchMessage(sessionId, messageId, (m) => ({ ...m, text: m.text + data.text }))
      }
    } catch {
      // 固定脚本之外的帧一律忽略，不臆造内容
    }
  })

  es.addEventListener('done', (ev) => {
    let citations: AskCitation[] = []
    try {
      const data = JSON.parse((ev as MessageEvent).data) as { citations?: unknown }
      if (Array.isArray(data.citations)) {
        const commit = useApp.getState().repository?.repo.version ?? ''
        citations = data.citations.flatMap((raw, i) => {
          const c = raw as Partial<Citation>
          if (typeof c.path !== 'string' || typeof c.startLine !== 'number' || typeof c.endLine !== 'number') return []
          const cite: Citation = {
            path: c.path,
            startLine: c.startLine,
            endLine: c.endLine,
            repoVersion: commit,
            ...(typeof c.anchor === 'string' ? { anchor: c.anchor } : {}),
          }
          return [{ cite, issues: validateCitation(cite, `ask:${messageId}#${i}`) }]
        })
      }
    } catch {
      // 非法 done payload 一律忽略，不臆造引用
    }
    patchMessage(sessionId, messageId, (m) => ({ ...m, status: 'done', citations }))
    es.close()
    live.delete(requestId)
  })

  es.onerror = () => {
    // 唯一判据 = 是否已向页面派发过至少一帧（entry.opened 仅在首个 token 置真）。
    if (!entry.opened) {
      es.close()
      live.delete(requestId)
      patchMessage(sessionId, messageId, (m) => ({ ...m, status: 'error' }))
    }
    // 已派发过 ≥1 帧：绝不 close，交给浏览器原生重连跑完（自动携带 Last-Event-ID）。
  }
}

// ---------- 真实传输（同源 Function；快照替换语义，重连不重发） ----------

const REAL_ERROR_TEXT: Record<string, string> = {
  login_required: '请先登录 Qoder 账户，再使用真实问答。',
  chat_not_configured: '真实问答尚未配置（平台 Function 待部署或 origin 待填）。',
  conversation_busy: '上一条回复仍在进行，请稍候再发送。',
  request_conflict: '该请求与已有消息冲突，请新开会话重试。',
  connection: '无法连接问答服务，请检查站点 Function 是否已部署。',
}

function realErrorText(code: string | undefined): string {
  return (code && REAL_ERROR_TEXT[code]) || '服务暂时不可用，请点击重试。'
}

interface RealSnapshotMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  state: string
}

interface RealConversation {
  id: string
  title: string
  state: string
  messages: RealSnapshotMessage[]
}

function realStatus(serverState: string): AskMessageStatus {
  if (serverState === 'running') return 'streaming'
  if (serverState === 'failed' || serverState === 'interrupted') return 'error'
  return 'done'
}

/** 快照整体替换消息列表；按 id 保留已取回的 citations，避免闪烁。 */
function applyRealSnapshot(sessionId: string, conv: RealConversation) {
  patchSession(sessionId, (s) => {
    const prevCitations = new Map(s.messages.map((m) => [m.id, m.citations]))
    const messages: AskMessage[] = conv.messages.map((m) => ({
      id: m.id,
      role: m.role,
      text: m.text,
      status: realStatus(m.state),
      ...(prevCitations.get(m.id) ? { citations: prevCitations.get(m.id) } : {}),
      ...(m.state === 'failed' || m.state === 'interrupted' ? { errorCode: 'service_unavailable' } : {}),
    }))
    return { ...s, title: conv.title || s.title, messages }
  })
}

function toRealCitations(raw: unknown, messageId: string): AskCitation[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((entry, i) => {
    const c = entry as Partial<Citation>
    if (typeof c.path !== 'string' || typeof c.startLine !== 'number' || typeof c.endLine !== 'number' || typeof c.repoVersion !== 'string') return []
    const cite: Citation = {
      path: c.path,
      startLine: c.startLine,
      endLine: c.endLine,
      repoVersion: c.repoVersion,
      ...(typeof c.anchor === 'string' ? { anchor: c.anchor } : {}),
    }
    return [{ cite, issues: validateCitation(cite, `ask:${messageId}#${i}`) }]
  })
}

async function realFetchDetail(sessionId: string): Promise<void> {
  const res = await fetch(`${REAL_BASE}/conversations/${sessionId}`, { credentials: 'same-origin' })
  if (!res.ok) return
  const data = await res.json() as { conversation: { title: string }; messages: Array<{ id: string; role: 'user' | 'assistant'; content: string; citations: unknown }> }
  patchSession(sessionId, (s) => ({
    ...s,
    title: data.conversation.title || s.title,
    messages: data.messages.map((m) => ({
      id: m.id,
      role: m.role,
      text: m.content,
      status: 'done' as AskMessageStatus,
      citations: m.role === 'assistant' ? toRealCitations(m.citations, m.id) : [],
    })),
  }))
}

const loadedReal = new Set<string>()

async function realCreateSession(repoId: string): Promise<AskSession | undefined> {
  const res = await fetch(`${REAL_BASE}/chat/conversations?repo=${encodeURIComponent(repoId)}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
    body: '{}',
  })
  if (!res.ok) return undefined
  const data = await res.json() as { conversation: RealConversation }
  loadedReal.add(data.conversation.id)
  return { id: data.conversation.id, title: data.conversation.title, messages: [] }
}

async function realLoadSessions(repoId: string): Promise<void> {
  try {
    const res = await fetch(`${REAL_BASE}/conversations?repo=${encodeURIComponent(repoId)}`, { credentials: 'same-origin' })
    if (!res.ok) return
    const data = await res.json() as { conversations: Array<{ id: string; title: string }> }
    let sessions: AskSession[] = data.conversations.map((c) => ({ id: c.id, title: c.title, messages: [] }))
    if (sessions.length === 0) {
      const created = await realCreateSession(repoId)
      if (created) sessions = [created]
    }
    loadedReal.clear()
    const activeId = sessions[0]?.id ?? ''
    emit({ sessions, activeId })
    if (activeId) {
      loadedReal.add(activeId)
      await realFetchDetail(activeId)
    }
  } catch {
    // 列表加载失败保持空态；发送时会给出错误态与重试。
  }
}

function markLastAssistantError(sessionId: string, code: string) {
  patchSession(sessionId, (s) => {
    const messages = [...s.messages]
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i]!.role === 'assistant') {
        messages[i] = { ...messages[i]!, status: 'error', errorCode: code }
        return { ...s, messages }
      }
    }
    return { ...s, messages: [...messages, { id: `err-${++seq}`, role: 'assistant', text: '', status: 'error', errorCode: code }] }
  })
}

function realWatch(sessionId: string, requestId: string) {
  const es = new EventSource(`${REAL_BASE}/chat/conversations/${sessionId}/events`)
  const entry: LiveStream = { es, opened: false }
  live.set(requestId, entry)

  const onSnapshot = (ev: Event) => {
    entry.opened = true
    try {
      const data = JSON.parse((ev as MessageEvent).data) as { conversation?: RealConversation }
      if (!data.conversation) return
      applyRealSnapshot(sessionId, data.conversation)
      if (['completed', 'failed', 'interrupted'].includes(data.conversation.state)) {
        es.close()
        live.delete(requestId)
        // 终态后取回已校验引用（官方 snapshot 形状不含 citations）。
        void realFetchDetail(sessionId).catch(() => {})
      }
    } catch {
      // 非法帧忽略，不臆造内容
    }
  }
  es.addEventListener('ready', onSnapshot)
  es.addEventListener('snapshot', onSnapshot)
  es.addEventListener('stream-error', () => {
    es.close()
    live.delete(requestId)
    markLastAssistantError(sessionId, 'service_unavailable')
  })
  es.onerror = () => {
    // 与 mock 同门控：从未派发帧 → 错误态 + 重试；已派发 → 原生重连（快照替换不重复）。
    if (!entry.opened) {
      es.close()
      live.delete(requestId)
      markLastAssistantError(sessionId, 'connection')
    }
  }
}

async function realStartRequest(sessionId: string, prompt: string, reuseAssistantId?: string): Promise<void> {
  const requestId = crypto.randomUUID()
  if (reuseAssistantId) {
    patchMessage(sessionId, reuseAssistantId, (m) => ({ ...m, text: '', status: 'streaming', citations: [], errorCode: undefined }))
  } else {
    patchSession(sessionId, (s) => ({
      ...s,
      title: s.messages.length === 0 ? prompt.slice(0, 12) : s.title,
      messages: [...s.messages, { id: `tmp-${requestId}`, role: 'user', text: prompt, status: 'done' }],
    }))
  }
  try {
    const res = await fetch(`${REAL_BASE}/chat/conversations/${sessionId}/messages`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'idempotency-key': requestId },
      body: JSON.stringify({ text: prompt }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => undefined) as { error?: { code?: string } } | undefined
      const code = data?.error?.code ?? 'service_unavailable'
      if (reuseAssistantId) patchMessage(sessionId, reuseAssistantId, (m) => ({ ...m, status: 'error', errorCode: code }))
      else markLastAssistantError(sessionId, code)
      return
    }
    realWatch(sessionId, requestId)
  } catch {
    if (reuseAssistantId) patchMessage(sessionId, reuseAssistantId, (m) => ({ ...m, status: 'error', errorCode: 'connection' }))
    else markLastAssistantError(sessionId, 'connection')
  }
}

// ---------- 共享动作 ----------

function newSession() {
  if (ASK_MOCK) {
    const id = `ask-s${++seq}`
    emit({
      sessions: [...state.sessions, { id, title: `会话 ${state.sessions.length + 1}`, messages: [] }],
      activeId: id,
    })
    return
  }
  const repoId = useApp.getState().repoId
  void realCreateSession(repoId).then((created) => {
    if (created) emit({ sessions: [...state.sessions, created], activeId: created.id })
  })
}

function selectSession(id: string) {
  if (state.activeId !== id) emit({ ...state, activeId: id })
  if (!ASK_MOCK && !loadedReal.has(id)) {
    loadedReal.add(id)
    const session = state.sessions.find((s) => s.id === id)
    if (!session?.messages.some((m) => m.status === 'streaming')) {
      void realFetchDetail(id).catch(() => {})
    }
  }
}

function send(prompt: string) {
  const sessionId = state.activeId
  if (ASK_MOCK) {
    const userMsg: AskMessage = { id: `ask-m${++seq}`, role: 'user', text: prompt, status: 'done' }
    const botMsg: AskMessage = { id: `ask-m${++seq}`, role: 'assistant', text: '', status: 'streaming' }
    emit({
      ...state,
      sessions: state.sessions.map((s) =>
        s.id !== sessionId
          ? s
          : {
              ...s,
              title: s.messages.length === 0 ? prompt.slice(0, 12) : s.title,
              messages: [...s.messages, userMsg, botMsg],
            },
      ),
    })
    startMockStream(sessionId, botMsg.id, prompt)
    return
  }
  void realStartRequest(sessionId, prompt)
}

/** 用户显式重试：mock 以新 requestId 重新首连；真实以新 requestId 重新 POST（服务端幂等不重发）。 */
function retry(sessionId: string, messageId: string) {
  const session = state.sessions.find((s) => s.id === sessionId)
  if (!session) return
  const idx = session.messages.findIndex((m) => m.id === messageId)
  if (idx < 1) return
  const prompt = session.messages[idx - 1]?.text
  if (!prompt) return
  if (ASK_MOCK) {
    patchMessage(sessionId, messageId, (m) => ({ ...m, text: '', status: 'streaming', citations: [] }))
    startMockStream(sessionId, messageId, prompt)
    return
  }
  void realStartRequest(sessionId, prompt, messageId)
}

/** 点击 chip：用当前 pack 再校验一次，通过才 openSource；失败就地降级、不跳转。 */
function openCitation(sessionId: string, messageId: string, index: number) {
  const session = state.sessions.find((s) => s.id === sessionId)
  const entry = session?.messages.find((m) => m.id === messageId)?.citations?.[index]
  if (!entry) return
  const issues = validateCitation(entry.cite, `ask:${messageId}#${index}`)
  if (issues.length > 0) {
    patchMessage(sessionId, messageId, (m) => ({
      ...m,
      citations: m.citations?.map((c, i) => (i === index ? { ...c, issues } : c)),
    }))
    return
  }
  useApp.getState().openSource({
    path: entry.cite.path,
    startLine: entry.cite.startLine,
    endLine: entry.cite.endLine,
    label: '引用定位',
  })
}

export function AskView() {
  const snap = useSyncExternalStore(subscribe, getSnapshot)
  const repoId = useApp((s) => s.repoId)
  const repository = useApp((s) => s.repository)
  const pack = useApp((s) => s.pack)
  const askSeed = useApp((s) => s.askSeed)
  const [mode, setMode] = useState<AskMode>('example')
  const inputRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const active = snap.sessions.find((s) => s.id === snap.activeId) ?? snap.sessions[0]

  useEffect(() => {
    if (repository && !pack) setMode('byok')
  }, [repository, pack])

  // 模块卡/推荐提问带入的种子优先于默认模式；无 pack 的导入仓库只有 BYOK 真实路径可作答。
  useEffect(() => {
    if (!askSeed) return
    setMode(pack ? askSeed.mode : 'byok')
  }, [askSeed, pack])

  useEffect(() => {
    if (!ASK_MOCK && mode === 'qca') void realLoadSessions(repoId)
  }, [repoId, mode])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [active?.messages[active.messages.length - 1]?.text, snap.activeId, active?.messages.length])

  const streaming = active?.messages.some((m) => m.role === 'assistant' && m.status === 'streaming') ?? false

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const value = inputRef.current?.value.trim() ?? ''
    if (!value || streaming || !active) return
    send(value)
    if (inputRef.current) inputRef.current.value = ''
  }

  const conversation = active ? (
    <div className="ask-view">
      <aside className="ask-sessions">
        <button className="ask-new-btn" onClick={newSession}>
          ＋ 新会话
        </button>
        <div className="ask-session-list">
          {snap.sessions.map((s) => (
            <button
              key={s.id}
              data-session-id={s.id}
              className={`ask-session-item${s.id === snap.activeId ? ' active' : ''}`}
              onClick={() => selectSession(s.id)}
            >
              <span className="ask-session-title">{s.title}</span>
              {s.messages.some((m) => m.status === 'streaming') && <span className="ask-session-dot" aria-label="流式进行中" />}
            </button>
          ))}
        </div>
        <p className="ask-sessions-hint">
          {ASK_MOCK ? '会话仅保存在内存中，刷新页面即清空。' : '会话保存在站点数据库，仅自己可见。'}
        </p>
      </aside>

      <section className="ask-main">
        <header className="ask-header">
          <h2>仓库问答</h2>
          {ASK_MOCK ? (
            <span className="ask-mock-badge" title="本地固定脚本流式回复，不调用任何真实模型，也不检索源码。">
              mock · 非真实模型
            </span>
          ) : (
            <span className="ask-mock-badge" title="可选路径：由站点 Function 调用真实 QCA，默认关闭，引用经服务端证据校验。">
              真实 QCA · 可选
            </span>
          )}
        </header>

        <div className="ask-messages" ref={scrollRef}>
          {active.messages.length === 0 && (
            <div className="ask-empty">
              <h3>问一个关于这个仓库的问题</h3>
              <p>
                {ASK_MOCK
                  ? '当前为本地 mock 流式联调：回复来自固定脚本，不来自真实模型。'
                  : '回答由真实模型基于仓库知识工件与确定性工具生成，引用可点击定位源码。'}
              </p>
            </div>
          )}
          {active.messages.map((m) => (
            <div key={m.id} className={`ask-msg ${m.role}`} data-status={m.status}>
              <div className="ask-msg-role">{m.role === 'user' ? '你' : '助手'}</div>
              <div className="ask-msg-text">
                {m.text}
                {m.status === 'streaming' && <span className="ask-cursor" aria-hidden />}
              </div>
              {m.citations && m.citations.length > 0 && (
                <div className="ask-citations">
                  {m.citations.map((c, i) =>
                    c.issues.length === 0 ? (
                      <button
                        key={i}
                        type="button"
                        className="cite-chip"
                        title={`已验证引用 · 点击定位源码\n${c.cite.anchor ?? ''}`}
                        onClick={() => openCitation(active.id, m.id, i)}
                      >
                        <span className="cite-path">{citationLabel(c.cite)}</span>
                      </button>
                    ) : (
                      <p key={i} className="ask-cite-degraded">
                        {c.issues.join('；')}
                      </p>
                    ),
                  )}
                </div>
              )}
              {m.status === 'error' && (
                <div className="ask-error">
                  <p>
                    {ASK_MOCK
                      ? '无法连接本地 mock 服务（127.0.0.1:8787）。请先运行 npm run mock:sse，再点击重试。'
                      : realErrorText(m.errorCode)}
                  </p>
                  <button className="ask-retry-btn" onClick={() => retry(active.id, m.id)}>
                    重试
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        <form className="ask-input" onSubmit={submit}>
          <input
            ref={inputRef}
            className="ask-input-field"
            type="text"
            placeholder={ASK_MOCK ? '输入问题（本地 mock 流，不调用真实模型）' : '输入问题（真实模型，引用可溯源）'}
            aria-label="问题输入框"
          />
          <button className="ask-send-btn" type="submit" disabled={streaming}>
            {streaming ? '回复中…' : '发送'}
          </button>
        </form>
      </section>
    </div>
  ) : (
    <div className="ask-view">
      <section className="ask-main">
        <div className="ask-empty">
          <h3>正在加载会话…</h3>
          <p>真实问答需要站点 Function 已部署并登录 Qoder 账户。</p>
        </div>
      </section>
    </div>
  )

  if (ASK_MOCK) return conversation

  return (
    <div className="ask-shell">
      <div className="ask-modebar" role="tablist" aria-label="问答模式">
        {MODES.filter(({ id }) => pack || id !== 'qca').map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            data-mode={id}
            aria-selected={mode === id}
            className={`ask-mode-btn${mode === id ? ' active' : ''}`}
            onClick={() => setMode(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="ask-mode-hint">{MODE_HINT[mode]}</p>
      {mode === 'example' && <ExampleMode />}
      {mode === 'byok' && <ByokMode />}
      {mode === 'qca' && conversation}
    </div>
  )
}