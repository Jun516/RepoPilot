import type { GraphEdge, GraphNode } from '@repopilot/schema'

export interface MermaidNode {
  id: string
  label: string
}

export interface MermaidEdge {
  from: string
  to: string
  label?: string
  dashed: boolean
}

export interface MermaidSubset {
  direction: string
  nodes: MermaidNode[]
  edges: MermaidEdge[]
}

const ID = '[A-Za-z][A-Za-z0-9_-]*'
const NODE_LINE = new RegExp(`^(${ID})\\[([^\\]]+)\\]$`)
const EDGE_LINE = new RegExp(
  `^(${ID})(?:\\[([^\\]]+)\\])?\\s*(-->|-\\.->)(?:\\|([^|]*)\\|)?\\s*(${ID})(?:\\[([^\\]]+)\\])?$`,
)

// 只接受提示词约束的 Mermaid 子集；完整语法合法性由 mermaid.parse 另行把关
export function parseMermaidSubset(text: string): MermaidSubset {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('%%'))
  if (lines.length === 0) throw new Error('Mermaid 为空')
  const head = lines[0]!.match(/^flowchart\s+(TD|TB|BT|LR|RL)$/)
  if (!head) throw new Error(`首行必须是 flowchart TD/TB/BT/LR/RL，实际: "${lines[0]}"`)

  const nodes = new Map<string, MermaidNode>()
  const edges: MermaidEdge[] = []
  const addNode = (id: string, label?: string): void => {
    const existing = nodes.get(id)
    if (existing) {
      if (label && existing.label !== id && existing.label !== label) {
        throw new Error(`节点 ${id} 标签冲突: "${existing.label}" vs "${label}"`)
      }
      if (label) existing.label = label
    } else {
      nodes.set(id, { id, label: label ?? id })
    }
  }

  for (const line of lines.slice(1)) {
    const nodeMatch = line.match(NODE_LINE)
    if (nodeMatch) {
      addNode(nodeMatch[1]!, nodeMatch[2]!)
      continue
    }
    const edgeMatch = line.match(EDGE_LINE)
    if (!edgeMatch) throw new Error(`无法解析的 Mermaid 行: "${line}"`)
    const [, from, fromLabel, arrow, label, to, toLabel] = edgeMatch
    addNode(from!, fromLabel)
    addNode(to!, toLabel)
    edges.push({ from: from!, to: to!, ...(label ? { label } : {}), dashed: arrow === '-.->' })
  }
  if (nodes.size === 0) throw new Error('Mermaid 没有任何节点')
  return { direction: head[1]!, nodes: [...nodes.values()], edges }
}

export function layoutGraph(sub: MermaidSubset): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const incoming = new Map<string, number>(sub.nodes.map((n) => [n.id, 0]))
  const outgoing = new Map<string, string[]>(sub.nodes.map((n) => [n.id, []]))
  for (const e of sub.edges) {
    incoming.set(e.to, (incoming.get(e.to) ?? 0) + 1)
    outgoing.get(e.from)!.push(e.to)
  }
  const roots = sub.nodes.filter((n) => incoming.get(n.id) === 0).map((n) => n.id)
  const starts = roots.length > 0 ? roots : [sub.nodes[0]!.id]

  const depth = new Map<string, number>()
  const queue: { id: string; d: number }[] = starts.map((id) => ({ id, d: 0 }))
  const maxDepth = sub.nodes.length
  while (queue.length > 0) {
    const { id, d } = queue.shift()!
    if (d > maxDepth) continue
    if ((depth.get(id) ?? -1) >= d) continue
    depth.set(id, d)
    for (const to of outgoing.get(id) ?? []) queue.push({ id: to, d: d + 1 })
  }
  for (const n of sub.nodes) if (!depth.has(n.id)) depth.set(n.id, 0)

  const byDepth = new Map<number, string[]>()
  for (const n of sub.nodes) {
    const d = depth.get(n.id)!
    if (!byDepth.has(d)) byDepth.set(d, [])
    byDepth.get(d)!.push(n.id)
  }
  const nodes: GraphNode[] = []
  for (const [d, ids] of [...byDepth.entries()].sort((a, b) => a[0] - b[0])) {
    ids.forEach((id, i) => nodes.push({ id, moduleId: id, x: i * 300, y: d * 260 }))
  }

  const seen = new Map<string, number>()
  const edges: GraphEdge[] = sub.edges.map((e) => {
    const pair = `${e.from}->${e.to}`
    const n = (seen.get(pair) ?? 0) + 1
    seen.set(pair, n)
    return {
      id: n === 1 ? pair : `${pair}#${n}`,
      from: e.from,
      to: e.to,
      label: e.label,
      typeOnly: e.dashed,
    }
  })
  return { nodes, edges }
}

export function graphToMermaid(graph: { nodes: GraphNode[]; edges: GraphEdge[] }): string {
  const lines = ['flowchart TD']
  for (const n of graph.nodes) lines.push(`  ${n.id}[${n.id}]`)
  for (const e of graph.edges) {
    const arrow = e.typeOnly ? '-.->' : '-->'
    lines.push(`  ${e.from} ${arrow}${e.label ? `|${e.label}|` : ''} ${e.to}`)
  }
  return lines.join('\n')
}

let mermaidReady: Promise<{ parse: (text: string) => Promise<unknown> }> | null = null

async function getMermaid(): Promise<{ parse: (text: string) => Promise<unknown> }> {
  if (!mermaidReady) {
    mermaidReady = (async () => {
      const { JSDOM } = await import('jsdom')
      const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { pretendToBeVisual: true })
      const globals: [string, unknown][] = [
        ['window', dom.window],
        ['document', dom.window.document],
        ['navigator', dom.window.navigator],
      ]
      for (const [key, value] of globals) {
        Object.defineProperty(globalThis, key, { value, configurable: true, writable: true })
      }
      const mermaid = (await import('mermaid')).default
      mermaid.initialize({ startOnLoad: false, securityLevel: 'loose' })
      return mermaid
    })()
  }
  return mermaidReady
}

export async function checkMermaidSyntax(text: string): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const mermaid = await getMermaid()
    const res = await mermaid.parse(text)
    const diagramType =
      res && typeof res === 'object' ? String((res as { diagramType?: unknown }).diagramType ?? '') : ''
    if (!diagramType.startsWith('flowchart')) {
      return { ok: false, message: `mermaid.parse 未识别为 flowchart（${diagramType || JSON.stringify(res)}）` }
    }
    return { ok: true }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { ok: false, message: `Mermaid 语法错误: ${msg.split('\n')[0]}` }
  }
}