import { useMemo, useState } from 'react'
import { citationLabel, useApp } from '../../store'
import { getExamples } from '../../data/exampleConversations'
import { openCitation, toAskCitations } from '../../lib/askCitations'
import { recommendedQuestions } from '../../lib/ask/recommended'
import { getConfigSnapshot, isConfigReady } from '../../lib/agent/session'
import { AskEvidenceRail, AskPaneTabs, AskQuickChips, RecommendedPane, type RailEvidence } from './AskRail'

// 示例模式（V0.3A B3，默认）：无 Key、零联网，展示 curated-example 预置问答。
// 引用展示前逐条 checkCitation，点击走既有源码跳转；不冒充 QCA 或实时 Agent。
// V1.0 UI-2：三栏（示例列表 / 对话 / 证据轨道），「推荐提问」标签带入 BYOK 真实取证。

export function ExampleMode() {
  const repoId = useApp((s) => s.repoId)
  const pack = useApp((s) => s.pack)
  const repository = useApp((s) => s.repository)
  const selectedModuleId = useApp((s) => s.selectedModuleId)
  const examples = getExamples(repoId)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pane, setPane] = useState<'session' | 'reco'>('session')
  const active = examples.find((c) => c.id === selectedId) ?? examples[0]

  const byokReady = isConfigReady(getConfigSnapshot())
  const questions = useMemo(
    () => recommendedQuestions({ pack, repository, moduleId: selectedModuleId ?? undefined }),
    [pack, repository, selectedModuleId],
  )

  const railItems = useMemo<RailEvidence[]>(() => {
    if (!active) return []
    const rows: RailEvidence[] = []
    active.turns.forEach((turn, ti) => {
      toAskCitations(turn.citations, `rail:example:${active.id}:${ti}`).forEach((c, ci) => {
        rows.push({
          id: `E${String(rows.length + 1).padStart(2, '0')}`,
          cite: c.cite,
          origin: `第 ${ti + 1} 轮回答`,
          ok: c.issues.length === 0,
          issueText: c.issues.join('；'),
        })
      })
    })
    return rows
  }, [active])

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
                  onClick={() => setSelectedId(c.id)}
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
            mode="byok"
            ready={byokReady}
            hint={byokReady ? '点击后切到 BYOK 并直接发起真实取证请求。' : '未配置 Key：点击后只会在 BYOK 输入框里填好问题。'}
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
          {active && (
            <div className="ask-example-foot">
              <AskQuickChips questions={questions} mode="byok" ready={byokReady} />
              <p className="ask-example-note">
                示例为静态预置问答；想继续追问，切到上方「推荐提问」或「BYOK Agent」标签，由你的服务商真实取证回答。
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
