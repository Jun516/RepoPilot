import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { PublicKnowledgePack } from '@schema'
import { computeIsoLayout, demoStepDuration } from '../lib/isoLayout'
import { LAYER_META, useApp } from '../store'
import { CitationChip } from './CitationChip'
import { ChevronLeftIcon, ChevronRightIcon, PlayIcon, XIcon } from './Icons'
import './DemoView.css'

const LAYER_HEX: Record<string, string> = {
  core: '#b45309',
  binding: '#2457d6',
  middleware: '#7c3aed',
  utility: '#0d8a72',
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M8 5v14M16 5v14" />
    </svg>
  )
}

function nameLines(name: string): [string, string] {
  const chars = Array.from(name)
  if (chars.length <= 12) return [name, '']
  const bracket = name.indexOf('（')
  if (bracket > 0 && chars.length - Array.from(name.slice(0, bracket)).length <= 12) {
    return [name.slice(0, bracket).trim(), name.slice(bracket)]
  }
  const spaces = Array.from(name.matchAll(/\s/g)).map((match) => match.index ?? -1).filter((index) => index > 0 && index <= 12)
  const split = spaces.at(-1)
  if (split !== undefined) return [name.slice(0, split).trim(), name.slice(split).trim()]
  return [chars.slice(0, 12).join(''), chars.slice(12, 24).join('')]
}

