import { useMemo } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { PublicChallenge, PublicKnowledgePack } from '@schema'
import { LAYER_META, isCorrect, useApp } from '../store'
import { CitationChip } from './CitationChip'
import { CheckIcon, InfoIcon, RefreshIcon, XIcon } from './Icons'

function Difficulty({ level }: { level: number }) {
  return (
    <span className="difficulty" title={`难度 ${level}/3`}>
      {[1, 2, 3].map((i) => (
        <i key={i} className={i <= level ? 'on' : ''} />
      ))}
    </span>
  )
}

function ChallengeCard({ ch, pack }: { ch: PublicChallenge; pack: PublicKnowledgePack }) {
  const answers = useApp((s) => s.answers)
  const answerKey = useApp((s) => s.answerKey)
  const answer = useApp((s) => s.answer)
  const retry = useApp((s) => s.retry)

  const module = pack.modules.find((m) => m.id === ch.moduleId)
  const meta = LAYER_META[module?.layer ?? 'core']!
  const rec = answers[ch.id]
  const verdict = isCorrect(answerKey, ch.id, rec)
  const key = answerKey?.[ch.id]

  const options =
    ch.type === 'judge'
      ? [
          { id: 'true', text: '正确' },
          { id: 'false', text: '错误' },
        ]
      : ch.options ?? []

  const optionClass = (optId: string): string => {
    if (!rec?.graded) return ''
    if (optId === key?.answer) return 'is-answer'
    if (optId === rec.selected) return 'is-wrong'
    return 'dim'
  }

  return (
    <motion.article
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 28 }}
      className={`challenge-card${verdict === true ? ' correct' : verdict === false ? ' wrong' : ''}`}
    >
      <div className="vars" style={{ '--layer-color': meta.color, '--layer-soft': meta.soft } as React.CSSProperties}>
      <div className="challenge-meta">
        <span className="challenge-module">{module?.name ?? ch.moduleId}</span>
        <span className="challenge-type">{ch.type === 'choice' ? '选择题' : '判断题'}</span>
        <span className="challenge-type mono" style={{ fontFamily: 'var(--font-mono)' }}>{ch.id.toUpperCase()}</span>
        <Difficulty level={ch.difficulty} />
      </div>

      <h3 className="challenge-prompt">{ch.prompt}</h3>

      <div className={`options${ch.type === 'judge' ? ' judge' : ''}`}>
        {options.map((opt) => (
          <button
            key={opt.id}
            className={`option ${optionClass(opt.id)}${!rec?.graded && rec?.selected === opt.id ? ' picked' : ''}`}
            disabled={rec?.graded}
            onClick={() => answer(ch.id, opt.id)}
          >
            <span className="option-key">{ch.type === 'judge' ? (opt.id === 'true' ? '✓' : '✗') : opt.id}</span>
            <span>{opt.text}</span>
          </button>
        ))}
      </div>

      <AnimatePresence>
        {rec?.graded && key && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.28 }}
            style={{ overflow: 'hidden' }}
          >
            <div className={`verdict ${verdict ? 'good' : 'bad'}`}>
              <div className="verdict-head">
                {verdict ? <CheckIcon /> : <XIcon />}
                {verdict ? '回答正确 · 证据确凿' : '回答错误 · 看看源码怎么说'}
              </div>
              <div className="verdict-explain">{key.explanation}</div>
              <div className="verdict-evidence">
                <span className="verdict-evidence-label">代码证据：</span>
                {ch.evidence.map((cite, i) => (
                  <CitationChip key={i} cite={cite} label="题目证据" />
                ))}
              </div>
              <div className="verdict-actions">
                <button className="btn btn-ghost btn-sm" onClick={() => retry(ch.id)}>
                  <RefreshIcon /> 再试一次
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </motion.article>
  )
}

export function ChallengesView({ pack }: { pack: PublicKnowledgePack }) {
  const filter = useApp((s) => s.challengeFilter)
  const openChallenges = useApp((s) => s.openChallenges)
  const answers = useApp((s) => s.answers)
  const answerKey = useApp((s) => s.answerKey)

  const modulesWithChallenges = useMemo(() => {
    const counts = new Map<string, number>()
    for (const ch of pack.challenges) counts.set(ch.moduleId, (counts.get(ch.moduleId) ?? 0) + 1)
    return pack.modules.filter((m) => counts.has(m.id)).map((m) => ({ module: m, count: counts.get(m.id)! }))
  }, [pack])

  const visible = filter === 'all' ? pack.challenges : pack.challenges.filter((c) => c.moduleId === filter)

  let correct = 0
  let wrong = 0
  for (const ch of pack.challenges) {
    const v = isCorrect(answerKey, ch.id, answers[ch.id])
    if (v === true) correct++
    else if (v === false) wrong++
  }
  const answered = correct + wrong

  return (
    <div className="view challenges-view">
      <div className="challenges-inner">
        <div className="challenges-head">
          <div>
            <h2 className="challenges-title">学习挑战</h2>
            <div className="challenges-sub">
              每道题都锚定真实源码 · 点击选项即时判分 · 判分后可跳转证据核对
            </div>
          </div>
          <div className="score-board" aria-label="挑战得分">
            <div className="score-item">
              <div className="score-num green">{correct}</div>
              <div className="score-label">答对</div>
            </div>
            <div className="score-item">
              <div className="score-num red">{wrong}</div>
              <div className="score-label">答错</div>
            </div>
            <div className="score-item">
              <div className="score-num honey">{pack.challenges.length - answered}</div>
              <div className="score-label">未答</div>
            </div>
          </div>
        </div>

        <div className="filter-bar" role="tablist" aria-label="按模块筛选">
          <button className={`filter-pill${filter === 'all' ? ' active' : ''}`} onClick={() => openChallenges()}>
            全部 <span className="cnt">{pack.challenges.length}</span>
          </button>
          {modulesWithChallenges.map(({ module, count }) => (
            <button
              key={module.id}
              className={`filter-pill${filter === module.id ? ' active' : ''}`}
              onClick={() => openChallenges(module.id)}
            >
              {module.name} <span className="cnt">{count}</span>
            </button>
          ))}
        </div>

        {visible.map((ch) => (
          <ChallengeCard key={ch.id} ch={ch} pack={pack} />
        ))}

        <div className="challenges-footnote">
          <InfoIcon />
          V0.1 判分在浏览器本地完成（确定性比对，同答案同结果）；答案键与题目分离存储，V0.3 起判分迁移至服务端 Function。
        </div>
      </div>
    </div>
  )
}