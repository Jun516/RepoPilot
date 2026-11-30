import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react'
import type { Citation } from '@schema'
import { citationLabel, useApp } from '../../store'
import { AgentSettings } from '../AgentSettings'
import { getConfigSnapshot, isConfigReady, subscribeConfig } from '../../lib/agent/session'
import { runToolLoop } from '../../lib/agent/tool-loop'
import { createAgentTools } from '../../lib/agent/tools'
import { sessionHistory, toModelMessages } from '../../lib/agent/history'
import { agentErrorText, type LimitReached, type ToolCallRecord } from '../../lib/agent/types'
import { openCitation, toAskCitations, validateCitation, type AskCitation } from '../../lib/askCitations'
import { AskEvidenceRail, AskExplore, AskPaneTabs, AskQuickChips, RecommendedPane, type RailEvidence } from './AskRail'
import { recommendedQuestions } from '../../lib/ask/recommended'
import askPrompt from '../../../../docs/prompts/ask.md?raw'

// BYOK 模式（V0.3A B3，主真实路径）：浏览器直连用户填写的 OpenAI 兼容服务。
// 工具记录只来自 runToolLoop 的框架真实事件；Key 仅内存；切仓库终止旧请求、迟到响应按 repoKey 隔离。
// BYOK 失败不调用 QCA、不自动重试付费请求。

interface ByokMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  status: 'streaming' | 'done' | 'error' | 'interrupted'
  toolCalls: ToolCallRecord[]
  citations: AskCitation[]
  evidence?: Record<string, Citation>
  errorCode?: string
  limitNote?: string
}

interface ByokSession {
  messages: ByokMessage[]
}

const sessions = new Map<string, ByokSession>()
const listeners = new Set<() => void>()
let version = 0
let seq = 0

function emit() {
  version += 1
  for (const fn of listeners) fn()
}
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
const getSnapshot = () => version

function getSession(repoKey: string): ByokSession {
  let session = sessions.get(repoKey)
  if (!session) {
    session = { messages: [] }
    sessions.set(repoKey, session)
  }
  return session
}

function patchMessage(repoKey: string, messageId: string, patch: (m: ByokMessage) => ByokMessage) {
  const session = sessions.get(repoKey)
  if (!session) return
  session.messages = session.messages.map((m) => (m.id === messageId ? patch(m) : m))
  emit()
}

interface ActiveRun {
  id: string
  repoKey: string
  controller: AbortController
}
let activeRun: ActiveRun | null = null

function limitNoteText(limit: LimitReached): string | undefined {
  if (limit === 'loop-limit') return '已达到防死循环硬上限（64 步），以上为部分结论。'
  if (limit === 'request-timeout') return '服务商请求超时，以上为部分结论。'
  if (limit === 'output-limit') return '回答达到模型单次输出上限，以上为部分结论。可缩短问题或要求分段回答。'
  if (limit === 'content-filter') return '服务商内容过滤中断了回答，以上为部分结论。'
  return undefined
}

const TOOL_STATUS_LABEL: Record<ToolCallRecord['status'], string> = {
  running: '运行中',
  done: '完成',
  error: '错误',
}

