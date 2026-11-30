import type { LearningRepositoryView } from '@repopilot/repository'
import type { DisplayKnowledgePack } from '../store'

function relativeTargets(from: string, specifier: string) {
  if (from.endsWith('.py')) {
    const relative = /^(\.+)([\w]+(?:\.[\w]+)*)$/.exec(specifier)
    if (!relative) return []
    const parents = from.split('/').slice(0,-1)
    const up = relative[1]!.length - 1
    if (up > parents.length) return []
    const module = [...parents.slice(0,parents.length-up),...relative[2]!.split('.')].join('/')
    return [module+'.py',module+'/__init__.py']
  }
  if (!/^\.\.?\//.test(specifier)) return []
  const parts = from.split('/').slice(0,-1)
  for (const part of specifier.split('/')) {
    if (part === '..') { if (!parts.length) return []; parts.pop() }
    else if (part && part !== '.') parts.push(part)
  }
  const path = parts.join('/')
  const suffixes = ['','.ts','.tsx','.js','.jsx','.mjs','.cjs','.d.ts','/index.ts','/index.tsx','/index.js']
  return [...suffixes.map(s => path+s), ...(/\.js$/.test(path) ? [path.slice(0,-3)+'.ts',path.slice(0,-3)+'.tsx'] : [])]
}

export function importPortals(path: string, code: string, repo: LearningRepositoryView, pack?: DisplayKnowledgePack) {
  const files = new Set(repo.files.map(f => f.path))
  const candidates = pack?.depEdges.filter(e => e.from === path && e.kind === 'import') ?? []
  const imported = repo.depEdges.filter(e => e.from === path && e.kind === 'import')
  const result = new Map<number,{literal:string; target:string}>()
  const js = /^\s*import\s+(?:(?:type\s+)?[\w$*,{}\s]+?\s+from\s*)?(["'])([^"'\\]+)\1\s*;?\s*(?:\/\/.*)?$/
  for (const [i,line] of code.split('\n').entries()) {
    const m = js.exec(line)
    const python = path.endsWith('.py') && /^\s*(?:from\s+([.\w]+)\s+import\s+[\w*, ]+|import\s+([.\w]+)(?:\s+as\s+\w+)?)\s*(?:#.*)?$/.exec(line)
    const spec = m?.[2] ?? (python ? python[1] ?? python[2] : undefined)
    if (!spec) continue
    let targets: Set<string | null>
    if (pack) {
      const possible = new Set(relativeTargets(path,spec))
      targets = new Set(candidates.filter(e => possible.has(e.to)).map(e => e.to))
    } else {
      const edges = imported.filter(e => e.specifier === spec)
      targets = new Set(edges.map(e => e.resolution === 'in-scope' ? e.to : null))
    }
    const target = [...targets][0]
    if (targets.size === 1 && target && files.has(target)) result.set(i+1,{literal:m ? m[1]+spec+m[1] : spec,target})
  }
  return result
}
