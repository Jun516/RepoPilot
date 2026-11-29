import { useCallback, useMemo, useState } from 'react'
import { getModuleProgress, getPendingMistakeIds, recommendNextModule, summarizeMastery } from '@repopilot/mastery'
import { useApp } from '../store'
import { ARCHIVE_VERSION } from '../lib/learning/profileStore'
import { ArrowRightIcon, CompassIcon } from './Icons'
import { ImportDialog } from './ImportDialog'
import { RepoHealthCard } from './RepoHealthCard'
import { MyRepositories } from './MyRepositories'

const SEMANTIC_LABEL: Record<string, string> = {
  qca: 'QCA 生成 · 已校验',
  'fixture-handwritten': '语义层 fixture',
  mock: '语义层 mock',
}

const PATH_STEPS: { label: string; hint: string; view: 'map' | 'ask' | 'source' | 'challenges' }[] = [
  { label: '看学习地图', hint: '分层模块与真实依赖关系', view: 'map' },
  { label: '问示例问答', hint: '无需 Key 的 curated 示例', view: 'ask' },
  { label: '点引用跳源码', hint: '点击引用 chip 定位真实源码', view: 'source' },
  { label: '挑战答题', hint: '基于证据的确定性判分', view: 'challenges' },
]

const IMPORTED_SEMANTIC_PATH_STEPS: { label: string; hint: string; view: 'map' | 'demo' | 'source' | 'challenges' }[] = [
  { label: '看语义学习地图', hint: 'BYOK 模块卡与真实文件依赖', view: 'map' },
  { label: '看 2.5D 机制演示', hint: '仅播放已通过证据门禁的动作', view: 'demo' },
  { label: '点引用跳源码', hint: '核对当前导入仓库的真实源码', view: 'source' },
  { label: '挑战答题', hint: 'choice/judge 本地确定性判分', view: 'challenges' },
]

const STRUCTURAL_PATH_STEPS: { label: string; hint: string; view: 'map' | 'demo' | 'source' | 'ask' }[] = [
  { label: '看文件结构地图', hint: '真实文件、符号与范围内依赖', view: 'map' },
  { label: '看 2.5D 结构演示', hint: '真实文件与静态依赖，非运行追踪', view: 'demo' },
  { label: '点符号读源码', hint: '直接定位已导入的真实源码', view: 'source' },
  { label: '问只读取证 Agent', hint: 'BYOK 仅基于当前结构工件回答', view: 'ask' },
]

