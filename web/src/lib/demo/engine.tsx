import { useEffect, useMemo, useRef, useState } from 'react'
import type { PublicKnowledgePack } from '@schema'
import { CitationChip } from '../../components/CitationChip'
import { computeIsoLayout } from '../isoLayout'
import type { DemoStep } from './scene'

function nameLines(name: string): string[] {
  const chars = Array.from(name)
  if (chars.length <= 12) return [name]
  const bracket = name.indexOf('（')
  if (bracket > 0 && Array.from(name.slice(bracket)).length <= 12) return [name.slice(0, bracket).trim(), name.slice(bracket)]
  const split = [...name.matchAll(/\s/g)].map((match) => match.index ?? -1).filter((index) => index > 0 && index <= 12).at(-1)
  if (split !== undefined) return [name.slice(0, split).trim(), name.slice(split).trim()]
  return [chars.slice(0, 12).join(''), chars.slice(12, 24).join('')]
}

export function DemoEngine({ pack, step, stepIndex, playing, showContext, onStep }: {
  pack: PublicKnowledgePack
  step: DemoStep
  stepIndex: number
  playing: boolean
  showContext: boolean
  onStep: (index: number) => void
}) {
  const layout = useMemo(() => computeIsoLayout(pack), [pack])
  const moduleById = useMemo(() => new Map(pack.modules.map((module) => [module.id, module])), [pack])
  const svgRef = useRef<SVGSVGElement>(null)
  const cameraRef = useRef<SVGGElement>(null)
  const position = useRef<{ x: number; y: number; zoom: number } | null>(null)
  const [viewportWidth, setViewportWidth] = useState(layout.width)

  useEffect(() => {
    const svg = svgRef.current!
    const observer = new ResizeObserver(() => setViewportWidth(svg.clientWidth))
    observer.observe(svg)
    return () => observer.disconnect()
  }, [])
  const focus = step.actions.find((action) => action.kind === 'focus')
  const visibleIds = new Set([step.moduleId, ...(focus?.neighbors ?? [])])
  const flows = step.actions.filter((action) => action.kind === 'flow')
  const activeEdgeIds = new Set(flows.map((action) => action.edgeId))
  const citations = step.panel.filter((row) => row.kind === 'evidenceOnly')

  useEffect(() => {
    const camera = cameraRef.current
    if (!camera) return
    const nodes = layout.nodes.filter((node) => showContext || step.camera.focusModuleIds.includes(node.id))
    const active = nodes.find((node) => node.id === step.moduleId)!
    const zoom = showContext ? 0.88 : step.camera.zoom * Math.max(1, Math.min(1.65, 600 / viewportWidth))
    const centerX = showContext ? (Math.min(...nodes.map((node) => node.x)) + Math.max(...nodes.map((node) => node.x))) / 2 : active.x
    const centerY = showContext ? (Math.min(...nodes.map((node) => node.y - 112)) + Math.max(...nodes.map((node) => node.y + 36))) / 2 : active.y - 38
    const target = { x: layout.width / 2 - centerX * zoom, y: layout.height / 2 - centerY * zoom, zoom }
    const start = position.current ?? target
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    const started = performance.now()
    camera.dataset.moving = 'true'
    const tick = (now: number) => {
      const progress = reduceMotion ? 1 : Math.min(1, (now - started) / 650)
      const eased = progress * progress * (3 - 2 * progress)
      const next = {
        x: start.x + (target.x - start.x) * eased,
        y: start.y + (target.y - start.y) * eased,
        zoom: start.zoom + (target.zoom - start.zoom) * eased,
      }
      position.current = next
      camera.setAttribute('transform', `translate(${next.x} ${next.y}) scale(${next.zoom})`)
      camera.dataset.moving = String(progress < 1)
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    tick(started)
    return () => cancelAnimationFrame(frame)
  }, [layout, showContext, step, viewportWidth])

  useEffect(() => {
    if (playing) svgRef.current?.unpauseAnimations()
    else svgRef.current?.pauseAnimations()
  }, [playing, step])

  return (
    <>
      <div className="demo-canvas-wrap">
        <svg ref={svgRef} className="demo-canvas" viewBox={`0 0 ${layout.width} ${layout.height}`} role="img" aria-label={`第 ${stepIndex + 1} 步：${step.title}，工件结构关系演示，非运行追踪`}>
          <defs>
            <marker id="demo-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#e8930c" />
            </marker>
          </defs>
          <g ref={cameraRef} className="demo-camera">
            <path className="demo-grid-plane" d="M88 380 560 112 1110 374 636 590Z" />
            <g className="demo-edges" aria-label="工件结构关系，非调用事实">
              {layout.edges.map((route) => {
                const edge = pack.graph.edges.find((item) => item.id === route.id)!
                const active = activeEdgeIds.has(edge.id)
                const visible = showContext || (visibleIds.has(edge.from) && visibleIds.has(edge.to)
                  && (edge.from === step.moduleId || edge.to === step.moduleId))
                return (
                  <g key={edge.id} data-edge-id={edge.id} data-active={active} data-visible={visible} style={{ display: visible ? undefined : 'none' }}>
                    <path className={`demo-edge${active ? ' is-active' : ''}`} d={route.path} markerEnd={active ? 'url(#demo-arrow)' : undefined} />
                    {active && <>
                      <path className="demo-edge-flow" d={route.path} data-action-kind="flow" />
                      <circle key={`${step.id}-${edge.id}`} className="demo-edge-pulse" r="4.5">
                        <animateMotion dur="1.4s" repeatCount="indefinite" path={route.path} />
                      </circle>
                    </>}
                  </g>
                )
              })}
            </g>
            <g className="demo-nodes">
              {layout.nodes.map((node) => {
                const module = moduleById.get(node.id)!
                const active = node.id === step.moduleId
                const visible = showContext || visibleIds.has(node.id)
                const lines = nameLines(module.name)
                return (
                  <g key={node.id} className={`demo-node ${active ? 'is-active' : 'is-neighbor'}${node.stepIndex < stepIndex ? ' is-done' : ''}`}
                    data-module-id={node.id} data-active={active} data-step-index={node.stepIndex} data-visible={visible}
                    data-action-kind={active ? 'focus' : undefined} role="button" tabIndex={visible ? 0 : -1} aria-hidden={!visible}
                    aria-label={`跳到第 ${node.stepIndex + 1} 步：${module.name}`} style={{ display: visible ? undefined : 'none' }}
                    onClick={() => onStep(node.stepIndex)} onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onStep(node.stepIndex) }
                    }}>
                    <title>{module.name} · {module.tagline}</title>
                    <polygon className="demo-node-halo" points={node.top} />
                    <polygon className="demo-node-side-left" points={node.left} />
                    <polygon className="demo-node-side-right" points={node.right} />
                    <polygon className="demo-node-platform" points={node.top} />
                    <rect className="demo-node-card" x={node.x - 82} y={node.y - 112} width="164" height="80" rx="11" />
                    <rect className="demo-node-accent" x={node.x - 82} y={node.y - 112} width="5" height="80" rx="2.5" />
                    <text className="demo-node-step" x={node.x - 66} y={node.y - 91}>STEP {String(node.stepIndex + 1).padStart(2, '0')}</text>
                    <text className="demo-node-name" x={node.x - 66} y={node.y - 70}>{lines[0]}</text>
                    {lines[1] && <text className="demo-node-name" x={node.x - 66} y={node.y - 53}>{lines[1]}</text>}
                  </g>
                )
              })}
            </g>
          </g>
        </svg>
      </div>
      <div className="demo-canvas-evidence">
        <span>当前步源码</span>
        {citations.map((row) => <CitationChip key={row.evidence.where} cite={row.evidence.cite} label={`演示第 ${stepIndex + 1} 步 · ${step.title}`} />)}
      </div>
    </>
  )
}
