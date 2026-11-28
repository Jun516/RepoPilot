import type { PanelRow } from '../scene'
import type { DemoGateSource } from '../../generation/types'

// 按调用方传入的模块序列计算 8 项结构指标（V0.5C C-G1/G2-1R）。
// 当前模块取 moduleIds[stepIndex]，前缀取 moduleIds[0..stepIndex]；
// 候选演示重排/删步/增步/换模块时仍按候选自身序列现算，不依赖 pack.learningPath。
export function deriveMetricsForSequence(pack: DemoGateSource, moduleIds: string[], stepIndex: number): PanelRow[] {
  const currentId = moduleIds[stepIndex]
  const module = pack.modules.find((item) => item.id === currentId)
  if (!module) return []
  const files = new Set([module.entry.path, ...module.keySymbols.map((symbol) => symbol.path)])
  const prefixIds = new Set(moduleIds.slice(0, stepIndex + 1))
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

// 既有入口：行为不变，从 pack.learningPath 取模块序列后委托同一实现。
export function deriveMetrics(pack: DemoGateSource, stepIndex: number): PanelRow[] {
  const steps = pack.learningPath?.steps ?? []
  return deriveMetricsForSequence(pack, steps.map((step) => step.moduleId), stepIndex)
}