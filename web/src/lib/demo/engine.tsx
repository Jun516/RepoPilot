import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { DisplayKnowledgePack } from '../store'
import type { LearningRepositoryView } from '@repopilot/repository'
import { CitationChip } from '../../components/CitationChip'
import { computeIsoLayout, computeSemanticIsoLayout, computeStructuralIsoLayout } from '../isoLayout'
import { fitCanvasHeight, fitViewport } from './camera'
import type { DemoAction, DemoStep } from './scene'

function nameLines(name: string): string[] {
  const chars = Array.from(name)
  if (chars.length <= 12) return [name]
  const bracket = name.indexOf('（')
  if (bracket > 0 && Array.from(name.slice(bracket)).length <= 12) return [name.slice(0, bracket).trim(), name.slice(bracket)]
  const split = [...name.matchAll(/\s/g)].map((match) => match.index ?? -1).filter((index) => index > 0 && index <= 12).at(-1)
  if (split !== undefined) return [name.slice(0, split).trim(), name.slice(split).trim()]
  return [chars.slice(0, 12).join(''), chars.slice(12).join('')]
}

type BandAction = Exclude<DemoAction, { kind: 'focus' }>

const CONTENT_PADDING_PX = 16
const CAMERA_MIN_ZOOM = 0.4
const CAMERA_MAX_ZOOM = 1
const CANVAS_MAX_HEIGHT_RATIO = 0.45
const CANVAS_MIN_READABLE_HEIGHT_PX = 420
const CANVAS_DESKTOP_HEIGHT_CAP_PX = 660

