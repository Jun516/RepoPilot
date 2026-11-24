import type { ModuleCard, PublicKnowledgePack } from '@schema'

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
  scale: number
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
export function computeIsoLayout(pack: PublicKnowledgePack): IsoLayout {
  const pathIds = [...new Set(pack.learningPath?.steps.map((step) => step.moduleId) ?? [])]
  const pathSet = new Set(pathIds)
  const orderedIds = [...pathIds, ...pack.modules.map((module) => module.id).filter((id) => !pathSet.has(id))]
  const columns = Math.max(1, Math.ceil(Math.sqrt(orderedIds.length * 1.35)))

  const rawNodes = orderedIds.map((id, stepIndex) => {
    const row = Math.floor(stepIndex / columns)
    const slot = stepIndex % columns
    const column = row % 2 === 0 ? slot : columns - 1 - slot
    return {
      id,
      stepIndex,
      x: ORIGIN_X + (column - row) * COLUMN_X,
      y: ORIGIN_Y + (column + row) * ROW_Y,
    }
  })
  const rawLeft = rawNodes.length ? Math.min(...rawNodes.map((node) => node.x - 94)) : 0
  const rawRight = rawNodes.length ? Math.max(...rawNodes.map((node) => node.x + 94)) : ISO_VIEW_WIDTH
  const rawTop = rawNodes.length ? Math.min(...rawNodes.map((node) => node.y - 112)) : 0
  const rawBottom = rawNodes.length ? Math.max(...rawNodes.map((node) => node.y + 36)) : ISO_VIEW_HEIGHT
  const rawWidth = rawRight - rawLeft, rawHeight = rawBottom - rawTop
  const scale = Math.min(1, (ISO_VIEW_WIDTH - 32) / rawWidth, (ISO_VIEW_HEIGHT - 32) / rawHeight)
  const offsetX = (ISO_VIEW_WIDTH - rawWidth * scale) / 2 - rawLeft * scale
  const offsetY = (ISO_VIEW_HEIGHT - rawHeight * scale) / 2 - rawTop * scale
  const nodes: IsoNodeLayout[] = rawNodes.map((node) => {
    const x = node.x * scale + offsetX, y = node.y * scale + offsetY
    const point = (dx: number, dy: number) => `${x + dx * scale},${y + dy * scale}`
    return {
      id: node.id,
      stepIndex: node.stepIndex,
      x,
      y,
      scale,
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

/** 每步停留时长只由真实旁白长度在客户端推导，不进入工件或契约。 */
export function demoStepDuration(module: ModuleCard): number {
  return Math.min(7200, Math.max(3800, 2800 + module.summary.length * 12))
}
