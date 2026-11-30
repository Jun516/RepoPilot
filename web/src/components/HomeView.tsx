import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { getModuleProgress, getPendingMistakeIds, recommendNextModule, summarizeMastery } from '@repopilot/mastery'
import { useApp } from '../store'
import { ARCHIVE_VERSION } from '../lib/learning/profileStore'
import { parseGithubLink } from '../lib/import/github'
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
import { ImportDialog, type ImportDialogInitialValues } from './ImportDialog'
import { RepoHealthCard } from './RepoHealthCard'
import { MasteryRing } from './MasteryRing'
import { MyRepositories } from './MyRepositories'

const SEMANTIC_LABEL: Record<string, string> = {
  qca: 'QCA 生成 · 已校验',
  byok: 'BYOK 生成 · 已校验',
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

// 预置卡从 FileEntry.path 的后缀派生语言，从 FileEntry.size 统计字节。
// 导入仓库独立展示，RepositoryFile 的 language / bytes 不进入这组统计。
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function packStats(value: unknown) {
  if (!isRecord(value)) return null
  const count = (items: unknown) => Array.isArray(items) ? items.length : null
  const files: unknown[] | null = Array.isArray(value.files) ? value.files : null
  const langs = files?.every((f): f is { path: string } => isRecord(f) && typeof f.path === 'string' && f.path.length > 0)
    ? topLabels(files, f => extLang(f.path)) : null
  const bytes = files?.reduce<number | null>((sum, f) => {
    if (sum === null || !isRecord(f) || typeof f.size !== 'number' || !Number.isSafeInteger(f.size) || f.size < 0) return null
    return sum + f.size
  }, 0) ?? null
  return {
    modules: count(value.modules),
    challenges: count(value.challenges),
    steps: isRecord(value.learningPath) ? count(value.learningPath.steps) : null,
    files: count(files),
    symbols: count(value.symbols),
    edges: isRecord(value.graph) ? count(value.graph.edges) : null,
    commit: isRecord(value.repo) && typeof value.repo.commit === 'string' && value.repo.commit.trim() ? value.repo.commit : null,
    langs,
    bytes,
  }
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
  const [importInitial, setImportInitial] = useState<ImportDialogInitialValues | null>(null)
  const [exploreInput, setExploreInput] = useState('')
  const [exploreError, setExploreError] = useState('')
  const [repositoryRefresh, setRepositoryRefresh] = useState(0)
  const closeImport = useCallback(() => {
    setImportInitial(null)
    setRepositoryRefresh((value) => value + 1)
  }, [])
  const openGeneratedImport = async (reuseKey: string) => {
    if (await openImport(reuseKey)) setView('generate')
  }

  const exploreRepository = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const value = exploreInput.trim()
    if (!value) return
    if (/^https?:\/\//i.test(value)) {
      try {
        parseGithubLink(value)
      } catch {
        setExploreError('请输入有效的 HTTPS GitHub 仓库链接，例如 github.com/pmndrs/zustand。')
        return
      }
      setImportInitial({ initialTab: 'link', initialLink: value })
    } else {
      setImportInitial({ initialTab: 'search', initialQuery: value })
    }
  }

  const enterRepo = (id: string) => {
    switchRepo(id)
    setView('map')
  }

  const currentStats = useMemo(() => packStats(pack), [pack])
  const semanticModules = pack?.modules ?? repository?.modules ?? []
  const hasSemantic = semanticModules.length > 0
  const pathSteps = pack?.generator.semantic === 'byok' ? IMPORTED_SEMANTIC_PATH_STEPS : pack ? PATH_STEPS : hasSemantic ? IMPORTED_SEMANTIC_PATH_STEPS : STRUCTURAL_PATH_STEPS

  // 预置仓库的 pack 是静态工件，直接并行读四份，让四张卡都显示真实计数而不是等用户切换仓库。
  const [presetStats, setPresetStats] = useState<Record<string, ReturnType<typeof packStats>>>({})
  useEffect(() => {
    const controller = new AbortController()
    setPresetStats({})
    const readStats = async (id: string, semantic: string) => {
      let stats: ReturnType<typeof packStats> = null
      try {
        const response = await fetch(`/data/${id}/${semantic === 'byok' ? 'byok-pack.json' : 'pack.json'}`, { signal: controller.signal })
        if (response.ok) stats = packStats(await response.json())
      } catch { /* 读取失败与合法的空集合分开显示。 */ }
      if (!controller.signal.aborted) setPresetStats(previous => ({ ...previous, [id]: stats }))
    }
    for (const repo of repos) {
      if (!pack || repo.id !== repoId) void readStats(repo.id, repo.semantic)
    }
    return () => controller.abort()
  }, [pack, repoId, repos])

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
        <div className="home-workbench">
        <div className="home-left">
        <header className="home-hero">
          <div className="home-hero-text">
            <div className="home-hero-brandline">
              <strong className="home-hero-brand">Repo<em>Pilot</em></strong>
              <span className="home-hero-eyebrow"><SparkIcon /> 开源项目学习教练</span>
            </div>
            <h1>从「看不懂」到「敢修改」</h1>
            <p className="home-hero-lede">看地图理清模块关系，读源码验证理解，再用挑战检验所学。</p>
            <form className="home-hero-search" role="search" aria-label="探索 GitHub 仓库" onSubmit={exploreRepository}>
              <SearchIcon />
              <input type="text" aria-label="仓库关键词或 GitHub 链接"
                placeholder="输入仓库关键词，或粘贴 GitHub 仓库链接"
                value={exploreInput} aria-invalid={Boolean(exploreError)}
                aria-describedby={exploreError ? 'home-explore-error' : undefined}
                onChange={(event) => { setExploreInput(event.target.value); setExploreError('') }} />
              <button type="submit" className="btn btn-primary home-explore" disabled={!exploreInput.trim()}>探索仓库</button>
            </form>
            {exploreError && <p className="home-hero-error" id="home-explore-error" role="alert">{exploreError}</p>}
            <div className="home-hero-alt">
                {repos.length > 0 && <span className="home-hero-alt-label">或试试</span>}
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
                <button className="btn home-import" type="button" onClick={() => setImportInitial({})}>导入其他仓库</button>
            </div>
          </div>
          <svg className="home-hero-art" viewBox="0 0 252 170" aria-hidden="true" focusable="false">
            <defs>
              <linearGradient id="home-screen-frame" x2=".9" y2="1">
                <stop stopColor="#c7b6ff" /><stop offset=".48" stopColor="#7050d8" /><stop offset="1" stopColor="#423480" />
              </linearGradient>
              <linearGradient id="home-screen-glass" x2="1" y2="1">
                <stop stopColor="#f5eeff" /><stop offset=".6" stopColor="#cab7ff" /><stop offset="1" stopColor="#9476e3" />
              </linearGradient>
              <linearGradient id="home-book-cover" x2="1" y2="1">
                <stop stopColor="#ffc788" /><stop offset="1" stopColor="#eb7f44" />
              </linearGradient>
              <radialGradient id="home-device-shadow"><stop stopColor="#73529b" stopOpacity=".32" /><stop offset="1" stopColor="#73529b" stopOpacity="0" /></radialGradient>
            </defs>
            <ellipse cx="136" cy="146" rx="108" ry="16" fill="url(#home-device-shadow)" />
            <path d="m41 130 144-9 35 12-145 14z" fill="#a99ae6" />
            <path d="m41 130 34 11 145-12v5L75 148l-34-12z" fill="#806bbd" />
            <g transform="translate(68 33) matrix(1 -.08 -.12 1 0 0)">
              <rect x="4" y="-3" width="150" height="100" rx="9" fill="#4f3c95" />
              <rect width="150" height="100" rx="9" fill="url(#home-screen-frame)" />
              <rect x="6" y="6" width="138" height="87" rx="5" fill="url(#home-screen-glass)" />
              <path d="M11 7h128q4 0 4 4v6H7v-6q0-4 4-4" fill="#7356b9" />
              <g fill="#f6d6bf"><circle cx="126" cy="12" r="1.6" /><circle cx="132" cy="12" r="1.6" /><circle cx="138" cy="12" r="1.6" /></g>
              <rect x="13" y="23" width="31" height="62" rx="3" fill="#fff" opacity=".67" />
              <path d="M19 33h17m-17 8h12m-12 8h16m-16 8h11" stroke="#b4a0d7" strokeWidth="3" strokeLinecap="round" />
              <path d="m72 44-9 8 9 8m18-16 9 8-9 8m-6-21-7 25" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            </g>
            <g transform="translate(175 62) rotate(6)">
              <rect x="3" y="3" width="54" height="60" rx="8" fill="#bca8d8" opacity=".5" />
              <rect width="54" height="60" rx="8" fill="#fff8f3" stroke="#e9d7df" />
              <g fill="#9676d8"><circle cx="12" cy="15" r="5" /><circle cx="12" cy="30" r="5" /><circle cx="12" cy="45" r="5" /></g>
              <path d="m10 15 1.5 1.5 3-3m-4.5 16.5 1.5 1.5 3-3m-4.5 16.5 1.5 1.5 3-3" fill="none" stroke="white" strokeWidth="1.4" />
              <path d="M23 15h20M23 30h15m-15 15h18" stroke="#c5aec9" strokeWidth="3" strokeLinecap="round" />
            </g>
            <g transform="translate(29 64) rotate(-9)">
              <rect x="3" y="3" width="34" height="34" rx="9" fill="#df9257" />
              <rect width="34" height="34" rx="9" fill="url(#home-book-cover)" />
              <path d="m12 12-5 5 5 5m10-10 5 5-5 5m-3-13-4 16" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </g>
            <path d="m161 137 39-5 27 10-40 6z" fill="#ffc899" />
            <path d="m161 137 26 11v6l-26-11z" fill="#ed9559" />
            <path d="m187 148 40-6v6l-40 6z" fill="#ffe3c6" />
          </svg>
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
                const isCurrent = Boolean(pack && repo.id === repoId)
                const stats = isCurrent ? currentStats : presetStats[repo.id]
                const incomplete = stats === null || (stats && Object.values(stats).includes(null))
                const slug = repo.github.split('/')[1] ?? repo.id
                return (
                  <article key={repo.id} className={`home-repo-card${isCurrent ? ' current' : ''}`}>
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
                    {stats && (
                      <>
                        <dl className="home-stats">
                          <div><dt>模块</dt><dd>{stats.modules ?? '—'}</dd></div>
                          <div><dt>挑战</dt><dd>{stats.challenges ?? '—'}</dd></div>
                          <div><dt>路径步</dt><dd>{stats.steps ?? '—'}</dd></div>
                          <div><dt>文件</dt><dd>{stats.files ?? '—'}</dd></div>
                          <div><dt>符号</dt><dd>{stats.symbols ?? '—'}</dd></div>
                          <div><dt>关系边</dt><dd>{stats.edges ?? '—'}</dd></div>
                        </dl>
                        <p className="home-repo-commit mono">
                          {stats.commit && <span>commit {stats.commit.slice(0, 7)}</span>}
                          {stats.bytes !== null && <span>源码 {formatBytes(stats.bytes)}</span>}
                        </p>
                      </>
                    )}
                    {stats === undefined || incomplete ? (
                      <p className="home-repo-stat-status">{stats === undefined ? '读取中' : '统计暂不可用'}</p>
                    ) : null}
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
 
        <p className="home-guidance">
          示例问答默认无需 Key；如需真实模型，可在问答页切换 BYOK 直连你的服务商（Key 仅存页面内存）。四张精选卡的统计直接读自各自的真实工件（`data/仓库名/pack.json`），导入仓库以本机结构工件为准；不含访问量、耗时、命中率等运行时量。
        </p>
        </div>

        <aside className="home-right" aria-label="仓库概览与学习步骤">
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
              <p className="home-panel-foot">当前为免费结构模式。可使用 BYOK 生成语义模块与挑战，答题后记录本机掌握度。</p>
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

          <section className="home-panel home-step-track" aria-label="学习步骤快捷入口">
            <div className="home-panel-head"><h2><CompassIcon /> 学习步骤</h2></div>
            <ol>
              {pathSteps.map((step, index) => (
                <li key={step.view}>
                  <button type="button" onClick={() => setView(step.view)}>
                    <span className="home-track-number" aria-hidden>{index + 1}</span>
                    <span className="home-track-label">{step.label}</span>
                    <ArrowRightIcon />
                  </button>
                </li>
              ))}
            </ol>
          </section>
        </aside>
        </div>
      </div>
      {importInitial && <ImportDialog {...importInitial} onClose={closeImport} onOpen={openImport} onRestored={() => setRepositoryRefresh((value) => value + 1)} />}
    </div>
  )
}
