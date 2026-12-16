import type { ReactNode } from 'react'
import type { Citation } from '@schema'
import { citationLabel, useApp, type AskViewMode } from '../../store'
import { openCitation, validateCitation, type AskCitation } from '../../lib/askCitations'
import type { RecommendedQuestion } from '../../lib/ask/recommended'
import { CodeIcon, CompassIcon, InfoIcon, LocateIcon, MapIcon, PlayIcon, ShieldIcon } from '../Icons'

// 问答三栏共用的侧栏件（V1.0 UI-2）。
// 左栏双标签「会话对话 / 推荐提问」；右栏证据轨道只渲染工具真实返回的 file:line，缺失时给诚实空态。

export function AskPaneTabs({ pane, onChange, sessionLabel, recoCount }: { pane: 'session' | 'reco'; onChange: (p: 'session' | 'reco') => void; sessionLabel: string; recoCount: number }) {
  return (
    <div className="ask-pane-tabs" role="tablist" aria-label="侧栏内容">
      <button type="button" role="tab" aria-selected={pane === 'session'} className={`ask-pane-tab${pane === 'session' ? ' active' : ''}`} onClick={() => onChange('session')}>
        {sessionLabel}
      </button>
      <button type="button" role="tab" aria-selected={pane === 'reco'} className={`ask-pane-tab${pane === 'reco' ? ' active' : ''}`} onClick={() => onChange('reco')}>
        推荐提问 <span className="cnt">{recoCount}</span>
      </button>
    </div>
  )
}

export function RecommendedPane({
  questions,
  mode,
  ready,
  hint,
  onAsk,
}: {
  questions: RecommendedQuestion[]
  mode: AskViewMode
  ready: boolean
  hint: string
  onAsk?: (q: RecommendedQuestion) => void
}) {
  const askQuestion = useApp((s) => s.askQuestion)
  const fire = (q: RecommendedQuestion) => {
    if (onAsk) onAsk(q)
    else askQuestion(q.text, { mode, auto: mode === 'byok' && ready })
  }
  return (
    <div className="ask-reco-list">
      {questions.map((q) => (
        <button
          key={q.id}
          type="button"
          className="ask-reco-item"
          title={`依据：${q.basis}`}
          onClick={() => fire(q)}
        >
          <span className="ask-reco-text">{q.text}</span>
          <span className="ask-reco-basis">{q.basis}</span>
        </button>
      ))}
      <p className="ask-reco-note">{hint}</p>
    </div>
  )
}

export function AskQuickChips({ questions, mode, ready, onAsk }: { questions: RecommendedQuestion[]; mode: AskViewMode; ready: boolean; onAsk?: (q: RecommendedQuestion) => void }) {
  const askQuestion = useApp((s) => s.askQuestion)
  if (questions.length === 0) return null
  const fire = (q: RecommendedQuestion) => {
    if (onAsk) onAsk(q)
    else askQuestion(q.text, { mode, auto: mode === 'byok' && ready })
  }
  return (
    <div className="ask-quick" aria-label="推荐提问">
      {questions.slice(0, 3).map((q) => (
        <button key={q.id} type="button" className="ask-quick-chip" title={q.text} onClick={() => fire(q)}>
          <CompassIcon /> {q.text.length > 26 ? `${q.text.slice(0, 26)}…` : q.text}
        </button>
      ))}
    </div>
  )
}

export interface RailEvidence {
  id: string
  cite: Citation
  origin: string
  ok: boolean
  issueText?: string
}

export function AskExplore({ citations, context }: { citations: readonly AskCitation[]; context: string }) {
  const setView = useApp((s) => s.setView)
  // 会话中可能保留着切仓前的消息。探索入口只采用当前仓库仍可定位的引用。
  const source = citations.find(({ cite, issues }) => issues.length === 0 && validateCitation(cite, context).length === 0)
  const note = source
    ? '这条回答附有可定位的源码引用。'
    : citations.length ? '这条回答的引用未通过当前仓库校验。' : '这条回答未附源码引用。'
  return (
    <>
      <p className={`ask-trace-note${source ? ' available' : ''}`}>
        {source ? <ShieldIcon /> : <InfoIcon />} {note}
      </p>
      <div className="ask-explore">
        <strong>继续探索</strong>
        <div className="ask-explore-actions">
          <button type="button" className="ask-explore-link" onClick={() => setView('map')}><MapIcon />学习地图</button>
          <button type="button" className="ask-explore-link" onClick={() => setView('demo')}><PlayIcon />动态演示</button>
          <button
            type="button"
            className="ask-explore-link"
            disabled={!source}
            title={source ? citationLabel(source.cite) : note}
            onClick={() => source && openCitation(source.cite, context)}
          >
            <CodeIcon />查看源码
          </button>
        </div>
      </div>
    </>
  )
}

export function AskEvidenceRail({
  items,
  toolCount,
  statusTitle,
  statusLines,
  footnote,
  children,
}: {
  items: RailEvidence[]
  toolCount: number
  statusTitle: string
  statusLines: { label: string; value: string }[]
  footnote: string
  children?: ReactNode
}) {
  return (
    <aside className="ask-rail" aria-label="证据与模型设置">
      <section className="ask-rail-card">
        <h3 className="ask-rail-title">
          <LocateIcon /> 证据 / 源码溯源 <span className="ask-rail-cnt">{items.length} 条</span>
        </h3>
        {items.length === 0 ? (
          <p className="ask-rail-empty">
            {toolCount > 0 ? '本次工具调用没有返回可定位的源码。' : '当前对话暂无源码引用。'}
          </p>
        ) : (
          <ul className="ask-evidence-list">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="ask-evidence-item"
                  disabled={!item.ok}
                  title={item.ok ? `查看源码 · ${citationLabel(item.cite)}\n${item.cite.anchor ?? ''}` : item.issueText}
                  onClick={() => openCitation(item.cite, `rail:${item.id}`)}
                >
                  <span className="ask-evidence-id mono">{item.id}</span>
                  <span className="ask-evidence-path">{item.cite.path}</span>
                  <span className="ask-evidence-range">L{item.cite.startLine}{item.cite.endLine !== item.cite.startLine && `–L${item.cite.endLine}`}</span>
                </button>
                {item.ok && item.cite.anchor && <code className="ask-evidence-anchor">{item.cite.anchor}</code>}
                <small className="ask-evidence-origin">{item.origin}</small>
                {!item.ok && <p className="ask-cite-degraded">{item.issueText ?? '引用未通过校验'}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="ask-rail-card">
        <h3 className="ask-rail-title">
          <ShieldIcon /> {statusTitle}
        </h3>
        <dl className="ask-rail-kv">
          {statusLines.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd className="mono">{row.value}</dd>
            </div>
          ))}
        </dl>
        <p className="ask-rail-note">{footnote}</p>
      </section>

      {children}
    </aside>
  )
}
