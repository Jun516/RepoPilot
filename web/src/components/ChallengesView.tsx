import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { LearningRepositoryView } from '@repopilot/repository'
import type { ModuleCard, PublicChallenge } from '@schema'
import { getPendingMistakeIds, summarizeMastery } from '@repopilot/mastery'
import { LAYER_META, isCorrect, useApp, type DisplayKnowledgePack } from '../store'
import { OPEN_FIXTURES, gradeOpen, type OpenChallenge } from '../lib/openChallenges'
import { PathOrderChallenge } from './PathOrderChallenge'
import { CitationChip } from './CitationChip'
import { MasteryRing } from './MasteryRing'
import { ArrowRightIcon, CheckIcon, InfoIcon, RefreshIcon, CompassIcon, XIcon } from './Icons'

function Difficulty({ level }: { level: number }) {
  return (
    <span className="difficulty" title={`难度 ${level}/3`}>
      {[1, 2, 3].map((i) => (
        <i key={i} className={i <= level ? 'on' : ''} />
      ))}
    </span>
  )
}

function ChallengeCard({ ch, modules }: { ch: PublicChallenge; modules: Array<Pick<ModuleCard, 'id' | 'name' | 'layer'>> }) {
  const answers = useApp((s) => s.answers)
  const answerKey = useApp((s) => s.answerKey)
  const answer = useApp((s) => s.answer)
  const retry = useApp((s) => s.retry)

  const module = modules.find((m) => m.id === ch.moduleId)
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

/**
 * L3 开放题卡（本地 fixture 示例）。
 * 刻意不使用 .challenge-card / .verdict / .option 等真实题卡的 class，
 * 与 choice/judge 的判分、得分、进度环及既有回归断言完全隔离。
 * 流程：文本作答 → 提交 → 参考答案对照（待评）→ 自评（已掌握/需复习）→ 可重新作答。
 * 本地不做任何自动判分，也不生成 AI 评语（真实评语属 V0.4 服务端）。
 */
function OpenChallengeCard({ ch, pack }: { ch: OpenChallenge; pack: DisplayKnowledgePack }) {
  const repoId = useApp((s) => s.repoId)
  const rec = useApp((s) => s.openAnswers[ch.id])
  const submitOpen = useApp((s) => s.submitOpen)
  const assessOpen = useApp((s) => s.assessOpen)
  const retryOpen = useApp((s) => s.retryOpen)
  const [draft, setDraft] = useState('')

  const module = pack.modules.find((m) => m.id === ch.moduleId)
  const meta = LAYER_META[module?.layer ?? 'core']!
  const key = OPEN_FIXTURES[repoId]?.answerKey[ch.id]
  const verdict = gradeOpen(rec, key, ch.evidence)

  const statusText =
    verdict?.status === 'self-assessed'
      ? verdict.selfAssessment === 'understood'
        ? '自评 · 已掌握'
        : '自评 · 需复习'
      : '待评'

  return (
    <motion.article
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 28 }}
      className={`open-challenge-card${verdict ? ' submitted' : ''}${verdict?.status === 'self-assessed' ? ' assessed' : ''}`}
    >
      <div className="vars" style={{ '--layer-color': meta.color, '--layer-soft': meta.soft } as React.CSSProperties}>
        <div className="challenge-meta">
          <span className="challenge-module">{module?.name ?? ch.moduleId}</span>
          <span className="challenge-type">开放题</span>
          <span className="challenge-type mono" style={{ fontFamily: 'var(--font-mono)' }}>{ch.id.toUpperCase()}</span>
          <span
            className="open-fixture-tag"
            title="本地手写示例（fixture:true），非 QCA 产物；真实开放题与 AI 评语属 V0.4。证据引用复用真实工件中已校验的 file:line。"
          >
            fixture 示例
          </span>
          <Difficulty level={ch.difficulty} />
        </div>

        <h3 className="challenge-prompt">{ch.prompt}</h3>

        <textarea
          className="open-input"
          rows={4}
          placeholder="写下你的分析（提交后可对照参考答案自评）…"
          value={rec?.submitted ? rec.text : draft}
          disabled={rec?.submitted}
          onChange={(e) => setDraft(e.target.value)}
          aria-label={`开放题 ${ch.id.toUpperCase()} 作答输入`}
        />

        {!rec?.submitted && (
          <div className="open-actions">
            <button className="btn btn-primary btn-sm" disabled={!draft.trim()} onClick={() => submitOpen(ch.id, draft)}>
              提交作答
            </button>
            <span className="open-hint">不计入得分与进度环 · 本地仅对照自评，不做自动判分</span>
          </div>
        )}

        <AnimatePresence>
          {verdict && key && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.28 }}
              style={{ overflow: 'hidden' }}
            >
              <div className="open-reference">
                <div className="open-reference-head">
                  <InfoIcon />
                  参考答案对照
                  <span className={`open-status ${verdict.status}`}>{statusText}</span>
                </div>
                <div className="open-reference-note">{verdict.explanation}</div>
                <div className="open-reference-body">{key.referenceAnswer}</div>
                <ul className="open-checkpoints">
                  {key.selfCheckPoints.map((point, i) => (
                    <li key={i}>{point}</li>
                  ))}
                </ul>
                <div className="verdict-evidence">
                  <span className="verdict-evidence-label">代码证据：</span>
                  {ch.evidence.map((cite, i) => (
                    <CitationChip key={i} cite={cite} label="题目证据" />
                  ))}
                </div>
                <div className="open-actions">
                  {verdict.status === 'pending' ? (
                    <>
                      <button className="btn btn-ghost btn-sm open-assess-btn" onClick={() => assessOpen(ch.id, 'understood')}>
                        <CheckIcon /> 自评：已掌握
                      </button>
                      <button className="btn btn-ghost btn-sm open-assess-btn" onClick={() => assessOpen(ch.id, 'needs-review')}>
                        <RefreshIcon /> 自评：需复习
                      </button>
                    </>
                  ) : (
                    <button className="btn btn-ghost btn-sm" onClick={() => retryOpen(ch.id)}>
                      <RefreshIcon /> 重新作答
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.article>
  )
}

