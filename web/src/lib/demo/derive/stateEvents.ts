import type { DemoAction } from '../scene'
import { createSourceReader, ownerAt } from './source'

export function deriveStateEvents(reader: ReturnType<typeof createSourceReader>, paths: Set<string>): Extract<DemoAction, { kind: 'stateDelta' }>[] {
  const events: Extract<DemoAction, { kind: 'stateDelta' }>[] = []
  for (const path of paths) {
    const source = reader.read(path)
    if (!source) continue
    const symbols = reader.symbolsByPath.get(path) ?? []
    const initial = new Map<string, { line: number; value: string }>()
    for (let index = 0; index < source.code.length; index++) {
      const line = index + 1, code = source.code[index]!
      const owner = ownerAt(source.callables, line)
      if (!owner) continue
      for (const match of code.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*(?::\s*[A-Za-z_$][\w$]*)?\s*=(?!=|>)/g)) {
        const name = match[1]!, rhs = source.lines[index]!.slice(match.index! + match[0].length)
        const literal = rhs.match(/^\s*(true|false|True|False|null|None|-?\d+(?:\.\d+)?|"(?:[^"\\\r\n]|\\.)*"|'(?:[^'\\\r\n]|\\.)*')(?=\s*(?:$|[;,)\}]|\/\/|#))/)
        if (!literal) continue
        const key = `${owner.line}:${owner.endLine}:${name}`
        const declaration = /\b(?:let|const|var)\s*$/.test(code.slice(0, match.index))
        const named = symbols.some((symbol) => symbol.name === name && symbol.line === line)
        const first = initial.get(key)
        if (!first || declaration) {
          if (declaration || named || name.includes('.')) initial.set(key, { line, value: literal[1]! })
          continue
        }
        if (first.line === line || first.value === literal[1]!) continue
        const init = reader.cite(path, first.line, `state:${path}:${name}:${first.line}:init`)
        const update = reader.cite(path, line, `state:${path}:${name}:${line}:update`)
        if (init && update) events.push({ kind: 'stateDelta', symbol: name, from: first.value, to: literal[1]!, init, update })
      }
    }
  }
  return events
}
