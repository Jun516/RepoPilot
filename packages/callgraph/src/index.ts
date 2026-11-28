import { z } from 'zod'

// @repopilot/callgraph（V0.5A C1）：独立函数级调用图契约。
// 独立 zod 校验，不 import / 不修改 packages/schema，不复用 SCHEMA_VERSION。
// 本入口只定义契约与确定性 ID 工具；浏览器候选分析器与门禁位于 ./browser。
// 事实边界：禁止把文件 import/reexport 边转换成函数调用边；resolved/possible/unresolved 必须区分。

export const CALLGRAPH_SCHEMA_VERSION = 1 as const

export const CallGraphNodeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.string().min(1),
  path: z.string().min(1),
  startLine: z.number().int().positive(),
  endLine: z.number().int().positive(),
}).refine((node) => node.startLine <= node.endLine, {
  message: '节点 startLine 必须 <= endLine',
})
export type CallGraphNode = z.infer<typeof CallGraphNodeSchema>

export const CallSiteSchema = z.object({
  path: z.string().min(1),
  startLine: z.number().int().positive(),
  endLine: z.number().int().positive(),
  anchor: z.string().min(1).optional(),
}).refine((site) => site.startLine <= site.endLine, {
  message: 'callSite startLine 必须 <= endLine',
})
export type CallSite = z.infer<typeof CallSiteSchema>

export const ResolutionSchema = z.enum(['resolved', 'possible', 'unresolved'])
export type Resolution = z.infer<typeof ResolutionSchema>

export const BasisSchema = z.enum(['ts-symbol', 'jelly-flow', 'pycg', 'pyright', 'tree-sitter'])
export type Basis = z.infer<typeof BasisSchema>

export const CallGraphEdgeSchema = z.object({
  callerId: z.string().min(1),
  calleeId: z.string().min(1).optional(),
  calleeCandidates: z.array(z.string().min(1)),
  callSite: CallSiteSchema,
  resolution: ResolutionSchema,
  basis: BasisSchema,
  toolVersion: z.string().min(1),
  unresolvedReason: z.string().min(1).optional(),
}).superRefine((edge, ctx) => {
  if (edge.resolution === 'resolved' && !edge.calleeId) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'resolved 边必须提供 calleeId' })
  }
  if (edge.resolution === 'possible' && edge.calleeCandidates.length === 0) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'possible 边必须提供 calleeCandidates' })
  }
  if (edge.resolution === 'unresolved' && !edge.unresolvedReason) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'unresolved 边必须提供 unresolvedReason' })
  }
})
export type CallGraphEdge = z.infer<typeof CallGraphEdgeSchema>

export const UnresolvedCallSchema = z.object({
  callerId: z.string().min(1),
  callSite: CallSiteSchema,
  reason: z.string().min(1),
  toolVersion: z.string().min(1),
})
export type UnresolvedCall = z.infer<typeof UnresolvedCallSchema>

export const CallGraphStatsSchema = z.object({
  resolved: z.number().int().nonnegative(),
  possible: z.number().int().nonnegative(),
  unresolved: z.number().int().nonnegative(),
  durationMs: z.number().nonnegative(),
})
export type CallGraphStats = z.infer<typeof CallGraphStatsSchema>

export const CallGraphGateSchema = z.object({
  status: z.enum(['not-evaluated', 'passed', 'failed']),
  precision: z.number().min(0).max(1).optional(),
  recall: z.number().min(0).max(1).optional(),
  locatableRate: z.number().min(0).max(1).optional(),
  reasons: z.array(z.string().min(1)).optional(),
})
export type CallGraphGate = z.infer<typeof CallGraphGateSchema>

export const CallGraphRepoSchema = z.object({
  id: z.string().min(1),
  commit: z.string().min(7),
})
export type CallGraphRepo = z.infer<typeof CallGraphRepoSchema>

export const CallGraphGeneratorSchema = z.object({
  analyzers: z.array(z.string()),
  configHash: z.string().min(1),
  generatedAt: z.string().min(1),
})
export type CallGraphGenerator = z.infer<typeof CallGraphGeneratorSchema>

export const CallGraphStatusSchema = z.enum(['not-run', 'complete', 'failed'])
export type CallGraphStatus = z.infer<typeof CallGraphStatusSchema>

export const CallGraphArtifactSchema = z.object({
  schemaVersion: z.literal(CALLGRAPH_SCHEMA_VERSION),
  repo: CallGraphRepoSchema,
  generator: CallGraphGeneratorSchema,
  status: CallGraphStatusSchema,
  nodes: z.array(CallGraphNodeSchema),
  edges: z.array(CallGraphEdgeSchema),
  unresolved: z.array(UnresolvedCallSchema),
  stats: CallGraphStatsSchema,
  gate: CallGraphGateSchema,
})
export type CallGraphArtifact = z.infer<typeof CallGraphArtifactSchema>

// 稳定且确定的函数节点 ID：由 path + kind + name + startLine 生成（可读、无随机/时间成分）。
export function functionNodeId(path: string, kind: string, name: string, startLine: number): string {
  return `${path}#${kind}:${name}@${startLine}`
}