export function HomeView() {
  const repos = useApp((s) => s.repos)
  const repoId = useApp((s) => s.repoId)
  const pack = useApp((s) => s.pack)
  const repository = useApp((s) => s.repository)
  const openImport = useApp((s) => s.openImport)
  const switchRepo = useApp((s) => s.switchRepo)
  const setView = useApp((s) => s.setView)
  const load = useApp((s) => s.load)
  const learningProfile = useApp((s) => s.learningProfile)
  const learningStorage = useApp((s) => s.learningStorage)
  const clearLearningProfile = useApp((s) => s.clearLearningProfile)
  const selectModule = useApp((s) => s.selectModule)
  const [confirmClear, setConfirmClear] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [repositoryRefresh, setRepositoryRefresh] = useState(0)
  const closeImport = useCallback(() => {
    setImportOpen(false)
    setRepositoryRefresh((value) => value + 1)
  }, [])
  const openGeneratedImport = async (reuseKey: string) => {
    if (await openImport(reuseKey)) setView('generate')
  }

  const enterRepo = (id: string) => {
    switchRepo(id)
    setView('map')
  }

  const currentStats = repository
    ? {
        modules: pack?.modules.length ?? repository.modules?.length ?? null,
        challenges: pack?.challenges.length ?? repository.challenges?.length ?? null,
        steps: pack?.learningPath?.steps.length ?? repository.learningPath?.steps.length ?? null,
        files: repository.files.length,
        symbols: repository.symbols.length,
        edges: repository.modules?.length ? repository.semanticGraph?.length ?? 0 : repository.graph.edges.length,
        commit: repository.repo.version,
      }
    : null
  const semanticModules = pack?.modules ?? repository?.modules ?? []
  const hasSemantic = semanticModules.length > 0
  const pathSteps = pack ? PATH_STEPS : hasSemantic ? IMPORTED_SEMANTIC_PATH_STEPS : STRUCTURAL_PATH_STEPS

  const pathModuleIds = useMemo(() => {
    const ids = pack?.learningPath?.steps.map((s) => s.moduleId)
      ?? repository?.learningPath?.steps.map((s) => s.moduleId)
      ?? semanticModules.map((m) => m.id)
    return [...new Set(ids)]
  }, [pack, repository, semanticModules])

  const learning = useMemo(() => {
    if (!hasSemantic || !learningProfile) return null
    const summary = summarizeMastery(learningProfile)
    const mastered = summary.mastered
    const learningCount = summary.learning
    const unseen = Math.max(0, semanticModules.length - mastered - learningCount)
    const lastByChallenge = new Map<string, { moduleId: string; correct: boolean }>()
    for (const a of learningProfile.attempts) lastByChallenge.set(a.challengeId, { moduleId: a.moduleId, correct: a.correct })
    const pendingByModule = new Map<string, number>()
    for (const a of lastByChallenge.values()) {
      if (!a.correct) pendingByModule.set(a.moduleId, (pendingByModule.get(a.moduleId) ?? 0) + 1)
    }
    const weak = semanticModules.filter((m) => {
      const p = getModuleProgress(learningProfile, m.id)
      return p.state === 'learning' || (pendingByModule.get(m.id) ?? 0) > 0
    })
    const recommendation = recommendNextModule(learningProfile, pathModuleIds)
    const allMastered = semanticModules.length > 0 && mastered === semanticModules.length
    const hasData = learningProfile.attempts.length > 0
    return { mastered, learningCount, unseen, pending: summary.pendingMistakes, weak, recommendation, allMastered, hasData }
  }, [hasSemantic, learningProfile, pathModuleIds, semanticModules])

  const moduleName = (id: string) => semanticModules.find((m) => m.id === id)?.name ?? id

  const gotoModule = (id: string) => {
    selectModule(id)
    setView('map')
  }

  const exportProfile = () => {
    if (!hasSemantic || !learningProfile) return
    const payload = {
      format: 'repopilot-learning-profile',
      version: ARCHIVE_VERSION,
      repoId: learningProfile.repoId,
      repoVersion: learningProfile.repoVersion,
      exportedAt: new Date().toISOString(),
      modules: learningProfile.modules,
      attempts: learningProfile.attempts,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `repopilot-profile-${learningProfile.repoId}-${learningProfile.repoVersion.slice(0, 7)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const doClear = () => {
    clearLearningProfile()
    setConfirmClear(false)
  }

  return (
    <div className="home-view">
      <div className="home-inner">
        <header className="home-hero">
          <div className="home-hero-text">
            <h1>Repo<span>Pilot</span> · 开源项目学习教练</h1>
            <p>理解 → 验证 → 动手。基于真实源码证据的学习闭环：地图、示例问答、引用溯源与挑战答题。</p>
          </div>
          <div className="home-hero-actions">
            <button className="btn btn-primary home-start" type="button" onClick={() => enterRepo('zustand')}>
              <CompassIcon /> 从 zustand 开始体验
            </button>
            <button className="btn home-import" type="button" onClick={() => setImportOpen(true)}>导入其他仓库</button>
          </div>
        </header>

        {repository && !pack && (
          <section className="home-current-import" aria-label="当前导入仓库">
            <div>
              <span className={`home-semantic ${repository.provenance.semantic === 'byok' ? 'byok' : 'fixture'}`}>{repository.provenance.semantic === 'byok' ? 'BYOK 语义层 · 已校验' : '免费结构模式'}</span>
              <h2>{repository.repo.name}</h2>
              <p className="mono">{repository.repo.id} · {repository.repo.version.slice(0, 12)}</p>
              <p>{repository.scope.scopeRoot ? `局部分析：${repository.scope.scopeRoot}/；范围外依赖不生成虚假节点。` : '已分析预检纳入的源码与必要配置；不执行仓库代码。'}</p>
              <button className="btn btn-primary" type="button" onClick={() => setView('generate')}>配置 BYOK 语义生成</button>
            </div>
            <dl className="home-stats">
              <div><dt>真实文件</dt><dd>{repository.files.length}</dd></div>
              <div><dt>真实符号</dt><dd>{repository.symbols.length}</dd></div>
              <div><dt>范围内依赖</dt><dd>{repository.graph.edges.length}</dd></div>
              <div><dt>语义层</dt><dd>{repository.capabilityStatus.semanticDemo.state}</dd></div>
            </dl>
          </section>
        )}

        {repository && <RepoHealthCard repo={repository} cards={pack?.modules ?? repository.modules ?? []} />}
        <MyRepositories refreshKey={repositoryRefresh} onOpen={openImport} onGenerate={openGeneratedImport} />

        <section className="home-path" aria-label="30 秒评委快速体验路径">
          <div className="home-path-head">
            <h2>30 秒评委快速体验</h2>
            <p>{pack || !hasSemantic ? '无需 Key、无需配置。选择仓库后依次走完体验路径。' : '当前导入仓库已发布 BYOK 语义层；请沿真实证据走完学习闭环。'}</p>
          </div>
          <ol className="home-path-steps">
            <li className="home-path-step">
              <span className="home-step-no">1</span>
              <div className="home-step-body">
                <span className="home-step-label">选择仓库</span>
                <div className="home-step-repos">
                  {repos.length === 0
                    ? <span className="home-step-hint">仓库清单暂不可用，可重试加载。</span>
                    : repos.map((repo) => (
                      <button
                        key={repo.id}
                        type="button"
                        className={`home-repo-chip${repo.id === repoId ? ' active' : ''}`}
                        onClick={() => enterRepo(repo.id)}
                      >
                        {repo.github.split('/')[1] ?? repo.id}
                      </button>
                    ))}
                </div>
              </div>
            </li>
            {pathSteps.map((step, i) => (
              <li key={step.view} className="home-path-step">
                <span className="home-step-no">{i + 2}</span>
                <div className="home-step-body">
                  <button className="home-step-btn" type="button" onClick={() => setView(step.view)}>
                    {step.label} <ArrowRightIcon />
                  </button>
                  <span className="home-step-hint">{step.hint}</span>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="home-profile" aria-label="本机学习档案">
          <div className="home-profile-head">
            <h2>本机学习档案</h2>
            {pack && <span className="home-profile-repo mono">{repoId}@{pack.repo.commit.slice(0, 7)}</span>}
            {repository && !pack && <span className="home-profile-repo mono">{repository.repo.id}@{repository.repo.version.slice(0, 7)}</span>}
            {learningStorage === 'memory' && <span className="home-storage-badge memory">仅本次页面有效</span>}
            {learningStorage === 'disabled' && <span className="home-storage-badge disabled">持久化已停用</span>}
          </div>

          {!hasSemantic ? (
            <div className="view-empty">
              <h3>当前为免费结构模式</h3>
              <p>地图、演示、源码与只读取证 Agent 已就绪。语义学习路径、模块掌握度和挑战尚未生成，不会用结构数据冒充学习记录。</p>
              <button className="btn btn-primary" type="button" onClick={() => setView('map')}>查看结构地图</button>
            </div>
          ) : !learning || !learning.hasData ? (
            <div className="view-empty">
              <h3>暂无学习数据</h3>
              <p>到挑战页答题后，这里会记录掌握度、待复习错题与下一步推荐。档案只存本机，按仓库版本隔离。</p>
              <button className="btn btn-primary" type="button" onClick={() => setView('challenges')}>去答题</button>
            </div>
          ) : (
            <>
              <div className="home-profile-stats">
                <div className="home-profile-stat"><b>{learning.unseen}</b><span>未学习</span></div>
                <div className="home-profile-stat"><b>{learning.learningCount}</b><span>学习中</span></div>
                <div className="home-profile-stat"><b>{learning.mastered}</b><span>已掌握</span></div>
                <div className="home-profile-stat"><b>{learning.pending}</b><span>待复习错题</span></div>
              </div>

              {learning.allMastered && (
                <p className="home-profile-done">全部模块已掌握。可导出档案留存，或清空后重新学习。</p>
              )}

              {learning.weak.length > 0 && (
                <div className="home-profile-block">
                  <h3>薄弱模块</h3>
                  <div className="home-weak-list">
                    {learning.weak.map((m) => (
                      <button key={m.id} className="home-weak-chip" type="button" onClick={() => gotoModule(m.id)}>
                        {m.name} <ArrowRightIcon />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="home-profile-block">
                <h3>下一步推荐</h3>
                {learning.recommendation ? (
                  <div className="home-recommend">
                    <button className="btn btn-primary" type="button" onClick={() => gotoModule(learning.recommendation!.moduleId)}>
                      {moduleName(learning.recommendation!.moduleId)} <ArrowRightIcon />
                    </button>
                    <span className="home-recommend-reason">{learning.recommendation.reason}</span>
                  </div>
                ) : (
                  <p className="home-recommend-reason">学习路径模块均已掌握，暂无下一步推荐。</p>
                )}
              </div>
            </>
          )}

          {hasSemantic && (
            <div className="home-profile-actions">
              <button className="btn" type="button" onClick={exportProfile} disabled={!learningProfile}>导出档案 JSON</button>
              {confirmClear ? (
                <span className="home-clear-confirm">
                  <span>确认清空当前仓库版本档案？其他仓库不受影响。</span>
                  <button className="btn home-clear-yes" type="button" onClick={doClear}>确认清空</button>
                  <button className="btn" type="button" onClick={() => setConfirmClear(false)}>取消</button>
                </span>
              ) : (
                <button className="btn" type="button" onClick={() => setConfirmClear(true)} disabled={!learningProfile}>清空当前档案</button>
              )}
            </div>
          )}
          {learningStorage === 'disabled' && (
            <p className="home-profile-note">检测到损坏或未来版本档案，已停用持久化以保护原值；本次会话仍可学习，但不会写入本机存储。</p>
          )}
        </section>

        <section className="home-repos" aria-label="仓库卡片">
          <h2>四个真实仓库</h2>
          {repos.length === 0 ? (
            <div className="view-empty">
              <h3>仓库清单暂不可用</h3>
              <p>当前工件已加载，但未能读取仓库索引。可重试加载，不影响已打开的仓库。</p>
              <button className="btn btn-primary" type="button" onClick={() => void load()}>重试加载</button>
            </div>
          ) : (
            <div className="home-repo-grid">
              {repos.map((repo) => {
                const stats = repo.id === repoId ? currentStats : null
                return (
                  <article key={repo.id} className={`home-repo-card${repo.id === repoId ? ' current' : ''}`}>
                    <div className="home-repo-card-head">
                      <h3>{repo.github}</h3>
                      <span className="home-repo-tag mono">{repo.tag}</span>
                    </div>
                    <span className={`home-semantic ${repo.semantic === 'qca' ? 'qca' : 'fixture'}`}>
                      {SEMANTIC_LABEL[repo.semantic] ?? repo.semantic}
                    </span>
                    <dl className="home-stats">
                      <div><dt>模块</dt><dd>{stats ? stats.modules : '—'}</dd></div>
                      <div><dt>挑战</dt><dd>{stats ? stats.challenges : '—'}</dd></div>
                      <div><dt>路径步</dt><dd>{stats ? stats.steps : '—'}</dd></div>
                      <div><dt>文件</dt><dd>{stats ? stats.files : '—'}</dd></div>
                      <div><dt>符号</dt><dd>{stats ? stats.symbols : '—'}</dd></div>
                      <div><dt>关系边</dt><dd>{stats ? stats.edges : '—'}</dd></div>
                    </dl>
                    <p className="home-repo-commit mono">
                      {stats ? `commit ${stats.commit.slice(0, 7)}` : '切换后查看结构统计'}
                    </p>
                    <button className="btn home-enter" type="button" onClick={() => enterRepo(repo.id)}>
                      进入学习 <ArrowRightIcon />
                    </button>
                  </article>
                )
              })}
            </div>
          )}
        </section>

        <p className="home-guidance">
          示例问答默认无需 Key；如需真实模型，可在问答页切换 BYOK 直连你的服务商（Key 仅存页面内存）。QCA 为可选平台路径，默认关闭。当前仓库统计来自已加载的真实工件，其他仓库切换后查看；不含访问量、耗时、命中率等运行时量。
        </p>
      </div>
      {importOpen && <ImportDialog onClose={closeImport} onOpen={openImport} onRestored={() => setRepositoryRefresh((value) => value + 1)} />}
    </div>
  )
}
