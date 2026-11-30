import type { ModuleCard } from '@schema'
import type { LearningRepositoryView } from '@repopilot/repository'
import type { DisplayKnowledgePack } from '../store'

export const ISO_VIEW_WIDTH = 1200
export const ISO_VIEW_HEIGHT = 620

const COLUMN_X = 178
const ROW_Y = 82
const ORIGIN_X = 560
const ORIGIN_Y = 112

export interface IsoNodeLayout {
  id: string
  stepIndex: number
  x: number
  y: number
  top: string
  left: string
  right: string
}

export interface IsoEdgeLayout {
  id: string
  path: string
  labelX: number
  labelY: number
}

export interface IsoLayout {
  width: number
  height: number
  nodes: IsoNodeLayout[]
  nodeById: Record<string, IsoNodeLayout>
  edges: IsoEdgeLayout[]
}

/**
 * 演示专用坐标系：学习路径决定阅读顺序，蛇形网格决定模型坐标，
 * 再投影到独立 SVG 画布。刻意不消费 L2 的 mapLayout / computeLayout。
 */
export function computeIsoLayout(pack: DisplayKnowledgePack): IsoLayout {
  const pathIds = [...new Set(pack.learningPath?.steps.map((step) => step.moduleId) ?? [])]
  const pathSet = new Set(pathIds)
  const orderedIds = [...pathIds, ...pack.modules.map((module) => module.id).filter((id) => !pathSet.has(id))]
  const columns = Math.max(1, Math.ceil(Math.sqrt(orderedIds.length * 1.35)))

  const nodes: IsoNodeLayout[] = orderedIds.map((id, stepIndex) => {
    const row = Math.floor(stepIndex / columns)
    const slot = stepIndex % columns
    const column = row % 2 === 0 ? slot : columns - 1 - slot
    const x = ORIGIN_X + (column - row) * COLUMN_X
    const y = ORIGIN_Y + (column + row) * ROW_Y
    const point = (dx: number, dy: number) => `${x + dx},${y + dy}`
    return {
      id,
      stepIndex,
      x,
      y,
      top: `${point(0, -22)} ${point(94, 0)} ${point(0, 22)} ${point(-94, 0)}`,
      left: `${point(-94, 0)} ${point(0, 22)} ${point(0, 36)} ${point(-94, 14)}`,
      right: `${point(94, 0)} ${point(0, 22)} ${point(0, 36)} ${point(94, 14)}`,
    }
  })
  const nodeById = Object.fromEntries(nodes.map((node) => [node.id, node]))

  const edges = pack.graph.edges.flatMap((edge) => {
    const source = nodeById[edge.from]
    const target = nodeById[edge.to]
    if (!source || !target) return []
    const sourceY = source.y - 20
    const targetY = target.y - 20
    const bend = Math.max(36, Math.abs(target.x - source.x) * 0.42)
    const direction = target.x >= source.x ? 1 : -1
    const path = [
      `M ${source.x} ${sourceY}`,
      `C ${source.x + bend * direction} ${sourceY},`,
      `${target.x - bend * direction} ${targetY},`,
      `${target.x} ${targetY}`,
    ].join(' ')
    return [{
      id: edge.id,
      path,
      labelX: (source.x + target.x) / 2,
      labelY: (sourceY + targetY) / 2 - 8,
    }]
  })

  return { width: ISO_VIEW_WIDTH, height: ISO_VIEW_HEIGHT, nodes, nodeById, edges }
}

