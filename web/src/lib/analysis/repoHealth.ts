import type { LearningRepositoryView } from '@repopilot/repository'
import type { ModuleCard } from '@schema'
import { analyzeFileImpact } from './fileImpact'

type Repo = LearningRepositoryView
export type HealthInput = Pick<Repo, 'files' | 'depEdges'> & { symbols: { path: string }[] }
type Card = Pick<ModuleCard, 'id' | 'entry' | 'keySymbols'>
export const comparePath = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0

function topology(repo: HealthInput) {
  const paths = repo.files.map(f => f.path).sort(comparePath)
  const outgoing = new Map(paths.map(p => [p, new Map<string, boolean>()]))
  const incoming = new Map(paths.map(p => [p, new Set<string>()]))
  let edges = 0, typeOnly = 0, outside = 0, unresolved = 0
  for (const edge of repo.depEdges) {
    if (edge.resolution === 'external' || edge.resolution === 'out-of-scope') { outside++; continue }
    const targets = outgoing.get(edge.from)
    if (edge.resolution !== 'in-scope' || !targets || !edge.to || !incoming.has(edge.to)) { unresolved++; continue }
    edges++
    if (edge.typeOnly) typeOnly++
    targets.set(edge.to, (targets.get(edge.to) ?? true) && edge.typeOnly)
    incoming.get(edge.to)!.add(edge.from)
  }
  return { paths, outgoing, incoming, edges, typeOnly, outside, unresolved }
}

// Iterative Kosaraju traversal also handles deep import chains.
function cycleWitnesses(graph: ReturnType<typeof topology>) {
  const { paths, outgoing, incoming } = graph
  const finished: string[] = [], visited = new Set<string>()
  for (const root of paths) {
    if (visited.has(root)) continue
    const stack = [{ path: root, next: outgoing.get(root)!.keys() }]
    visited.add(root)
    while (stack.length) {
      const frame = stack[stack.length - 1]!
      const next = frame.next.next()
      if (next.done) { finished.push(frame.path); stack.pop(); continue }
      if (!visited.has(next.value)) {
        visited.add(next.value)
        stack.push({ path: next.value, next: outgoing.get(next.value)!.keys() })
      }
    }
  }
  const cycles: { path: string[]; typeOnly: boolean }[] = []
  const record = (path: string[]) => cycles.push({ path, typeOnly: path.slice(1).every((p,i) => outgoing.get(path[i]!)!.get(p)) })
  for (const p of paths) if (outgoing.get(p)!.has(p)) record([p,p])
  visited.clear()
  for (const root of finished.reverse()) {
    if (visited.has(root)) continue
    const component = [root]
    visited.add(root)
    for (let i = 0; i < component.length; i++) {
      for (const p of incoming.get(component[i]!)!) if (!visited.has(p)) { visited.add(p); component.push(p) }
    }
    const start = component.sort(comparePath)[0]!
    if (component.length < 2 || outgoing.get(start)!.has(start)) continue
    // Reverse distances to start. Greedily taking the smallest viable next
    // file yields the lexicographically first shortest witness.
    const members = new Set(component), distance = new Map([[start,0]]), queue = [start]
    for (let i = 0; i < queue.length; i++) {
      const p = queue[i]!
      for (const prev of incoming.get(p)!) {
        if (members.has(prev) && !distance.has(prev)) { distance.set(prev,distance.get(p)! + 1); queue.push(prev) }
      }
    }
    const path = [start]
    let p = start
    do {
      const options = [...outgoing.get(p)!.keys()].filter(q => distance.has(q))
      p = options.sort((a,b) => distance.get(a)! - distance.get(b)! || comparePath(a,b))[0]!
      path.push(p)
    } while (p !== start)
    record(path)
  }
  return cycles
}

export function repoHealth(repo: HealthInput) {
  const graph = topology(repo)
  const counts = new Map<string, number>(), languages = new Map<string, number>()
  for (const s of repo.symbols) counts.set(s.path,(counts.get(s.path) ?? 0) + 1)
  const files = repo.files.map(f => {
    const language = f.declarationFile ? '.d.ts' : f.language === 'config' ? '配置及其他' : f.language
    languages.set(language,(languages.get(language) ?? 0) + 1)
    return { path: f.path, lines: f.lineCount, symbols: counts.get(f.path) ?? 0,
      inputs: graph.incoming.get(f.path)!.size, outputs: graph.outgoing.get(f.path)!.size }
  })
  return { ...graph, languages, cycles: cycleWitnesses(graph), islands: files.filter(f => !f.inputs && !f.outputs),
    hubs: files.filter(f => f.inputs || f.outputs).sort((a,b) => b.inputs-a.inputs || b.symbols-a.symbols || b.lines-a.lines || comparePath(a.path,b.path)).slice(0,5) }
}

export function moduleFiles(repo: Repo, cards: Card[]) {
  const known = new Set(repo.files.map(f => f.path))
  const owners = new Map<string, Set<string>>()
  const add = (id: string, paths: string[]) => {
    for (const path of paths.filter(p => known.has(p))) {
      const ids = owners.get(path) ?? new Set<string>()
      ids.add(id)
      owners.set(path, ids)
    }
  }
  for (const s of repo.moduleScopes ?? []) add(s.id,s.filePaths)
  for (const m of cards) add(m.id,[m.entry.path,...m.keySymbols.map(s => s.path)])
  return owners
}

export function readingGoals(repo: Repo, cards: Card[], steps: { moduleId: string }[]) {
  const owners = moduleFiles(repo,cards), graph = topology(repo)
  const mapped = new Map<string,string[]>()
  for (const [path, ids] of owners) if (ids.size === 1) {
    const id = [...ids][0]!, files = mapped.get(id) ?? []
    files.push(path)
    mapped.set(id,files)
  }
  const rank = (id: string) => { const i = steps.findIndex(s => s.moduleId === id); return i < 0 ? Infinity : i }
  const stats = cards.map(m => {
    const files = (mapped.get(m.id) ?? []).sort(comparePath)
    const entries = [...new Set([m.entry.path,...m.keySymbols.map(s => s.path)])].filter(p => files.includes(p)).sort(comparePath)
    const outgoing = new Set(files.flatMap(p => [...graph.outgoing.get(p)!.keys()]))
    const impacted = new Set<string>()
    for (const p of entries) {
      const impact = analyzeFileImpact(p,repo.files,repo.depEdges)
      for (const r of [...impact.direct,...impact.transitive]) impacted.add(r.path)
    }
    return { id:m.id, files, entries, outgoing:outgoing.size, impacted:impacted.size }
  })
  const goals: { label:string; id:string; reason:string; files:string[] }[] = []
  const first = steps[0]?.moduleId
  if (first && cards.some(m => m.id === first)) goals.push({label:'15 分钟速览（推荐）', id:first, reason:'路径第一步', files:[]})
  for (const key of ['outgoing','impacted'] as const) {
    const scope = key === 'outgoing' ? 'files' : 'entries'
    const best = stats.filter(m => m[scope].length).sort((a,b) => b[key]-a[key] || rank(a.id)-rank(b.id) || comparePath(a.id,b.id))[0]
    if (best) goals.push({ label:key === 'outgoing' ? '深入依赖' : '修改影响', id:best.id,
      reason:(key === 'outgoing' ? '出向依赖 ' : '反向影响 ') + best[key] + ' 个文件', files:best[scope] })
  }
  return goals
}
