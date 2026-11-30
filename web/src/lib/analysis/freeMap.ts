import type { LearningRepositoryView } from '@repopilot/repository'

// Only metadata crosses the worker boundary. No source bodies or semantic cards are needed.
export interface FreeMapInput {
  paths: string[]
  dependencies: { from: string; to: string }[]
  symbols: { path: string; id: string }[]
}

export function freeMapInput(view: LearningRepositoryView): FreeMapInput {
  const scope = new Set(view.scope.includedPaths)
  return {
    paths: view.files.filter(f => f.language !== 'config' && scope.has(f.path)
      && Object.hasOwn(view.sourceText, f.path)).map(f => f.path),
    dependencies: view.depEdges.flatMap(e => e.resolution === 'in-scope' && e.to
      ? [{ from: e.from, to: e.to }] : []),
    symbols: view.symbols.map(s => ({ path: s.path, id: s.id })),
  }
}

type Role = '入口' | '核心' | '底层'
export interface FreeMapModule {
  id: string
  label: string
  files: string[]
  hub: string
  layer: number
  role: Role
}
export interface FreeMap {
  branch: 'directory' | 'sparse'
  fileCount: number
  edgeCount: number
  initialCount: number
  modules: FreeMapModule[]
  edges: { from: string; to: string; weight: number }[]
  files: { path: string; rank: number; inDegree: number; outDegree: number; layer: number; role: Role }[]
  symbols: { path: string; id: string; rank: number }[]
}

// UTF-16 lexical ordering, independent of the host locale. File indices follow this order.
const lexical = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
const numeric = (a: number, b: number) => a - b

function pageRank(out: number[][]): number[] {
  const size = out.length
  if (!size) return []
  const damping = 0.85
  let rank: number[] = Array(size).fill(1 / size)
  for (let iteration = 0; iteration < 40; iteration++) {
    let dangling = 0
    for (const [node, targets] of out.entries()) {
      if (!targets.length) dangling += rank[node]!
    }
    const next: number[] = Array(size).fill((1 - damping + damping * dangling) / size)
    for (const [node, targets] of out.entries()) {
      for (const to of targets) next[to] = next[to]! + damping * rank[node]! / targets.length
    }
    rank = next
  }
  return rank
}

// Iterative Tarjan avoids recursion limits on long dependency chains.
function componentLayers(out: number[][]): number[] {
  const visit = new Int32Array(out.length).fill(-1)
  const low = new Int32Array(out.length)
  const onStack = new Uint8Array(out.length)
  const component = new Int32Array(out.length)
  const pending: number[] = []
  const walk: { node: number; offset: number }[] = []
  let clock = 0
  let count = 0
  function enter(node: number) {
    visit[node] = low[node] = clock++
    pending.push(node)
    onStack[node] = 1
    walk.push({ node, offset: 0 })
  }
  for (let start = 0; start < out.length; start++) {
    if (visit[start] !== -1) continue
    enter(start)
    while (walk.length) {
      const frame = walk[walk.length - 1]!
      const node = frame.node
      const to = out[node]![frame.offset++]
      if (to !== undefined) {
        if (visit[to] === -1) enter(to)
        else if (onStack[to]) low[node] = Math.min(low[node]!, visit[to]!)
        continue
      }
      walk.pop()
      const parent = walk[walk.length - 1]?.node
      if (parent !== undefined) low[parent] = Math.min(low[parent]!, low[node]!)
      if (low[node] === visit[node]) {
        let member: number
        do {
          member = pending.pop()!
          onStack[member] = 0
          component[member] = count
        } while (member !== node)
        count++
      }
    }
  }
  // Kahn over the condensation DAG. Importers precede their dependencies.
  const next = Array.from({ length: count }, () => new Set<number>())
  const indegree = new Int32Array(count)
  for (const [from, targets] of out.entries()) {
    const source = component[from]!
    for (const to of targets) {
      const target = component[to]!
      if (target === source || next[source]!.has(target)) continue
      next[source]!.add(target)
      indegree[target] = indegree[target]! + 1
    }
  }
  const queue: number[] = []
  const layer = new Int32Array(count)
  indegree.forEach((degree, i) => { if (!degree) queue.push(i) })
  for (let i = 0; i < queue.length; i++) {
    const source = queue[i]!
    for (const target of next[source]!) {
      layer[target] = Math.max(layer[target]!, layer[source]! + 1)
      indegree[target] = indegree[target]! - 1
      if (!indegree[target]) queue.push(target)
    }
  }
  return Array.from(component, id => layer[id]!)
}

function prefixDepth(a: string[], b: string[]): number {
  let depth = 0
  while (depth < a.length && a[depth] === b[depth]) depth++
  return depth
}

interface Group {
  members: number[]
  directory: string[]
}
function makeGroup(members: number[], paths: string[]): Group {
  members.sort(numeric)
  // The two lexical extremes determine the common prefix of every path in the group.
  const first = paths[members[0]!]!.split('/').slice(0, -1)
  const last = paths[members[members.length - 1]!]!.split('/').slice(0, -1)
  return { members, directory: first.slice(0, prefixDepth(first, last)) }
}

