import { useCallback, useEffect, useMemo, useState } from 'react'
import { getModuleProgress, getPendingMistakeIds, recommendNextModule, summarizeMastery } from '@repopilot/mastery'
import { useApp } from '../store'
import { ARCHIVE_VERSION } from '../lib/learning/profileStore'
import {
  ArrowRightIcon,
  BookIcon,
  CompassIcon,
  GraphIcon,
  LayersIcon,
  PlayIcon,
  SearchIcon,
  ShieldIcon,
  SparkIcon,
  TrophyIcon,
} from './Icons'
import { ImportDialog } from './ImportDialog'
import { RepoHealthCard } from './RepoHealthCard'
import { MasteryRing } from './MasteryRing'
import { MyRepositories } from './MyRepositories'

const SEMANTIC_LABEL: Record<string, string> = {
  qca: 'QCA 生成 · 已校验',
  'fixture-handwritten': '语义层 fixture',
  mock: '语义层 mock',
}

const CAPABILITY_STATE_LABEL: Record<string, string> = {
  ready: '已就绪',
  generating: '生成中',
  partial: '部分可用',
  'not-generated': '未生成',
  unsupported: '不支持',
  failed: '失败',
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

const REPO_BLURB: Record<string, string> = {
  zustand: '轻量、基于 hooks 的状态管理库（React / 原生均可）',
  httpie: '现代化的命令行 HTTP 客户端',
  fastify: '高性能、低开销的 Node.js Web 框架',
  preact: '体积小、性能优的 React 替代方案',
}

interface PackStats {
  modules: number
  challenges: number
  steps: number
  files: number
  symbols: number
  edges: number
  commit: string
  langs: string[]
  bytes: number
}

// 预置卡的 pack.files 是冻结契约里的 FileEntry{path,size,lineCount}，没有 language 字段，语言标签只能按真实后缀计数；
// 导入仓库的 repository.files 自带 language 字段（typescript/tsx/javascript/python/config），直接用它。
// 两个映射表只列实际会出现的取值，未命中的后缀/字段一律不进卡片，避免编造标签。
const LANG_BY_EXT: Record<string, string> = {
  ts: 'TypeScript',
  mts: 'TypeScript',
  cts: 'TypeScript',
  tsx: 'TypeScript React',
  js: 'JavaScript',
  mjs: 'JavaScript',
  cjs: 'JavaScript',
  jsx: 'JavaScript React',
  py: 'Python',
}

const REPO_LANG_LABEL: Record<string, string> = {
  typescript: 'TypeScript',
  tsx: 'TypeScript React',
  javascript: 'JavaScript',
  python: 'Python',
}

function topLabels<T>(items: T[], label: (item: T) => string | undefined): string[] {
  const counts = new Map<string, number>()
  for (const item of items) {
    const name = label(item)
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([name]) => name)
}

function extLang(path: string): string | undefined {
  const dot = path.lastIndexOf('.')
  return dot < 0 ? undefined : LANG_BY_EXT[path.slice(dot + 1).toLowerCase()]
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 KB'
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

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
        langs: topLabels(repository.files, (f) => REPO_LANG_LABEL[f.language]),
        bytes: repository.files.reduce((n, f) => n + f.bytes, 0),
      }
    : null
  const semanticModules = pack?.modules ?? repository?.modules ?? []
  const hasSemantic = semanticModules.length > 0
  const pathSteps = pack ? PATH_STEPS : hasSemantic ? IMPORTED_SEMANTIC_PATH_STEPS : STRUCTURAL_PATH_STEPS

  // 预置仓库的 pack 是静态工件，直接并行读四份，让四张卡都显示真实计数而不是等用户切换仓库。
  const [presetStats, setPresetStats] = useState<Record<string, PackStats>>({})
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const rows = await Promise.all(repos.map(async (r) => {
        try {
          const res = await fetch(`/data/${r.id}/pack.json`)
          if (!res.ok) return null
          const p = await res.json()
          const files = (p.files ?? []) as Array<{ path: string; size: number }>
          const stats: PackStats = {
            modules: p.modules?.length ?? 0,
            challenges: p.challenges?.length ?? 0,
            steps: p.learningPath?.steps?.length ?? 0,
            files: p.files?.length ?? 0,
            symbols: p.symbols?.length ?? 0,
            edges: p.graph?.edges?.length ?? 0,
            commit: p.repo?.commit ?? '',
            langs: topLabels(files, (f) => extLang(f.path)),
            bytes: files.reduce((n, f) => n + f.size, 0),
          }
          return [r.id, stats] as const
        } catch {
          return null
        }
      }))
      if (!cancelled) setPresetStats(Object.fromEntries(rows.filter((row): row is readonly [string, PackStats] => row !== null)))
    })()
    return () => { cancelled = true }
  }, [repos])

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

  const stageRows = useMemo(() => {
    if (!repository) return [] as { label: string; value: string; state: string }[]
    const cap = repository.capabilities
    const hasDemo = Boolean(cap.structuralDemo || cap.semanticDemo)
    const rawSemantic = repository.provenance.semantic ?? ''
    const semanticSource = SEMANTIC_LABEL[rawSemantic] ?? (rawSemantic || 'byok')
    return [
      { label: '结构解析', value: `真实文件 ${repository.files.length} · 符号 ${repository.symbols.length} · 文件级依赖 ${repository.graph.edges.length}`, state: 'ready' },
      { label: '语义模块', value: hasSemantic ? `模块卡 ${semanticModules.length} 张 · ${semanticSource}` : '未生成（当前为免费结构模式）', state: hasSemantic ? 'ready' : 'not-generated' },
      { label: '2.5D 演示', value: cap.semanticDemo ? '语义机制演示（已校验动作）' : hasDemo ? '文件级结构演示，非运行追踪' : '当前范围无可演示结构', state: hasDemo ? 'ready' : 'unsupported' },
      { label: '源码与引用', value: cap.source ? `可点击引用溯源 · 提交 ${repository.repo.version.slice(0, 7)}` : '源码未就绪', state: cap.source ? 'ready' : 'unsupported' },
      { label: '学习挑战', value: cap.challenges ? `${repository.challenges?.length ?? 0} 题 · 本地确定性判分` : '挑战未生成', state: cap.challenges ? 'ready' : 'not-generated' },
      { label: '文件级影响', value: cap.fileImpact ? '基于真实静态依赖的文件级影响' : '仅展示静态依赖图', state: cap.fileImpact ? 'ready' : 'unsupported' },
    ]
  }, [hasSemantic, repository, semanticModules])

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
            <span className="home-hero-eyebrow"><SparkIcon /> AI 驱动的开源项目学习助手</span>
            <h1>从「看不懂」到「敢修改」<span>Repo<em>Pilot</em></span></h1>
            <p className="home-hero-lede">理解 → 验证 → 动手。基于真实源码证据的学习闭环：分层地图、示例问答、引用溯源与挑战答题。</p>
            <div className="home-hero-actions">
              <button className="btn btn-primary home-start" type="button" onClick={() => enterRepo('zustand')}>
                <CompassIcon /> 从 zustand 开始体验
              </button>
              <button className="btn home-import" type="button" onClick={() => setImportOpen(true)}>导入其他仓库</button>
            </div>
            {repos.length > 0 && (
              <div className="home-hero-alt">
                <span className="home-hero-alt-label">或试试</span>
                {repos.map((repo) => (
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
            )}
          </div>
          <svg className="home-hero-art" viewBox="0 0 220 150" aria-hidden>
            <defs>
              <linearGradient id="hero-art-a" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0%" stopColor="#f97316" />
                <stop offset="100%" stopColor="#7c3aed" />
              </linearGradient>
            </defs>
            <rect x="18" y="26" width="128" height="86" rx="12" fill="var(--surface)" stroke="var(--line-strong)" />
            <rect x="30" y="40" width="52" height="8" rx="4" fill="url(#hero-art-a)" opacity="0.85" />
            <rect x="30" y="56" width="86" height="6" rx="3" fill="var(--line-strong)" />
            <rect x="30" y="70" width="70" height="6" rx="3" fill="var(--line)" />
            <rect x="30" y="84" width="94" height="6" rx="3" fill="var(--line)" />
            <rect x="150" y="52" width="56" height="46" rx="10" fill="var(--honey-soft)" stroke="var(--honey)" />
            <circle cx="178" cy="70" r="7" fill="url(#hero-art-a)" />
            <path d="M146 76 H150" stroke="var(--honey-deep)" strokeWidth="2" />
            <rect x="122" y="104" width="72" height="26" rx="9" fill="var(--violet-soft)" stroke="rgba(124,58,237,0.3)" />
            <text x="158" y="121" textAnchor="middle" fontSize="11" fill="var(--violet)" fontFamily="var(--font-mono)">pack.json</text>
          </svg>
        </header>

        <div className="home-workbench">
        <div className="home-left">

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

        <section className="home-repos" aria-label="仓库卡片">
          <div className="home-section-head">
            <h2><GraphIcon /> 精选学习项目</h2>
            <span className="home-section-note">四份真实仓库工件 · 语义层来源已标注</span>
          </div>
          {repos.length === 0 ? (
            <div className="view-empty">
              <h3>仓库清单暂不可用</h3>
              <p>当前工件已加载，但未能读取仓库索引。可重试加载，不影响已打开的仓库。</p>
              <button className="btn btn-primary" type="button" onClick={() => void load()}>重试加载</button>
            </div>
          ) : (
            <div className="home-repo-grid">
              {repos.map((repo) => {
                const stats = repo.id === repoId ? currentStats : presetStats[repo.id] ?? null
                const slug = repo.github.split('/')[1] ?? repo.id
                return (
                  <article key={repo.id} className={`home-repo-card${repo.id === repoId ? ' current' : ''}`}>
                    <div className="home-repo-card-head">
                      <span className="home-repo-avatar mono" aria-hidden>{slug.slice(0, 2).toUpperCase()}</span>
                      <div className="home-repo-ident">
                        <h3>{repo.github}</h3>
                      </div>
                      <span className="home-repo-tag mono">{repo.tag}</span>
                    </div>
                    {REPO_BLURB[repo.id] && <p className="home-repo-blurb">{REPO_BLURB[repo.id]}</p>}
                    <div className="home-repo-badges">
                      <span className={`home-semantic ${repo.semantic === 'qca' ? 'qca' : 'fixture'}`}>
                        {SEMANTIC_LABEL[repo.semantic] ?? repo.semantic}
                      </span>
                      {(stats?.langs ?? []).map((lang) => (
                        <span key={lang} className="home-lang-pill">{lang}</span>
                      ))}
                    </div>
                    <dl className="home-stats">
                      <div><dt>模块</dt><dd>{stats ? stats.modules : '—'}</dd></div>
                      <div><dt>挑战</dt><dd>{stats ? stats.challenges : '—'}</dd></div>
                      <div><dt>路径步</dt><dd>{stats ? stats.steps : '—'}</dd></div>
                      <div><dt>文件</dt><dd>{stats ? stats.files : '—'}</dd></div>
                      <div><dt>符号</dt><dd>{stats ? stats.symbols : '—'}</dd></div>
                      <div><dt>关系边</dt><dd>{stats ? stats.edges : '—'}</dd></div>
                    </dl>
                    <p className="home-repo-commit mono">
                      <span>{stats?.commit ? `commit ${stats.commit.slice(0, 7)}` : '工件统计读取中'}</span>
                      {stats && <span>源码 {formatBytes(stats.bytes)}</span>}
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

        <MyRepositories refreshKey={repositoryRefresh} onOpen={openImport} onGenerate={openGeneratedImport} />

        <section className="home-path" aria-label="推荐学习路径">
          <div className="home-path-head">
            <div className="home-path-title">
              <h2><LayersIcon /> 推荐学习路径</h2>
              <span className="home-path-badge">无需 Key</span>
            </div>
            <button className="btn btn-primary home-quickstart" type="button" onClick={() => enterRepo(repoId || 'zustand')}>
              <PlayIcon /> 快速上手入口
            </button>
            <p>{pack || !hasSemantic ? '选择仓库后按顺序走完即可体验完整闭环；全程只读真实工件，不执行仓库代码。' : '当前导入仓库已发布 BYOK 语义层；请沿真实证据走完学习闭环。'}</p>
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

        <p className="home-guidance">
          示例问答默认无需 Key；如需真实模型，可在问答页切换 BYOK 直连你的服务商（Key 仅存页面内存）。四张精选卡的统计直接读自各自的真实工件 `data/<repo>/pack.json`，导入仓库以本机结构工件为准；不含访问量、耗时、命中率等运行时量。
        </p>
        </div>

        <aside className="home-right" aria-label="仓库概览与学习档案">
          <section className="home-panel home-progress" aria-label="学习进度概览">
            <div className="home-panel-head">
              <h2><TrophyIcon /> 学习进度</h2>
              <span className="home-panel-note">本机档案 · 按仓库版本隔离</span>
            </div>
            <div className="home-progress-top">
              <MasteryRing mastered={learning?.mastered ?? 0} learning={learning?.learningCount ?? 0} total={semanticModules.length} size={96} />
              <ul className="home-progress-stats">
                <li><b>{learning?.mastered ?? 0}</b><span>已掌握模块</span></li>
                <li><b>{learning?.learningCount ?? 0}</b><span>学习中</span></li>
                <li><b>{learning?.pending ?? 0}</b><span>待复习错题</span></li>
                <li><b>{semanticModules.length}</b><span>模块总数</span></li>
              </ul>
            </div>
            <ol className="home-stages">
              {stageRows.map((row) => (
                <li key={row.label} className="home-stage" data-state={row.state}>
                  <span className="home-stage-dot" aria-hidden />
                  <div className="home-stage-text">
                    <b>{row.label}</b>
                    <span>{row.value}</span>
                  </div>
                  <em>{CAPABILITY_STATE_LABEL[row.state] ?? row.state}</em>
                </li>
              ))}
              {!repository && <li className="home-stage"><span>仓库工件加载中…</span></li>}
            </ol>
            {!hasSemantic && (
              <p className="home-panel-foot">语义模块、掌握度与挑战需 BYOK/QCA 生成；结构模式不会用文件数据伪造学习记录。</p>
            )}
          </section>

          {repository && <RepoHealthCard repo={repository} cards={pack?.modules ?? repository.modules ?? []} />}

          <section className="home-panel home-capabilities" aria-label="核心能力">
            <div className="home-panel-head">
              <h2><SparkIcon /> 核心能力</h2>
              <span className="home-panel-note">全部基于本地真实工件</span>
            </div>
            <div className="home-cap-grid">
              <article className="home-cap-card">
                <h3><SearchIcon /> 只读取证问答</h3>
                <p>Agent 仅调用 6 个只读工具取证，回答附可点击的源码引用；未通过校验的引用会降级显示。</p>
                <span className="home-cap-badge">{repository?.capabilities.agent ? '已就绪' : '待配置'}</span>
              </article>
              <article className="home-cap-card">
                <h3><ShieldIcon /> 文件级修改影响</h3>
                <p>从真实静态依赖推导受影响文件，明确标注为文件级，不含运行时调用链与函数级推断。</p>
                <span className="home-cap-badge">{repository?.capabilities.fileImpact ? '已就绪' : '仅静态依赖'}</span>
              </article>
              <article className="home-cap-card">
                <h3><PlayIcon /> 2.5D 结构演示</h3>
                <p>沿学习路径聚焦模块与一跳邻居，仅播放已通过证据门禁的动作，可随时显示完整上下文。</p>
                <span className="home-cap-badge">{repository?.capabilities.semanticDemo ? '语义演示' : repository?.capabilities.structuralDemo ? '结构演示' : '不可用'}</span>
              </article>
            </div>
          </section>

        <section className="home-profile" aria-label="本机学习档案">
          <div className="home-profile-head">
            <h2><BookIcon /> 本机学习档案</h2>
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
        </aside>
        </div>
      </div>
      {importOpen && <ImportDialog onClose={closeImport} onOpen={openImport} onRestored={() => setRepositoryRefresh((value) => value + 1)} />}
    </div>
  )
}
