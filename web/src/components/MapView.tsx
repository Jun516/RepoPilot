import { memo, useCallback, useEffect, useMemo, useState } from 'react'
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
import type { LearningRepositoryView, RepositoryFile } from '@repopilot/repository'
import { readingGoals, moduleFiles, repoHealth } from '../lib/analysis/repoHealth'
import { analyzeFileImpact, type FileImpactRelation } from '../lib/analysis/fileImpact'
import type { MasteryState, ModuleCard } from '@schema'
import { getModuleProgress, summarizeMastery } from '@repopilot/mastery'
import { LAYER_META, useApp, type DisplayKnowledgePack } from '../store'
import { computeLayout, neighborhood, NODE_W, repositorySemanticMapSource, type Band, type EdgeRoute, type SemanticMapSource } from '../lib/mapLayout'
import { CompassIcon, FitIcon, PlayIcon, RouteIcon, TargetIcon } from './Icons'
import { MasteryRing } from './MasteryRing'
import { ModulePanel } from './ModulePanel'
import { TourPanel } from './TourPanel'
import { StepTimeline } from './StepTimeline'
import { FreeMapOverview, useFreeMap } from './FreeMapOverview'
import type { FreeMap, FreeMapModule } from '../lib/analysis/freeMap'
import type { FreeMapResult } from '../workers/freeMap.worker'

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
        <span
          className={`node-mastery state-${data.mastery ? data.mastery.state : 'none'}`}
          title={data.mastery ? `${MASTERY_LABEL[data.mastery.state]} · ${data.mastery.attempts} 次作答` : '暂无学习数据'}
        >
          <span className="node-mastery-dot" aria-hidden />
          <span>{data.mastery ? MASTERY_LABEL[data.mastery.state] : '暂无学习数据'}</span>
        </span>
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

