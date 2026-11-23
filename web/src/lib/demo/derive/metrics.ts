import type { PublicKnowledgePack } from '@schema'
import type { PanelRow } from '../scene'

export function deriveMetrics(pack: PublicKnowledgePack, stepIndex: number): PanelRow[] {
  const steps = pack.learningPath?.steps ?? []
  const current = steps[stepIndex]
  const module = pack.modules.find((item) => item.id === current?.moduleId)
  if (!module) return []
  const files = new Set([module.entry.path, ...module.keySymbols.map((symbol) => symbol.path)])
  const prefixIds = new Set(steps.slice(0, stepIndex + 1).map((step) => step.moduleId))
  const visitedFiles = new Set(pack.modules.filter((item) => prefixIds.has(item.id))
    .flatMap((item) => [item.entry.path, ...item.keySymbols.map((symbol) => symbol.path)]))

  // depEdges 的端点是文件路径；模块只按入口与关键符号所引用的文件集合计数。
  return [
    { kind: 'metrics', label: '模块 fan-in', value: pack.depEdges.filter((edge) => files.has(edge.to)).length },
    { kind: 'metrics', label: '模块 fan-out', value: pack.depEdges.filter((edge) => files.has(edge.from)).length },
    { kind: 'metrics', label: '涉及文件', value: files.size },
    { kind: 'metrics', label: '本步经过的依赖边', value: pack.depEdges.filter((edge) => files.has(edge.from) || files.has(edge.to)).length },
    { kind: 'metrics', label: '本步激活符号', value: pack.symbols.filter((symbol) => files.has(symbol.path)).length },
    { kind: 'metrics', label: '总符号', value: pack.symbols.length },
    { kind: 'metrics', label: '累计激活符号', value: pack.symbols.filter((symbol) => visitedFiles.has(symbol.path)).length, cumulative: true },
    { kind: 'metrics', label: '累计走过的依赖边', value: pack.depEdges.filter((edge) => visitedFiles.has(edge.from) || visitedFiles.has(edge.to)).length, cumulative: true },
  ]
}
