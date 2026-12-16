// L10/L11 问答面板 + F4 真实模式 + V0.3A B3 模式切换。
// 构建期开关 VITE_ASK_MOCK=1 → 本地 mock SSE（12 帧固定脚本，契约冻结，ask-check 用）；
// 默认构建 = 两模式：示例（默认，curated）/ BYOK Agent（主真实路径）。
// V1.0 UI-3（2026-11-29 用户指令）曾撤掉问答页的 QCA 入口；V1.0 QCA-LIVE-1（2026-12-16 用户批准「接通 qca」）恢复为第三个模式「平台问答」，
// 真实传输与会话状态在 lib/ask/platformChat.ts，UI 在 components/ask/PlatformMode.tsx。工件来源标注（「QCA 生成 · 已校验」）保持不变。
// 会话/消息状态局部于本文件模块作用域：不进全局 store；真实模式会话 id = 服务端 conversation uuid。
// 真实模式快照为替换语义（DB 终稿 + 草稿 overlay），重连不重复文本；引用在终态后经详情路由取回。
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import type { Citation } from '@schema'
import { citationLabel, useApp } from '../store'
import { validateCitation } from '../lib/askCitations'
import { ExampleMode } from './ask/ExampleMode'
import { ByokMode } from './ask/ByokMode'
import { PlatformMode } from './ask/PlatformMode'
import { AskEvidenceRail, AskExplore, AskPaneTabs, RecommendedPane } from './ask/AskRail'
import { recommendedQuestions } from '../lib/ask/recommended'
import { BookIcon, LayersIcon, ZapIcon } from './Icons'

export type AskMode = 'example' | 'byok' | 'qca'

const MODES: { id: AskMode; label: string; hint: string }[] = [
  { id: 'example', label: '示例模式', hint: '预置对话 · 无需 Key' },
  { id: 'byok', label: '自带模型', hint: 'BYOK Agent · 直连服务商' },
  { id: 'qca', label: '平台问答', hint: '站点云端 Agent · 需登录' },
]

const MODE_ICON: Record<AskMode, typeof BookIcon> = {
  example: BookIcon,
  byok: LayersIcon,
  qca: ZapIcon,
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

// ---------- mock 动作（仅 VITE_ASK_MOCK=1 的 ask-check 契约使用；线上真实路径见 PlatformMode） ----------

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
  startMockStream(sessionId, botMsg.id, prompt)
}

/** 用户显式重试：以新 requestId 重新首连本地脚本。 */
function retry(sessionId: string, messageId: string) {
  const session = state.sessions.find((s) => s.id === sessionId)
  if (!session) return
  const idx = session.messages.findIndex((m) => m.id === messageId)
  if (idx < 1) return
  const prompt = session.messages[idx - 1]?.text
  if (!prompt) return
  patchMessage(sessionId, messageId, (m) => ({ ...m, text: '', status: 'streaming', citations: [] }))
  startMockStream(sessionId, messageId, prompt)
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
  return (
    <div className="ask-shell">
      <header className="ask-banner">
        <div className="ask-banner-copy">
          <h1>AI 教练 <span aria-hidden="true">/</span> 溯源问答</h1>
          <p>从仓库问题出发，跟随回答中的文件与行号回到源码。</p>
        </div>
        <svg className="ask-banner-art" viewBox="0 0 300 96" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="ask-screen" x2="1" y2="1" gradientUnits="objectBoundingBox">
              <stop stopColor="#eee7ff" /><stop offset="1" stopColor="#aa8aef" />
            </linearGradient>
            <linearGradient id="ask-case" x2=".85" y2="1">
              <stop stopColor="#fff" /><stop offset=".66" stopColor="#efeaff" /><stop offset="1" stopColor="#a791d9" />
            </linearGradient>
          </defs>
          <ellipse cx="147" cy="85" rx="123" ry="5" fill="#ab94d2" opacity=".23" />
          <g transform="translate(105 15) skewX(-10) rotate(-4)">
            <rect x="2" width="113" height="66" rx="8" fill="#7e66c8" />
            <rect width="111" height="63" rx="7" fill="url(#ask-case)" stroke="#ae98e3" />
            <rect x="5" y="5" width="101" height="53" rx="4" fill="url(#ask-screen)" />
            <path d="M12 14h38m-38 7h23m-23 7h16" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
            <path d="m61 28-8 7 8 7m21-14 8 7-8 7m-7-18-6 22" fill="none" stroke="#7156be" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M0 63h115l8 7H-13z" fill="#c8b6eb" />
          </g>
          <g transform="translate(36 11) rotate(-8 35 35)">
            <ellipse cx="33" cy="60" rx="19" ry="15" fill="url(#ask-case)" />
            <rect x="4" y="6" width="59" height="43" rx="20" fill="url(#ask-case)" stroke="#c4b4e2" />
            <rect x="10" y="13" width="47" height="27" rx="13" fill="#292544" />
            <path d="M20 26q4-7 8 0m10 0q4-7 8 0" fill="none" stroke="#ffd288" strokeWidth="2.8" strokeLinecap="round" />
            <rect x="1" y="21" width="7" height="13" rx="3.5" fill="#ff953e" />
            <rect x="59" y="20" width="7" height="13" rx="3.5" fill="#ff953e" />
            <path d="m27 55-4 4 4 4m10-8 4 4-4 4" fill="none" stroke="#f38439" strokeWidth="2.3" />
          </g>
          <g transform="translate(217 60) rotate(-4)">
            <rect y="10" width="48" height="12" rx="4" fill="#ac93db" /><path d="M5 16h37" stroke="#fbf4ff" strokeWidth="5" />
            <rect x="5" width="43" height="12" rx="4" fill="#ff9b58" /><path d="M10 6h32" stroke="#ffeddd" strokeWidth="5" />
          </g>
        </svg>
      </header>
      {ASK_MOCK ? <MockConversation /> : <ModeWorkspace />}
    </div>
  )
}

