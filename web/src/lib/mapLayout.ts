import type { PublicKnowledgePack } from '@schema'

export const NODE_W = 252
const NODE_H = 124
const COL_W = 300
const ROW_H = 170
const BAND_PAD = 26
const BAND_GAP = 26
const MAX_PER_ROW = 3

// 静态层级：自上而下 = 对外入口/工具 → 绑定 → 中间件 → 核心（向核心收敛）
const BAND_ORDER = ['utility', 'binding', 'middleware', 'core'] as const
// 学习路径：自核心基础向上构建到对外入口
const TOUR_ORDER = ['core', 'binding', 'middleware', 'utility'] as const

export interface Band {
  layer: string
  x: number
  y: number
  width: number
  height: number
}

export interface MapLayout {
  positions: Record<string, { x: number; y: number }>
  bands: Band[]
  width: number
  height: number
  tour: string[]
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

export function computeLayout(pack: PublicKnowledgePack): MapLayout {
  const byLayer = new Map<string, string[]>()
  for (const m of pack.modules) {
    if (!byLayer.has(m.layer)) byLayer.set(m.layer, [])
    byLayer.get(m.layer)!.push(m.id)
  }
  for (const ids of byLayer.values()) ids.sort()

  const rowsByLayer: { layer: string; rows: string[][] }[] = []
  let globalWidth = 0
  for (const layer of BAND_ORDER) {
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
    for (const layer of TOUR_ORDER) {
      const ids = (byLayer.get(layer) ?? []).slice()
      ids.sort((a, b) => {
        const ea = /entrypoint/.test(a) ? 1 : 0
        const eb = /entrypoint/.test(b) ? 1 : 0
        return ea - eb || a.localeCompare(b)
      })
      tour.push(...ids)
    }
  }

  return { positions, bands, width: globalWidth, height: y - BAND_GAP, tour }
}

export interface Neighborhood {
  nodes: Set<string>
  edges: Set<string>
}

export function neighborhood(pack: PublicKnowledgePack, id: string): Neighborhood {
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

export function relationsOf(pack: PublicKnowledgePack, id: string): Relation[] {
  const out: Relation[] = []
  for (const e of pack.graph.edges) {
    if (e.from === id) out.push({ edgeId: e.id, otherId: e.to, direction: 'out', label: e.label ?? '', typeOnly: e.typeOnly })
    else if (e.to === id) out.push({ edgeId: e.id, otherId: e.from, direction: 'in', label: e.label ?? '', typeOnly: e.typeOnly })
  }
  return out
}