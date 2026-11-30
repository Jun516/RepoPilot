import { memo, useEffect, useMemo, useState } from 'react'
import ReactFlow, { Background, BackgroundVariant, Controls, Handle, MarkerType, MiniMap, Position, type NodeProps } from 'reactflow'
import type { LearningRepositoryView } from '@repopilot/repository'
import { freeMapInput, type FreeMap, type FreeMapModule } from '../lib/analysis/freeMap'
import { useApp } from '../store'
import { CompassIcon, PlayIcon } from './Icons'
import type { FreeMapRequest, FreeMapResult } from '../workers/freeMap.worker'

export function useFreeMap(repository: LearningRepositoryView) {
  const [state, setState] = useState<{ source: LearningRepositoryView; result?: FreeMapResult; error?: string }>()
  useEffect(() => {
    let worker: Worker | undefined
    let active = true
    const fail = () => {
      if (active) setState({ source: repository, error: '免费结构推导未能完成。请重新打开地图重试。' })
      worker?.terminate()
    }
    try {
      worker = new Worker(new URL('../workers/freeMap.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (event: MessageEvent<FreeMapResult>) => {
        if (active) setState({ source: repository, result: event.data })
        worker?.terminate()
      }
      worker.onmessageerror = fail
      worker.onerror = fail
      const input = freeMapInput(repository)
      worker.postMessage({
        input, topology: { files: repository.files, depEdges: repository.depEdges, symbols: input.symbols },
      } satisfies FreeMapRequest)
    } catch {
      fail()
    }
    return () => { active = false; worker?.terminate() }
  }, [repository])
  return state?.source === repository ? state : undefined
}

interface GroupData {
  group: FreeMapModule
  open: (id: string) => void
}

const GroupNode = memo(({ data: { group, open } }: NodeProps<GroupData>) => (
  <button type="button" className="module-node focus-none"
    style={{ '--layer-color': '#0d8a72', '--layer-soft': 'var(--teal-soft)', textAlign: 'left' } as React.CSSProperties}
    aria-label={`查看 ${group.label} 的 ${group.files.length} 个文件`} onClick={() => open(group.id)}>
    <Handle type="target" position={Position.Left} />
    <Handle type="source" position={Position.Right} />
    <span className="module-node-head"><span className="layer-chip">{group.role}</span></span>
    <span className="module-node-name" title={group.label} style={{ display: 'block', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{group.label}</span>
    <span className="module-node-tag" title={group.hub} style={{ overflowWrap: 'anywhere' }}>代表文件 · {group.hub}</span>
    <span className="module-node-foot"><span>{group.files.length} 个文件</span><span>查看文件 →</span></span>
  </button>
))
GroupNode.displayName = 'FreeMapGroupNode'
const nodeTypes = { module: GroupNode }

export function FreeMapOverview({ map, repository, open }: {
  map: FreeMap
  repository: LearningRepositoryView
  open: (id: string) => void
}) {
  const setView = useApp((s) => s.setView)
  const nodes = useMemo(() => {
    const layers = [...new Set(map.modules.map((group) => group.layer))].sort((a, b) => a - b)
    const rows = new Map<number, number>()
    return map.modules.map((group, index) => {
      const row = rows.get(group.layer) ?? 0
      rows.set(group.layer, row + 1)
      const position = map.branch === 'sparse'
        ? { x: layers.indexOf(group.layer) * 335, y: row * 165 }
        : { x: (index % 3) * 335, y: Math.floor(index / 3) * 165 }
      return { id: group.id, type: 'module', position, data: { group, open } }
    })
  }, [map, open])
  const edges = useMemo(() => map.edges.map((edge) => ({
    id: JSON.stringify([edge.from, edge.to]), source: edge.from, target: edge.to, label: String(edge.weight),
    markerEnd: { type: MarkerType.ArrowClosed, color: '#0d8a72' }, style: { stroke: '#0d8a72' },
  })), [map])
  return (
    <div className="map-view">
      <div className="map-canvas">
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ padding: 0.2 }}
          minZoom={0.12} maxZoom={1.8} nodesConnectable={false} elementsSelectable={false}>
          <Background variant={BackgroundVariant.Dots} gap={26} size={1.6} color="#d8cbb4" />
          <Controls showInteractive={false} position="bottom-right" />
          <MiniMap position="bottom-left" pannable zoomable nodeColor="#0d8a72" style={{ width: 150, height: 100 }} />
        </ReactFlow>
      </div>
      <div className="map-hud"><div className="hud-card">
        <div className="hud-title"><h2>{repository.repo.name} · 免费结构推导</h2></div>
        <div className="hud-stats">
          <span className="hud-stat"><b>{map.modules.length}</b> 模块</span>
          <span className="hud-stat"><b>{map.fileCount}</b> 源文件</span>
          <span className="hud-stat"><b>{map.edgeCount}</b> 范围内依赖</span>
        </div>
        <div className="hud-hint">{map.fileCount
          ? '选择模块查看文件。箭头表示文件级静态依赖，数字为跨模块依赖数。'
          : '当前分析范围内没有可分组的源码文件。'}</div>
      </div></div>
      <div className="map-actions">
        <button className="icon-btn" onClick={() => setView('demo')}><PlayIcon /> 结构演示</button>
        <button className="icon-btn" onClick={() => setView('source')}><CompassIcon /> 源码浏览</button>
      </div>
    </div>
  )
}
