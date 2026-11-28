import type { RepoSymbol } from '@schema'
import { checkCitation } from '@repopilot/evidence'
import type { DemoEvidence, SymbolRef } from '../scene'
import type { DemoGateSource } from '../../generation/types'

function maskSource(source: string, python: boolean): string {
  const masked = source.split('')
  const erase = (start: number, end: number) => {
    for (let i = start; i < end; i++) if (masked[i] !== '\n' && masked[i] !== '\r') masked[i] = ' '
  }
  let i = 0
  while (i < source.length) {
    const start = i, char = source[i], pair = source.slice(i, i + 2)
    if ((python && char === '#') || (!python && pair === '//')) {
      while (i < source.length && source[i] !== '\n') i++
      erase(start, i)
    } else if (!python && pair === '/*') {
      const end = source.indexOf('*/', i + 2)
      i = end < 0 ? source.length : end + 2
      erase(start, i)
    } else if (char === '"' || char === "'" || (!python && char === '`')) {
      const delimiter = python && source.slice(i, i + 3) === char.repeat(3) ? char.repeat(3) : char
      i += delimiter.length
      while (i < source.length) {
        if (source[i] === '\\') { i += 2; continue }
        if (source.slice(i, i + delimiter.length) === delimiter) { i += delimiter.length; break }
        i++
      }
      erase(start, Math.min(i, source.length))
    } else if (!python && char === '/' && /(?:^|[=(:,[!&|?;{}]|\breturn)\s*$/.test(source.slice(Math.max(0, i - 30), i))) {
      i++
      let inClass = false
      while (i < source.length && source[i] !== '\n') {
        if (source[i] === '\\') { i += 2; continue }
        if (source[i] === '[') inClass = true
        if (source[i] === ']') inClass = false
        if (source[i++] === '/' && !inClass) break
      }
      while (/[a-z]/i.test(source[i] ?? '') && i < source.length) i++
      erase(start, i)
    } else i++
  }
  return masked.join('')
}

export function symbolRef(symbol: RepoSymbol): SymbolRef {
  return { name: symbol.name, path: symbol.path, line: symbol.line, endLine: symbol.endLine }
}

export function createSourceReader(pack: DemoGateSource) {
  const cache = new Map<string, { lines: string[]; code: string[]; callables: RepoSymbol[] }>()
  const symbolsByPath = new Map<string, RepoSymbol[]>()
  for (const symbol of pack.symbols) {
    const symbols = symbolsByPath.get(symbol.path) ?? []
    symbols.push(symbol)
    symbolsByPath.set(symbol.path, symbols)
  }
  const evidencePack = { ...pack, challenges: [] }
  const read = (path: string) => {
    const previous = cache.get(path)
    if (previous) return previous
    const source = pack.source[path]
    if (typeof source !== 'string') return undefined
    const lines = source.split('\n')
    const code = maskSource(source, path.endsWith('.py')).split('\n')
    const callables = (symbolsByPath.get(path) ?? []).filter((symbol) => {
      if (symbol.line < 1 || symbol.endLine > lines.length || symbol.line > symbol.endLine) return false
      if (symbol.kind === 'function') return true
      if (symbol.kind !== 'const' && symbol.kind !== 'variable') return false
      const header = code.slice(symbol.line - 1, symbol.endLine).join('\n')
      const equals = header.search(/=(?!=|>)/)
      if (equals < 0) return false
      const initializer = header.slice(equals + 1).split(/\s+(?:as|satisfies)\s+/)[0]!
      return /^\s*(?:async\s+)?function\b/.test(initializer)
        || /^\s*(?:async\s+)?(?:<[^>]+>\s*)?\([\s\S]*?\)\s*(?::[^=]+)?=>/.test(initializer)
        || /^\s*(?:async\s+)?[A-Za-z_$][\w$]*\s*=>/.test(initializer)
    })
    const result = { lines, code, callables }
    cache.set(path, result)
    return result
  }
  const cite = (path: string, line: number, where: string): DemoEvidence | undefined => {
    const source = read(path)
    if (!source || !Number.isInteger(line) || line < 1 || line > source.lines.length) return undefined
    const anchor = source.lines[line - 1]!
    if (!anchor.trim()) return undefined
    const citation = { path, startLine: line, endLine: line, anchor, repoVersion: pack.repo.commit }
    return checkCitation(citation, where, evidencePack).length === 0 ? { cite: citation, where } : undefined
  }
  return { read, cite, symbolsByPath }
}

export function ownerAt(symbols: RepoSymbol[], line: number): RepoSymbol | undefined {
  return symbols.filter((symbol) => symbol.line <= line && line <= symbol.endLine)
    .sort((a, b) => (a.endLine - a.line) - (b.endLine - b.line))[0]
}
