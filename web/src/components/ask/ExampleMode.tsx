import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { citationLabel, useApp } from '../../store'
import { getExamples } from '../../data/exampleConversations'
import { openCitation, toAskCitations } from '../../lib/askCitations'
import { recommendedQuestions, type RecommendedQuestion } from '../../lib/ask/recommended'
import { matchExampleTurn, type ExampleTurnMatch } from '../../lib/ask/exampleMatch'
import { getConfigSnapshot, isConfigReady } from '../../lib/agent/session'
import { AskEvidenceRail, AskExplore, AskPaneTabs, AskQuickChips, RecommendedPane, type RailEvidence } from './AskRail'

// 示例模式（V0.3A B3，默认）：无 Key、零联网，展示 curated-example 预置问答。
// 引用展示前逐条 checkCitation，点击走既有源码跳转；不冒充 QCA 或实时 Agent。
// V1.0 UI-3：示例模式里点推荐提问不再切到 BYOK —— 先在 curated 示例中匹配真实答案并接成连续对话，
// 匹配不到就明说，并把「切到 BYOK」留成用户自己按的按钮（不自动切模式、不自动发请求）。

interface FollowUp {
  question: string
  match: ExampleTurnMatch | null
}

export function ExampleMode({ modeControls }: { modeControls: ReactNode }) {
  const repoId = useApp((s) => s.repoId)
  const pack = useApp((s) => s.pack)
  const repository = useApp((s) => s.repository)
  const selectedModuleId = useApp((s) => s.selectedModuleId)
  const examples = pack ? getExamples(repoId) : []
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pane, setPane] = useState<'session' | 'reco'>('session')
  const [followUps, setFollowUps] = useState<FollowUp[]>([])
  const [draft, setDraft] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const active = examples.find((c) => c.id === selectedId) ?? examples[0]
  const askQuestion = useApp((s) => s.askQuestion)

  const byokReady = isConfigReady(getConfigSnapshot())
  const questions = useMemo(
    () => pack ? recommendedQuestions({ pack, repository, moduleId: selectedModuleId ?? undefined }) : [],
    [pack, repository, selectedModuleId],
  )

  const appendQuestion = (question: string) => {
    setFollowUps((prev) => [...prev, { question, match: matchExampleTurn(question, examples) }])
    setPane('session')
  }
  const askInExample = (q: RecommendedQuestion) => appendQuestion(q.text)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const question = draft.trim()
    if (!question || !active) return
    appendQuestion(question)
    setDraft('')
  }

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = followUps.length > 0 ? el.scrollHeight : 0
  }, [active?.id, followUps.length])

  const railItems = useMemo<RailEvidence[]>(() => {
    const rows: RailEvidence[] = []
    const push = (raw: unknown, where: string, origin: string) => {
      toAskCitations(raw, where).forEach((c) => {
        rows.push({
          id: `E${String(rows.length + 1).padStart(2, '0')}`,
          cite: c.cite,
          origin,
          ok: c.issues.length === 0,
          issueText: c.issues.join('；'),
        })
      })
    }
    if (active) active.turns.forEach((turn, ti) => push(turn.citations, `rail:example:${active.id}:${ti}`, `第 ${ti + 1} 轮回答`))
    followUps.forEach((f, fi) => {
      if (!f.match) return
      push(f.match.citations, `rail:reco:${f.match.exampleId}:${f.match.turnIndex}`, `追问第 ${fi + 1} 轮`)
    })
    return rows
  }, [active, followUps, repository])

  return (
    <div className="ask-view ask-view-3col">
      <aside className="ask-sessions">
        <AskPaneTabs pane={pane} onChange={setPane} sessionLabel="会话对话" recoCount={questions.length} />
        {pane === 'session' ? (
          <>
            <h3 className="ask-side-heading">预置对话</h3>
            <div className="ask-session-list">
              {examples.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  data-example-id={c.id}
                  data-session-id={c.id}
                  aria-current={active?.id === c.id ? 'true' : undefined}
                  className={`ask-session-item${active?.id === c.id ? ' active' : ''}`}
                  onClick={() => {
                    setSelectedId(c.id)
                    setFollowUps([])
                    setDraft('')
                  }}
                >
                  <span className="ask-session-title">{c.title}</span>
                </button>
              ))}
            </div>
            <p className="ask-sessions-hint">{examples.length ? '对话来自预置示例，无需模型或 Key。' : '当前仓库暂无预置对话。'}</p>
            {questions.length > 0 && (
              <>
                <h3 className="ask-side-heading">推荐提问</h3>
                <AskQuickChips questions={questions} mode="example" ready={byokReady} onAsk={askInExample} />
              </>
            )}
          </>
        ) : (
          <RecommendedPane
            questions={questions}
            mode="example"
            ready={byokReady}
            onAsk={askInExample}
            hint={questions.length ? '点击问题可在当前对话查看匹配的示例回答。' : '当前仓库暂无示例提问。'}
          />
        )}
      </aside>

      <section className="ask-main">
        {modeControls}
        <header className="ask-header">
          <h2>仓库问答</h2>
          <span className="ask-mock-badge" title="curated-example：预置示例，引用真实源码，不调用任何模型。">
            示例对话 · curated-example
          </span>
        </header>

        <div className="ask-messages" ref={scrollRef}>
          {!active && (
            <div className="ask-empty">
              <h3>{pack ? '本仓库示例准备中' : '导入仓库暂无 curated 示例'}</h3>
              <p>{pack ? '已有示例的回答与引用可在左侧预置对话中查看。' : '示例问答只覆盖预置仓库。切换到 BYOK Agent 可针对当前仓库提问。'}</p>
            </div>
          )}
          {active?.turns.map((turn, ti) => {
            const citations = toAskCitations(turn.citations, `example:${active.id}:${ti}`)
            return (
              <div key={ti} className="ask-example-turn">
                <div className="ask-msg user" data-status="done">
                  <div className="ask-msg-role">你</div>
                  <div className="ask-msg-text">{turn.question}</div>
                </div>
                <div className="ask-msg assistant" data-status="done">
                  <div className="ask-msg-role">助手</div>
                  <div className="ask-msg-text">{turn.answer}</div>
                  {citations.length > 0 && (
                    <div className="ask-citations">
                      {citations.map((c, i) =>
                        c.issues.length === 0 ? (
                          <button
                            key={i}
                            type="button"
                            className="cite-chip"
                            title={`已验证引用 · 点击定位源码\n${c.cite.anchor ?? ''}`}
                            onClick={() => openCitation(c.cite, `example:${active.id}:${ti}#${i}`)}
                          >
                            <span className="cite-path">{citationLabel(c.cite)}</span>
                          </button>
                        ) : (
                          <p key={i} className="ask-cite-degraded">{c.issues.join('；')}</p>
                        ),
                      )}
                    </div>
                  )}
                  <AskExplore citations={citations} context={`example:${active.id}:${ti}`} />
                </div>
              </div>
            )
          })}
          {followUps.map((f, fi) => {
            const citations = f.match
              ? toAskCitations(f.match.citations, `reco:${f.match.exampleId}:${f.match.turnIndex}`)
              : []
            return (
              <div key={`reco-${fi}`} className="ask-example-turn ask-reco-turn">
                <div className="ask-msg user" data-status="done">
                  <div className="ask-msg-role">你</div>
                  <div className="ask-msg-text">{f.question}</div>
                </div>
                <div className="ask-msg assistant" data-status="done">
                  <div className="ask-msg-role">助手</div>
                  {f.match ? (
                    <>
                      <div className="ask-msg-text">{f.match.answer}</div>
                      <p className="ask-reco-source">
                        来自预置示例《{f.match.exampleTitle}》第 {f.match.turnIndex + 1} 轮 · curated-example，未调用任何模型。
                      </p>
                      {citations.length > 0 && (
                        <div className="ask-citations">
                          {citations.map((c, i) =>
                            c.issues.length === 0 ? (
                              <button
                                key={i}
                                type="button"
                                className="cite-chip"
                                title={`已验证引用 · 点击定位源码\n${c.cite.anchor ?? ''}`}
                                onClick={() => openCitation(c.cite, `reco:${f.match?.exampleId}:${f.match?.turnIndex}#${i}`)}
                              >
                                <span className="cite-path">{citationLabel(c.cite)}</span>
                              </button>
                            ) : (
                              <p key={i} className="ask-cite-degraded">{c.issues.join('；')}</p>
                            ),
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="ask-msg-text">
                        这条问题在 {repoId} 的 {examples.length} 条预置示例里没有对应答案，示例答案必须来自已写好的 curated 问答，我不编造。
                        要按真实源码取证回答，需要 BYOK 直连你自己的服务商。
                      </div>
                      <div className="ask-reco-actions">
                        <button type="button" className="btn btn-sm ask-reco-byok-btn" onClick={() => askQuestion(f.question, { mode: 'byok' })}>
                          填到 BYOK 输入框
                        </button>
                        <span className="ask-reco-actions-note">只填问题，不自动发送；Key 仅存页面内存。</span>
                      </div>
                    </>
                  )}
                  <AskExplore citations={citations} context={`example:follow-up:${fi}`} />
                </div>
              </div>
            )
          })}
        </div>
        {active && (
          <form className="ask-input" onSubmit={submit}>
            <input className="ask-input-field" type="text" value={draft} aria-label="示例追问"
              placeholder="继续提问，查找当前仓库的示例回答" onChange={(event) => setDraft(event.target.value)} />
            <button className="ask-send-btn" type="submit" disabled={!draft.trim()}>发送</button>
          </form>
        )}
      </section>

      <AskEvidenceRail
        items={railItems}
        toolCount={0}
        statusTitle="示例来源"
        statusLines={[
          { label: '数据源', value: 'curated-example' },
          { label: '示例对话', value: String(examples.length) },
          { label: '本例引用', value: String(railItems.length) },
          { label: '仓库文件', value: String(repository?.files.length ?? pack?.files.length ?? '未加载') },
        ]}
        footnote="示例回答来自本地预置对话。点击已校验的引用可查看当前版本的源码。"
      />
    </div>
  )
}
