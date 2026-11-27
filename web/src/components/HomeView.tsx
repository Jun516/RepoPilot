import { useApp } from '../store'
import { ArrowRightIcon, CompassIcon } from './Icons'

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

export function HomeView() {
  const repos = useApp((s) => s.repos)
  const repoId = useApp((s) => s.repoId)
  const pack = useApp((s) => s.pack)
  const switchRepo = useApp((s) => s.switchRepo)
  const setView = useApp((s) => s.setView)
  const load = useApp((s) => s.load)

  const enterRepo = (id: string) => {
    switchRepo(id)
    setView('map')
  }

  const currentStats = pack
    ? {
        modules: pack.modules.length,
        challenges: pack.challenges.length,
        steps: pack.learningPath?.steps.length ?? 0,
        files: pack.files.length,
        symbols: pack.symbols.length,
        edges: pack.graph.edges.length,
        commit: pack.repo.commit,
      }
    : null

  return (
    <div className="home-view">
      <div className="home-inner">
        <header className="home-hero">
          <div className="home-hero-text">
            <h1>Repo<span>Pilot</span> · 开源项目学习教练</h1>
            <p>理解 → 验证 → 动手。基于真实源码证据的学习闭环：地图、示例问答、引用溯源与挑战答题。</p>
          </div>
          <button className="btn btn-primary home-start" type="button" onClick={() => enterRepo('zustand')}>
            <CompassIcon /> 从 zustand 开始体验
          </button>
        </header>

        <section className="home-path" aria-label="30 秒评委快速体验路径">
          <div className="home-path-head">
            <h2>30 秒评委快速体验</h2>
            <p>无需 Key、无需配置。选择仓库后依次走完五步。</p>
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
            {PATH_STEPS.map((step, i) => (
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
    </div>
  )
}
