import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react'
import { citationLabel, useApp } from '../../store'
import { openCitation } from '../../lib/askCitations'
import { AskEvidenceRail, AskExplore, AskPaneTabs, AskQuickChips, RecommendedPane, type RailEvidence } from './AskRail'
import { recommendedQuestions } from '../../lib/ask/recommended'
import {
  getPlatformSnapshot,
  loadPlatform,
  platformDeleteSession,
  platformErrorText,
  platformNewSession,
  platformRenameSession,
  platformRepoUnsupported,
  platformRetry,
  platformSelectSession,
  platformSend,
  subscribePlatform,
} from '../../lib/ask/platformChat'

// V1.0 QCA-LIVE-1：平台问答模式（问答页第三个入口，恢复 UI-3 撤掉的 QCA 路径）。
// 请求只发往站点同源 Function，Key/PAT 不经过浏览器；未登录或仓库不在平台工件目录时不发送任何请求。
// 本模式失败绝不自动回退 BYOK，也不自动重发消耗站点额度的请求。

// 平台身份由站点自己的 Qoder OAuth 入口取得（未登录时 /api/chat/* 一律 401）。只给跳转，不做匿名通道。
const PLATFORM_LOGIN_HREF = '/__qoder_auth/start?return_path=%2F'

function PlatformLoginLink({ compact = false }: { compact?: boolean }) {
  return (
    <a
      className={`ask-login-link${compact ? ' compact' : ''}`}
      href={PLATFORM_LOGIN_HREF}
      title="跳转到 qoder.cn 完成授权，登录后自动回到本站。账号需是站点所有者的 Qoder 账户，回答消耗该账户的 QCA 额度。"
    >
      用 Qoder 账户登录
    </a>
  )
}

