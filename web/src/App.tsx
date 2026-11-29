import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useApp } from './store'
import { TopBar } from './components/TopBar'
import { HomeView } from './components/HomeView'
import { MapView } from './components/MapView'
import { DemoView } from './components/DemoView'
import { SourceView } from './components/SourceView'
import { ChallengesView } from './components/ChallengesView'
import { AskView } from './components/AskView'
import { GenerationView } from './components/GenerationView'
import { RefreshIcon } from './components/Icons'

function LoadingState() {
  const repoId = useApp((s) => s.repoId)
  return (
    <div className="center-state">
      <svg className="loader-mark" viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="8" fill="#241c14" />
        <circle cx="16" cy="16" r="9" fill="none" stroke="#e8930c" strokeWidth="2.5" />
        <path d="M16 7 L18.5 13.5 L16 16 L13.5 13.5 Z" fill="#e8930c" />
        <circle cx="16" cy="16" r="2.4" fill="#f7f3ec" />
      </svg>
      <h3>正在加载知识工件</h3>
      <div className="skeleton-bar" />
      <p>{repoId} · tree-sitter 真实解析 + 已校验引用</p>
    </div>
  )
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="center-state">
      <h3>知识工件加载失败</h3>
      <p className="mono">{message}</p>
      <p>请先运行索引管线生成工件：<span className="mono">npm run index --workspace=@repopilot/pipeline</span></p>
      <button className="btn btn-primary" onClick={onRetry}>
        <RefreshIcon /> 重试
      </button>
    </div>
  )
}

export default function App() {
  const loadState = useApp((s) => s.loadState)
  const error = useApp((s) => s.error)
  const pack = useApp((s) => s.pack)
  const repository = useApp((s) => s.repository)
  const view = useApp((s) => s.view)
  const load = useApp((s) => s.load)

  useEffect(() => {
    void load()
  }, [load])

  const supported = ['map','demo','source'].includes(view)
  const [spotlight,setSpotlight] = useState(false)
  const returnFocus = useRef<HTMLElement | null>(null)
  const toggle = () => {
    if (spotlight) {
      setSpotlight(false)
      const target = returnFocus.current
      requestAnimationFrame(() => { if (target?.isConnected) target.focus() })
    } else {
      const active = document.activeElement
      if (active instanceof HTMLElement && active.closest('.react-flow__minimap,.brand,.progress-ring')) {
        returnFocus.current = active
        document.querySelector<HTMLButtonElement>('.spotlight-toggle')?.focus()
      }
      setSpotlight(true)
    }
  }
  useEffect(() => {
    if (!supported || !spotlight) return
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open],[aria-modal="true"],[role="dialog"]')) toggle()
    }
    window.addEventListener('keydown',escape)
    return () => window.removeEventListener('keydown',escape)
  }, [supported,spotlight])
  return (
    <div className={supported && spotlight ? 'app spotlight' : 'app'}>
      <TopBar spotlight={spotlight} onSpotlight={supported ? toggle : undefined} rememberFocus={() => {
        returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      }} />
      <main className="app-body">
        {loadState === 'loading' && <LoadingState />}
        {loadState === 'error' && <ErrorState message={error ?? '未知错误'} onRetry={() => void load()} />}
        {loadState === 'ready' && repository && (
          <AnimatePresence mode="wait">
            <motion.div
              key={view}
              className="view"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
            >
              {view === 'home' && <HomeView />}
              {view === 'map' && <MapView pack={pack ?? undefined} repository={repository} />}
              {view === 'demo' && <DemoView pack={pack ?? undefined} repository={repository} />}
              {view === 'source' && <SourceView pack={pack ?? undefined} repository={repository} />}
              {view === 'challenges' && <ChallengesView pack={pack ?? undefined} repository={repository} />}
              {view === 'ask' && <AskView />}
              {view === 'generate' && <GenerationView />}
            </motion.div>
          </AnimatePresence>
        )}
      </main>
    </div>
  )
}