function converge(groups: Group[], paths: string[], rank: number[], out: number[][], incoming: number[][]) {
  const owner = new Map<number, Group>()
  for (const group of groups) for (const node of group.members) owner.set(node, group)
  while (groups.length > 8) {
    const source = groups.reduce((a, b) => a.members.length < b.members.length
      || (a.members.length === b.members.length && a.members[0]! < b.members[0]!) ? a : b)
    groups.splice(groups.indexOf(source), 1)
    const weights = new Map<Group, number>()
    const countEdge = (node: number) => {
      const other = owner.get(node)!
      if (other !== source) weights.set(other, (weights.get(other) ?? 0) + 1)
    }
    for (const node of source.members) {
      out[node]!.forEach(countEdge)
      incoming[node]!.forEach(countEdge)
    }
    const candidates = weights.size ? weights.keys() : groups
    let target: Group | undefined
    let bestWeight = -1
    let bestDepth = -1
    for (const candidate of candidates) {
      const weight = weights.get(candidate) ?? 0
      const depth = prefixDepth(source.directory, candidate.directory)
      if (!target || weight > bestWeight || (weight === bestWeight && (depth > bestDepth
        || (depth === bestDepth && candidate.members[0]! < target.members[0]!)))) {
        target = candidate
        bestWeight = weight
        bestDepth = depth
      }
    }
    const destination = target!
    for (const node of source.members) {
      owner.set(node, destination)
      destination.members.push(node)
    }
    destination.members.sort(numeric)
    destination.directory.length = prefixDepth(destination.directory, source.directory)
  }
  while (groups.length < Math.min(paths.length, 3)) {
    groups.sort((a, b) => b.members.length - a.members.length || a.members[0]! - b.members[0]!)
    const members = groups.shift()!.members.sort((a, b) => rank[b]! - rank[a]! || a - b)
    const cut = Math.ceil(members.length / 2)
    groups.push(makeGroup(members.slice(0, cut), paths), makeGroup(members.slice(cut), paths))
  }
  return groups.sort((a, b) => a.members[0]! - b.members[0]!)
}

export function buildFreeMap(input: FreeMapInput): FreeMap {
  const paths = [...new Set(input.paths)].sort(lexical)
  const index = new Map(paths.map((p, i) => [p, i]))
  const out: number[][] = paths.map(() => [])
  const incoming: number[][] = paths.map(() => [])
  let edgeCount = 0
  for (const edge of input.dependencies) {
    const from = index.get(edge.from)
    const to = index.get(edge.to)
    if (from === undefined || to === undefined) continue
    out[from]!.push(to)
    incoming[to]!.push(from)
    edgeCount++
  }
  for (const targets of out) targets.sort(numeric)
  const main = paths.length >= 15 && edgeCount >= paths.length
  const layers = componentLayers(out)
  // Sparse graphs use declaration membership arcs in both directions to rank files
  // and symbols together. These arcs never appear in the displayed dependency graph.
  const symbols = main ? [] : input.symbols.filter(s => index.has(s.path))
    .sort((a, b) => lexical(a.path, b.path) || lexical(a.id, b.id))
  const rankGraph = symbols.length ? out.map(targets => [...targets]) : out
  for (const symbol of symbols) {
    const file = index.get(symbol.path)!
    rankGraph[file]!.push(rankGraph.length)
    rankGraph.push([file])
  }
  const rank = pageRank(rankGraph)
  const partitions = new Map<string | number, number[]>()
  paths.forEach((path, i) => {
    const dir = path.split('/').slice(0, -1)
    const key = !edgeCount ? dir[0] ?? '' : main ? dir.join('/') : layers[i]!
    let members = partitions.get(key)
    if (!members) { members = []; partitions.set(key, members) }
    members.push(i)
  })
  const groups = converge(Array.from(partitions.values(), members => makeGroup(members, paths)), paths, rank, out, incoming)
  const files = paths.map((path, i) => {
    const inDegree = incoming[i]!.length
    const outDegree = out[i]!.length
    const role: Role = !outDegree ? '底层' : !inDegree ? '入口'
      : rank[i]! >= 1 / rank.length ? '核心' : '底层'
    return { path, rank: rank[i]!, inDegree, outDegree, layer: layers[i]!, role }
  })
  const owners = new Int32Array(paths.length)
  const modules: FreeMapModule[] = groups.map(({ members, directory }, group) => {
    let layer = Infinity
    let hub = members[0]!
    for (const i of members) {
      owners[i] = group
      layer = Math.min(layer, layers[i]!)
      if (rank[i]! > rank[hub]!) hub = i
    }
    return {
      id: 'free:' + paths[members[0]!],
      label: members.length === 1 ? paths[hub]! : directory.join('/') || '.',
      files: members.map(i => paths[i]!), hub: paths[hub]!, layer, role: files[hub]!.role,
    }
  })
  const labels = new Map<string, number>()
  for (const m of modules) labels.set(m.label, (labels.get(m.label) ?? 0) + 1)
  for (const m of modules) if (labels.get(m.label)! > 1) m.label += ' · ' + m.hub

  const weights = modules.map(() => new Map<number, number>())
  for (const [from, targets] of out.entries()) {
    for (const to of targets) {
      const a = owners[from]!
      const b = owners[to]!
      if (a !== b) weights[a]!.set(b, (weights[a]!.get(b) ?? 0) + 1)
    }
  }
  const edges = weights.flatMap((row, from) => [...row.keys()].sort(numeric)
    .map(to => ({ from: modules[from]!.id, to: modules[to]!.id, weight: row.get(to)! })))
  return {
    branch: main ? 'directory' : 'sparse', fileCount: paths.length, edgeCount, initialCount: partitions.size,
    modules, files, edges, symbols: symbols.map((symbol, i) => ({ ...symbol, rank: rank[paths.length + i]! })),
  }
}