async function startRun(repoKey: string, prompt: string, reuseId?: string) {
  const config = getConfigSnapshot()
  const { pack, repository, repoId } = useApp.getState()
  const version = repository?.repo.version
  if (!isConfigReady(config) || !repository || !version || `${repoId}@${version}` !== repoKey) return

  const session = getSession(repoKey)
  const assistantId = reuseId ?? `byok-m${++seq}`
  if (reuseId) {
    patchMessage(repoKey, reuseId, (m) => ({ ...m, text: '', status: 'streaming', toolCalls: [], citations: [], evidence: {}, errorCode: undefined, limitNote: undefined }))
  } else {
    session.messages = [
      ...session.messages,
      { id: `byok-m${++seq}`, role: 'user', text: prompt, status: 'done', toolCalls: [], citations: [] },
      { id: assistantId, role: 'assistant', text: '', status: 'streaming', toolCalls: [], citations: [] },
    ]
    emit()
  }

  const controller = new AbortController()
  const runId = `run-${++seq}`
  activeRun = { id: runId, repoKey, controller }

  // 当前 repoId@commit 的完整会话历史进入请求；切仓库后 sessions 按 repoKey 隔离。
  const history = sessionHistory(
    session.messages
      .filter((m) => m.id !== assistantId && (m.role === 'user' || m.text.trim().length > 0))
      .map((m) => ({ role: m.role, text: m.text })),
  )

  const tools = await createAgentTools(pack ?? repository)
  if (activeRun?.id !== runId || controller.signal.aborted || useApp.getState().repository !== repository) return
  const result = await runToolLoop({
    config,
    messages: toModelMessages(history),
    tools,
    instructions: askPrompt,
    signal: controller.signal,
    onTextDelta: (text) => {
      if (activeRun?.id !== runId) return
      patchMessage(repoKey, assistantId, (m) => ({ ...m, text: m.text + text }))
    },
    onToolCall: (record) => {
      if (activeRun?.id !== runId) return
      patchMessage(repoKey, assistantId, (m) => {
        const rest = m.toolCalls.filter((t) => t.id !== record.id)
        return { ...m, toolCalls: [...rest, record] }
      })
    },
  })

  // 迟到响应只写入发起时的 repoKey 会话，绝不污染切换后的新会话。
  const status: ByokMessage['status'] = result.error?.code === 'aborted'
    ? 'interrupted'
    : result.error
      ? 'error'
      : 'done'
  patchMessage(repoKey, assistantId, (m) => ({
    ...m,
    text: result.text || m.text,
    status,
    toolCalls: result.toolCalls.length > 0 ? result.toolCalls : m.toolCalls,
    citations: toAskCitations(result.citations, `byok:${assistantId}`),
    evidence: Object.keys(result.evidence ?? {}).length > 0 ? result.evidence : m.evidence,
    ...(result.error ? { errorCode: result.error.code } : {}),
    ...(limitNoteText(result.limitReached) ? { limitNote: limitNoteText(result.limitReached) } : {}),
  }))
  if (activeRun?.id === runId) activeRun = null
}

function stop() {
  activeRun?.controller.abort()
}

function newSession(repoKey: string) {
  if (activeRun?.repoKey === repoKey) {
    stop()
    activeRun = null
  }
  sessions.set(repoKey, { messages: [] })
  emit()
}

function retry(repoKey: string, messageId: string) {
  const session = sessions.get(repoKey)
  if (!session) return
  const idx = session.messages.findIndex((m) => m.id === messageId)
  if (idx < 1) return
  const prompt = session.messages[idx - 1]?.text
  if (!prompt) return
  void startRun(repoKey, prompt, messageId)
}

