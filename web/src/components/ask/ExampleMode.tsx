import { useState } from 'react'
import { citationLabel, useApp } from '../../store'
import { getExamples } from '../../data/exampleConversations'
import { openCitation, toAskCitations } from '../../lib/askCitations'

// 示例模式（V0.3A B3，默认）：无 Key、零联网，展示 curated-example 预置问答。
// 引用展示前逐条 checkCitation，点击走既有源码跳转；不冒充 QCA 或实时 Agent。

export function ExampleMode() {
  const repoId = useApp((s) => s.repoId)
  const pack = useApp((s) => s.pack)
  const examples = getExamples(repoId)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const active = examples.find((c) => c.id === selectedId) ?? examples[0]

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
    <div className="ask-view">
      <aside className="ask-sessions">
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
        </div>
      </section>
    </div>
  )
}