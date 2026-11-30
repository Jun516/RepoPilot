import type { RepoAnalysisArtifact, SemanticModule, SemanticModuleScope } from '@repopilot/repository'
import type { GenerationCandidates } from './types'

const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0

// collectSymbols in repository/browser stores the parser worker's AST declaration boundaries.
export function moduleSlices(analysis: RepoAnalysisArtifact, scope: SemanticModuleScope,
  keySymbols: SemanticModule['keySymbols'] = []) {
  const owned = new Set(scope.filePaths)
  const neighbors = new Map<string, Set<string>>()
  for (const edge of analysis.depEdges) {
    if (edge.resolution !== 'in-scope' || !edge.to) continue
    for (const [path, neighbor] of [[edge.from, edge.to], [edge.to, edge.from]] as const) {
      if (!owned.has(path)) continue
      const paths = neighbors.get(path) ?? new Set<string>()
      paths.add(neighbor)
      neighbors.set(path, paths)
    }
  }
  const nodes = analysis.symbols.filter(s => owned.has(s.path))
  const identity = (s: { path: string; name: string; line: number }) => JSON.stringify([s.path, s.line, s.name])
  const known = new Set(nodes.map(identity))
  const keys = keySymbols.filter(key => known.has(identity(key)))
  const ranked = nodes.map(symbol => ({
    symbol, hits: keys.filter(key => key.path === symbol.path && key.line >= symbol.line &&
      key.line <= symbol.endLine).length,
    degree: neighbors.get(symbol.path)?.size ?? 0,
  })).sort((a, b) => b.hits - a.hits || b.degree - a.degree || compare(a.symbol.path, b.symbol.path) ||
    a.symbol.line - b.symbol.line || a.symbol.endLine - b.symbol.endLine || compare(a.symbol.id, b.symbol.id))
  const candidates: GenerationCandidates = { sliced: true, files: [], symbols: [] }
  const sources = new Map<string, string[]>()
  const fragments: string[] = []
  let remaining = 6000
  for (const { symbol } of ranked) {
    if (fragments.length === 8) break
    const { path, line, endLine, name } = symbol
    if (candidates.symbols.some(s => s.path === path && s.line <= endLine && line <= s.endLine)) continue
    let lines = sources.get(path)
    if (!lines) {
      lines = analysis.sourceText[path]?.split('\n')
      if (!lines) continue
      sources.set(path, lines)
    }
    if (line < 1 || endLine > lines.length || endLine - line + 1 > remaining) continue
    const selected = lines.slice(line - 1, endLine)
    const bounds = analysis.astDeclarations?.[symbol.id]
    if (bounds) {
      selected[selected.length - 1] = selected[selected.length - 1]!.slice(0, bounds.endColumn)
      selected[0] = selected[0]!.slice(bounds.startColumn)
    }
    const code = selected.join('\n')
    if (!code || code.length > remaining) continue
    let file = candidates.files.find(f => f.path === path)
    if (!file) {
      file = { id: 'F' + (candidates.files.length + 1), path, lineCount: lines.length }
      candidates.files.push(file)
    }
    const id = 'S' + (fragments.length + 1)
    candidates.symbols.push({ id, path, name, line, endLine, code })
    fragments.push('SLICE ' + file.id + ' ' + id + ' ' + line + '-' + endLine + '\n' + code)
    remaining -= code.length
  }
  // Neighbor exports are structural metadata, with no candidate ID or citable range.
  const adjacent = new Set(candidates.files.flatMap(f => [...neighbors.get(f.path) ?? []]))
  const signatures = analysis.symbols.filter(s => adjacent.has(s.path) && s.exported)
    .sort((a, b) => compare(a.path, b.path) || a.line - b.line || compare(a.id, b.id))
    .slice(0, 8).flatMap(s => {
      const signature = analysis.astDeclarations?.[s.id]?.signature ?? s.name
      if (signature.length > remaining) return []
      remaining -= signature.length
      return [{ path: s.path, kind: s.kind, signature }]
    })
  return { candidates, fragments, signatures }
}

// Only for replaying successful v3 job events with their original ID dictionary.
export function legacyReplayCandidates(analysis: RepoAnalysisArtifact, module: SemanticModuleScope): GenerationCandidates {
  const fileByPath = new Map(analysis.files.map((file) => [file.path, file]))
  const files = module.filePaths
    .map((path) => fileByPath.get(path))
    .filter((file): file is RepoAnalysisArtifact['files'][number] => file !== undefined)
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((file, index) => ({ id: `F${index + 1}`, path: file.path, lineCount: file.lineCount }))
  const symbols = analysis.symbols
    .filter((symbol) => module.filePaths.includes(symbol.path))
    .sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line || a.endLine - b.endLine || a.name.localeCompare(b.name))
    .map((symbol, index) => ({
      id: `S${index + 1}`,
      name: symbol.name,
      path: symbol.path,
      line: symbol.line,
      endLine: symbol.endLine,
    }))
  return { symbols, files }
}