export function computeSemanticIsoLayout(repository: LearningRepositoryView, selectedIds?: string[]): IsoLayout {
  const modules = repository.modules?.length ? repository.modules : repository.moduleScopes ?? []
  const moduleIds = new Set(modules.map((module) => module.id))
  const pathIds = [...new Set(repository.learningPath?.steps.map((step) => step.moduleId).filter((id) => moduleIds.has(id)) ?? [])]
  const pathSet = new Set(pathIds)
  const orderedIds = [...pathIds, ...modules.map((module) => module.id).filter((id) => !pathSet.has(id))]
  const selected = selectedIds ? new Set(selectedIds) : null
  const columns = Math.max(1, Math.ceil(Math.sqrt(orderedIds.length * 1.35)))
  const nodes = orderedIds
    .map((id, index) => ({ id, index }))
    .filter(({ id }) => !selected || selected.has(id))
    .map(({ id, index }, stepIndex) => {
      const row = Math.floor(index / columns)
      const slot = index % columns
      const column = row % 2 === 0 ? slot : columns - 1 - slot
      const x = ORIGIN_X + (column - row) * COLUMN_X
      const y = ORIGIN_Y + (column + row) * ROW_Y
      const point = (dx: number, dy: number) => `${x + dx},${y + dy}`
      return {
        id,
        stepIndex,
        x,
        y,
        top: `${point(0, -22)} ${point(94, 0)} ${point(0, 22)} ${point(-94, 0)}`,
        left: `${point(-94, 0)} ${point(0, 22)} ${point(0, 36)} ${point(-94, 14)}`,
        right: `${point(94, 0)} ${point(0, 22)} ${point(0, 36)} ${point(94, 14)}`,
      }
    })
  const nodeById = Object.fromEntries(nodes.map((node) => [node.id, node]))
  const edges = (repository.semanticGraph ?? []).flatMap((edge) => {
    const source = nodeById[edge.from]
    const target = nodeById[edge.to]
    if (!source || !target) return []
    const sourceY = source.y - 20
    const targetY = target.y - 20
    const bend = Math.max(36, Math.abs(target.x - source.x) * 0.42)
    const direction = target.x >= source.x ? 1 : -1
    return [{
      id: edge.id,
      path: `M ${source.x} ${sourceY} C ${source.x + bend * direction} ${sourceY}, ${target.x - bend * direction} ${targetY}, ${target.x} ${targetY}`,
      labelX: (source.x + target.x) / 2,
      labelY: (sourceY + targetY) / 2 - 8,
    }]
  })
  return { width: ISO_VIEW_WIDTH, height: ISO_VIEW_HEIGHT, nodes, nodeById, edges }
}

export function computeStructuralIsoLayout(repository: LearningRepositoryView, selectedPaths?: string[]): IsoLayout {
  const selected = selectedPaths ? new Set(selectedPaths) : null
  const nodes = repository.graph.nodes
    .filter((node) => !selected || selected.has(node.path))
    .map((node, stepIndex) => {
      const row = Math.floor(stepIndex / 4)
      const column = row % 2 === 0 ? stepIndex % 4 : 3 - stepIndex % 4
      const x = ORIGIN_X + (column - row) * COLUMN_X
      const y = ORIGIN_Y + (column + row) * ROW_Y
      const point = (dx: number, dy: number) => `${x + dx},${y + dy}`
      return {
        id: node.id,
        stepIndex,
        x,
        y,
        top: `${point(0, -22)} ${point(94, 0)} ${point(0, 22)} ${point(-94, 0)}`,
        left: `${point(-94, 0)} ${point(0, 22)} ${point(0, 36)} ${point(-94, 14)}`,
        right: `${point(94, 0)} ${point(0, 22)} ${point(0, 36)} ${point(94, 14)}`,
      }
    })
  const nodeById = Object.fromEntries(nodes.map((node) => [node.id, node]))
  const edges = repository.graph.edges.flatMap((edge) => {
    const source = nodeById[edge.from]
    const target = nodeById[edge.to]
    if (!source || !target) return []
    const sourceY = source.y - 20
    const targetY = target.y - 20
    const bend = Math.max(36, Math.abs(target.x - source.x) * 0.42)
    const direction = target.x >= source.x ? 1 : -1
    return [{
      id: edge.id,
      path: `M ${source.x} ${sourceY} C ${source.x + bend * direction} ${sourceY}, ${target.x - bend * direction} ${targetY}, ${target.x} ${targetY}`,
      labelX: (source.x + target.x) / 2,
      labelY: (sourceY + targetY) / 2 - 8,
    }]
  })
  return { width: ISO_VIEW_WIDTH, height: ISO_VIEW_HEIGHT, nodes, nodeById, edges }
}

/** 每步停留时长只由真实旁白长度在客户端推导，不进入工件或契约。 */
export function demoStepDuration(module: ModuleCard): number {
  return Math.min(7200, Math.max(3800, 2800 + module.summary.length * 12))
}
