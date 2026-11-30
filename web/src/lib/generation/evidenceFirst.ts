import type { GenerationBatchPlan } from './types'

type Fields = Record<string, unknown>
const isObject = (value: unknown): value is Fields =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/** Expand provider IDs only on fresh responses. Cache entries already contain bound references. */
export function bindEvidence(value: unknown, kind: GenerationBatchPlan['kind']) {
  const issues: string[] = []
  if (kind === 'discover' || !isObject(value)) return { value, issues }
  const { evidenceRefs, ...content } = value
  const refs = new Map<string, Fields>()
  const used = new Set<string>()
  for (const ref of Array.isArray(evidenceRefs) ? evidenceRefs : []) {
    if (!isObject(ref) || typeof ref.id !== 'string') continue
    if (refs.has(ref.id)) issues.push('evidenceRefs: 重复 ID ' + ref.id)
    refs.set(ref.id, ref)
  }
  if (!refs.size) issues.push('evidenceRefs: 缺少先行证据')
  function bind(part: unknown, where: string): unknown {
    if (Array.isArray(part)) return part.map((item, i) => bind(item, where + '[' + i + ']'))
    if (!isObject(part)) return part
    if (typeof part.evidenceId === 'string') {
      const ref = refs.get(part.evidenceId)
      if (!ref) issues.push(where + ': 未声明的 evidenceId ' + part.evidenceId)
      used.add(part.evidenceId)
      return { ...ref, where: part.where }
    }
    return Object.fromEntries(Object.entries(part).map(([key, child]) =>
      [key, bind(child, where ? where + '.' + key : key)]))
  }
  const bound = bind(content, '')
  for (const id of refs.keys()) if (!used.has(id)) issues.push('evidenceRefs: 未绑定 ' + id)
  return { value: bound, issues }
}

// Keep repair feedback within the slice budget: identify the rejected items without copying source.
export function wireItems(value: unknown) {
  const items: Array<Record<string, string | number>> = []
  function visit(part: unknown, where: string) {
    if (Array.isArray(part)) {
      part.forEach((child, i) => visit(child, where + '[' + i + ']'))
    } else if (isObject(part)) {
      if (typeof part.evidenceId === 'string' || typeof part.symbolId === 'string' || /\.actions\[\d+\]$/.test(where)) {
        const item: Record<string, string | number> = { where }
        for (const key of ['kind', 'id', 'evidenceId', 'fileId', 'symbolId', 'startLine', 'endLine']) {
          const field = part[key]
          if (typeof field === 'string' || typeof field === 'number') item[key] = field
        }
        items.push(item)
      }
      for (const [key, child] of Object.entries(part)) visit(child, where ? where + '.' + key : key)
    }
  }
  visit(value, '')
  return items
}