function MapInner({ pack }: { pack: SemanticMapSource }) {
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
  const clearLearningProfile = useApp((s) => s.clearLearningProfile)
  const [confirmReset, setConfirmReset] = useState(false)
  const { fitView, setCenter } = useReactFlow()

  const repository = useApp(s => s.repository)
  const [goalLabel,setGoalLabel] = useState('')
  const goals = useMemo(() => repository ? readingGoals(repository,pack.modules,pack.learningPath?.steps ?? []) : [], [repository,pack])
  const goal = mapMode === 'free' ? goals.find(item => item.label === goalLabel) : undefined
  const layout = useMemo(() => computeLayout(pack), [pack])
  const guided = mapMode === 'guided'
  const activeId = guided ? layout.tour[tourStep] ?? null : selectedModuleId ?? hoveredModuleId
  const focus = useMemo(() => (activeId ? neighborhood(pack, activeId) : null), [pack, activeId])
  const mastery = useMemo(() => {
    if (!learningProfile) return null
    const s = summarizeMastery(learningProfile)
    return { mastered: s.mastered, learning: s.learning, pendingMistakes: s.pendingMistakes }
  }, [learningProfile])
  const cycleNotes = useMemo(() => {
    if (!repository) return [] as { key: string; path: string[]; typeOnly: boolean; moduleId?: string }[]
    const owners = moduleFiles(repository, pack.modules)
    return repoHealth(repository).cycles.slice(0, 3).map((c) => {
      const ids = new Set<string>()
      for (const path of c.path) for (const id of owners.get(path) ?? []) ids.add(id)
      return { key: JSON.stringify(c.path), path: c.path, typeOnly: Boolean(c.typeOnly), moduleId: ids.size === 1 ? [...ids][0] : undefined }
    })
  }, [pack, repository])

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
        className: goal ? goal.id === m.id ? 'goal-match' : 'goal-dim' : undefined,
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
  }, [pack, layout, focus, activeId, guided, selectedModuleId, answers, answerKey, replayNonce, learningProfile, goal])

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
        {!guided && goals.length > 0 && <details className="goal-tools"><summary>地图速读</summary>
          {goals.map(item => <button key={item.label} aria-pressed={goalLabel === item.label} onClick={() => {
            setGoalLabel(goalLabel === item.label ? '' : item.label)
            selectModule(goalLabel === item.label ? null : item.id)
          }}>{item.label} · {item.reason}</button>)}
        </details>}
        <div className="hud-card">
          <div className="hud-title">
            <h2>{pack.repo.name} 学习地图</h2>
            <span className="mono">{pack.repo.tag}</span>
          </div>
          <div className="hud-progress">
            <MasteryRing mastered={mastery?.mastered ?? 0} learning={mastery?.learning ?? 0} total={pack.modules.length} size={72} caption="掌握度" />
            <span className="hud-progress-note">
              {mastery ? `已掌握 ${mastery.mastered} / ${pack.modules.length} · 学习中 ${mastery.learning}${mastery.pendingMistakes > 0 ? ` · 待复习错题 ${mastery.pendingMistakes}` : ''}` : '尚无答题记录：完成挑战后这里会显示本机掌握度。'}
              <br />仅本机档案，按仓库版本隔离。
            </span>
          </div>
          {Boolean(learningProfile && learningProfile.attempts.length > 0) && (
            <div className="progress-reset">
              {confirmReset ? (
                <>
                  <span>确认重置当前仓库版本的学习进度？其他仓库不受影响。</span>
                  <button type="button" className="btn progress-reset-yes" onClick={() => { clearLearningProfile(); setConfirmReset(false) }}>确认重置</button>
                  <button type="button" className="btn" onClick={() => setConfirmReset(false)}>取消</button>
                </>
              ) : (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmReset(true)}>重置进度</button>
              )}
            </div>
          )}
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
        {!guided && repository && (
          <details className="goal-tools cycle-tools"><summary>代表环与自环 · {cycleNotes.length}</summary>
            {cycleNotes.length === 0
              ? <p className="cycle-empty">当前范围内没有互引环：依赖呈单向，便于自底向上阅读。</p>
              : cycleNotes.map((c) => (
                <div key={c.key} className="cycle-row">
                  <span className="mono">{c.path.join(' → ')}</span>
                  <em>{c.typeOnly ? '纯类型环' : '含值依赖'}</em>
                  {c.moduleId && <button type="button" onClick={() => selectModule(c.moduleId!)}>定位模块</button>}
                </div>
              ))}
            <p className="cycle-empty">环来自文件级静态 import 图，不代表运行时调用顺序。</p>
          </details>
        )}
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

      {guided && <StepTimeline tour={layout.tour} modules={pack.modules} />}
      {guided && activeId && <TourPanel moduleId={activeId} />}
      {!guided && selectedModuleId && <ModulePanel moduleId={selectedModuleId} goal={goal?.id === selectedModuleId ? goal : undefined} />}
    </div>
  )
}

interface StructuralNodeData {
  file: RepositoryFile
  facts?: FreeMap['files'][number]
  symbolCount: number
  selected: boolean
  focus: FocusState
}

const StructuralFileNode = memo(({ data }: NodeProps<StructuralNodeData>) => {
  const selectModule = useApp((s) => s.selectModule)
  const setHovered = useApp((s) => s.setHovered)
  const name = data.file.path.slice(data.file.path.lastIndexOf('/') + 1)
  const directory = data.file.path.includes('/') ? data.file.path.slice(0, data.file.path.lastIndexOf('/')) : '.'
  return (
    <div
      className={`module-node structural-file-node focus-${data.focus}${data.selected ? ' selected' : ''}`}
      style={{ '--layer-color': '#0d8a72', '--layer-soft': 'var(--teal-soft)' } as React.CSSProperties}
      onClick={() => selectModule(data.file.path)}
      onMouseEnter={() => setHovered(data.file.path)}
      onMouseLeave={() => setHovered(null)}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => event.key === 'Enter' && selectModule(data.file.path)}
    >
      <Handle type="source" position={Position.Right} />
      <Handle type="target" position={Position.Left} />
      <div className="module-node-head"><span className="layer-chip">{data.facts?.role ?? '源码文件'}</span><span className="mono">{data.file.language}</span></div>
      <div className="module-node-name" title={data.file.path}>{name}</div>
      <div className="module-node-tag" title={data.file.path}>{directory}/</div>
      <div className="module-node-foot"><span className="node-entry">{data.file.lineCount} 行</span><span className="node-symbols">{data.symbolCount} 符号</span></div>
    </div>
  )
})
StructuralFileNode.displayName = 'StructuralFileNode'

