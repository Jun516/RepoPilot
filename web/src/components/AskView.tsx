// L10 · 问答面板（对本地 mock SSE，不接任何真实模型 / QCA）。
// 会话与消息状态局部于本文件模块作用域：不进全局 store，刷新即失；
// 切走视图 tab 时组件卸载但流不断——帧按 sessionId 归属写入对应会话，只是不在当前视图渲染。
// 传输：EventSource + 浏览器原生 Last-Event-ID 重连；prompt 只在首连 query 里出现一次，
// 前端不主动二次发起带 prompt 的新请求（重试按钮属用户显式操作）。
import { useEffect, useRef, useSyncExternalStore, type FormEvent } from 'react'
import { checkCitation } from '@repopilot/evidence'
import type { Citation } from '@schema'
import { citationLabel, useApp } from '../store'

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

const MOCK_ASK_BASE = 'http://127.0.0.1:8787/ask'

let seq = 1
let state: AskState = {
  sessions: [{ id: 'ask-s1', title: '会话 1', messages: [] }],
  activeId: 'ask-s1',
}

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

interface LiveStream {
  es: EventSource
  opened: boolean
}
const live = new Map<string, LiveStream>()

/** 用当前 pack 校验引用；public pack 缺 answer/explanation，按 source.ts 先例以空 challenges 适配 RepoKnowledgePack。 */
function validateCitation(cite: Citation, where: string): string[] {
  const pack = useApp.getState().pack
  if (!pack) return ['当前仓库工件未加载，无法校验引用']
  return checkCitation(cite, where, { ...pack, challenges: [] }).map((i) => i.message)
}

function startStream(sessionId: string, messageId: string, prompt: string) {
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
        const commit = useApp.getState().pack?.repo.commit ?? ''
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
      // 从未收到任何帧的连接失败（mock 未启动等）：close 并进入错误态 + 重试按钮，不无限重试（J4）。
      es.close()
      live.delete(requestId)
      patchMessage(sessionId, messageId, (m) => ({ ...m, status: 'error' }))
    }
    // 已派发过 ≥1 帧：绝不 close，交给浏览器原生重连跑完（自动携带 Last-Event-ID），不加自定义重试上限（J2）。
  }
}

function newSession() {
  const id = `ask-s${++seq}`
  emit({
    sessions: [...state.sessions, { id, title: `会话 ${state.sessions.length + 1}`, messages: [] }],
    activeId: id,
  })
}

function selectSession(id: string) {
  if (state.activeId !== id) emit({ ...state, activeId: id })
}

function send(prompt: string) {
  const sessionId = state.activeId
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
  startStream(sessionId, botMsg.id, prompt)
}

/** 用户显式重试：重置该条 assistant 消息并以新 requestId 重新首连。 */
function retry(sessionId: string, messageId: string) {
  const session = state.sessions.find((s) => s.id === sessionId)
  if (!session) return
  const idx = session.messages.findIndex((m) => m.id === messageId)
  if (idx < 1) return
  const prompt = session.messages[idx - 1]?.text
  if (!prompt) return
  patchMessage(sessionId, messageId, (m) => ({ ...m, text: '', status: 'streaming', citations: [] }))
  startStream(sessionId, messageId, prompt)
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
  const inputRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const active = snap.sessions.find((s) => s.id === snap.activeId) ?? snap.sessions[0]!
  const streaming = active.messages.some((m) => m.role === 'assistant' && m.status === 'streaming')
  const lastText = active.messages[active.messages.length - 1]?.text ?? ''

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [lastText, snap.activeId, active.messages.length])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const value = inputRef.current?.value.trim() ?? ''
    if (!value || streaming) return
    send(value)
    if (inputRef.current) inputRef.current.value = ''
  }

  return (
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
        <p className="ask-sessions-hint">会话仅保存在内存中，刷新页面即清空。</p>
      </aside>

      <section className="ask-main">
        <header className="ask-header">
          <h2>仓库问答</h2>
          <span className="ask-mock-badge" title="本地固定脚本流式回复，不调用任何真实模型，也不检索源码。">
            mock · 非真实模型
          </span>
        </header>

        <div className="ask-messages" ref={scrollRef}>
          {active.messages.length === 0 && (
            <div className="ask-empty">
              <h3>问一个关于这个仓库的问题</h3>
              <p>当前为本地 mock 流式联调：回复来自固定脚本，不来自真实模型。</p>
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
                  <p>无法连接本地 mock 服务（127.0.0.1:8787）。请先运行 npm run mock:sse，再点击重试。</p>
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
            placeholder="输入问题（本地 mock 流，不调用真实模型）"
            aria-label="问题输入框"
          />
          <button className="ask-send-btn" type="submit" disabled={streaming}>
            {streaming ? '回复中…' : '发送'}
          </button>
        </form>
      </section>
    </div>
  )
}