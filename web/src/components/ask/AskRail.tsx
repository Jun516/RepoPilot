import type { Citation } from '@schema'
import { citationLabel, useApp } from '../../store'
import { openCitation } from '../../lib/askCitations'
import type { RecommendedQuestion } from '../../lib/ask/recommended'
import { CompassIcon, LocateIcon, ShieldIcon } from '../Icons'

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
  mode: 'example' | 'byok'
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

export function AskQuickChips({ questions, mode, ready, onAsk }: { questions: RecommendedQuestion[]; mode: 'example' | 'byok'; ready: boolean; onAsk?: (q: RecommendedQuestion) => void }) {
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

export function AskEvidenceRail({
  items,
  toolCount,
  statusTitle,
  statusLines,
  footnote,
}: {
  items: RailEvidence[]
  toolCount: number
  statusTitle: string
  statusLines: { label: string; value: string }[]
  footnote: string
}) {
  return (
    <aside className="ask-rail">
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

      <section className="ask-rail-card">
        <h3 className="ask-rail-title">
          <LocateIcon /> 证据轨道 <span className="ask-rail-cnt">{items.length}</span>
        </h3>
        {items.length === 0 ? (
          <p className="ask-rail-empty">
            {toolCount > 0 ? '本次工具调用没有返回可校验的 file:line。' : '还没有工具证据。发起提问后，Agent 每次只读工具返回的源码位置会按 E01… 出现在这里。'}
          </p>
        ) : (
          <ul className="ask-evidence-list">
            {items.map((item) =>
              item.ok ? (
                <li key={item.id}>
                  <button type="button" className="ask-evidence-item" title={`${item.cite.path}:${item.cite.startLine}-${item.cite.endLine}\n${item.cite.anchor ?? ''}`} onClick={() => openCitation(item.cite, `rail:${item.id}`)}>
                    <span className="ask-evidence-id mono">{item.id}</span>
                    <span className="ask-evidence-path">{citationLabel(item.cite)}</span>
                  </button>
                  <small>{item.origin}</small>
                </li>
              ) : (
                <li key={item.id}>
                  <p className="ask-cite-degraded">{item.issueText ?? '引用未通过校验'}</p>
                </li>
              ),
            )}
          </ul>
        )}
      </section>
    </aside>
  )
}