export function PlatformMode({ modeControls }: { modeControls: ReactNode }) {
  const snap = useSyncExternalStore(subscribePlatform, getPlatformSnapshot)
  const repoId = useApp((s) => s.repoId)
  const repository = useApp((s) => s.repository)
  const pack = useApp((s) => s.pack)
  const askSeed = useApp((s) => s.askSeed)
  const clearAskSeed = useApp((s) => s.clearAskSeed)
  const selectedModuleId = useApp((s) => s.selectedModuleId)
  const sourceTarget = useApp((s) => s.sourceTarget)
  const inputRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [pane, setPane] = useState<'session' | 'reco'>('session')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const unsupported = platformRepoUnsupported(snap)
  const blocked = snap.needsLogin || unsupported
  const active = snap.sessions.find((s) => s.id === snap.activeId) ?? snap.sessions[0]
  const streaming = active?.messages.some((m) => m.role === 'assistant' && m.status === 'streaming') ?? false
  const sendable = !blocked && !snap.loading && Boolean(active)

  const questions = useMemo(
    () => recommendedQuestions({ pack, repository, moduleId: selectedModuleId ?? undefined, filePath: sourceTarget?.path }),
    [pack, repository, selectedModuleId, sourceTarget?.path],
  )
  const lastAssistant = useMemo(
    () => [...(active?.messages ?? [])].reverse().find((m) => m.role === 'assistant'),
    [active?.messages],
  )
  const railItems = useMemo<RailEvidence[]>(() => {
    if (!lastAssistant) return []
    return (lastAssistant.citations ?? []).map((c, i) => ({
      id: `${i + 1}`,
      cite: c.cite,
      origin: '平台回答引用',
      ok: c.issues.length === 0,
      issueText: c.issues.join('；'),
    }))
  }, [lastAssistant])

  useEffect(() => {
    setEditingId(null)
    setPendingDelete(null)
    if (repoId) void loadPlatform(repoId)
  }, [repoId])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [active?.messages[active?.messages.length - 1]?.text, active?.messages.length, repoId])

  // 带入的提问种子只填入输入框：平台问答消耗站点额度，必须等用户自己按发送。
  useEffect(() => {
    if (!askSeed || askSeed.mode !== 'qca') return
    const seed = askSeed.question
    clearAskSeed()
    if (inputRef.current) inputRef.current.value = seed
  }, [askSeed, clearAskSeed])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const value = inputRef.current?.value.trim() ?? ''
    if (!value || streaming || !sendable || !active) return
    platformSend(value)
    if (inputRef.current) inputRef.current.value = ''
  }

  // PLAT-SESS-1：改名/删除只在服务端确认成功后才改本地列表；失败文案来自快照的 actionError。
  const commitRename = async (id: string) => {
    setBusyId(id)
    if (await platformRenameSession(id, draft)) setEditingId(null)
    setBusyId(null)
  }

  const remove = async (id: string) => {
    setBusyId(id)
    await platformDeleteSession(id)
    setBusyId(null)
    setPendingDelete(null)
  }

  return (
    <div className="ask-view ask-view-3col">
      <aside className="ask-sessions">
        <AskPaneTabs pane={pane} onChange={setPane} sessionLabel="会话对话" recoCount={questions.length} />
        {pane === 'session' ? (
          <>
            <button className="ask-new-btn" type="button" disabled={blocked} onClick={platformNewSession}>
              ＋ 新会话
            </button>
            <h3 className="ask-side-heading">平台会话</h3>
            <div className="ask-session-list">
              {snap.sessions.map((s) => {
                const busy = busyId === s.id
                const rowStreaming = s.messages.some((m) => m.status === 'streaming')
                if (editingId === s.id) {
                  return (
                    <form
                      key={s.id}
                      className="ask-session-item ask-session-rename"
                      onSubmit={(e) => {
                        e.preventDefault()
                        void commitRename(s.id)
                      }}
                    >
                      <input
                        className="ask-session-rename-input"
                        aria-label="会话标题"
                        value={draft}
                        maxLength={200}
                        autoFocus
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setEditingId(null)
                        }}
                      />
                      <button className="ask-session-act primary" type="submit" disabled={busy || !draft.trim()}>保存</button>
                      <button className="ask-session-act" type="button" onClick={() => setEditingId(null)}>取消</button>
                    </form>
                  )
                }
                if (pendingDelete === s.id) {
                  return (
                    <div key={s.id} className="ask-session-item ask-session-confirm" role="alert">
                      <span>删除后这条会话与它的消息、引用记录都不可恢复。</span>
                      <span className="ask-session-confirm-actions">
                        <button className="ask-session-act danger" type="button" disabled={busy} onClick={() => void remove(s.id)}>确认删除</button>
                        <button className="ask-session-act" type="button" onClick={() => setPendingDelete(null)}>取消</button>
                      </span>
                    </div>
                  )
                }
                return (
                  <div
                    key={s.id}
                    data-session-id={s.id}
                    className={`ask-session-item${s.id === snap.activeId ? ' active' : ''}`}
                    onClick={() => platformSelectSession(s.id)}
                  >
                    <button type="button" className="ask-session-open" onClick={(e) => {
                      e.stopPropagation()
                      platformSelectSession(s.id)
                    }}>
                      <span className="ask-session-title">{s.title || '新会话'}</span>
                      {rowStreaming && <span className="ask-session-dot" aria-label="流式进行中" />}
                    </button>
                    <button
                      type="button"
                      className="ask-session-act icon"
                      title="重命名"
                      disabled={busy}
                      onClick={(e) => {
                        e.stopPropagation()
                        setPendingDelete(null)
                        setDraft(s.title || '')
                        setEditingId(s.id)
                      }}
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      className="ask-session-act icon danger"
                      title={rowStreaming ? '这条会话还有回复在进行，等结束再删除' : '删除这条会话'}
                      disabled={busy || rowStreaming}
                      onClick={(e) => {
                        e.stopPropagation()
                        setEditingId(null)
                        setPendingDelete(s.id)
                      }}
                    >
                      ✕
                    </button>
                  </div>
                )
              })}
            </div>
            {snap.actionError && <p className="ask-side-error" role="alert">{snap.actionError}</p>}
            <p className="ask-sessions-hint">
              {snap.needsLogin ? (
                <>
                  未检测到平台身份：登录后会话才会保存。{' '}
                  <PlatformLoginLink compact />
                </>
              ) : (
                '会话由站点数据库保存，登录同一 Qoder 账户可继续。✎ 改名，✕ 删除（删除后不可恢复）。'
              )}
            </p>
            <h3 className="ask-side-heading">推荐提问</h3>
            <AskQuickChips questions={questions} mode="qca" ready={sendable} />
          </>
        ) : (
          <RecommendedPane
            questions={questions}
            mode="qca"
            ready={sendable}
            hint="点击只把问题填入输入框；按发送才会调用站点的云端 Agent。"
          />
        )}
      </aside>

      <section className="ask-main">
        {modeControls}
        <header className="ask-header">
          <h2>仓库问答</h2>
          <span
            className="ask-mock-badge"
            title="站点 Function 代你调用 Qoder 云端 Agent（QCA）。需要已登录的 Qoder 身份，回答消耗站点账户的 QCA 额度。"
          >
            平台问答 · Qoder 云端 Agent
          </span>
        </header>

        <div className="ask-messages" ref={scrollRef} tabIndex={-1} aria-label="平台会话消息">
          {!active || active.messages.length === 0 ? (
            <div className="ask-empty">
              {snap.needsLogin ? (
                <>
                  <h3>平台问答需要登录 Qoder 账户</h3>
                  <p>未登录时站点服务对这些请求返回 401，这里不会自动改用别的通道。想免登录提问请用「自带模型」模式，费用由你的服务商结算。</p>
                  <PlatformLoginLink />
                </>
              ) : unsupported ? (
                <>
                  <h3>这个仓库不在平台工件目录里</h3>
                  <p>
                    平台问答覆盖站点内置的 {snap.catalog?.length ?? 0} 个仓库
                    {snap.catalog && snap.catalog.length > 0 ? `（${snap.catalog.join('、')}）` : ''}。
                    导入的陌生仓库请改用「自带模型」模式，或先把结构工件接入站点 Function。
                  </p>
                </>
              ) : (
                <>
                  <h3>问一个关于这个仓库的问题</h3>
                  <p>回答由站点的 Qoder 云端 Agent 生成，引用按当前仓库版本逐条校验后才可点击；发送会消耗站点账户的额度。</p>
                </>
              )}
            </div>
          ) : (
            active.messages.map((m) => (
              <div key={m.id} className={`ask-msg ${m.role}`} data-status={m.status}>
                <div className="ask-msg-role">{m.role === 'user' ? '你' : '助手'}</div>
                <div className="ask-msg-text">
                  {m.text}
                  {m.status === 'streaming' && <span className="ask-cursor" aria-hidden />}
                </div>
                {(m.citations?.length ?? 0) > 0 && (
                  <div className="ask-citations">
                    {m.citations!.map((c, i) =>
                      c.issues.length === 0 ? (
                        <button
                          key={i}
                          type="button"
                          className="cite-chip"
                          title={`已验证引用 · 点击定位源码\n${c.cite.anchor ?? ''}`}
                          onClick={() => openCitation(c.cite, `platform:${m.id}#${i}`)}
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
                    <p>{platformErrorText(m.errorCode)}</p>
                    <button className="ask-retry-btn" type="button" onClick={() => platformRetry(active.id, m.id)}>重试</button>
                  </div>
                )}
                {m.role === 'assistant' && m.status === 'done' && (
                  <AskExplore citations={m.citations ?? []} context={`platform:${m.id}`} />
                )}
              </div>
            ))
          )}
        </div>

        <form className="ask-input" onSubmit={submit}>
          <input
            ref={inputRef}
            className="ask-input-field"
            type="text"
            placeholder={
              snap.needsLogin ? '请先登录 Qoder 账户后再使用平台问答'
                : unsupported ? '该仓库暂无平台侧工件，请改用自带模型模式'
                  : '输入问题（站点云端 Agent · 消耗站点额度）'
            }
            aria-label="问题输入框"
            disabled={!sendable}
          />
          <button className="ask-send-btn" type="submit" disabled={!sendable || streaming}>
            {snap.loading ? '加载中…' : streaming ? '回复中…' : '发送'}
          </button>
        </form>
      </section>

      <AskEvidenceRail
        items={railItems}
        toolCount={0}
        statusTitle="本次运行"
        statusLines={[
          { label: '平台身份', value: snap.needsLogin ? '未登录（401）' : snap.activeId ? '已识别' : '未确定' },
          { label: '工件目录', value: snap.catalog ? `${snap.catalog.length} 个仓库` : '未取到' },
          { label: '已校验引用', value: String((lastAssistant?.citations ?? []).filter((c) => c.issues.length === 0).length) },
        ]}
        footnote="请求只发往本站同源的 Function；PAT 只在服务端读取，不进浏览器。未登录或仓库不在目录时不发送任何请求，失败也不会改用别的通道。"
      />
    </div>
  )
}
