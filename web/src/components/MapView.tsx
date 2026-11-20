import { memo, useMemo } from 'react'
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
import type { ModuleCard, PublicKnowledgePack } from '@schema'
import { LAYER_META, useApp } from '../store'
import { FitIcon, TargetIcon } from './Icons'
import { ModulePanel } from './ModulePanel'

interface ModuleNodeData {
  module: ModuleCard
  challengeTotal: number
  challengeCorrect: number
  symbolCount: number
  selected: boolean
  index: number
}

const ModuleNode = memo(({ data }: NodeProps<ModuleNodeData>) => {
  const meta = LAYER_META[data.module.layer]!
  const selectModule = useApp((s) => s.selectModule)
  const done = data.challengeTotal > 0 && data.challengeCorrect === data.challengeTotal
  return (
    <div
      className={`module-node${data.selected ? ' selected' : ''}`}
      style={
        {
          '--layer-color': meta.color,
          '--layer-soft': meta.soft,
          animationDelay: `${data.index * 60}ms`,
        } as React.CSSProperties
      }
      onClick={() => selectModule(data.module.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && selectModule(data.module.id)}
    >
      <Handle type="source" position={Position.Top} />
      <div className="module-node-head">
        <span className="layer-chip">{meta.label}</span>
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
      <Handle type="target" position={Position.Bottom} />
    </div>
  )
})
ModuleNode.displayName = 'ModuleNode'

const nodeTypes = { module: ModuleNode }

// 标签统一放在源节点上方的垂直引出段，避免落在节点行内被卡片遮挡
function ModuleEdge(props: EdgeProps) {
  const [path] = getSmoothStepPath({
    sourceX: props.sourceX,
    sourceY: props.sourceY,
    sourcePosition: props.sourcePosition,
    targetX: props.targetX,
    targetY: props.targetY,
    targetPosition: props.targetPosition,
    borderRadius: 12,
  })
  const dx = props.id === 'mw-redux->mw-devtools' ? -80 : 0
  return (
    <BaseEdge
      id={props.id}
      path={path}
      labelX={props.sourceX + dx}
      labelY={props.sourceY - 16}
      label={props.label}
      labelStyle={props.labelStyle}
      labelBgStyle={props.labelBgStyle}
      labelBgPadding={props.labelBgPadding}
      labelBgBorderRadius={props.labelBgBorderRadius}
      style={props.style}
      markerEnd={props.markerEnd}
    />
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
  const selectModule = useApp((s) => s.selectModule)
  const answers = useApp((s) => s.answers)
  const answerKey = useApp((s) => s.answerKey)
  const { fitView } = useReactFlow()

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
    const nodes: Node<ModuleNodeData>[] = pack.graph.nodes.map((n, i) => {
      const m = moduleById.get(n.moduleId)!
      const stats = statsByModule.get(m.id) ?? { total: 0, correct: 0 }
      return {
        id: n.id,
        type: 'module',
        position: { x: n.x, y: n.y },
        data: {
          module: m,
          challengeTotal: stats.total,
          challengeCorrect: stats.correct,
          symbolCount: symbolCount(m),
          selected: selectedModuleId === m.id,
          index: i,
        },
      }
    })
    const edges: Edge[] = pack.graph.edges.map((e) => ({
      id: e.id,
      source: e.from,
      target: e.to,
      type: 'moduleEdge',
      label: e.label,
      animated: !e.typeOnly,
      style: e.typeOnly
        ? { stroke: '#a8987f', strokeWidth: 1.5, strokeDasharray: '6 4' }
        : { stroke: '#b45309', strokeWidth: 2 },
      labelStyle: { fontFamily: 'var(--font-mono)', fontSize: 10, fill: '#8a7c69' },
      labelBgStyle: { fill: '#f6f1e7', fillOpacity: 0.9 },
      labelBgPadding: [4, 2] as [number, number],
      labelBgBorderRadius: 4,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 16,
        height: 16,
        color: e.typeOnly ? '#a8987f' : '#b45309',
      },
    }))
    return { nodes, edges }
  }, [pack, selectedModuleId, answers, answerKey])

  const totalLines = pack.files.reduce((n, f) => n + f.lineCount, 0)

  return (
    <div className="map-view">
      <div className="map-canvas">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          fitView
          fitViewOptions={{ padding: 0.18 }}
          minZoom={0.3}
          maxZoom={1.6}
          proOptions={{ hideAttribution: false }}
          onPaneClick={() => selectModule(null)}
          nodesConnectable={false}
          elementsSelectable={false}
        >
          <Background variant={BackgroundVariant.Dots} gap={26} size={1.6} color="#d8cbb4" />
          <Controls showInteractive={false} position="bottom-right" />
          <MiniMap
            position="bottom-left"
            pannable
            zoomable
            nodeColor={(n) => layerHex((n.data as ModuleNodeData).module.layer)}
            nodeStrokeWidth={0}
            maskColor="rgba(246, 241, 231, 0.75)"
            style={{ width: 150, height: 100 }}
          />
        </ReactFlow>
      </div>

      <div className="map-hud">
        <div className="hud-card">
          <div className="hud-title">
            <h2>zustand 学习地图</h2>
            <span className="mono">{pack.repo.tag}</span>
          </div>
          <div className="hud-stats">
            <span className="hud-stat"><b>{pack.files.length}</b> 文件</span>
            <span className="hud-stat"><b>{totalLines.toLocaleString()}</b> 行源码</span>
            <span className="hud-stat"><b>{pack.symbols.length}</b> 符号</span>
            <span className="hud-stat"><b>{pack.modules.length}</b> 模块</span>
            <span className="hud-stat"><b>{pack.challenges.length}</b> 挑战</span>
          </div>
          <div className="hud-hint">
            <TargetIcon /> 点击节点查看模块卡 · 拖动平移 · 滚轮缩放
          </div>
        </div>
        <div className="hud-card legend">
          {Object.entries(LAYER_META).map(([k, m]) => (
            <div className="legend-row" key={k}>
              <span className="legend-swatch" style={{ background: m.color }} />
              {m.label}
            </div>
          ))}
          <div className="legend-row"><span className="legend-line" /> 运行时 import</div>
          <div className="legend-row"><span className="legend-line dashed" /> 类型扩展 / 契约</div>
        </div>
      </div>

      <div className="map-actions">
        <button className="icon-btn" onClick={() => fitView({ padding: 0.18, duration: 500 })}>
          <FitIcon /> 重置视图
        </button>
      </div>

      {selectedModuleId && <ModulePanel moduleId={selectedModuleId} />}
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