import { motion } from 'framer-motion'
import { useApp, type View } from '../store'
import { CodeIcon, GithubIcon, HomeIcon, InfoIcon, MapIcon, PlayIcon, TargetIcon, ZapIcon } from './Icons'

// 本项目自己的源码地址（与演示仓库的上游链接是两回事，措辞上必须分开）。
const PROJECT_REPO_URL = 'https://github.com/Jun516/RepoPilot'

const TABS: { id: View; label: string; icon: typeof MapIcon }[] = [
  { id: 'home', label: '首页', icon: HomeIcon },
  { id: 'map', label: '学习地图', icon: MapIcon },
  { id: 'demo', label: '动态演示', icon: PlayIcon },
  { id: 'source', label: '源码浏览', icon: CodeIcon },
  { id: 'challenges', label: '学习挑战', icon: TargetIcon },
  { id: 'ask', label: '问答', icon: InfoIcon },
  { id: 'generate', label: '语义生成', icon: ZapIcon },
]

function ProgressRing() {
  const pack = useApp((s) => s.pack)
  const repository = useApp((s) => s.repository)
  const answers = useApp((s) => s.answers)
  const answerKey = useApp((s) => s.answerKey)
  const challenges = pack?.challenges ?? repository?.challenges ?? []
  const total = challenges.length
  let correct = 0
  if (answerKey) {
    for (const ch of challenges) {
      const rec = answers[ch.id]
      if (rec?.graded && answerKey[ch.id]?.answer === rec.selected) correct++
    }
  }
  const r = 15
  const circ = 2 * Math.PI * r
  const frac = total > 0 ? correct / total : 0
  return (
    <div className="progress-ring" title={`挑战进度：答对 ${correct} / ${total}`}>
      <svg width="38" height="38">
        <circle className="ring-bg" cx="19" cy="19" r={r} fill="none" strokeWidth="3.5" />
        <circle
          className="ring-fg"
          cx="19"
          cy="19"
          r={r}
          fill="none"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - frac)}
        />
      </svg>
      <span className="progress-ring-label">
        {correct}/{total}
      </span>
    </div>
  )
}

const SEMANTIC_META: Record<string, { label: string; cls: string; title: string }> = {
  'fixture-handwritten': {
    label: '语义层 fixture',
    cls: 'fixture',
    title: '符号/依赖/源码为 tree-sitter 真实解析；模块讲解与题库为手工 fixture（已逐条对照源码校验）。',
  },
  qca: {
    label: 'QCA 生成 · 已校验',
    cls: 'qca',
    title: '模块卡/架构图/挑战题由 QCA 从真实源码生成，全部 file:line 引用经程序校验后才发布。',
  },
  byok: {
    label: 'BYOK 生成 · 已校验',
    cls: 'byok',
    title: '模块卡、挑战与演示由用户 BYOK 生成，保留 provider/model 来源；file:line 证据经程序校验后发布。',
  },
  mock: {
    label: '语义层 mock',
    cls: 'fixture',
    title: '语义层为占位 mock 数据，仅用于联调。',
  },
}

export function TopBar({ spotlight, onSpotlight, rememberFocus }: { spotlight:boolean; onSpotlight?: () => void; rememberFocus: () => void }) {
  const view = useApp((s) => s.view)
  const setView = useApp((s) => s.setView)
  const pack = useApp((s) => s.pack)
  const repository = useApp((s) => s.repository)
  const repoId = useApp((s) => s.repoId)
  const repos = useApp((s) => s.repos)
  const switchRepo = useApp((s) => s.switchRepo)
  const semantic = pack ? SEMANTIC_META[pack.generator.semantic] ?? SEMANTIC_META['fixture-handwritten']! : null

  return (
    <header className="topbar workspace-topbar">
      <div className="brand">
        <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#ed731c" />
          <path d="m10.5 11-5 5 5 5m11-10 5 5-5 5m-4-12-4 14" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </svg>
        <div>
          <div className="brand-name">
            Repo<em>Pilot</em>
          </div>
          <div className="brand-sub">开源项目学习教练</div>
        </div>
      </div>

      <nav className="tabs" aria-label="主导航">
        {TABS.filter((tab) => tab.id !== 'generate' || Boolean(repository && !pack)).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={`tab${view === id ? ' active' : ''}`}
            onClick={() => setView(id)}
            aria-label={label}
            title={label}
            aria-current={view === id ? 'page' : undefined}
          >
            <Icon />
            <span>{label}</span>
            {view === id && (
              <motion.div layoutId="tab-underline" className="tab-underline" transition={{ type: 'spring', stiffness: 500, damping: 35 }} />
            )}
          </button>
        ))}
      </nav>

      <div className="topbar-right">
        {onSpotlight && <button type="button" className="spotlight-toggle" aria-label="演示聚光灯" title="演示聚光灯"
          aria-pressed={spotlight} onPointerDown={() => { if (!spotlight) rememberFocus() }} onClick={onSpotlight}>
          <span aria-hidden>◉</span><span className="spotlight-label"> 聚光灯</span>
        </button>}
        {pack && repos.length > 1 && (
          <select
            className="repo-switch"
            value={repoId}
            onChange={(e) => switchRepo(e.target.value)}
            aria-label="切换演示仓库"
          >
            {repos.map((r) => (
              <option key={r.id} value={r.id}>
                {r.github}
              </option>
            ))}
          </select>
        )}
        {pack && (
          <div className="repo-badge">
            <a href={pack.repo.url} target="_blank" rel="noreferrer">
              {pack.repo.owner}/{pack.repo.name}
            </a>
            <span className="mono">
              {pack.repo.tag} · {pack.repo.commit.slice(0, 7)}
            </span>
          </div>
        )}
        {repository && !pack && (
          <div className="repo-badge">
            <a href={repository.repo.url} target="_blank" rel="noreferrer">{repository.repo.name}</a>
            <span className="mono">{repository.repo.version.slice(0, 7)}{repository.scope.scopeRoot ? ` · ${repository.scope.scopeRoot}` : ''}</span>
          </div>
        )}
        {repository && !pack && (
          <div className={`fixture-badge ${repository.provenance.semantic === 'byok' ? 'byok' : 'fixture'}`} title={repository.provenance.semantic === 'byok' ? '语义层由你的 BYOK 服务商生成，并通过结构、引用与演示门禁。' : '真实源码、符号和文件级依赖已就绪；语义层与挑战尚未生成。'}>
            <span className="fixture-dot" />
            <span>{repository.provenance.semantic === 'byok' ? 'BYOK 语义层 · 已校验' : '免费结构模式'}</span>
          </div>
        )}
        {semantic && (
          <div className={`fixture-badge ${semantic.cls}`} title={semantic.title}>
            <span className="fixture-dot" />
            <span>{semantic.label}</span>
          </div>
        )}
        {repository && <ProgressRing />}
        <a
          className="source-repo-link"
          href={PROJECT_REPO_URL}
          target="_blank"
          rel="noreferrer"
          aria-label="RepoPilot 自身源码仓库"
          title="RepoPilot 自己的源码：可下载后本地部署与修改（离线生成需要你自己的 Qoder 账户额度或 BYOK Key）"
        >
          <GithubIcon />
          <span>源码</span>
        </a>
      </div>
    </header>
  )
}