function RepositoryChallengesView({ pack, repository, pathQuestion }: { pack?: DisplayKnowledgePack; repository?: LearningRepositoryView; pathQuestion: React.ReactNode }) {
  const challenges = pack?.challenges ?? repository?.challenges ?? []
  const modules = pack?.modules ?? repository?.modules ?? []
  const filter = useApp((s) => s.challengeFilter)
  const openChallenges = useApp((s) => s.openChallenges)
  const answers = useApp((s) => s.answers)
  const answerKey = useApp((s) => s.answerKey)
  const repoId = useApp((s) => s.repoId)
  const openFixtureEnabled = useApp((s) => s.openFixtureEnabled)
  const toggleOpenFixture = useApp((s) => s.toggleOpenFixture)
  const reviewOnly = useApp((s) => s.reviewOnly)
  const toggleReviewOnly = useApp((s) => s.toggleReviewOnly)
  const learningProfile = useApp((s) => s.learningProfile)
  const clearLearningProfile = useApp((s) => s.clearLearningProfile)
  const [confirmReset, setConfirmReset] = useState(false)
  const askQuestion = useApp((s) => s.askQuestion)

  const pendingIds = useMemo(
    () => (learningProfile ? getPendingMistakeIds(learningProfile) : []),
    [learningProfile],
  )
  const pendingSet = useMemo(() => new Set(pendingIds), [pendingIds])

  const modulesWithChallenges = useMemo(() => {
    const counts = new Map<string, number>()
    for (const ch of challenges) counts.set(ch.moduleId, (counts.get(ch.moduleId) ?? 0) + 1)
    return modules.filter((m) => counts.has(m.id)).map((m) => ({ module: m, count: counts.get(m.id)! }))
  }, [challenges, modules])

  // reviewOnly 开启时只显示 pending mistake 题卡；关闭恢复原模块筛选。
  const visible = reviewOnly
    ? challenges.filter((c) => pendingSet.has(c.id))
    : filter === 'all' ? challenges : challenges.filter((c) => c.moduleId === filter)

  // L3：本地 fixture 开放题，默认收起；展开后跟随模块筛选，但不混入真实题列表与得分统计
  const openFixtures = pack ? OPEN_FIXTURES[repoId] : undefined
  const openVisible =
    openFixtureEnabled && openFixtures && !reviewOnly
      ? filter === 'all'
        ? openFixtures.challenges
        : openFixtures.challenges.filter((c) => c.moduleId === filter)
      : []

  let correct = 0
  let wrong = 0
  for (const ch of challenges) {
    const v = isCorrect(answerKey, ch.id, answers[ch.id])
    if (v === true) correct++
    else if (v === false) wrong++
  }
  const answered = correct + wrong

  // 侧栏只汇总本机档案的真实判分结果，不做任何估算或百分比包装。
  const moduleScores = useMemo(
    () =>
      modulesWithChallenges.map(({ module, count }) => {
        let done = 0
        let hit = 0
        for (const ch of challenges) {
          if (ch.moduleId !== module.id) continue
          const v = isCorrect(answerKey, ch.id, answers[ch.id])
          if (v !== null) done++
          if (v === true) hit++
        }
        return { module, count, done, hit }
      }),
    [answers, answerKey, challenges, modulesWithChallenges],
  )
  const mastery = learningProfile ? summarizeMastery(learningProfile) : null
  // 分母与首页/学习地图一致：当前工件的全部模块，而不是档案里「有答题记录的模块数」。
  const masteryTotal = mastery ? modules.length : 0
  const hasProgress = Boolean(learningProfile && learningProfile.attempts.length > 0)
  const pendingCards = challenges.filter((c) => pendingSet.has(c.id)).slice(0, 5)
  const firstPending = pendingCards[0]

  return (
    <div className="view challenges-view">
      <div className="challenges-workbench">
      <aside className="challenges-side" aria-label="挑战概览">
        <div className="ch-side-card">
          <h3 className="ch-side-title">本机掌握度</h3>
          <div className="ch-side-ring">
            <MasteryRing
              mastered={mastery?.mastered ?? 0}
              learning={mastery?.learning ?? 0}
              total={masteryTotal}
              size={86}
              caption="模块"
            />
            <p className="ch-side-note">
              {mastery
                ? `已掌握 ${mastery.mastered} / ${masteryTotal} 个模块 · 学习中 ${mastery.learning} · 待复习错题 ${mastery.pendingMistakes} 题`
                : '尚无本机学习档案；答题后这里出现真实统计，进度只存当前浏览器。'}
            </p>
          </div>
          {hasProgress && (
            <div className="progress-reset">
              {confirmReset ? (
                <>
                  <span>确认重置当前仓库版本的学习进度？其他仓库不受影响。</span>
                  <button type="button" className="btn progress-reset-yes" onClick={() => { clearLearningProfile(); setConfirmReset(false) }}>确认重置</button>
                  <button type="button" className="btn" onClick={() => setConfirmReset(false)}>取消</button>
                </>
              ) : (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmReset(true)}>
                  <RefreshIcon /> 重置进度
                </button>
              )}
            </div>
          )}
        </div>
        <div className="ch-side-card">
          <h3 className="ch-side-title">按模块判分</h3>
          <ul className="ch-side-list">
            {moduleScores.map(({ module, count, done, hit }) => (
              <li key={module.id}>
                <button
                  type="button"
                  className={`ch-side-item${filter === module.id ? ' active' : ''}`}
                  onClick={() => openChallenges(module.id)}
                >
                  <span className="ch-side-name">{module.name}</span>
                  <span className="ch-side-nums mono">{hit}/{count}</span>
                </button>
                <small>{done === count ? `${count} 题已全部判分` : `已判分 ${done} · 未答 ${count - done}`}</small>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className={`ch-side-item ch-side-all${filter === 'all' && !reviewOnly ? ' active' : ''}`}
            onClick={() => openChallenges()}
          >
            <span className="ch-side-name">全部题目</span>
            <span className="ch-side-nums mono">{challenges.length}</span>
          </button>
        </div>
      </aside>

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
              <div className="score-num honey">{challenges.length - answered}</div>
              <div className="score-label">未答</div>
            </div>
          </div>
        </div>

        <div className="review-bar">
          <button
            className={`review-toggle${reviewOnly ? ' on' : ''}`}
            onClick={toggleReviewOnly}
            aria-pressed={reviewOnly}
            disabled={pendingIds.length === 0 && !reviewOnly}
            title={reviewOnly ? '关闭错题复习，恢复模块筛选' : '只重做最近一次答错的题'}
          >
            <RefreshIcon /> 错题复习 <span className="cnt">{pendingIds.length}</span>
          </button>
          <span className="review-note">
            {reviewOnly ? '正在复习最近一次答错的题；答对后退出待复习，历史保留。' : '按本机档案中每题最近一次结果筛选待复习错题。'}
          </span>
        </div>

        <div className="filter-bar" role="tablist" aria-label="按模块筛选">
          <button className={`filter-pill${filter === 'all' ? ' active' : ''}`} onClick={() => openChallenges()}>
            全部 <span className="cnt">{challenges.length}</span>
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

        {openFixtures && (
          <div className="open-fixture-bar">
            <button
              className={`open-fixture-toggle${openFixtureEnabled ? ' on' : ''}`}
              onClick={toggleOpenFixture}
              aria-pressed={openFixtureEnabled}
            >
              {openFixtureEnabled ? '收起开放题示例' : '展开开放题示例（fixture）'}
            </button>
            <span className="open-fixture-note">本地手写示例 · 非 QCA 产物 · 仅参考答案对照与用户自评</span>
          </div>
        )}

        {visible.length === 0 && openVisible.length === 0 && (
          <div className="view-empty">
            <h3>{reviewOnly ? '暂无待复习错题' : '该筛选下暂无挑战题'}</h3>
            <p>{reviewOnly ? '最近一次答错的题为零；关闭错题复习可回到全部题目。' : '切换模块筛选或回到「全部」查看真实题目。'}</p>
          </div>
        )}

        {visible.map((ch) => (
          <ChallengeCard key={ch.id} ch={ch} modules={modules} />
        ))}

        {openVisible.length > 0 && (
          <section className="open-fixture-section" aria-label="开放题本地示例">
            {openVisible.map((ch) => (
              <OpenChallengeCard key={ch.id} ch={ch} pack={pack!} />
            ))}
          </section>
        )}

        {pathQuestion}
        <div className="challenges-footnote">
          <InfoIcon />
          判分在浏览器本地完成（确定性比对，同答案同结果）；答案键与题目分离存储。开放题仅参考答案对照与用户自评，不做 AI 判分，不计客观题掌握度。
        </div>
      </div>

      <aside className="challenges-rail" aria-label="错题与边界">
        <div className="ch-side-card">
          <h3 className="ch-side-title">
            <RefreshIcon /> 待复习错题 <span className="ch-side-cnt mono">{pendingIds.length}</span>
          </h3>
          {pendingCards.length === 0 ? (
            <p className="ch-side-note">最近一次判分里没有答错的题。答错后错题会自动进入这里，并可一键只重做错题。</p>
          ) : (
            <>
              <ul className="ch-pending-list">
                {pendingCards.map((ch) => (
                  <li key={ch.id}>
                    <button type="button" className="ch-pending-item" onClick={() => { if (!reviewOnly) toggleReviewOnly(); openChallenges(ch.moduleId) }} title="只重做错题并按该模块筛选">
                      {ch.prompt}
                    </button>
                    <small>{modules.find((m) => m.id === ch.moduleId)?.name ?? ch.moduleId} · {ch.type === 'judge' ? '判断题' : '选择题'}</small>
                  </li>
                ))}
              </ul>
              {pendingIds.length > pendingCards.length && <p className="ch-side-note">另有 {pendingIds.length - pendingCards.length} 题未展示，开启错题复习可一次看全部。</p>}
            </>
          )}
        </div>
        <div className="ch-side-card">
          <h3 className="ch-side-title">
            <CompassIcon /> 把疑问带去取证
          </h3>
          <p className="ch-side-note">答错的题往往卡在「谁调用谁、状态存在哪」。可以让 BYOK Agent 只读源码给你带引用的解释。</p>
          <button
            type="button"
            className="ch-side-ask"
            onClick={() => askQuestion(
              firstPending
                ? `我在挑战题「${firstPending.prompt.slice(0, 40)}…」上答错了。请只读源码解释正确结论的依据，并附可点击的 file:line 引用。`
                : '请挑一个模块，只读源码解释它的入口与主要依赖，并附可点击的 file:line 引用。',
              { mode: 'byok' },
            )}
          >
            <span>带入问答页追问</span>
            <ArrowRightIcon />
          </button>
          <p className="ch-side-note">不会自动发送；Key 仅存页面内存。</p>
        </div>
        <div className="ch-side-card ch-side-limits">
          <h3 className="ch-side-title">
            <InfoIcon /> 事实边界
          </h3>
          <ul className="ch-side-facts">
            <li>题目与答案键来自同一份语义工件，判分不依赖模型。</li>
            <li>进度只写本机 localStorage，按仓库 + commit 隔离，不做云同步。</li>
            <li>影响面按文件级静态依赖给出，不声称函数级或运行时结论。</li>
          </ul>
        </div>
      </aside>
      </div>
    </div>
  )
}

export function ChallengesView({ pack, repository }: { pack?: DisplayKnowledgePack; repository?: LearningRepositoryView }) {
  const filter = useApp(s => s.challengeFilter)
  const reviewOnly = useApp(s => s.reviewOnly)
  const steps = pack?.learningPath?.steps ?? repository?.learningPath?.steps
  const repoId = pack?.repo.name ?? repository?.repo.id ?? ''
  const version = pack?.repo.commit ?? repository?.repo.version ?? ''
  const pathQuestion = steps && steps.length >= 3 && filter === 'all' && !reviewOnly
    ? <PathOrderChallenge key={JSON.stringify([repoId,version,steps])} repoId={repoId} version={version} steps={steps}
        modules={pack?.modules ?? repository?.modules ?? []} edges={pack?.graph.edges ?? repository?.semanticGraph ?? []} /> : null
  if ((pack?.challenges.length ?? 0) > 0 || (repository?.capabilities.challenges && repository.challenges?.length))
    return <RepositoryChallengesView pack={pack} repository={repository} pathQuestion={pathQuestion} />
  if (pathQuestion) return <div className="view challenges-view"><div className="challenges-inner">{pathQuestion}</div></div>
  return (
    <div className="view challenges-view">
      <div className="challenges-inner">
        <div className="challenges-head"><div><h2 className="challenges-title">学习挑战</h2><div className="challenges-sub">挑战属于语义层，不会用结构工件冒充题库。</div></div></div>
        <div className="view-empty">
          <h3>该仓库尚未生成学习挑战</h3>
          <p>{repository?.capabilityStatus.challenges.reason ?? '当前仓库没有可用的挑战工件。'}免费结构模式仍可使用地图、演示、源码和只读取证 Agent。</p>
        </div>
      </div>
    </div>
  )
}