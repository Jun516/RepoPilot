import type { GraphEdge, LearningPath, ModuleCard, RepoSymbol } from '@schema'
import type { LearningRepositoryView } from '@repopilot/repository'

export interface SemanticMapSource {
  repo: { name: string; tag?: string }
  modules: ModuleCard[]
  graph: { nodes: Array<{ id: string; moduleId: string; x: number; y: number }>; edges: GraphEdge[] }
  learningPath?: LearningPath
  symbols: RepoSymbol[]
  files: Array<{ lineCount: number }>
  challenges: Array<{ id: string; moduleId: string }>
}

export function repositorySemanticMapSource(repository: LearningRepositoryView): SemanticMapSource | null {
  if (!repository.modules?.length) return null
  const moduleIds = new Set(repository.modules.map((module) => module.id))
  return {
    repo: { name: repository.repo.name, tag: repository.repo.version.slice(0, 12) },
    modules: repository.modules,
    graph: {
      nodes: repository.modules.map((module) => ({ id: module.id, moduleId: module.id, x: 0, y: 0 })),
      edges: (repository.semanticGraph ?? []).filter((edge) => moduleIds.has(edge.from) && moduleIds.has(edge.to)),
    },
    learningPath: repository.learningPath,
    symbols: repository.symbols,
    files: repository.files,
    challenges: repository.challenges ?? [],
  }
}

export const NODE_W = 252
const NODE_H = 124
const COL_W = 320
const ROW_H = 190
const BAND_PAD = 28
const BAND_GAP = 42
const MAX_PER_ROW = 3

export interface Band {
  layer: string
  x: number
  y: number
  width: number
  height: number
}

export interface EdgeRoute {
  sourceHandle: 's-top' | 's-bottom' | 's-left' | 's-right'
  targetHandle: 't-top' | 't-bottom' | 't-left' | 't-right'
  labelX: number
  labelY: number
  centerX: number
  centerY: number
}

export interface MapLayout {
  positions: Record<string, { x: number; y: number }>
  bands: Band[]
  edgeRoutes: Record<string, EdgeRoute>
  width: number
  height: number
  tour: string[]
}

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

function labelWidth(label: string): number {
  // 10px 字体下按全角/半角保守估算，并包含 BaseEdge 背景左右 padding。
  return Array.from(label).reduce((n, char) => n + (char.charCodeAt(0) > 255 ? 10 : 6), 14)
}

function routeEdges(
  pack: SemanticMapSource,
  positions: Record<string, { x: number; y: number }>,
  width: number,
): Record<string, EdgeRoute> {
  const nodeRects = Object.values(positions).map((p) => ({ x: p.x - 6, y: p.y - 6, width: NODE_W + 12, height: NODE_H + 36 }))
  const rowYs = [...new Set(Object.values(positions).map((p) => p.y))].sort((a, b) => a - b)
  const innerLanes = rowYs.slice(1).map((y, i) => (rowYs[i]! + NODE_H + y) / 2)
  const outerLanes = rowYs.length
    ? [rowYs[0]! - 22, rowYs[rowYs.length - 1]! + NODE_H + 22]
    : []
  const placed: Rect[] = []
  const routes: Record<string, EdgeRoute> = {}

  for (const edge of pack.graph.edges) {
    const a = positions[edge.from]
    const b = positions[edge.to]
    if (!a || !b) continue
    const sameRow = a.y === b.y
    let sourceHandle: EdgeRoute['sourceHandle']
    let targetHandle: EdgeRoute['targetHandle']
    if (sameRow) {
      sourceHandle = a.x <= b.x ? 's-right' : 's-left'
      targetHandle = a.x <= b.x ? 't-left' : 't-right'
    } else if (a.y < b.y) {
      sourceHandle = 's-bottom'
      targetHandle = 't-top'
    } else {
      sourceHandle = 's-top'
      targetHandle = 't-bottom'
    }

    const sourceX = a.x + (sourceHandle === 's-left' ? 0 : sourceHandle === 's-right' ? NODE_W : NODE_W / 2)
    const sourceY = a.y + (sourceHandle === 's-top' ? 0 : sourceHandle === 's-bottom' ? NODE_H : NODE_H / 2)
    const targetX = b.x + (targetHandle === 't-left' ? 0 : targetHandle === 't-right' ? NODE_W : NODE_W / 2)
    const targetY = b.y + (targetHandle === 't-top' ? 0 : targetHandle === 't-bottom' ? NODE_H : NODE_H / 2)
    const desiredX = (sourceX + targetX) / 2
    const desiredY = (sourceY + targetY) / 2
    const w = labelWidth(edge.label ?? '')
    const h = 28
    const xOffsets = [0, -55, 55, -110, 110, -165, 165, -220, 220, -275, 275, -330, 330, -385, 385]
    const candidates: { x: number; y: number; score: number }[] = []
    for (const [laneIndex, y] of [...innerLanes, ...outerLanes, desiredY].entries()) {
      for (const dx of xOffsets) {
        const half = w / 2
        const x = Math.max(half + 4, Math.min(width - half - 4, desiredX + dx))
        candidates.push({ x, y, score: Math.abs(x - desiredX) + Math.abs(y - desiredY) * 1.15 + laneIndex * 0.01 })
      }
    }
    candidates.sort((p, q) => p.score - q.score)
    let chosen: Rect | undefined
    for (const candidate of candidates) {
      const rect = { x: candidate.x - w / 2, y: candidate.y - h / 2, width: w, height: h }
      if (!nodeRects.some((node) => intersects(rect, node)) && !placed.some((label) => intersects(rect, label))) {
        chosen = rect
        break
      }
    }
    // 极端密集图也保持确定性；外层通道正常数据下不会被用到。
    chosen ??= { x: Math.max(4, Math.min(width - w - 4, desiredX - w / 2)), y: (outerLanes[0] ?? desiredY) - h / 2, width: w, height: h }
    placed.push({ x: chosen.x - 3, y: chosen.y - 3, width: chosen.width + 6, height: chosen.height + 6 })
    const labelX = chosen.x + chosen.width / 2
    const labelY = chosen.y + chosen.height / 2
    routes[edge.id] = { sourceHandle, targetHandle, labelX, labelY, centerX: labelX, centerY: labelY }
  }
  return routes
}