export function DemoView({ pack }: { pack: PublicKnowledgePack }) {
  const steps = pack.learningPath?.steps ?? []
  const setView = useApp((s) => s.setView)
  const exitTour = useApp((s) => s.exitTour)
  const [stepIndex, setStepIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [nonce, setNonce] = useState(0)
  const svgRef = useRef<SVGSVGElement>(null)
  const canvasWrapRef = useRef<HTMLDivElement>(null)
  const timelineRef = useRef<HTMLDivElement>(null)

  const layout = useMemo(() => computeIsoLayout(pack), [pack])
  const moduleById = useMemo(() => new Map(pack.modules.map((module) => [module.id, module])), [pack.modules])
  const activeStep = steps[stepIndex] ?? steps[0]
  const activeModule = activeStep ? moduleById.get(activeStep.moduleId) : undefined
  const activeEdgeIds = useMemo(() => new Set(activeStep?.relationEdgeIds ?? []), [activeStep])
  const duration = activeModule ? demoStepDuration(activeModule) : 4000

  const goTo = useCallback((index: number) => {
    if (steps.length === 0) return
    setPlaying(false)
    setStepIndex(Math.max(0, Math.min(steps.length - 1, index)))
    setNonce((value) => value + 1)
  }, [steps.length])

  const togglePlay = useCallback(() => {
    if (steps.length < 2) return
    if (playing) {
      setPlaying(false)
      return
    }
    if (stepIndex >= steps.length - 1) {
      setStepIndex(0)
      setNonce((value) => value + 1)
    }
    setPlaying(true)
  }, [playing, stepIndex, steps.length])

  const exitDemo = useCallback(() => {
    setPlaying(false)
    exitTour()
    setView('map')
  }, [exitTour, setView])

  // 无论从自由地图还是学习路径进入，返回时都保持地图自由探索语义。
  useEffect(() => { exitTour() }, [exitTour])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.matches('input, textarea, select, [contenteditable="true"]')) return
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        goTo(stepIndex + 1)
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        goTo(stepIndex - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goTo, stepIndex])

  useEffect(() => {
    if (!playing || steps.length < 2) return
    if (stepIndex >= steps.length - 1) {
      setPlaying(false)
      return
    }
    const timer = window.setTimeout(() => {
      setStepIndex((index) => Math.min(index + 1, steps.length - 1))
      setNonce((value) => value + 1)
    }, duration)
    return () => window.clearTimeout(timer)
  }, [duration, playing, stepIndex, steps.length])

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    if (playing) svg.unpauseAnimations()
    else svg.pauseAnimations()
  }, [playing, stepIndex, nonce])

  useEffect(() => {
    const track = timelineRef.current
    const current = track?.querySelector<HTMLElement>(`[data-step-index="${stepIndex}"]`)
    if (!track || !current) return
    track.scrollTo({ left: current.offsetLeft - track.clientWidth / 2 + current.clientWidth / 2, behavior: 'smooth' })

    const canvas = canvasWrapRef.current
    const node = canvas?.querySelector<SVGGElement>(`.demo-node[data-step-index="${stepIndex}"]`)
    if (!canvas || !node || canvas.scrollWidth <= canvas.clientWidth) return
    const canvasRect = canvas.getBoundingClientRect()
    const nodeRect = node.getBoundingClientRect()
    canvas.scrollTo({
      left: canvas.scrollLeft + nodeRect.left - canvasRect.left - canvas.clientWidth / 2 + nodeRect.width / 2,
      behavior: 'smooth',
    })
  }, [stepIndex])

  if (!activeStep || !activeModule) {
    return <div className="demo-empty">当前工件没有可演示的学习路径。</div>
  }

  const activeEdges = pack.graph.edges.filter((edge) => activeEdgeIds.has(edge.id))
  const connectedIds = new Set<string>([activeModule.id])
  for (const edge of activeEdges) {
    connectedIds.add(edge.from)
    connectedIds.add(edge.to)
  }
  const meta = LAYER_META[activeModule.layer]!
  const layerStyle = {
    '--layer-color': meta.color,
    '--layer-soft': meta.soft,
  } as CSSProperties
  const nameOf = (id: string) => moduleById.get(id)?.name ?? id
  const stepOf = (id: string) => steps.findIndex((step) => step.moduleId === id)

  const activateNode = (event: ReactKeyboardEvent<SVGGElement>, index: number) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      goTo(index)
    }
  }

  return (
    <div
      className="demo-view"
      data-playing={playing}
      data-step-index={stepIndex}
      data-step-id={activeStep.id}
      data-module-id={activeModule.id}
      style={layerStyle}
    >
      <section className="demo-stage" aria-label="等轴测模块协作演示">
        <div className="demo-stage-head">
          <div>
            <p className="demo-eyebrow">Interactive architecture story</p>
            <h2 className="demo-stage-title">状态更新与订阅流程</h2>
            <p className="demo-stage-subtitle">沿真实学习路径，逐步看清模块如何连接、扩展与协作。</p>
          </div>
          <span className="demo-live"><span className="demo-live-dot" />{playing ? 'PLAYING' : 'PAUSED'}</span>
        </div>

        <div className="demo-canvas-wrap" ref={canvasWrapRef}>
          <svg
            ref={svgRef}
            className="demo-canvas"
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            role="img"
            aria-label={`第 ${stepIndex + 1} 步：${activeModule.name}，${activeEdges.length} 条协作关系`}
          >
            <defs>
              <marker id="demo-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#e8930c" />
              </marker>
            </defs>
            <path className="demo-grid-plane" d="M88 380 560 112 1110 374 636 590Z" />

            <g className="demo-edges" aria-label="真实模块关系边">
              {layout.edges.map((route) => {
                const edge = pack.graph.edges.find((item) => item.id === route.id)!
                const active = activeEdgeIds.has(edge.id)
                return (
                  <g key={edge.id} data-edge-id={edge.id} data-active={active}>
                    <path className={`demo-edge${active ? ' is-active' : ''}`} d={route.path} markerEnd={active ? 'url(#demo-arrow)' : undefined} />
                    {active && (
                      <>
                        <path className="demo-edge-flow" d={route.path} />
                        <circle key={`${edge.id}-${nonce}`} className="demo-edge-pulse" r="4.5">
                          <animateMotion dur="1.4s" repeatCount="indefinite" path={route.path} />
                        </circle>
                        <text className="demo-edge-label" x={route.labelX} y={route.labelY}>{edge.label}</text>
                      </>
                    )}
                  </g>
                )
              })}
            </g>

            <g className="demo-nodes">
              {layout.nodes.map((node) => {
                const module = moduleById.get(node.id)
                if (!module) return null
                const active = node.id === activeModule.id
                const neighbor = connectedIds.has(node.id)
                const done = node.stepIndex < stepIndex
                const state = active ? 'is-active' : neighbor ? 'is-neighbor' : 'is-dim'
                const lines = nameLines(module.name)
                return (
                  <g
                    key={node.id}
                    className={`demo-node ${state}${done ? ' is-done' : ''}`}
                    data-module-id={node.id}
                    data-active={active}
                    data-step-index={node.stepIndex}
                    role="button"
                    tabIndex={0}
                    aria-label={`跳到第 ${node.stepIndex + 1} 步：${module.name}`}
                    onClick={() => goTo(node.stepIndex)}
                    onKeyDown={(event) => activateNode(event, node.stepIndex)}
                    style={{ '--node-color': LAYER_HEX[module.layer] ?? '#b45309' } as CSSProperties}
                  >
                    <title>{module.name} · {module.tagline}</title>
                    <polygon className="demo-node-halo" points={node.top} transform={`translate(0 2) scale(1.08) translate(${-node.x * 0.08} ${-node.y * 0.08})`} />
                    <polygon className="demo-node-side-left" points={node.left} />
                    <polygon className="demo-node-side-right" points={node.right} />
                    <polygon className="demo-node-platform" points={node.top} />
                    <path d={`M${node.x} ${node.y - 24}V${node.y - 30}`} stroke="var(--node-color)" strokeWidth="3" />
                    <rect className="demo-node-card" x={node.x - 82} y={node.y - 112} width="164" height="80" rx="11" />
                    <rect className="demo-node-accent" x={node.x - 82} y={node.y - 112} width="5" height="80" rx="2.5" />
                    <text className="demo-node-step" x={node.x - 66} y={node.y - 91}>STEP {String(node.stepIndex + 1).padStart(2, '0')}</text>
                    <text className="demo-node-name" x={node.x - 66} y={node.y - 70}>{lines[0]}</text>
                    {lines[1]
                      ? <text className="demo-node-name" x={node.x - 66} y={node.y - 53}>{lines[1]}</text>
                      : <text className="demo-node-layer" x={node.x - 66} y={node.y - 51}>{LAYER_META[module.layer]?.label ?? module.layer}</text>}
                  </g>
                )
              })}
            </g>
          </svg>
        </div>

        <div className="demo-stage-foot">
          <span>当前聚焦 <strong>{activeModule.name}</strong> · {activeEdges.length} 条真实关系</span>
          <div className="demo-stage-legend"><span><i className="demo-legend-line active" />当前协作</span><span><i className="demo-legend-line" />其他连接</span></div>
        </div>
      </section>

      <aside className="demo-narration" aria-label={`演示旁白：${activeModule.name}`}>
        <div className="demo-narration-head">
          <div className="demo-step-kicker">
            <span className="demo-step-count">STEP {String(stepIndex + 1).padStart(2, '0')} / {String(steps.length).padStart(2, '0')}</span>
            <span className="demo-layer-chip">{meta.label}</span>
          </div>
          <h2 className="demo-narration-title">{activeStep.title}</h2>
          <p className="demo-narration-tagline">{activeModule.tagline}</p>
        </div>
        <div className="demo-narration-body">
          <div className="demo-section-label">本步旁白 · 来自真实模块卡</div>
          <p className="demo-summary">{activeModule.summary}</p>

          <div className="demo-section-label">理解要点</div>
          <ul className="demo-detail-list">
            {activeModule.details.map((detail, index) => <li key={index}>{detail}</li>)}
          </ul>

          <div className="demo-section-label">协作关系 · {activeEdges.length} 条</div>
          <div className="demo-relations">
            {activeEdges.map((edge) => {
              const targetIndex = stepOf(edge.from === activeModule.id ? edge.to : edge.from)
              return (
                <button
                  key={edge.id}
                  className="demo-relation"
                  data-edge-id={edge.id}
                  onClick={() => targetIndex >= 0 && goTo(targetIndex)}
                  title="跳到相关模块"
                >
                  <span className="demo-relation-name">{nameOf(edge.from)}</span>
                  <span className="demo-relation-arrow">→</span>
                  <span className="demo-relation-name">{nameOf(edge.to)}</span>
                  <span className="demo-relation-label">{edge.label}{edge.typeOnly ? ' · 类型契约' : ' · 运行时连接'}</span>
                </button>
              )
            })}
          </div>

          <div className="demo-section-label">逐步证据 · 点击定位源码</div>
          <div className="demo-evidence">
            {activeStep.evidence.map((cite, index) => (
              <CitationChip key={`${cite.path}:${cite.startLine}:${index}`} cite={cite} label={`演示第 ${stepIndex + 1} 步 · ${activeModule.name}`} />
            ))}
          </div>
        </div>
      </aside>

      <section className="demo-controls" aria-label="演示播放控制">
        <div className="demo-control-head">
          <div className="demo-control-buttons">
            <button className="demo-control-btn demo-prev" onClick={() => goTo(stepIndex - 1)} disabled={stepIndex === 0} aria-label="上一步">
              <ChevronLeftIcon /> 上一步
            </button>
            <button className="demo-control-btn demo-play" onClick={togglePlay} aria-label={playing ? '暂停' : '播放'} aria-pressed={playing}>
              {playing ? <PauseIcon /> : <PlayIcon />}{playing ? '暂停' : stepIndex === steps.length - 1 ? '重播' : '播放'}
            </button>
            <button className="demo-control-btn demo-next" onClick={() => goTo(stepIndex + 1)} disabled={stepIndex === steps.length - 1} aria-label="下一步">
              下一步 <ChevronRightIcon />
            </button>
            <button className="demo-control-btn demo-exit" onClick={exitDemo} aria-label="退出演示">
              <XIcon /> 退出演示
            </button>
          </div>
          <div className="demo-control-status">
            <strong>第 {stepIndex + 1} / {steps.length} 步</strong>
            <span>←/→ 切换 · 本步约 {(duration / 1000).toFixed(1)} 秒</span>
          </div>
        </div>
        <div className="demo-progress" aria-hidden><div className="demo-progress-fill" style={{ width: `${((stepIndex + 1) / steps.length) * 100}%` }} /></div>
        <div ref={timelineRef} className="demo-timeline" role="tablist" aria-label="演示步骤时间轴">
          {steps.map((step, index) => {
            const module = moduleById.get(step.moduleId)
            return (
              <button
                key={step.id}
                className={`demo-step${index === stepIndex ? ' is-active' : ''}${index < stepIndex ? ' is-done' : ''}`}
                data-step-index={index}
                data-step-id={step.id}
                role="tab"
                aria-selected={index === stepIndex}
                onClick={() => goTo(index)}
                title={step.title}
              >
                <span className="demo-step-number">{index + 1}</span>
                <span className="demo-step-name">{module?.name ?? step.title}</span>
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}
