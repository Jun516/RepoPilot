type StepKind = 'path' | 'demo'

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function citation(value: unknown) {
  const c = record(value)
  return [c.path, c.startLine, c.endLine, c.repoVersion, c.anchor]
}

function evidence(value: unknown) {
  return citation(record(value).cite)
}

function symbol(value: unknown) {
  const s = record(value)
  return [s.name, s.path, s.line, s.endLine]
}

function actionIdentity(a: Record<string, unknown>): unknown[] {
  switch (a.kind) {
    case 'focus':
    case 'expand': return [a.kind, a.moduleId]
    case 'flow': return [a.kind, a.direction, a.edgeId, a.fromModuleId, a.toModuleId]
    case 'invoke': return [a.kind, symbol(a.caller), symbol(a.callee), evidence(a.at)]
    case 'branch': return [a.kind, a.arms, evidence(a.at)]
    case 'stateDelta': return [a.kind, a.symbol, a.from, a.to, evidence(a.init), evidence(a.update)]
    default: return [a.kind]
  }
}

// Compare occurrences of identifiable items, not gate issue counts. A normalized
// label, where, tier, row order, or derived metrics row does not remove an item.
function inventory(kind: StepKind, steps: unknown) {
  const counts = new Map<string, number>()
  for (const rawStep of list(steps)) {
    const step = record(rawStep)
    const add = (type: string, ...identity: unknown[]) => {
      const key = JSON.stringify([step.id, step.moduleId, type, ...identity])
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    add('step')
    if (kind === 'path') {
      for (const ref of list(step.evidence)) add('citation', citation(ref))
      for (const edge of list(step.relationEdgeIds)) add('relation', edge)
      continue
    }
    for (const rawAction of list(step.actions)) {
      const action = record(rawAction)
      add('action', ...actionIdentity(action))
      if (action.kind === 'expand') {
        for (const ref of list(action.symbols)) add('expand-symbol', action.moduleId, symbol(ref))
      }
    }
    for (const rawRow of list(step.panel)) {
      const row = record(rawRow)
      if (row.kind === 'metrics') continue
      if (row.kind === 'stateDelta') add('panel', row.kind, evidence(row.init), evidence(row.update))
      else add('panel', row.kind, evidence(row.evidence))
    }
  }
  return counts
}

export function countRemovedContent(kind: StepKind, candidateSteps: unknown, retainedSteps: unknown): number {
  const before = inventory(kind, candidateSteps)
  const after = inventory(kind, retainedSteps)
  let removed = 0
  for (const [item, count] of before) removed += Math.max(0, count - (after.get(item) ?? 0))
  return removed
}
