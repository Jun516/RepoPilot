import { useMemo, useState } from 'react'
import { citationLabel, useApp } from '../../store'
import { getExamples } from '../../data/exampleConversations'
import { openCitation, toAskCitations } from '../../lib/askCitations'
import { recommendedQuestions, type RecommendedQuestion } from '../../lib/ask/recommended'
import { matchExampleTurn, type ExampleTurnMatch } from '../../lib/ask/exampleMatch'
import { getConfigSnapshot, isConfigReady } from '../../lib/agent/session'
import { AskEvidenceRail, AskPaneTabs, AskQuickChips, RecommendedPane, type RailEvidence } from './AskRail'

// 示例模式（V0.3A B3，默认）：无 Key、零联网，展示 curated-example 预置问答。
// 引用展示前逐条 checkCitation，点击走既有源码跳转；不冒充 QCA 或实时 Agent。
// V1.0 UI-3：示例模式里点推荐提问不再切到 BYOK —— 先在 curated 示例中匹配真实答案并接成连续对话，
// 匹配不到就明说，并把「切到 BYOK」留成用户自己按的按钮（不自动切模式、不自动发请求）。

interface FollowUp {
  question: string
  match: ExampleTurnMatch | null
}

export function ExampleMode() {
  const repoId = useApp((s) => s.repoId)
  const pack = useApp((s) => s.pack)
  const repository = useApp((s) => s.repository)
  const selectedModuleId = useApp((s) => s.selectedModuleId)
  const examples = getExamples(repoId)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pane, setPane] = useState<'session' | 'reco'>('session')
  const [followUps, setFollowUps] = useState<FollowUp[]>([])
  const active = examples.find((c) => c.id === selectedId) ?? examples[0]
  const askQuestion = useApp((s) => s.askQuestion)

  const byokReady = isConfigReady(getConfigSnapshot())
  const questions = useMemo(
    () => recommendedQuestions({ pack, repository, moduleId: selectedModuleId ?? undefined }),
    [pack, repository, selectedModuleId],
  )

  const askInExample = (q: RecommendedQuestion) => {
    setFollowUps((prev) => [...prev, { question: q.text, match: matchExampleTurn(q.text, examples) }])
    setPane('session')
  }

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
      push(f.match.citations, `rail:reco:${f.match.exampleId}:${f.match.turnIndex}`, `推荐提问第 ${fi + 1} 轮`)
    })
    return rows
  }, [active, followUps])

  if (!pack) {
    return (
      <div className="ask-view">
        <section className="ask-main">
          <div className="ask-empty">
            <h3>导入仓库暂无 curated 示例</h3>
            <p>示例问答只覆盖预置仓库。请切换到 BYOK Agent；它只会读取当前导入仓库的真实结构工件，不会伪造语义答案。</p>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="ask-view ask-view-3col">
      <aside className="ask-sessions">
        <AskPaneTabs pane={pane} onChange={setPane} sessionLabel="示例对话" recoCount={questions.length} />
        {pane === 'session' ? (
          <>
            <div className="ask-session-list">
              {examples.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  data-example-id={c.id}
                  className={`ask-session-item${active?.id === c.id ? ' active' : ''}`}
                  onClick={() => {
                    setSelectedId(c.id)
                    setFollowUps([])
                  }}
                >
                  <span className="ask-session-title">{c.title}</span>
                </button>
              ))}
            </div>
            <p className="ask-sessions-hint">示例对话来自真实工件与源码，非实时模型；无需 Key。</p>
          </>
        ) : (
          <RecommendedPane
            questions={questions}
            mode="example"
            ready={byokReady}
            onAsk={askInExample}
            hint="点击后在当前示例对话里接着回答：命中预置示例就用它的真实答案与引用，未命中会如实说明。"
          />
        )}
      </aside>

      <section className="ask-main">
        <header className="ask-header">
          <h2>仓库问答</h2>
          <span className="ask-mock-badge" title="curated-example：预置示例，引用真实源码，不调用任何模型。">
            示例对话 · curated-example
          </span>
        </header>

        <div className="ask-messages">
          {!active && (
            <div className="ask-empty">
              <h3>本仓库示例准备中</h3>
              <p>示例库覆盖 zustand / httpie / fastify / preact，引用均可点击定位源码。</p>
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
                </div>
              </div>
            )
          })}
          {active && (
            <div className="ask-example-foot">
              <AskQuickChips questions={questions} mode="example" ready={byokReady} onAsk={askInExample} />
              <p className="ask-example-note">
                示例为静态预置问答；上方「推荐提问」会接着在当前对话里给出对应的示例答案，需要真实取证时再切到「BYOK Agent」。
              </p>
            </div>
          )}
        </div>
      </section>

      <AskEvidenceRail
        items={railItems}
        toolCount={0}
        statusTitle="示例来源"
        statusLines={[
          { label: '数据源', value: 'curated-example' },
          { label: '示例对话', value: String(examples.length) },
          { label: '本例引用', value: String(railItems.length) },
          { label: '真实文件', value: String(repository?.files.length ?? pack.files.length) },
        ]}
        footnote="示例问答为手工预置（generator.semantic 标注来源），每条引用都逐条校验源码行区间后才显示；不调用任何模型。"
      />
    </div>
  )
}
