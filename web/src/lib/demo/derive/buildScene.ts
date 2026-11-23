import type { PublicKnowledgePack } from '@schema'
import { checkCitation } from '@repopilot/evidence'
import type { DemoAction, DemoEvidence, DemoScene, DemoStep } from '../scene'
import { detectCapabilities } from './capabilities'
import { deriveMetrics } from './metrics'
import { deriveStateEvents } from './stateEvents'

export function buildScene(pack: PublicKnowledgePack): DemoScene {
  const capabilities = detectCapabilities(pack)
  // 校验器不读取挑战题；移除公开题避免为 RepoKnowledgePack 伪造答案或强制断言。
  const evidencePack = { ...pack, challenges: [] }
  const steps = (pack.learningPath?.steps ?? []).map((step, index): DemoStep => {
    const edges = pack.graph.edges.filter((edge) => step.relationEdgeIds.includes(edge.id)
      && (edge.from === step.moduleId || edge.to === step.moduleId))
    const neighbors = [...new Set(edges.flatMap((edge) => [edge.from, edge.to]))]
      .filter((id) => id !== step.moduleId)
    const evidence = step.evidence.flatMap((cite, i): DemoEvidence[] => {
      const where = `learningPath:${step.id}.evidence[${i}]`
      return checkCitation(cite, where, evidencePack).length === 0 ? [{ cite, where }] : []
    })
    const tier = capabilities.includes('structural') && edges.length > 0 ? 'structural' : 'narration'
    const actions: DemoAction[] = [{ kind: 'focus', moduleId: step.moduleId, neighbors }]
    if (tier === 'structural') {
      actions.push(...edges.map((edge): DemoAction => ({
        kind: 'flow', edgeId: edge.id, fromModuleId: edge.from, toModuleId: edge.to,
        payloadLabel: '工件结构关系 · 非调用事实',
      })))
    }
    return {
      id: step.id, moduleId: step.moduleId, title: step.title, tier, actions,
      panel: [
        ...deriveMetrics(pack, index),
        ...deriveStateEvents().filter((row) => checkCitation(row.init.cite, row.init.where, evidencePack).length === 0
          && checkCitation(row.update.cite, row.update.where, evidencePack).length === 0),
        ...evidence.map((item) => ({ kind: 'evidenceOnly' as const, text: step.title, evidence: item })),
      ],
      camera: { focusModuleIds: [step.moduleId, ...neighbors], zoom: 1.8 - Math.min(neighbors.length, 12) * 0.04 },
      durationMs: 1600 + actions.length * 420,
    }
  })
  return { repoCommit: pack.repo.commit, steps, capabilities }
}