export function computeLayout(pack: SemanticMapSource): MapLayout {
  const byLayer = new Map<string, string[]>()
  const degree = new Map<string, number>()
  const layerOf = new Map(pack.modules.map((m) => [m.id, m.layer]))
  const flow = new Map<string, { incoming: number; outgoing: number }>()
  for (const m of pack.modules) {
    if (!byLayer.has(m.layer)) byLayer.set(m.layer, [])
    byLayer.get(m.layer)!.push(m.id)
    degree.set(m.id, 0)
    flow.set(m.layer, { incoming: 0, outgoing: 0 })
  }
  for (const edge of pack.graph.edges) {
    degree.set(edge.from, (degree.get(edge.from) ?? 0) + 1)
    degree.set(edge.to, (degree.get(edge.to) ?? 0) + 1)
    const fromLayer = layerOf.get(edge.from)
    const toLayer = layerOf.get(edge.to)
    if (fromLayer && toLayer && fromLayer !== toLayer) {
      flow.get(fromLayer)!.outgoing++
      flow.get(toLayer)!.incoming++
    }
  }
  for (const ids of byLayer.values()) {
    ids.sort((a, b) => (degree.get(b) ?? 0) - (degree.get(a) ?? 0) || a.localeCompare(b))
  }

  // 层分组直接消费 module.layer；上下顺序由层间净流向决定，净出度大者更靠上。
  // 同分时入度小者更靠上，最后按层名稳定排序，不针对任何仓库或语言写特判。
  const layerOrder = [...byLayer.keys()].sort((a, b) => {
    const fa = flow.get(a)!
    const fb = flow.get(b)!
    return (fb.outgoing - fb.incoming) - (fa.outgoing - fa.incoming) || fa.incoming - fb.incoming || a.localeCompare(b)
  })
  const rowsByLayer: { layer: string; rows: string[][] }[] = []
  let globalWidth = 0
  for (const layer of layerOrder) {
    const ids = byLayer.get(layer) ?? []
    if (ids.length === 0) continue
    const rows = chunk(ids, MAX_PER_ROW)
    rowsByLayer.push({ layer, rows })
    for (const row of rows) globalWidth = Math.max(globalWidth, row.length * COL_W)
  }

  const positions: Record<string, { x: number; y: number }> = {}
  const bands: Band[] = []
  let y = 0
  for (const { layer, rows } of rowsByLayer) {
    const bandY = y
    rows.forEach((row, r) => {
      const offsetX = (globalWidth - row.length * COL_W) / 2
      row.forEach((id, i) => {
        positions[id] = { x: offsetX + i * COL_W, y: bandY + BAND_PAD + r * ROW_H }
      })
    })
    const height = BAND_PAD * 2 + (rows.length - 1) * ROW_H + NODE_H
    bands.push({ layer, x: -40, y: bandY, width: globalWidth + 80, height })
    y = bandY + height + BAND_GAP
  }

  // 优先消费工件中确定性派生的 learningPath（与未来演示模式共用同一份步骤契约）
  const moduleIds = new Set(pack.modules.map((m) => m.id))
  const pathIds = pack.learningPath?.steps.map((s) => s.moduleId) ?? []
  const pathCovers =
    pathIds.length === pack.modules.length &&
    pathIds.every((id) => moduleIds.has(id)) &&
    new Set(pathIds).size === pathIds.length

  let tour: string[]
  if (pathCovers) {
    tour = pathIds
  } else {
    tour = []
    for (const layer of [...layerOrder].reverse()) {
      const ids = (byLayer.get(layer) ?? []).slice()
      ids.sort((a, b) => {
        const ea = /entrypoint/.test(a) ? 1 : 0
        const eb = /entrypoint/.test(b) ? 1 : 0
        return ea - eb || a.localeCompare(b)
      })
      tour.push(...ids)
    }
  }

  return {
    positions,
    bands,
    edgeRoutes: routeEdges(pack, positions, globalWidth),
    width: globalWidth,
    height: y - BAND_GAP,
    tour,
  }
}

export interface Neighborhood {
  nodes: Set<string>
  edges: Set<string>
}

export function neighborhood(pack: SemanticMapSource, id: string): Neighborhood {
  const nodes = new Set<string>([id])
  const edges = new Set<string>()
  for (const e of pack.graph.edges) {
    if (e.from === id || e.to === id) {
      edges.add(e.id)
      nodes.add(e.from)
      nodes.add(e.to)
    }
  }
  return { nodes, edges }
}

export interface Relation {
  edgeId: string
  otherId: string
  direction: 'out' | 'in'
  label: string
  typeOnly: boolean
}

export function relationsOf(pack: SemanticMapSource, id: string): Relation[] {
  const out: Relation[] = []
  for (const e of pack.graph.edges) {
    if (e.from === id) out.push({ edgeId: e.id, otherId: e.to, direction: 'out', label: e.label ?? '', typeOnly: e.typeOnly })
    else if (e.to === id) out.push({ edgeId: e.id, otherId: e.from, direction: 'in', label: e.label ?? '', typeOnly: e.typeOnly })
  }
  return out
}