export function ByokMode({ modeControls }: { modeControls: ReactNode }) {
  useSyncExternalStore(subscribe, getSnapshot)
  const config = useSyncExternalStore(subscribeConfig, getConfigSnapshot)
  const repoId = useApp((s) => s.repoId)
  const repository = useApp((s) => s.repository)
  const pack = useApp((s) => s.pack)
  const askSeed = useApp((s) => s.askSeed)
  const clearAskSeed = useApp((s) => s.clearAskSeed)
  const selectedModuleId = useApp((s) => s.selectedModuleId)
  const sourceTarget = useApp((s) => s.sourceTarget)
  const commit = repository?.repo.version ?? ''
  const repoKey = `${repoId}@${commit}`
  const inputRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [settingsOpen, setSettingsOpen] = useState(!isConfigReady(config))

  const session = getSession(repoKey)
  const streaming = session.messages.some((m) => m.role === 'assistant' && m.status === 'streaming')
  const ready = isConfigReady(config)
  const [pane, setPane] = useState<'session' | 'reco'>('session')

  const questions = useMemo(
    () => recommendedQuestions({ pack, repository, moduleId: selectedModuleId ?? undefined, filePath: sourceTarget?.path }),
    [pack, repository, selectedModuleId, sourceTarget?.path],
  )
  const lastAssistant = useMemo(() => [...session.messages].reverse().find((m) => m.role === 'assistant'), [session.messages])
  const railItems = useMemo<RailEvidence[]>(() => {
    const map = lastAssistant?.evidence
    if (!map || !lastAssistant) return []
    const origin = new Map<string, string>()
    for (const t of lastAssistant.toolCalls) for (const id of t.evidenceIds ?? []) if (!origin.has(id)) origin.set(id, t.toolName)
    return Object.entries(map).map(([id, cite]) => {
      const issues = validateCitation(cite, `rail:${id}`)
      return { id, cite, origin: origin.get(id) ?? '工具证据', ok: issues.length === 0, issueText: issues.join('；') }
    })
  }, [lastAssistant, repository])
  const providerHost = useMemo(() => {
    const url = ready ? config?.baseUrl ?? '' : ''
    if (!url) return '未配置'
    try {
      return new URL(url).host
    } catch {
      return '地址无效'
    }
  }, [config, ready])

  useEffect(() => {
    if (activeRun && activeRun.repoKey !== repoKey) {
      activeRun.controller.abort()
      activeRun = null
    }
  }, [repoKey])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [session.messages[session.messages.length - 1]?.text, session.messages.length, repoKey])

  // 带入的提问种子：默认只填入输入框；auto 且配置就绪时直接发起真实请求（点击推荐提问即取证回答）。
  useEffect(() => {
    if (!askSeed || askSeed.mode !== 'byok') return
    const seed = askSeed.question
    const auto = askSeed.auto
    clearAskSeed()
    if (inputRef.current) inputRef.current.value = seed
    if (auto && ready && !streaming && isConfigReady(config)) {
      setPane('session')
      void startRun(repoKey, seed)
      if (inputRef.current) inputRef.current.value = ''
    }
  }, [askSeed, clearAskSeed, config, ready, repoKey, streaming])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const value = inputRef.current?.value.trim() ?? ''
    if (!value || streaming || !ready) return
    void startRun(repoKey, value)
    if (inputRef.current) inputRef.current.value = ''
  }

  return (
    <div className="ask-view ask-view-3col">
      <aside className="ask-sessions">
        <AskPaneTabs pane={pane} onChange={setPane} sessionLabel="会话对话" recoCount={questions.length} />
        {pane === 'session' ? (
          <>
            <button
              className="ask-new-btn"
              type="button"
              onClick={() => {
                newSession(repoKey)
                if (inputRef.current) inputRef.current.value = ''
              }}
            >
              ＋ 新会话
            </button>
            <h3 className="ask-side-heading">当前会话</h3>
            <div className="ask-session-list">
              <button type="button" className="ask-session-item active" data-session-id={repoKey}
                onClick={() => scrollRef.current?.focus()}>
                <span className="ask-session-title">{session.messages[0]?.text || '新会话'}</span>
              </button>
            </div>
            <p className="ask-sessions-hint">
              {ready ? 'Key 仅存页面内存，刷新即清除。' : '连接服务商后即可发送问题。'}
            </p>
            <h3 className="ask-side-heading">推荐提问</h3>
            <AskQuickChips questions={questions} mode="byok" ready={ready} />
          </>
        ) : (
          <RecommendedPane
            questions={questions}
            mode="byok"
            ready={ready}
            hint={ready ? '点击即在当前会话发起真实取证请求，会调用你填写的服务商。' : '未配置 Key：点击只会把问题填入输入框，不会发送任何请求。'}
          />
        )}
      </aside>

      <section className="ask-main">
        {modeControls}
        <header className="ask-header">
          <h2>仓库问答</h2>
          <span className="ask-mock-badge" title="浏览器直连你填写的服务商；工具只读，引用经证据校验。">
            BYOK Agent · 直连你的服务商
          </span>
        </header>

        <div className="ask-messages" ref={scrollRef} tabIndex={-1} aria-label="当前会话消息">
          {session.messages.length === 0 && (
            <div className="ask-empty">
              <h3>{ready ? '问一个关于这个仓库的问题' : '先配置你的模型服务'}</h3>
              <p>Agent 会自主调用本地只读工具取证，回答附可点击引用；源码片段会发送到你填写的服务商。</p>
              {repository && !pack && (
                <p>免费结构模式只提供真实文件、符号、源码和文件级依赖；语义模块卡与架构工具会返回 semantic_unavailable。</p>
              )}
            </div>
          )}
          {session.messages.map((m) => (
            <div key={m.id} className={`ask-msg ${m.role}`} data-status={m.status}>
              <div className="ask-msg-role">{m.role === 'user' ? '你' : '助手'}</div>
              {m.role === 'assistant' && m.toolCalls.length > 0 && (
                <div className="ask-tools">
                  {m.toolCalls.map((t) => (
                    <div key={t.id} className="ask-tool" data-status={t.status} data-tool-name={t.toolName}>
                      <span className="ask-tool-name mono">{t.toolName}</span>
                      <span className="ask-tool-input" title={t.inputSummary}>{t.inputSummary}</span>
                      <span className={`ask-tool-status ${t.status}`}>{TOOL_STATUS_LABEL[t.status]}</span>
                      {t.evidenceIds && t.evidenceIds.length > 0 && (
                        <span className="ask-tool-evidence">{t.evidenceIds.join(' ')}</span>
                      )}
                      {t.errorCode && <span className="ask-tool-error">{t.errorCode}</span>}
                    </div>
                  ))}
                </div>
              )}
              <div className="ask-msg-text">
                {m.text}
                {m.status === 'streaming' && <span className="ask-cursor" aria-hidden />}
              </div>
              {m.limitNote && <p className="ask-limit-note">{m.limitNote}</p>}
              {m.status === 'interrupted' && <p className="ask-limit-note">已停止生成。</p>}
              {m.citations.length > 0 && (
                <div className="ask-citations">
                  {m.citations.map((c, i) =>
                    c.issues.length === 0 ? (
                      <button
                        key={i}
                        type="button"
                        className="cite-chip"
                        title={`已验证引用 · 点击定位源码\n${c.cite.anchor ?? ''}`}
                        onClick={() => openCitation(c.cite, `byok:${m.id}#${i}`)}
                      >
                        <span className="cite-path">{citationLabel(c.cite)}</span>
                      </button>
                    ) : (
                      <p key={i} className="ask-cite-degraded">{c.issues.join('；')}</p>
                    ),
                  )}
                </div>
              )}
              {m.status === 'error' && (
                <div className="ask-error">
                  <p>{agentErrorText(m.errorCode)}</p>
                  <button className="ask-retry-btn" type="button" onClick={() => retry(repoKey, m.id)}>重试</button>
                </div>
              )}
              {m.role === 'assistant' && m.status === 'done' && (
                <AskExplore citations={m.citations} context={`byok:${m.id}`} />
              )}
            </div>
          ))}
        </div>

        <form className="ask-input" onSubmit={submit}>
          <input
            ref={inputRef}
            className="ask-input-field"
            type="text"
            placeholder={ready ? '输入问题（BYOK 真实模型，引用可溯源）' : '请先在 BYOK 设置中填写配置'}
            aria-label="问题输入框"
            disabled={!ready}
          />
          {streaming ? (
            <button className="ask-send-btn stop" type="button" onClick={stop}>停止</button>
          ) : (
            <button className="ask-send-btn" type="submit" disabled={!ready}>发送</button>
          )}
        </form>
      </section>

      <AskEvidenceRail
        items={railItems}
        toolCount={lastAssistant?.toolCalls.length ?? 0}
        statusTitle="本次运行"
        statusLines={[
          { label: '服务商', value: providerHost },
          { label: '模型', value: ready ? config?.model ?? '—' : '未配置' },
          { label: '工具调用', value: String(lastAssistant?.toolCalls.length ?? 0) },
          { label: '已校验引用', value: String((lastAssistant?.citations ?? []).filter((c) => c.issues.length === 0).length) },
        ]}
        footnote="Key 只存页面内存；请求只发往你填写的 Base URL；工具全部只读，引用逐条校验后才显示。"
      >
        <section className="ask-rail-card ask-model-settings">
          <button className="ask-new-btn ask-settings-toggle" type="button" aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen((open) => !open)}>
            <span>BYOK 设置</span><span>{settingsOpen ? '收起' : '展开'}</span>
          </button>
          {settingsOpen && (
            <div className="ask-settings-wrap">
              <AgentSettings onSaved={() => setSettingsOpen(false)} />
            </div>
          )}
        </section>
      </AskEvidenceRail>
    </div>
  )
}