function ActionCard({ action, moduleName, sourceKind }: { action: BandAction; moduleName: string; sourceKind: DemoSource['kind'] }) {
  const structural = sourceKind === 'structural'
  if (action.kind === 'flow') {
    return <article className="demo-action-card" data-action-kind="flow">
      <h3>flow · 源码依赖（结构）</h3>
      <svg className="demo-action-svg" viewBox="0 0 360 100" role="img" aria-label="有源码证据但未映射到 graph 的模块依赖，非调用事实">
        <rect vectorEffect="non-scaling-stroke" className="demo-mechanism-node" x="12" y="34" width="120" height="34" rx="8" />
        <rect vectorEffect="non-scaling-stroke" className="demo-mechanism-node" x="228" y="34" width="120" height="34" rx="8" />
        <path vectorEffect="non-scaling-stroke" className="demo-mechanism-link" d="M132 51 H228" />
        <path vectorEffect="non-scaling-stroke" className="demo-mechanism-arrow" d="m217 45 11 6 -11 6" />
        <text className="demo-mechanism-label" x="72" y="56">源模块</text>
        <text className="demo-mechanism-label" x="288" y="56">目标模块</text>
      </svg>
      <code className="demo-action-symbol">{action.payloadLabel}</code>
      <p>来自 depEdges 与真实导入语句；属结构层，未映射 graph 边，非调用事实。</p>
    </article>
  }
  if (action.kind === 'invoke') {
    return <article className="demo-action-card" data-action-kind="invoke">
      <h3>invoke · 源码调用线索</h3>
      <svg className="demo-action-svg" viewBox="0 0 360 100" role="img" aria-label={`${action.caller.name} 到 ${action.callee.name} 的源码调用线索，非运行追踪`}>
        <path vectorEffect="non-scaling-stroke" className="demo-mechanism-link" d="M72 68 Q180 -14 288 68" />
        <path vectorEffect="non-scaling-stroke" className="demo-mechanism-arrow" d="m277 68 11 0 -4 -10" />
        <rect vectorEffect="non-scaling-stroke" className="demo-mechanism-node" x="12" y="65" width="120" height="30" rx="8" />
        <rect vectorEffect="non-scaling-stroke" className="demo-mechanism-node" x="228" y="65" width="120" height="30" rx="8" />
        <text className="demo-mechanism-label" x="72" y="85">caller</text>
        <text className="demo-mechanism-label" x="288" y="85">callee</text>
        <circle vectorEffect="non-scaling-stroke" className="demo-invoke-pulse" r="5">
          <animateMotion dur="2s" repeatCount="indefinite" path="M72 68 Q180 -14 288 68" />
        </circle>
      </svg>
      <div className="demo-action-values">
        <div><span>caller · {action.caller.path}:{action.caller.line}</span><code>{action.caller.name}</code></div>
        <div><span>callee · {action.callee.path}:{action.callee.line}</span><code>{action.callee.name}</code></div>
      </div>
      <p>动画仅示意源码关系，不表示实际调用顺序或次数。</p>
    </article>
  }
  if (action.kind === 'stateDelta') {
    return <article className="demo-action-card" data-action-kind="stateDelta">
      <h3>stateDelta · 源码赋值</h3>
      <code className="demo-action-symbol">{action.symbol}</code>
      <svg className="demo-action-svg" viewBox="0 0 360 90" role="img" aria-label={`${action.symbol} 的 from 与 to 源码赋值，非执行结果`}>
        <rect vectorEffect="non-scaling-stroke" className="demo-mechanism-node demo-state-from" x="12" y="20" width="132" height="50" rx="8" />
        <path vectorEffect="non-scaling-stroke" className="demo-mechanism-link" d="M153 45 H207" />
        <path vectorEffect="non-scaling-stroke" className="demo-mechanism-arrow" d="m197 39 10 6 -10 6" />
        <rect vectorEffect="non-scaling-stroke" className="demo-mechanism-node demo-state-to" x="216" y="20" width="132" height="50" rx="8" />
        <text className="demo-mechanism-label" x="78" y="50">from · 初始赋值</text>
        <text className="demo-mechanism-label" x="282" y="50">to · 后续赋值</text>
      </svg>
      <div className="demo-action-values">
        <div className="demo-state-value-from" data-state-role="from"><span>from · 源码赋值</span><code>{action.from}</code></div>
        <div className="demo-state-value-to" data-state-role="to"><span>to · 源码赋值</span><code>{action.to}</code></div>
      </div>
      <p>只对照源码中的赋值表达式，非执行结果。</p>
    </article>
  }
  if (action.kind === 'branch') {
    return <article className="demo-action-card" data-action-kind="branch">
      <h3>branch · 源码分支</h3>
      <svg className="demo-action-svg" viewBox={`0 0 360 ${Math.max(100, action.arms.length * 44 + 20)}`} role="img" aria-label="并列展示全部源码分支，不推断实际走向">
        <path vectorEffect="non-scaling-stroke" className="demo-mechanism-node" d="m58 14 26 22 -26 22 -26 -22z" />
        <text className="demo-mechanism-label" x="58" y="41">?</text>
        {action.arms.map((arm, index) => <g key={index} className="demo-branch-arm" data-arm-index={index}>
          <title>{arm}</title>
          <path vectorEffect="non-scaling-stroke" className="demo-mechanism-link" d={`M84 36 C128 36 126 ${index * 44 + 36} 160 ${index * 44 + 36}`} />
          <rect vectorEffect="non-scaling-stroke" className="demo-mechanism-node" x="160" y={index * 44 + 20} width="188" height="32" rx="7" />
          <text className="demo-mechanism-label" x="254" y={index * 44 + 41}>分支 {index + 1}</text>
        </g>)}
      </svg>
      <ol className="demo-action-list">{action.arms.map((arm, index) => <li key={index}><code>{arm}</code></li>)}</ol>
      <p>各分支同时展示；不声称实际走过任何分支。</p>
    </article>
  }
  return <article className="demo-action-card" data-action-kind="expand">
    <h3>expand · 结构展开</h3>
    <code className="demo-action-symbol">{moduleName}</code>
    <svg className="demo-action-svg" viewBox={`0 0 360 ${Math.max(106, action.symbols.length * 38 + 62)}`} role="img" aria-label={`${moduleName} 的源码符号列表`}>
      <rect vectorEffect="non-scaling-stroke" className="demo-mechanism-node" x="12" y="8" width="336" height="34" rx="8" />
      <text className="demo-mechanism-label" x="180" y="30">{structural ? '文件 → 源码符号' : '模块 → 源码符号'}</text>
      {action.symbols.map((symbol, index) => <g key={`${symbol.path}-${symbol.line}-${index}`} className="demo-expand-symbol" data-path={symbol.path} data-line={symbol.line} style={{ animationDelay: `${index * 120}ms` }}>
        <title>{symbol.name} · {symbol.path}:{symbol.line}</title>
        <path vectorEffect="non-scaling-stroke" className="demo-mechanism-link" d={`M28 42 V${index * 38 + 78} H48`} />
        <rect vectorEffect="non-scaling-stroke" className="demo-mechanism-node" x="48" y={index * 38 + 62} width="300" height="30" rx="7" />
        <text className="demo-mechanism-symbol" x="60" y={index * 38 + 82}>{Array.from(symbol.name).length > 22 ? `${Array.from(symbol.name).slice(0, 21).join('')}…` : symbol.name}</text>
      </g>)}
    </svg>
    <ul className="demo-action-list demo-symbol-list">{action.symbols.map((symbol, index) => <li key={`${symbol.path}-${symbol.line}-${index}`} className="demo-expand-symbol" style={{ animationDelay: `${index * 120}ms` }}>
      <code>{symbol.name}</code><span>{symbol.path}:{symbol.line}–{symbol.endLine}</span>
    </li>)}</ul>
    <p>{structural ? '来自结构工件的真实符号索引；不表示运行时对象展开。' : sourceKind === 'semantic' ? '来自 BYOK 模块范围与真实符号索引；不表示运行时对象展开。' : '来自模块关键符号与 pack.symbols；属结构层，不表示运行时对象展开。'}</p>
  </article>
}

