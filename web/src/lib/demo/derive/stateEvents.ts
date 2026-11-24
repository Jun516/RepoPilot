import type { RepoSymbol } from '@schema'
import type { DemoAction } from '../scene'
import { createSourceReader, ownerAt } from './source'

type Scope = number[]
type Binding = { name: string; scope: Scope; line: number; value: string }
type Declaration = { name: string; scope: Scope; line: number }

function isAncestor(outer: Scope, inner: Scope): boolean {
  return outer.length <= inner.length && outer.every((id, index) => id === inner[index])
}

function scopeKey(scope: Scope, name: string): string {
  return `${scope.join('.')}:${name}`
}

type ScopeEvent = { column: number; scope: Scope }
type ScopeTracker = Map<number, ScopeEvent[]>

function trackScopes(source: NonNullable<ReturnType<ReturnType<typeof createSourceReader>['read']>>, owner: RepoSymbol): ScopeTracker {
  const lines: ScopeTracker = new Map()
  const stack: Scope = [0]
  let nextId = 1
  for (let line = owner.line; line <= owner.endLine; line++) {
    const events: ScopeEvent[] = [{ column: 0, scope: [...stack] }]
    const code = source.code[line - 1]!
    for (let column = 0; column < code.length; column++) {
      if (code[column] === '{') stack.push(nextId++)
      else if (code[column] === '}' && stack.length > 1) stack.pop()
      else continue
      events.push({ column: column + 1, scope: [...stack] })
    }
    lines.set(line, events)
  }
  return lines
}

function scopeAt(events: ScopeEvent[], column: number): Scope {
  return events.filter((event) => event.column <= column).at(-1)!.scope
}

function declarations(source: NonNullable<ReturnType<ReturnType<typeof createSourceReader>['read']>>, owner: RepoSymbol, tracker: ScopeTracker): Declaration[] {
  const result: Declaration[] = []
  for (let line = owner.line; line <= owner.endLine; line++) {
    const code = source.code[line - 1]!
    for (const match of code.matchAll(/\b(let|const|var)\s+([A-Za-z_$][\w$]*)/g)) {
      const scope = match[1] === 'var' ? [0] : scopeAt(tracker.get(line)!, match.index!)
      result.push({ name: match[2]!, scope, line })
    }
  }
  return result
}

export function deriveStateEvents(
  reader: ReturnType<typeof createSourceReader>,
  paths: Set<string>,
): Extract<DemoAction, { kind: 'stateDelta' }>[] {
  const events: Extract<DemoAction, { kind: 'stateDelta' }>[] = []
  for (const path of paths) {
    const source = reader.read(path)
    if (!source) continue
    const symbols = reader.symbolsByPath.get(path) ?? []
    const python = path.endsWith('.py')
    for (const owner of source.callables) {
      const initial = new Map<string, Binding>()
      const tracker = python ? new Map<number, ScopeEvent[]>() : trackScopes(source, owner)
      const declared = python ? [] : declarations(source, owner, tracker)
      for (let line = owner.line; line <= owner.endLine; line++) {
        if (ownerAt(source.callables, line) !== owner) continue
        const code = source.code[line - 1]!
        for (const match of code.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*(?::\s*[A-Za-z_$][\w$]*)?\s*=(?!=|>)/g)) {
          const name = match[1]!, before = code.slice(0, match.index)
          const rhs = source.lines[line - 1]!.slice(match.index! + match[0].length)
          const literal = rhs.match(/^\s*(true|false|True|False|null|None|-?\d+(?:\.\d+)?|"(?:[^"\\\r\n]|\\.)*"|'(?:[^'\\\r\n]|\\.)*')(?=\s*(?:$|[;,)\}]|\/\/|#))/)
          if (!literal) continue
          const scope = python ? [0] : /\bvar\s+$/.test(before) ? [0] : scopeAt(tracker.get(line)!, match.index!)
          const declaration = /\b(?:let|const|var)\s+$/.test(before)
          const head = before.trimEnd()
          const statement = head === '' || /[;{]\s*$/.test(head)
            || (!python && /^\s*(?:if|while|for)\s*\(.*\)$/.test(head))
            || (python && /^\s*(?:if|elif|while|for)\b.*:\s*$/.test(head))
          if (!declaration && !statement) continue
          const named = symbols.some((symbol) => symbol.name === name && symbol.line === line)
          const key = scopeKey(scope, name)
          if (declaration) {
            initial.set(key, { name, scope, line, value: literal[1]! })
            continue
          }
          const candidates = [...initial.values()].filter((item) => item.name === name && isAncestor(item.scope, scope))
            .filter((item) => !declared.some((itemDeclaration) => itemDeclaration.name === name
              && itemDeclaration.line <= line && itemDeclaration.scope.length > item.scope.length
              && isAncestor(itemDeclaration.scope, scope)))
            .sort((a, b) => b.scope.length - a.scope.length || b.line - a.line)
          const first = candidates[0]
          if (!first) {
            if (named || name.includes('.') || python) initial.set(key, { name, scope, line, value: literal[1]! })
            continue
          }
          if (first.line === line || first.value === literal[1]) continue
          const init = reader.cite(path, first.line, `state:${path}:${name}:${first.line}:init`)
          const update = reader.cite(path, line, `state:${path}:${name}:${line}:update`)
          if (init && update) events.push({
            kind: 'stateDelta', symbol: name, from: first.value, to: literal[1]!, init, update,
          })
        }
      }
    }
  }
  return events
}
