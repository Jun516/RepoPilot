import MiniSearch from 'minisearch'
import type { Citation, DepEdge, RepoSymbol } from '@repopilot/schema'
import type { CodeHit, DependencyMatch, SourceLine, ToolPack } from './contracts.ts'

export interface ToolSource {
  repo: { commit: string }
  files: Array<{ path: string; lineCount: number }>
  source: Record<string, string>
}

export function formatCitation(citation: Citation): string {
  const range = citation.startLine === citation.endLine
    ? String(citation.startLine)
    : `${citation.startLine}-${citation.endLine}`
  return `${citation.path}:${range}`
}

export function dedupeEvidence(evidence: Citation[]): Citation[] {
  const seen = new Set<string>()
  return evidence.filter((citation) => {
    const key = [
      citation.path,
      citation.startLine,
      citation.endLine,
      citation.repoVersion,
      citation.anchor ?? '',
    ].join('|')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function citationForSymbol(pack: ToolSource, symbol: Pick<RepoSymbol, 'path' | 'line' | 'endLine'>): Citation {
  return {
    path: symbol.path,
    startLine: symbol.line,
    endLine: symbol.endLine,
    repoVersion: pack.repo.commit,
  }
}

export function sourceLines(pack: ToolSource, path: string): string[] | undefined {
  const source = pack.source[path]
  if (source === undefined) return undefined
  return source.replace(/\n$/, '').split('\n')
}

interface IndexedLine {
  path: string
  line: number
  text: string
  lower: string
  before: SourceLine[]
  after: SourceLine[]
}

function tokenize(text: string): string[] {
  const words = text.replace(/(\p{Script=Han})/gu, ' $1 ').match(/[\p{L}\p{N}_$]+/gu) ?? []
  return words.flatMap((word) => {
    const parts = word.replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .split(/[\s_$]+/).filter(Boolean)
    return parts.length === 1 && parts[0] === word ? [word] : [word, ...parts]
  })
}

// 工具实例创建时从工件内打包源码建立倒排索引；运行时不再读取仓库或调用外部服务。
export function createCodeSearcher(pack: ToolSource): (query: string) => CodeHit[] {
  const lines: IndexedLine[] = []
  const searchIndex = new MiniSearch<{ id: number; text: string }>({ fields: ['text'], tokenize })

  for (const path of Object.keys(pack.source).sort()) {
    const fileLines = sourceLines(pack, path) ?? []
    const plainLines: SourceLine[] = fileLines.map((text, index) => ({ line: index + 1, text }))
    for (const [index, text] of fileLines.entries()) {
      const indexed: IndexedLine = {
        path,
        line: index + 1,
        text,
        lower: text.toLowerCase(),
        before: index > 0 ? [plainLines[index - 1]!] : [],
        after: index + 1 < plainLines.length ? [plainLines[index + 1]!] : [],
      }
      searchIndex.add({ id: lines.length, text })
      lines.push(indexed)
    }
  }

  return (query: string): CodeHit[] => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return []
    const scores = new Map<number, number>()
    for (const result of searchIndex.search(query.trim())) scores.set(result.id, result.score)

    // A token score can rank a literal hit, but cannot supply citation evidence.
    // IDs follow sorted path and line order, including for unindexed substrings.
    const candidates: number[] = []
    for (const [id, line] of lines.entries()) {
      if (line.lower.includes(normalized)) candidates.push(id)
    }
    candidates.sort((a, b) => (scores.get(b) ?? 0) - (scores.get(a) ?? 0) || a - b)

    return candidates.map((id) => lines[id]!).map((line) => ({
      path: line.path,
      line: line.line,
      text: line.text,
      before: line.before,
      after: line.after,
      citation: {
        path: line.path,
        startLine: line.line,
        endLine: line.line,
        ...(line.text.trim() ? { anchor: line.text.trim() } : {}),
        repoVersion: pack.repo.commit,
      },
    }))
  }
}

function dirname(path: string): string {
  const index = path.lastIndexOf('/')
  return index === -1 ? '' : path.slice(0, index)
}

function normalizePath(path: string): string {
  const parts: string[] = []
  for (const part of path.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  return parts.join('/')
}

// NodeNext 风格的 TS 源码把相对 import 写成编译产物名（./x.js），真实文件是 ./x.ts。
// 与 packages/repository/src/browser.ts、pipeline/src/parse.ts、web/src/lib/demo/derive/buildScene.ts 的同名回退保持一致。
function typescriptEmittedCandidates(base: string): string[] {
  const match = base.match(/^(.*)\.(js|jsx|mjs|cjs)$/)
  if (!match) return []
  const stem = match[1]!
  if (match[2] === 'jsx') return [`${stem}.tsx`]
  if (match[2] === 'mjs') return [`${stem}.mts`, `${stem}.d.mts`]
  if (match[2] === 'cjs') return [`${stem}.cts`, `${stem}.d.cts`]
  return [`${stem}.ts`, `${stem}.tsx`, `${stem}.d.ts`]
}

function resolveJsImport(fromFile: string, specifier: string, known: Set<string>): string | null {
  if (!specifier.startsWith('.')) return null
  const base = normalizePath(`${dirname(fromFile)}/${specifier}`)
  const isJs = /\.(mjs|cjs|js)$/.test(fromFile)
  const candidates = isJs
    ? [base, `${base}.js`, `${base}.mjs`, `${base}.cjs`, `${base}.jsx`, `${base}/index.js`]
    : [...typescriptEmittedCandidates(base), base, `${base}.ts`, `${base}.tsx`, `${base}.d.ts`, `${base}/index.ts`, `${base}/index.tsx`]
  return candidates.find((candidate) => known.has(candidate)) ?? null
}

function resolvePythonImport(fromFile: string, module: string, known: Set<string>): string | null {
  const level = module.match(/^\.+/)?.[0].length ?? 0
  const parts = module.slice(level).split('.').filter(Boolean)
  if (parts.length === 0) return null
  let dir = ''
  if (level > 0) {
    dir = dirname(fromFile)
    for (let index = 1; index < level; index += 1) dir = dirname(dir)
  }
  const base = normalizePath([dir, ...parts].filter(Boolean).join('/'))
  return [`${base}.py`, `${base}/__init__.py`].find((candidate) => known.has(candidate)) ?? null
}

function pythonSpecifiers(line: string): string[] {
  if (/^\s*#/.test(line)) return []
  const from = line.match(/^\s*from\s+([.\w]+)\s+import\b/)
  if (from?.[1]) return [from[1]]
  const imported = line.match(/^\s*import\s+(.+)$/)?.[1]
  if (!imported) return []
  return imported
    .split(',')
    .map((part) => part.trim().split(/\s+as\s+/)[0]?.trim() ?? '')
    .filter(Boolean)
}

function jsSpecifiers(line: string): string[] {
  if (/^\s*(?:\/\/|\*|\/\*)/.test(line)) return []
  const patterns = [
    /\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ]
  return patterns.flatMap((pattern) => [...line.matchAll(pattern)].map((match) => match[1]!).filter(Boolean))
}

// DepEdge 契约只有路径，没有导入语句行号；从工件源码反查并保留真实语句证据。
// 找不到时显式省略 citation，绝不拿文件首行等无关位置冒充依赖证据。
export function createDependencyMatcher(
  pack: ToolSource,
): (edge: DepEdge) => DependencyMatch {
  const known = new Set(pack.files.map((file) => file.path))
  const cache = new Map<string, DependencyMatch>()

  return (edge: DepEdge): DependencyMatch => {
    const key = `${edge.from}|${edge.to}|${edge.kind}|${edge.typeOnly}`
    const cached = cache.get(key)
    if (cached) return cached

    const lines = sourceLines(pack, edge.from) ?? []
    let citation: Citation | undefined
    for (const [index, line] of lines.entries()) {
      const specifiers = edge.from.endsWith('.py') ? pythonSpecifiers(line) : jsSpecifiers(line)
      const matched = specifiers.some((specifier) => {
        const resolved = edge.from.endsWith('.py')
          ? resolvePythonImport(edge.from, specifier, known)
          : resolveJsImport(edge.from, specifier, known)
        return resolved === edge.to
      })
      if (matched) {
        citation = {
          path: edge.from,
          startLine: index + 1,
          endLine: index + 1,
          ...(line.trim() ? { anchor: line.trim() } : {}),
          repoVersion: pack.repo.commit,
        }
        break
      }
    }

    const result: DependencyMatch = { edge, ...(citation ? { citation } : {}) }
    cache.set(key, result)
    return result
  }
}