export type DemoSource =
  | { kind: 'preset'; pack: DisplayKnowledgePack }
  | { kind: 'semantic' | 'structural'; repository: LearningRepositoryView }

export function DemoEngine({ source, step, stepIndex, playing, showContext, onStep, stepIndices }: {
  source: DemoSource
  step: DemoStep
  stepIndex: number
  playing: boolean
  showContext: boolean
  onStep: (index: number) => void
  stepIndices?: Record<string, number>
}) {
  const focus = step.actions.find((action) => action.kind === 'focus')
  const visibleIds = new Set([step.moduleId, ...(focus?.neighbors ?? [])])
  const layout = useMemo(() => {
    if (source.kind === 'preset') return computeIsoLayout(source.pack)
    if (source.kind === 'semantic') return computeSemanticIsoLayout(source.repository, showContext ? undefined : [...visibleIds])
    return computeStructuralIsoLayout(source.repository, showContext ? undefined : [...visibleIds].map((id) => id.slice(5)))
  }, [source, showContext, step])
  const graph = source.kind === 'preset' ? source.pack.graph
    : source.kind === 'semantic' ? { edges: source.repository.semanticGraph ?? [] } : source.repository.graph
  const presentationById = useMemo(() => {
    if (source.kind === 'preset') return new Map(source.pack.modules.map((module) => [module.id, module]))
    const { repository } = source
    if (source.kind === 'structural') return new Map(repository.graph.nodes.map((node) => [node.id, { name: node.label, tagline: node.path }]))
    const modules = repository.modules?.length ? repository.modules
      : (repository.moduleScopes ?? []).map((scope) => ({ ...scope, tagline: '结构范围 · 尚无知识卡' }))
    return new Map(modules.map((module) => [module.id, { name: module.name, tagline: module.tagline }]))
  }, [source])
  const svgRef = useRef<SVGSVGElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<SVGGElement>(null)
  const mechanismRef = useRef<HTMLDivElement>(null)
  const cameraRef = useRef<SVGGElement>(null)
  const position = useRef<{ x: number; y: number; zoom: number } | null>(null)
  const [viewport, setViewport] = useState({ width: 0, height: 0 })
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 760px)').matches)

  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)')
    const sync = () => setMobile(media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    const svg = svgRef.current!
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const { width, height } = entry.contentRect
      setViewport((current) => current.width === width && current.height === height ? current : { width, height })
    })
    observer.observe(svg)
    return () => observer.disconnect()
  }, [])
  const flows = step.actions.filter((action) => action.kind === 'flow')
  const activeEdgeIds = new Set(focus?.relationEdgeIds ?? [])
  const flowEdgeIds = new Set(flows.flatMap((action) => action.edgeId === undefined ? [] : [action.edgeId]))
  const citations = step.panel.filter((row) => row.kind === 'evidenceOnly')
  const cards = step.actions.filter((action): action is BandAction =>
    action.kind !== 'focus' && (action.kind !== 'flow' || action.edgeId === undefined))
  const mechanismCards = cards.filter((action) => ['invoke', 'stateDelta', 'branch'].includes(action.kind))
  const structuralCards = cards.filter((action) => action.kind === 'expand' || action.kind === 'flow')

  useLayoutEffect(() => {
    const camera = cameraRef.current
    const content = contentRef.current
    if (!camera || !content || viewport.width <= 0 || viewport.height <= 0) return
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
    for (const element of content.querySelectorAll<SVGGraphicsElement>(
      '.demo-node[data-visible="true"], .demo-edges > g[data-visible="true"] .demo-edge')) {
      const box = element.getBBox()
      left = Math.min(left, box.x)
      top = Math.min(top, box.y)
      right = Math.max(right, box.x + box.width)
      bottom = Math.max(bottom, box.y + box.height)
    }
    if (right <= left || bottom <= top) return
    const bounds = { x: left, y: top, width: right - left, height: bottom - top }
    const viewScale = Math.min(viewport.width / layout.width, viewport.height / layout.height)
    const w = viewport.width / viewScale, h = viewport.height / viewScale
    const target = fitViewport(bounds, {
      x: (layout.width - w) / 2, y: (layout.height - h) / 2, width: w, height: h,
    }, {
      minZoom: CAMERA_MIN_ZOOM,
      maxZoom: CAMERA_MAX_ZOOM,
      padding: CONTENT_PADDING_PX / viewScale,
    })
    const wrap = wrapRef.current
    if (wrap && !mobile) {
      const maxHeight = Math.min(CANVAS_DESKTOP_HEIGHT_CAP_PX, CANVAS_MAX_HEIGHT_RATIO * window.innerHeight)
      const natural = fitCanvasHeight(bounds, viewport.width, CONTENT_PADDING_PX, maxHeight)
      const height = Math.max(CANVAS_MIN_READABLE_HEIGHT_PX, natural)
      wrap.dataset.fitContent = 'true'
      wrap.style.setProperty('--demo-canvas-fit-height', `${height}px`)
    } else if (wrap) {
      delete wrap.dataset.fitContent
      wrap.style.removeProperty('--demo-canvas-fit-height')
    }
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
  }, [layout, mobile, showContext, step, viewport])

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const syncAnimations = () => {
      const svgs = [svgRef.current, ...(mechanismRef.current?.querySelectorAll('svg') ?? [])]
      for (const svg of svgs) {
        if (playing && !media.matches) svg?.unpauseAnimations()
        else svg?.pauseAnimations()
      }
    }
    syncAnimations()
    media.addEventListener('change', syncAnimations)
    return () => media.removeEventListener('change', syncAnimations)
  }, [playing, step])

  return (
    <>
      <div ref={wrapRef} className="demo-canvas-wrap">
        <svg ref={svgRef} className="demo-canvas" viewBox={`0 0 ${layout.width} ${layout.height}`} role="img" aria-label={`第 ${stepIndex + 1} 步：${step.title}，工件结构关系演示，非运行追踪`}>
          <defs>
            <marker id="demo-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#e8930c" />
            </marker>
          </defs>
          <g ref={cameraRef} className="demo-camera">
            <path className="demo-grid-plane" d="M88 380 560 112 1110 374 636 590Z" />
            <g ref={contentRef} className="demo-canvas-content" data-demo-content>
            <g className="demo-edges" aria-label="工件结构关系，非调用事实">
              {layout.edges.map((route) => {
                const edge = graph.edges.find((item) => item.id === route.id)!
                const active = activeEdgeIds.has(edge.id)
                const flowing = flowEdgeIds.has(edge.id)
                const visible = showContext || (visibleIds.has(edge.from) && visibleIds.has(edge.to)
                  && (edge.from === step.moduleId || edge.to === step.moduleId))
                return (
                  <g key={edge.id} data-edge-id={edge.id} data-active={active} data-flowing={flowing} data-visible={visible} style={{ display: visible ? undefined : 'none' }}>
                    <path className={`demo-edge${active ? ' is-active' : ''}`} d={route.path} markerEnd={active ? 'url(#demo-arrow)' : undefined} />
                    {flowing && <>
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
                const presentation = presentationById.get(node.id)!
                const active = node.id === step.moduleId
                const relation = active ? 'focus' : focus?.neighbors.includes(node.id) ? 'neighbor' : 'other'
                const visible = showContext || visibleIds.has(node.id)
                const lines = nameLines(presentation.name)
                const targetStep = source.kind === 'preset' ? node.stepIndex : stepIndices?.[node.id]
                return (
                  <g key={node.id} className={`demo-node ${active ? 'is-active' : relation === 'neighbor' ? 'is-neighbor' : 'is-other'}${node.stepIndex < stepIndex ? ' is-done' : ''}`}
                    data-module-id={node.id} data-active={active} data-relation={relation} data-step-index={node.stepIndex} data-visible={visible}
                    data-action-kind={active ? 'focus' : undefined} role="button" tabIndex={visible ? 0 : -1} aria-hidden={!visible}
                    aria-label={targetStep === undefined ? presentation.name : `跳到结构步骤：${presentation.name}`} style={{ display: visible ? undefined : 'none' }}
                    onClick={() => targetStep !== undefined && onStep(targetStep)} onKeyDown={(event) => {
                      if ((event.key === 'Enter' || event.key === ' ') && targetStep !== undefined) { event.preventDefault(); onStep(targetStep) }
                    }}>
                    <title>{presentation.name} · {presentation.tagline}</title>
                    <polygon className="demo-node-halo" points={node.top} />
                    <polygon className="demo-node-side-left" points={node.left} />
                    <polygon className="demo-node-side-right" points={node.right} />
                    <polygon className="demo-node-platform" points={node.top} />
                    <rect className="demo-node-card" x={node.x - 82} y={node.y - 112}
                      width={164} height={80} rx={11} />
                    <rect className="demo-node-accent" x={node.x - 82} y={node.y - 112}
                      width={5} height={80} rx={2.5} />
                    <text className="demo-node-step" x={node.x - 66} y={node.y - 91}
                      style={{ fontSize: '9.5px' }}>{source.kind === 'semantic' ? 'MODULE' : source.kind === 'structural' ? 'FILE' : `STEP ${String(node.stepIndex + 1).padStart(2, '0')}`}</text>
                    <text className="demo-node-name" x={node.x - 66} y={node.y - 70}
                      style={{ fontSize: '12.5px' }}>{lines[0]}</text>
                    {lines[1] && <text className="demo-node-name" x={node.x - 66} y={node.y - 53}
                      style={{ fontSize: '12.5px' }}>{lines[1]}</text>}
                  </g>
                )
              })}
            </g>
            </g>
          </g>
        </svg>
      </div>
      <div className="demo-canvas-evidence">
        <span>当前步源码</span>
        {citations.map((row) => <CitationChip key={row.evidence.where} cite={row.evidence.cite} label={`演示第 ${stepIndex + 1} 步 · ${step.title}`} />)}
      </div>
      {cards.length > 0 && <div ref={mechanismRef} className="demo-mechanism-band" data-playing={playing}
        aria-label={mechanismCards.length > 0 ? '源码机制与结构展开' : '结构展开'}>
        {mechanismCards.length > 0 && <section className="demo-mechanism-group" data-group-kind="mechanism">
          <div className="demo-mechanism-head"><strong>源码机制</strong><span>源码启发式 · 非运行追踪</span></div>
          <div className="demo-mechanism-cards">
            {mechanismCards.map((action, index) => <ActionCard key={`${step.id}-mechanism-${index}`} action={action}
              moduleName={presentationById.get(step.moduleId)?.name ?? step.title} sourceKind={source.kind} />)}
          </div>
        </section>}
        {structuralCards.length > 0 && <section className="demo-mechanism-group" data-group-kind="structural">
          <div className="demo-mechanism-head"><strong>结构展开</strong><span>{source.kind === 'semantic' ? '来自 BYOK 模块范围与真实符号索引' : source.kind === 'structural' ? '来自真实符号索引与文件依赖' : '来自模块关键符号与 pack.symbols'} · 非运行追踪</span></div>
          <div className="demo-mechanism-cards">
            {structuralCards.map((action, index) => <ActionCard key={`${step.id}-structural-${index}`} action={action}
              moduleName={presentationById.get(action.kind === 'expand' ? action.moduleId : step.moduleId)?.name ?? step.title}
              sourceKind={source.kind} />)}
          </div>
        </section>}
      </div>}
    </>
  )
}