function ModeWorkspace() {
  const repository = useApp((s) => s.repository)
  const pack = useApp((s) => s.pack)
  const askSeed = useApp((s) => s.askSeed)
  const [mode, setMode] = useState<AskMode>('example')

  useEffect(() => {
    if (repository && !pack) setMode('byok')
  }, [repository, pack])

  // 模块卡/推荐提问带入的种子优先于默认模式；无 pack 的导入仓库只有 BYOK 真实路径可作答。
  useEffect(() => {
    if (!askSeed) return
    setMode(pack ? askSeed.mode : 'byok')
  }, [askSeed, pack])

  const controls = (
    <div className="ask-modebar" role="tablist" aria-label="问答模式">
      {MODES.map(({ id, label, hint }) => {
        const Icon = MODE_ICON[id]
        return (
          <button
            key={id}
            type="button"
            role="tab"
            data-mode={id}
            aria-selected={mode === id}
            className={`ask-mode-btn${mode === id ? ' active' : ''}`}
            onClick={() => setMode(id)}
          >
            <span className="ask-mode-icon" aria-hidden="true"><Icon /></span>
            <span className="ask-mode-copy"><strong>{label}</strong><small>{hint}</small></span>
          </button>
        )
      })}
    </div>
  )
  if (mode === 'qca') return <PlatformMode modeControls={controls} />
  return mode === 'example'
    ? <ExampleMode key={`${repository?.repo.id}@${repository?.repo.version}`} modeControls={controls} />
    : <ByokMode modeControls={controls} />
}

function MockConversation() {
  const snap = useSyncExternalStore(subscribe, getSnapshot)
  const repository = useApp((s) => s.repository)
  const pack = useApp((s) => s.pack)
  const questions = useMemo(() => recommendedQuestions({ pack, repository }), [pack, repository])
  const [pane, setPane] = useState<'session' | 'reco'>('session')
  const inputRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const active = snap.sessions.find((s) => s.id === snap.activeId) ?? snap.sessions[0]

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

  if (!active) return null
  const rows = active.messages.flatMap((message, turn) =>
    (message.citations ?? []).map(({ cite }, index) => {
      const issues = validateCitation(cite, `mock:${message.id}#${index}`)
      return {
        id: `${turn + 1}.${index + 1}`,
        cite,
        origin: '固定示例引用',
        ok: issues.length === 0,
        issueText: issues.join('；'),
      }
    }),
  )
  return (
    <div className="ask-view ask-view-3col">
      <aside className="ask-sessions">
        <AskPaneTabs pane={pane} onChange={setPane} sessionLabel="会话对话" recoCount={questions.length} />
        {pane === 'session' ? (
          <>
            <button className="ask-new-btn" type="button" onClick={newSession}>＋ 新会话</button>
            <div className="ask-session-list">
              {snap.sessions.map((s) => (
                <button
                  key={s.id}
                  type="button"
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
          </>
        ) : (
          <RecommendedPane
            questions={questions}
            mode="example"
            ready={false}
            hint="选择问题可填入输入框，发送后播放固定示例。"
            onAsk={(question) => { if (inputRef.current) inputRef.current.value = question.text }}
          />
        )}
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
              <p>当前为本地 mock 流式联调，回复来自固定脚本。</p>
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
              {m.role === 'assistant' && m.status === 'done' && <AskExplore citations={m.citations ?? []} context={`mock:${m.id}`} />}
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
      <AskEvidenceRail
        items={rows}
        toolCount={0}
        statusTitle="回答来源"
        statusLines={[{ label: '当前会话', value: active.title }, { label: '回复方式', value: '本地固定示例' }]}
        footnote="引用由固定脚本提供，打开时按当前仓库版本校验。"
      />
    </div>
  )
}
