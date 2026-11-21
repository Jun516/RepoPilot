import type { GraphEdge, LearningPath, ModuleCard } from '@repopilot/schema'

const TOUR_ORDER = ['core', 'binding', 'middleware', 'utility'] as const

// 确定性派生引导步骤：复用模块卡讲解、真实依赖边与入口源码证据，
// 供当前学习地图导览与未来动态演示模式共同消费，无需重复生成。
export function buildLearningPath(modules: ModuleCard[], edges: GraphEdge[]): LearningPath {
  const ordered: ModuleCard[] = []
  for (const layer of TOUR_ORDER) {
    const inLayer = modules.filter((m) => m.layer === layer)
    inLayer.sort((a, b) => {
      const ea = /entrypoint/.test(a.id) ? 1 : 0
      const eb = /entrypoint/.test(b.id) ? 1 : 0
      return ea - eb || a.id.localeCompare(b.id)
    })
    ordered.push(...inLayer)
  }
  const steps = ordered.map((m, i) => ({
    id: `s${String(i + 1).padStart(2, '0')}`,
    moduleId: m.id,
    title: m.name,
    relationEdgeIds: edges.filter((e) => e.from === m.id || e.to === m.id).map((e) => e.id),
    evidence: [m.entry],
  }))
  return { steps }
}