interface StructuralEdgeData {
  typeOnly: boolean
  kind: 'import' | 'reexport'
}

function StructuralEdge(props: EdgeProps<StructuralEdgeData>) {
  const [path] = getSmoothStepPath({
    sourceX: props.sourceX, sourceY: props.sourceY, sourcePosition: props.sourcePosition,
    targetX: props.targetX, targetY: props.targetY, targetPosition: props.targetPosition,
    borderRadius: 8,
  })
  return <BaseEdge id={props.id} path={path} label={props.data?.kind} labelStyle={{ fontSize: 9, fill: '#8a7c69' }}
    style={{ stroke: props.data?.typeOnly ? '#a8987f' : '#0d8a72', strokeWidth: props.data?.typeOnly ? 1.2 : 1.6, strokeDasharray: props.data?.typeOnly ? '5 4' : undefined }}
    markerEnd={props.markerEnd} />
}

const structuralNodeTypes = { file: StructuralFileNode }
const structuralEdgeTypes = { dependency: StructuralEdge }

function ImpactTree({ root, items, select }: { root: string; items: FileImpactRelation[]; select: (path:string) => void }) {
  const children = new Map<string,FileImpactRelation[]>()
  for (const item of items) {
    const parent = item.via[item.via.length - 2]!
    const group = children.get(parent) ?? []
    group.push(item)
    children.set(parent,group)
  }
  const branch = (parent: string): React.ReactNode => <ul>{children.get(parent)?.map(item => <li key={item.path}>
    <button className="impact-file" aria-pressed={false} onClick={() => select(item.path)}>{item.path}</button>
    <small>{item.typeOnly ? ' · type-only' : ' · 含值依赖'}</small>
    {item.path !== parent && children.has(item.path) && branch(item.path)}
  </li>)}</ul>
  return <div className="impact-tree">{root}{branch(root)}</div>
}

interface FreeDrilldown {
  map: FreeMap
  health: FreeMapResult['health']
  group: FreeMapModule
  back: () => void
}

