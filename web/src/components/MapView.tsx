import { memo, useEffect, useMemo } from 'react'
import ReactFlow, {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  getSmoothStepPath,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from 'reactflow'
import 'reactflow/dist/style.css'
import type { MasteryState, ModuleCard, PublicKnowledgePack } from '@schema'
import { getModuleProgress } from '@repopilot/mastery'
import { LAYER_META, useApp } from '../store'
import { computeLayout, neighborhood, NODE_W, type Band, type EdgeRoute } from '../lib/mapLayout'
import { CompassIcon, FitIcon, PlayIcon, RouteIcon, TargetIcon } from './Icons'
import { ModulePanel } from './ModulePanel'
import { TourPanel } from './TourPanel'
import { StepTimeline } from './StepTimeline'

type FocusState = 'active' | 'neighbor' | 'dim' | 'none'

interface ModuleNodeData {
  module: ModuleCard
  challengeTotal: number
  challengeCorrect: number
  symbolCount: number
  selected: boolean
  index: number
  focus: FocusState
  step: number | null
  mastery: { state: MasteryState; attempts: number } | null
}

const MASTERY_LABEL: Record<MasteryState, string> = {
  unseen: '未学习',
  learning: '学习中',
  mastered: '已掌握',
}

const ModuleNode = memo(({ data }: NodeProps<ModuleNodeData>) => {
  const meta = LAYER_META[data.module.layer]!
  const selectModule = useApp((s) => s.selectModule)
  const gotoStep = useApp((s) => s.gotoStep)
  const setHovered = useApp((s) => s.setHovered)
  const mapMode = useApp((s) => s.mapMode)
  const done = data.challengeTotal > 0 && data.challengeCorrect === data.challengeTotal
  const activate = () => (mapMode === 'guided' ? gotoStep(data.step! - 1) : selectModule(data.module.id))
  return (
    <div
      className={`module-node focus-${data.focus}${data.selected ? ' selected' : ''}`}
      style={
        {
          '--layer-color': meta.color,
          '--layer-soft': meta.soft,
          animationDelay: `${data.index * 45}ms`,
        } as React.CSSProperties
      }
      onClick={activate}
      onMouseEnter={() => mapMode === 'free' && setHovered(data.module.id)}
      onMouseLeave={() => mapMode === 'free' && setHovered(null)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && activate()}
    >
      <Handle id="t-top" type="target" position={Position.Top} />
      <Handle id="t-bottom" type="target" position={Position.Bottom} />
      <Handle id="s-top" type="source" position={Position.Top} />
      <Handle id="s-bottom" type="source" position={Position.Bottom} />
      <Handle id="s-right" type="source" position={Position.Right} />
      <Handle id="t-left" type="target" position={Position.Left} />
      <Handle id="s-left" type="source" position={Position.Left} />
      <Handle id="t-right" type="target" position={Position.Right} />
      <div className="module-node-head">
        <span className="layer-chip">{meta.label}</span>
        {data.step !== null && <span className="node-step-badge">{data.step}</span>}
        {data.challengeTotal > 0 && (
          <span className={`node-challenge-count${done ? ' done' : ''}`} title="挑战答对 / 总数">
            <TargetIcon className="" />
            {data.challengeCorrect}/{data.challengeTotal}
          </span>
        )}
      </div>
      <div className="module-node-name">{data.module.name}</div>
      <div className="module-node-tag">{data.module.tagline}</div>
      <div className={`node-mastery state-${data.mastery ? data.mastery.state : 'none'}`}>
        <span className="node-mastery-dot" aria-hidden />
        <span>{data.mastery ? MASTERY_LABEL[data.mastery.state] : '暂无学习数据'}</span>
        {data.mastery && data.mastery.attempts > 0 && (
          <span className="node-mastery-count">{data.mastery.attempts} 次作答</span>
        )}
      </div>
      <div className="module-node-foot">
        <span className="node-entry">{data.module.entry.path.replace('src/', '')}</span>
        <span className="node-symbols">{data.symbolCount} 符号</span>
      </div>
    </div>
  )
})
ModuleNode.displayName = 'ModuleNode'

interface BandNodeData {
  band: Band
  label: string
  color: string
  soft: string
}

const BandNode = memo(({ data }: NodeProps<BandNodeData>) => (
  <div
    className="layer-band"
    style={
      {
        width: data.band.width,
        height: data.band.height,
        '--layer-color': data.color,
        '--layer-soft': data.soft,
      } as React.CSSProperties
    }
  >
    <span className="layer-band-label">{data.label}</span>
  </div>
))
BandNode.displayName = 'BandNode'

const nodeTypes = { module: ModuleNode, band: BandNode }

interface ModuleEdgeData {
  active: boolean
  dim: boolean
  nonce: number
  typeOnly: boolean
  route: EdgeRoute
}

function ModuleEdge(props: EdgeProps<ModuleEdgeData>) {
  const d = props.data
  const [path, defaultLabelX, defaultLabelY] = getSmoothStepPath({
    sourceX: props.sourceX,
    sourceY: props.sourceY,
    sourcePosition: props.sourcePosition,
    targetX: props.targetX,
    targetY: props.targetY,
    targetPosition: props.targetPosition,
    borderRadius: 14,
    centerX: d?.route.centerX,
    centerY: d?.route.centerY,
    offset: 20,
  })
  const labelX = d?.route.labelX ?? defaultLabelX
  const labelY = d?.route.labelY ?? defaultLabelY
  const active = d?.active ?? false
  const dim = d?.dim ?? false
  const typeOnly = d?.typeOnly ?? false
  const stroke = active ? 'var(--honey)' : typeOnly ? '#a8987f' : '#b45309'
  return (
    <g className={`module-edge${active ? ' is-active' : ''}${dim ? ' is-dim' : ''}`}>
      <BaseEdge
        id={props.id}
        path={path}
        labelX={labelX}
        labelY={labelY}
        label={dim ? undefined : props.label}
        labelStyle={{ fontFamily: 'var(--font-mono)', fontSize: 10, fill: active ? 'var(--honey-deep)' : '#8a7c69' }}
        labelBgStyle={{ fill: '#f6f1e7', fillOpacity: 0.92 }}
        labelBgPadding={[4, 2] as [number, number]}
        labelBgBorderRadius={4}
        style={{
          stroke,
          strokeWidth: active ? 2.6 : typeOnly ? 1.5 : 2,
          strokeDasharray: typeOnly ? '6 4' : undefined,
          opacity: dim ? 0.16 : 1,
        }}
        markerEnd={props.markerEnd}
      />
      {active && (
        <circle key={d?.nonce} r={4.5} fill="var(--honey)" stroke="#fffdf8" strokeWidth={1.5}>
          <animateMotion dur="1.5s" repeatCount="indefinite" path={path} />
        </circle>
      )}
    </g>
  )
}

const edgeTypes = { moduleEdge: ModuleEdge }

function layerHex(layer: string): string {
  switch (layer) {
    case 'core': return '#b45309'
    case 'binding': return '#2457d6'
    case 'middleware': return '#7c3aed'
    default: return '#0d8a72'
  }
}

function MapInner({ pack }: { pack: PublicKnowledgePack }) {
  const selectedModuleId = useApp((s) => s.selectedModuleId)
  const hoveredModuleId = useApp((s) => s.hoveredModuleId)
  const mapMode = useApp((s) => s.mapMode)
  const tourStep = useApp((s) => s.tourStep)
  const replayNonce = useApp((s) => s.replayNonce)
  const selectModule = useApp((s) => s.selectModule)
  const gotoStep = useApp((s) => s.gotoStep)
  const startTour = useApp((s) => s.startTour)
  const exitTour = useApp((s) => s.exitTour)
  const replay = useApp((s) => s.replay)
  const answers = useApp((s) => s.answers)
  const answerKey = useApp((s) => s.answerKey)
  const learningProfile = useApp((s) => s.learningProfile)
  const { fitView, setCenter } = useReactFlow()

  const layout = useMemo(() => computeLayout(pack), [pack])
  const guided = mapMode === 'guided'
  const activeId = guided ? layout.tour[tourStep] ?? null : selectedModuleId ?? hoveredModuleId
  const focus = useMemo(() => (activeId ? neighborhood(pack, activeId) : null), [pack, activeId])

  const { nodes, edges } = useMemo(() => {
    const moduleById = new Map(pack.modules.map((m) => [m.id, m]))
    const statsByModule = new Map<string, { total: number; correct: number }>()
    for (const ch of pack.challenges) {
      const s = statsByModule.get(ch.moduleId) ?? { total: 0, correct: 0 }
      s.total++
      const rec = answers[ch.id]
      if (rec?.graded && answerKey?.[ch.id]?.answer === rec.selected) s.correct++
      statsByModule.set(ch.moduleId, s)
    }
    const symbolCount = (m: ModuleCard) => {
      const paths = new Set([m.entry.path, ...m.keySymbols.map((k) => k.path)])
      return pack.symbols.filter((s) => paths.has(s.path)).length
    }
    const stepOf = new Map(layout.tour.map((id, i) => [id, i + 1]))

    const bandNodes: Node<BandNodeData>[] = layout.bands.map((b) => ({
      id: `band-${b.layer}`,
      type: 'band',
      position: { x: b.x, y: b.y },
      data: { band: b, label: LAYER_META[b.layer]!.label, color: LAYER_META[b.layer]!.color, soft: LAYER_META[b.layer]!.soft },
      draggable: false,
      selectable: false,
      connectable: false,
      zIndex: -1,
      className: 'band-node',
    }))

    const moduleNodes: Node<ModuleNodeData>[] = pack.graph.nodes.map((n, i) => {
      const m = moduleById.get(n.moduleId)!
      const stats = statsByModule.get(m.id) ?? { total: 0, correct: 0 }
      const pos = layout.positions[m.id] ?? { x: n.x, y: n.y }
      const focusState: FocusState = !focus ? 'none' : m.id === activeId ? 'active' : focus.nodes.has(m.id) ? 'neighbor' : 'dim'
      const progress = learningProfile ? getModuleProgress(learningProfile, m.id) : null
      return {
        id: n.id,
        type: 'module',
        position: pos,
        data: {
          module: m,
          challengeTotal: stats.total,
          challengeCorrect: stats.correct,
          symbolCount: symbolCount(m),
          selected: selectedModuleId === m.id,
          index: i,
          focus: focusState,
          step: guided ? stepOf.get(m.id) ?? null : null,
          mastery: progress ? { state: progress.state, attempts: progress.attempts } : null,
        },
      }
    })

    const edges: Edge<ModuleEdgeData>[] = pack.graph.edges.map((e) => {
      const route = layout.edgeRoutes[e.id]!
      const isActive = focus?.edges.has(e.id) ?? false
      const isDim = !!focus && !isActive
      return {
        id: e.id,
        source: e.from,
        target: e.to,
        sourceHandle: route.sourceHandle,
        targetHandle: route.targetHandle,
        type: 'moduleEdge',
        label: e.label,
        data: { active: isActive, dim: isDim, nonce: replayNonce, typeOnly: e.typeOnly, route },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          width: 16,
          height: 16,
          color: isActive ? '#e8930c' : e.typeOnly ? '#a8987f' : '#b45309',
        },
      }
    })
    return { nodes: [...bandNodes, ...moduleNodes], edges }
  }, [pack, layout, focus, activeId, guided, selectedModuleId, answers, answerKey, replayNonce, learningProfile])

  useEffect(() => {
    if (!guided || !activeId) return
    const pos = layout.positions[activeId]
    if (!pos) return
    const t = setTimeout(() => setCenter(pos.x + NODE_W / 2, pos.y + 62, { zoom: 0.95, duration: 600 }), 60)
    return () => clearTimeout(t)
  }, [guided, activeId, layout, setCenter])

  const totalLines = pack.files.reduce((n, f) => n + f.lineCount, 0)

  return (
    <div className={`map-view${guided ? ' guided' : ''}`}>
      <div className="map-canvas">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          fitView
          fitViewOptions={{ padding: 0.16 }}
          minZoom={0.25}
          maxZoom={1.6}
          proOptions={{ hideAttribution: false }}
          onPaneClick={() => !guided && selectModule(null)}
          nodesConnectable={false}
          elementsSelectable={false}
        >
          <Background variant={BackgroundVariant.Dots} gap={26} size={1.6} color="#d8cbb4" />
          <Controls showInteractive={false} position="bottom-right" />
          <MiniMap
            position="bottom-left"
            pannable
            zoomable
            nodeColor={(n) => (n.type === 'band' ? 'rgba(0,0,0,0)' : layerHex((n.data as ModuleNodeData).module.layer))}
            nodeStrokeWidth={0}
            maskColor="rgba(246, 241, 231, 0.75)"
            style={{ width: 150, height: 100 }}
          />
        </ReactFlow>
      </div>

      <div className="map-hud">
        <div className="hud-card">
          <div className="hud-title">
            <h2>{pack.repo.name} 学习地图</h2>
            <span className="mono">{pack.repo.tag}</span>
          </div>
          <div className="hud-stats">
            <span className="hud-stat"><b>{pack.files.length}</b> 文件</span>
            <span className="hud-stat"><b>{totalLines.toLocaleString()}</b> 行源码</span>
            <span className="hud-stat"><b>{pack.modules.length}</b> 模块</span>
            <span className="hud-stat"><b>{pack.challenges.length}</b> 挑战</span>
          </div>
          <div className="hud-hint">
            {guided
              ? <><RouteIcon /> 跟随学习路径逐步理解模块协作 · ←/→ 切换步骤</>
              : <><TargetIcon /> 点击节点查看模块卡 · 悬停聚焦依赖 · 拖动平移</>}
          </div>
        </div>
        {!guided && (
          <div className="hud-card legend">
            {Object.entries(LAYER_META).map(([k, m]) => (
              <div className="legend-row" key={k}>
                <span className="legend-swatch" style={{ background: m.color }} />
                {m.label}
              </div>
            ))}
            <div className="legend-row"><span className="legend-line" /> 运行时 import</div>
            <div className="legend-row"><span className="legend-line dashed" /> 类型扩展 / 契约</div>
            <div className="legend-row"><span className="legend-mastery state-learning" /> 学习中</div>
            <div className="legend-row"><span className="legend-mastery state-mastered" /> 已掌握</div>
            <div className="legend-row"><span className="legend-mastery state-none" /> 暂无学习数据</div>
          </div>
        )}
      </div>

      <div className="map-actions">
        <button
          className={`icon-btn mode-btn${guided ? ' on' : ''}`}
          onClick={() => (guided ? exitTour() : startTour())}
          title={guided ? '退出引导，自由探索' : '进入引导式学习路径'}
        >
          {guided ? <CompassIcon /> : <RouteIcon />}
          {guided ? '自由探索' : '学习路径'}
        </button>
        {guided && (
          <button className="icon-btn" onClick={replay} title="重播当前步的依赖流动">
            <PlayIcon /> 重播
          </button>
        )}
        <button className="icon-btn" onClick={() => fitView({ padding: 0.16, duration: 500 })}>
          <FitIcon /> 重置视图
        </button>
      </div>

      {guided && <StepTimeline tour={layout.tour} pack={pack} />}
      {guided && activeId && <TourPanel moduleId={activeId} />}
      {!guided && selectedModuleId && <ModulePanel moduleId={selectedModuleId} />}
    </div>
  )
}

export function MapView({ pack }: { pack: PublicKnowledgePack }) {
  return (
    <ReactFlowProvider>
      <MapInner pack={pack} />
    </ReactFlowProvider>
  )
}