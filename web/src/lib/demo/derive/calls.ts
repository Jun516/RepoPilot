import type { DemoAction } from '../scene'
import { createSourceReader, ownerAt, symbolRef } from './source'

export function deriveCalls(reader: ReturnType<typeof createSourceReader>, paths: Set<string>): Extract<DemoAction, { kind: 'invoke' }>[] {
  const actions: Extract<DemoAction, { kind: 'invoke' }>[] = []
  const callables = [...paths].flatMap((path) => reader.read(path)?.callables ?? [])
  for (const path of paths) {
    const source = reader.read(path)
    if (!source) continue
    for (const caller of source.callables) {
      for (let line = caller.line; line <= caller.endLine; line++) {
        if (ownerAt(source.callables, line) !== caller) continue
        const code = source.code[line - 1]!
        for (const match of code.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*\(/g)) {
          const before = code.slice(0, match.index)
          if (/\b(?:function|def|class|new)\s+$/.test(before)) continue
          const candidates = callables.filter((symbol) => symbol.name === match[1])
          const local = candidates.filter((symbol) => symbol.path === path)
          const choices = local.length > 0 ? local : candidates
          if (choices.length !== 1) continue
          const callee = choices[0]!
          if (line === caller.line && caller.name === match[1]) continue
          const at = reader.cite(path, line, `invoke:${path}:${caller.name}:${line}:${match.index}`)
          if (at && reader.cite(callee.path, callee.line, `symbol:${callee.path}:${callee.name}`)) {
            actions.push({ kind: 'invoke', caller: symbolRef(caller), callee: symbolRef(callee), at })
          }
        }
      }
    }
  }
  return actions
}

export function deriveBranches(reader: ReturnType<typeof createSourceReader>, paths: Set<string>): Extract<DemoAction, { kind: 'branch' }>[] {
  const actions: Extract<DemoAction, { kind: 'branch' }>[] = []
  for (const path of paths) {
    const source = reader.read(path)
    if (!source) continue
    for (let index = 0; index < source.code.length; index++) {
      const condition = path.endsWith('.py')
        ? /^\s*(?:if|elif)\b.*:/.test(source.code[index]!)
        : /^\s*if\s*\([^\n]*\)/.test(source.code[index]!)
      if (!condition || !ownerAt(source.callables, index + 1)) continue
      const at = reader.cite(path, index + 1, `branch:${path}:${index + 1}`)
      if (at) actions.push({ kind: 'branch', at, arms: ['条件成立', '条件不成立（未推断执行路径）'] })
    }
  }
  return actions
}
