import type { PublicKnowledgePack } from '@schema'
import { checkCitation } from '@repopilot/evidence'
import { createDependencyMatcher } from '../../../../../packages/tools/src/internal'
import type { DemoAction, DemoEvidence, DemoScene, DemoStep, PanelRow } from '../scene'
import { detectCapabilities } from './capabilities'
import { deriveCalls, deriveBranches } from './calls'
import { deriveMetrics } from './metrics'
import { deriveStateEvents } from './stateEvents'
import { createSourceReader, symbolRef } from './source'

export function buildScene(pack: PublicKnowledgePack): DemoScene {
  const evidencePack = { ...pack, challenges: [] }
  const reader = createSourceReader(pack)
  const dependency = createDependencyMatcher(evidencePack)
  const filesOf = new Map(pack.modules.map((module) => [module.id, new Set([module.entry.path, ...module.keySymbols.map((symbol) => symbol.path)])]))
  const steps = (pack.learningPath?.steps ?? []).map((step, index): DemoStep => {
    const paths = filesOf.get(step.moduleId) ?? new Set<string>()
    const edges = pack.graph.edges.filter((edge) => step.relationEdgeIds.includes(edge.id)
      && (edge.from === step.moduleId || edge.to === step.moduleId))
    const neighbors = [...new Set(edges.flatMap((edge) => [edge.from, edge.to]))].filter((id) => id !== step.moduleId)
    const evidence = step.evidence.flatMap((cite, i): DemoEvidence[] => {
      const where = `learningPath:${step.id}.evidence[${i}]`
      return paths.has(cite.path) && checkCitation(cite, where, evidencePack).length === 0 ? [{ cite, where }] : []
    })
    const actions: DemoAction[] = [{ kind: 'focus', moduleId: step.moduleId, neighbors }]
    const panel: PanelRow[] = [...deriveMetrics(pack, index)]
    if (pack.symbols.length > 0) {
      for (const edge of pack.depEdges.filter((edge) => paths.has(edge.from)).slice(0, 4)) {
        const { citation } = dependency(edge)
        if (!citation) continue
        const where = `dependency:${edge.from}:${edge.to}`
        if (checkCitation(citation, where, evidencePack).length > 0) continue
        const target = pack.modules.find((module) => module.id !== step.moduleId && filesOf.get(module.id)?.has(edge.to))
          ?? pack.modules.find((module) => filesOf.get(module.id)?.has(edge.to))
        if (!target) continue
        const graphEdge = edges.find((item) => item.from === step.moduleId && item.to === target.id)
        actions.push({ kind: 'flow', edgeId: graphEdge?.id, fromModuleId: step.moduleId, toModuleId: target.id,
          payloadLabel: `${edge.kind}${edge.typeOnly ? ' type' : ''}: ${edge.from} → ${edge.to} · 非调用事实` })
        panel.push({ kind: 'structure', text: reader.read(citation.path)!.lines[citation.startLine - 1]!, evidence: { cite: citation, where } })
      }
      const invokes = deriveCalls(reader, paths).slice(0, 2)
      const states = deriveStateEvents(reader, paths).slice(0, 2)
      const branches = deriveBranches(reader, paths).slice(0, 1)
      actions.push(...invokes, ...states, ...branches)
      panel.push(...invokes.map((action): PanelRow => ({ kind: 'calls', text: reader.read(action.at.cite.path)!.lines[action.at.cite.startLine - 1]!, evidence: action.at })))
      panel.push(...states.map((action): PanelRow => ({ kind: 'stateDelta', text: `${action.symbol}: ${action.from} → ${action.to}（源码赋值，非运行结果）`, init: action.init, update: action.update })))
      panel.push(...branches.map((action): PanelRow => ({ kind: 'ops', text: reader.read(action.at.cite.path)!.lines[action.at.cite.startLine - 1]!, evidence: action.at })))
      const module = pack.modules.find((module) => module.id === step.moduleId)
      const expanded = (module?.keySymbols ?? []).flatMap((ref) => {
        const candidates = (reader.symbolsByPath.get(ref.path) ?? []).filter((symbol) => symbol.name === ref.name)
        if (candidates.length !== 1) return []
        const symbol = candidates[0]!
        const at = reader.cite(symbol.path, symbol.line, `expand:${step.id}:${symbol.name}`)
        if (!at || symbol.endLine < symbol.line || symbol.endLine > (reader.read(symbol.path)?.lines.length ?? 0)) return []
        return [{ symbol: symbolRef(symbol), at }]
      }).slice(0, 3)
      if (expanded.length > 0) {
        actions.push({ kind: 'expand', moduleId: step.moduleId, symbols: expanded.map((item) => item.symbol) })
        panel.push(...expanded.map((item): PanelRow => ({ kind: 'structure', text: reader.read(item.symbol.path)!.lines[item.symbol.line - 1]!, evidence: item.at })))
      }
    }
    const mechanism = actions.some((action) => ['invoke', 'stateDelta', 'branch'].includes(action.kind))
    const structural = actions.some((action) => action.kind === 'flow')
    const tier = mechanism ? 'mechanism' : structural ? 'structural' : 'narration'
    if (tier === 'narration') {
      actions.splice(1)
      panel.splice(8)
    }
    panel.push(...evidence.map((item): PanelRow => ({ kind: 'evidenceOnly', text: step.title, evidence: item })))
    return {
      id: step.id, moduleId: step.moduleId, title: step.title, tier, actions, panel,
      camera: { focusModuleIds: [step.moduleId, ...neighbors], zoom: 1.8 - Math.min(neighbors.length, 12) * 0.04 },
      durationMs: 1600 + actions.length * 420,
    }
  })
  return { repoCommit: pack.repo.commit, steps, capabilities: detectCapabilities(pack, steps) }
}