function StructuralMapInner({ repository, drill }: { repository: LearningRepositoryView; drill?: FreeDrilldown }) {
  const selectedPath = useApp((s) => s.selectedModuleId)
  const hoveredPath = useApp((s) => s.hoveredModuleId)
  const selectModule = useApp((s) => s.selectModule)
  const openSource = useApp((s) => s.openSource)
  const setView = useApp((s) => s.setView)
  const { fitView } = useReactFlow()
  const group = drill?.group
  const factsByPath = useMemo(() => new Map(drill?.map.files.map((facts) => [facts.path, facts])), [drill?.map])
  const filesByPath = useMemo(() => new Map(repository.files.map((file) => [file.path, file])), [repository])
  const graph = useMemo(() => {
    if (!group) return repository.graph
    const members = new Set(group.files)
    const nodes = repository.graph.nodes.filter((node) => members.has(node.path))
    const ids = new Set(nodes.map((node) => node.id))
    return { nodes, edges: repository.graph.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to)) }
  }, [repository, group])

  const symbolCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const symbol of repository.symbols) counts.set(symbol.path, (counts.get(symbol.path) ?? 0) + 1)
    return counts
  }, [repository])
  const health = useMemo(() => {
    if (drill?.health) return drill.health
    const { cycles, edges, islands, hubs } = repoHealth(repository)
    return { cycles, edges, islandCount: islands.length, hubs }
  }, [repository, drill?.health])
  const relatedCycles = useMemo(() => {
    if (!selectedPath) return [] as { key: string; path: string[]; typeOnly: boolean }[]
    return health.cycles.filter((c) => c.path.includes(selectedPath)).slice(0, 3)
      .map((c) => ({ key: JSON.stringify(c.path), path: c.path, typeOnly: Boolean(c.typeOnly) }))
  }, [health, selectedPath])
  const positions = useMemo(() => {
    if (group) {
      return Object.fromEntries(group.files.map((path, i) => [
        `file:${path}`, { x: (i % 3) * 310, y: Math.floor(i / 3) * 160 },
      ]))
    }
    const directories = [...new Set(repository.files.map((file) => file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/')) : '.'))].sort()
    const offsets = new Map<string, number>()
    const result: Record<string, { x: number; y: number }> = {}
    for (const file of [...repository.files].sort((a, b) => a.path.localeCompare(b.path))) {
      const directory = file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/')) : '.'
      const group = directories.indexOf(directory)
      const offset = offsets.get(directory) ?? 0
      offsets.set(directory, offset + 1)
      result[`file:${file.path}`] = { x: (group % 4) * 310 + (offset % 2) * 130, y: Math.floor(group / 4) * 420 + Math.floor(offset / 2) * 160 }
    }
    return result
  }, [repository, group])
  const activePath = selectedPath ?? hoveredPath
  const neighbors = useMemo(() => {
    if (!activePath) return null
    const id = `file:${activePath}`
    const related = graph.edges.filter((edge) => edge.from === id || edge.to === id)
    return { nodes: new Set([id, ...related.flatMap((edge) => [edge.from, edge.to])]), edges: new Set(related.map((edge) => edge.id)) }
  }, [graph, activePath])
  const nodes = useMemo<Node<StructuralNodeData>[]>(() => graph.nodes.map((node) => ({
    id: node.id,
    type: 'file',
    position: positions[node.id] ?? { x: 0, y: 0 },
    data: {
      file: filesByPath.get(node.path)!,
      facts: factsByPath.get(node.path),
      symbolCount: symbolCounts.get(node.path) ?? 0,
      selected: selectedPath === node.path,
      focus: !neighbors ? 'none' : node.id === `file:${activePath}` ? 'active' : neighbors.nodes.has(node.id) ? 'neighbor' : 'dim',
    },
  })), [graph, positions, symbolCounts, selectedPath, neighbors, activePath, filesByPath, factsByPath])
  const edges = useMemo<Edge<StructuralEdgeData>[]>(() => graph.edges.map((edge) => ({
    id: edge.id, source: edge.from, target: edge.to, type: 'dependency',
    label: edge.kind,
    data: { typeOnly: edge.typeOnly, kind: edge.kind },
    style: { opacity: neighbors && !neighbors.edges.has(edge.id) ? 0.12 : 1 },
    markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: edge.typeOnly ? '#a8987f' : '#0d8a72' },
  })), [graph, neighbors])
  const selectedFile = selectedPath ? filesByPath.get(selectedPath) : undefined
  const selectedFacts = selectedPath ? factsByPath.get(selectedPath) : undefined
  const impact = selectedFile ? analyzeFileImpact(selectedFile.path, repository.files, repository.depEdges) : null
  const selectedSymbols = selectedFile ? repository.symbols.filter((symbol) => symbol.path === selectedFile.path) : []

  return (
    <div className="map-view">
      <div className="map-canvas">
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={structuralNodeTypes} edgeTypes={structuralEdgeTypes}
          fitView fitViewOptions={{ padding: 0.16 }} minZoom={0.15} maxZoom={1.6}
          onPaneClick={() => selectModule(null)} nodesConnectable={false} elementsSelectable={false}>
          <Background variant={BackgroundVariant.Dots} gap={26} size={1.6} color="#d8cbb4" />
          <Controls showInteractive={false} position="bottom-right" />
          <MiniMap position="bottom-left" pannable zoomable nodeColor="#0d8a72" nodeStrokeWidth={0}
            maskColor="rgba(246, 241, 231, 0.75)" style={{ width: 150, height: 100 }} />
        </ReactFlow>
      </div>
      <div className="map-hud">
        <div className="hud-card">
          <div className="hud-title"><h2>{group ? `免费结构推导 · ${group.label}` : `${repository.repo.name} 结构地图`}</h2><span className="mono">{repository.repo.version.slice(0, 12)}</span></div>
          <div className="hud-stats">
            <span className="hud-stat"><b>{graph.nodes.length}</b> 文件</span>
            <span className="hud-stat"><b>{group ? group.files.reduce((n, p) => n + (symbolCounts.get(p) ?? 0), 0) : repository.symbols.length}</b> 符号</span>
            <span className="hud-stat"><b>{graph.edges.length}</b> 范围内依赖</span>
            {!group && <span className="hud-stat"><b>{repository.groups.length}</b> 目录节点</span>}
          </div>
          <div className="hud-hint">文件节点与 import / reexport 边均来自真实路径；范围外依赖不画成节点。点击文件查看反向影响。</div>
        </div>
        <div className="hud-card legend">
          <div className="legend-row"><span className="legend-swatch" style={{ background: '#0d8a72' }} />真实源码文件</div>
          <div className="legend-row"><span className="legend-line" />静态 import / reexport</div>
          <div className="legend-row"><span className="legend-line dashed" />类型-only / reexport</div>
          <div className="legend-row">语义层：{repository.capabilityStatus.semanticDemo.state}</div>
        </div>
      </div>
      <div className="map-actions">
        {drill && <button className="icon-btn" onClick={drill.back}>返回模块总览</button>}
        <button className="icon-btn" onClick={() => setView('demo')}><PlayIcon /> 结构演示</button>
        <button className="icon-btn" onClick={() => setView('source')}><CompassIcon /> 源码浏览</button>
        <button className="icon-btn" onClick={() => fitView({ padding: 0.16, duration: 500 })}><FitIcon /> 重置视图</button>
      </div>
      {selectedFile && impact && (
        <aside className="module-panel" aria-label={`文件结构：${selectedFile.path}`}>
          <div className="vars" style={{ '--layer-color': '#0d8a72', '--layer-soft': 'var(--teal-soft)' } as React.CSSProperties}>
            <div className="panel-head"><div className="panel-head-top"><span className="layer-chip">文件结构</span><button className="panel-close" onClick={() => selectModule(null)} aria-label="关闭文件面板">×</button></div>
              <h3 className="panel-title">{selectedFile.path}</h3><div className="panel-tagline">{selectedFile.language} · {selectedFile.lineCount} 行 · {selectedFile.bytes} B</div>
            </div>
            <div className="panel-body">
              {selectedFacts && <>
                <div className="panel-section-label">免费结构推导</div>
                <p className="panel-summary">{selectedFacts.role} · 入度 {selectedFacts.inDegree} · 出度 {selectedFacts.outDegree} · PageRank {selectedFacts.rank.toPrecision(4)}</p>
              </>}
              <div className="panel-section-label">反向文件影响</div>
              <p className="panel-summary">直接 {impact.direct.length} · 间接 {impact.transitive.length}{impact.excludedScopeOut > 0 ? ` · 范围外 ${impact.excludedScopeOut}` : ''}</p>
              <p className="panel-tagline">{impact.note}</p>
              <div className="relation-list">
                <ImpactTree root={selectedFile.path} items={[...impact.direct,...impact.transitive]} select={selectModule} />
                {impact.direct.length + impact.transitive.length === 0 && <div className="relation-empty">已分析范围内没有反向依赖。</div>}
              </div>
              <div className="panel-section-label">文件级拓扑 · 静态 import</div>
              <details className="goal-tools cycle-tools"><summary>核心枢纽与关联环 · {health.cycles.length}</summary>
                <p className="cycle-empty">范围内依赖 {health.edges} · 孤岛文件 {health.islandCount}；均为文件级静态事实，不代表运行时调用。</p>
                <ul className="hub-list">{health.hubs.slice(0, 3).map((hub) => (
                  <li key={hub.path}>
                    <button className="hub-file" type="button" aria-pressed={hub.path === selectedPath} onClick={() => selectModule(hub.path)}>{hub.path}</button>
                    <small>入 {hub.inputs} / 出 {hub.outputs} · {hub.symbols} 符号 · {hub.lines} 行</small>
                  </li>
                ))}</ul>
                {relatedCycles.length === 0
                  ? <p className="cycle-empty">当前文件不在已识别的代表环中。</p>
                  : relatedCycles.map((c) => <div key={c.key} className="cycle-row"><span className="mono">{c.path.join(' → ')}</span><em>{c.typeOnly ? '纯类型环' : '含值依赖'}</em></div>)}
              </details>
              <div className="panel-section-label">文件符号 · tree-sitter</div>
              <div className="symbol-list">{selectedSymbols.slice(0, 12).map((symbol) => <button key={`${symbol.name}:${symbol.line}`} className="symbol-row"
                onClick={() => openSource({ path: symbol.path, startLine: symbol.line, endLine: symbol.endLine, label: `符号 ${symbol.name}` })}>
                <span className={`symbol-kind ${symbol.kind}`}>{symbol.kind}</span><span className="symbol-name">{symbol.name}</span><span className="symbol-loc">L{symbol.line}</span>
              </button>)}</div>
              {selectedSymbols.length > 12 && <p className="panel-tagline">面板显示前 12 个符号；完整索引可通过 Agent 的 search_symbols 查询。</p>}
              <div className="panel-section-label">能力与来源</div>
              <p className="panel-summary">分析 {repository.provenance.analysis}</p>
              <p className="panel-tagline">{repository.capabilityStatus.agent.reason}</p>
              {repository.scope.partialAnalysis && <p className="panel-tagline">局部分析：scopeRoot = {repository.scope.scopeRoot || '.'}，未覆盖仓库其余文件。</p>}
            </div>
            <div className="panel-foot"><button className="btn btn-primary" style={{ flex: 1 }} onClick={() => openSource({ path: selectedFile.path })}>查看源码</button>
              <button className="btn btn-honey" onClick={() => setView('challenges')}>挑战状态</button></div>
          </div>
        </aside>
      )}
    </div>
  )
}

function FreeMapWorkspace({ repository }: { repository: LearningRepositoryView }) {
  const state = useFreeMap(repository)
  const [opened, setOpened] = useState<string | null>(null)
  const selectModule = useApp((s) => s.selectModule)
  const selectedPath = useApp((s) => s.selectedModuleId)
  const open = useCallback((id: string | null) => {
    selectModule(null)
    setOpened(id)
  }, [selectModule])
  // 从文件影响关系或仓库体检跳到文件时，下钻同步定位到它所属的模块。
  const map = state?.result?.map
  const owner = useMemo(() => selectedPath ? map?.modules.find((m) => m.files.includes(selectedPath)) : undefined, [selectedPath, map])
  useEffect(() => { if (owner) setOpened(owner.id) }, [owner])
  if (!map || !state?.result) return <div className="view-empty" role="status">{state?.error ?? '正在计算免费结构推导地图…'}</div>
  const group = owner ?? map.modules.find((m) => m.id === opened)
  return group
    ? <ReactFlowProvider key={group.id}><StructuralMapInner repository={repository} drill={{ group, map, health: state.result.health, back: () => open(null) }} /></ReactFlowProvider>
    : <ReactFlowProvider><FreeMapOverview repository={repository} map={map} open={open} /></ReactFlowProvider>
}

export function MapView({ pack, repository }: { pack?: DisplayKnowledgePack; repository?: LearningRepositoryView }) {
  const semanticSource = useMemo(() => repository ? repositorySemanticMapSource(repository) : null, [repository])
  if (repository && !pack && !semanticSource && !repository.provenance.semantic) {
    return <FreeMapWorkspace repository={repository} key={`${repository.repo.id}@${repository.repo.version}:${repository.provenance.analysis}`} />
  }
  return (
    <ReactFlowProvider>
      {pack ? <MapInner pack={pack} /> : semanticSource ? <MapInner pack={semanticSource} /> : repository ? <StructuralMapInner repository={repository} /> : <div className="view-empty">仓库结构工件不可用。</div>}
    </ReactFlowProvider>
  )
}
