import { z } from 'zod'

export const SCHEMA_VERSION = '1' as const

export const CitationSchema = z.object({
  path: z.string().min(1),
  startLine: z.number().int().positive(),
  endLine: z.number().int().positive(),
  anchor: z.string().min(1).optional(),
  repoVersion: z.string().min(1),
})
export type Citation = z.infer<typeof CitationSchema>

export const FileEntrySchema = z.object({
  path: z.string().min(1),
  size: z.number().int().nonnegative(),
  lineCount: z.number().int().positive(),
})
export type FileEntry = z.infer<typeof FileEntrySchema>

export const SymbolKindSchema = z.enum([
  'function',
  'class',
  'interface',
  'type',
  'const',
  'variable',
])
export type SymbolKind = z.infer<typeof SymbolKindSchema>

export const RepoSymbolSchema = z.object({
  name: z.string().min(1),
  kind: SymbolKindSchema,
  path: z.string().min(1),
  line: z.number().int().positive(),
  endLine: z.number().int().positive(),
  exported: z.boolean(),
})
export type RepoSymbol = z.infer<typeof RepoSymbolSchema>

export const DepEdgeSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  kind: z.enum(['import', 'reexport']),
  typeOnly: z.boolean(),
})
export type DepEdge = z.infer<typeof DepEdgeSchema>

export const ModuleLayerSchema = z.enum([
  'core',
  'binding',
  'middleware',
  'utility',
])
export type ModuleLayer = z.infer<typeof ModuleLayerSchema>

export const KeySymbolRefSchema = z.object({
  name: z.string().min(1),
  path: z.string().min(1),
  line: z.number().int().positive(),
})
export type KeySymbolRef = z.infer<typeof KeySymbolRefSchema>

export const ModuleCardSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  tagline: z.string().min(1),
  layer: ModuleLayerSchema,
  summary: z.string().min(1),
  details: z.array(z.string().min(1)).min(1),
  entry: CitationSchema,
  keySymbols: z.array(KeySymbolRefSchema).min(1),
  fixture: z.boolean(),
})
export type ModuleCard = z.infer<typeof ModuleCardSchema>

export const GraphNodeSchema = z.object({
  id: z.string().min(1),
  moduleId: z.string().min(1),
  x: z.number(),
  y: z.number(),
})
export type GraphNode = z.infer<typeof GraphNodeSchema>

export const GraphEdgeSchema = z.object({
  id: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
  label: z.string().optional(),
  typeOnly: z.boolean(),
})
export type GraphEdge = z.infer<typeof GraphEdgeSchema>

export const ChallengeTypeSchema = z.enum(['choice', 'judge'])
export type ChallengeType = z.infer<typeof ChallengeTypeSchema>

export const ChallengeOptionSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
})

const ChallengeBaseSchema = z.object({
  id: z.string().min(1),
  moduleId: z.string().min(1),
  type: ChallengeTypeSchema,
  prompt: z.string().min(1),
  options: z.array(ChallengeOptionSchema).optional(),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  evidence: z.array(CitationSchema).min(1),
  fixture: z.boolean(),
})

export const ChallengeSchema = ChallengeBaseSchema.extend({
  answer: z.string().min(1),
  explanation: z.string().min(1),
})
export type Challenge = z.infer<typeof ChallengeSchema>

export const PublicChallengeSchema = ChallengeBaseSchema
export type PublicChallenge = z.infer<typeof PublicChallengeSchema>

export const AnswerKeyEntrySchema = z.object({
  answer: z.string().min(1),
  explanation: z.string().min(1),
})
export const AnswerKeySchema = z.record(z.string(), AnswerKeyEntrySchema)
export type AnswerKey = z.infer<typeof AnswerKeySchema>

export const RepoMetaSchema = z.object({
  owner: z.string().min(1),
  name: z.string().min(1),
  url: z.string().url(),
  commit: z.string().min(7),
  version: z.string().min(1),
  tag: z.string().optional(),
})
export type RepoMeta = z.infer<typeof RepoMetaSchema>

export const GeneratorMetaSchema = z.object({
  deterministic: z.string().min(1),
  semantic: z.enum(['fixture-handwritten', 'qca', 'mock']),
  indexedAt: z.string().min(1),
})

// 引导式学习路径 / 未来动态演示模式共用的步骤契约：
// 每步复用模块卡（讲解）、真实依赖边（relationEdgeIds）与源码证据（evidence），
// 由管线确定性派生，避免演示模式重复生成数据。
export const LearningStepSchema = z.object({
  id: z.string().min(1),
  moduleId: z.string().min(1),
  title: z.string().min(1),
  relationEdgeIds: z.array(z.string().min(1)),
  evidence: z.array(CitationSchema).min(1),
})
export type LearningStep = z.infer<typeof LearningStepSchema>

export const LearningPathSchema = z.object({
  steps: z.array(LearningStepSchema).min(1),
})
export type LearningPath = z.infer<typeof LearningPathSchema>

export const RepoKnowledgePackSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  repo: RepoMetaSchema,
  generator: GeneratorMetaSchema,
  files: z.array(FileEntrySchema).min(1),
  symbols: z.array(RepoSymbolSchema),
  depEdges: z.array(DepEdgeSchema),
  modules: z.array(ModuleCardSchema).min(1),
  graph: z.object({
    nodes: z.array(GraphNodeSchema).min(1),
    edges: z.array(GraphEdgeSchema),
  }),
  graphMermaid: z.string().optional(),
  learningPath: LearningPathSchema.optional(),
  challenges: z.array(ChallengeSchema).min(1),
  source: z.record(z.string(), z.string()),
})
export type RepoKnowledgePack = z.infer<typeof RepoKnowledgePackSchema>

export const PublicKnowledgePackSchema = RepoKnowledgePackSchema.extend({
  challenges: z.array(PublicChallengeSchema).min(1),
})
export type PublicKnowledgePack = z.infer<typeof PublicKnowledgePackSchema>

export function toPublicPack(pack: RepoKnowledgePack): PublicKnowledgePack {
  return {
    ...pack,
    challenges: pack.challenges.map(({ answer: _a, explanation: _e, ...rest }) => rest),
  }
}

export function toAnswerKey(pack: RepoKnowledgePack): AnswerKey {
  return Object.fromEntries(
    pack.challenges.map((c) => [
      c.id,
      { answer: c.answer, explanation: c.explanation },
    ]),
  )
}

// ---- QCA custom tool 契约（V0.3 启用；input_schema 由 zod 派生） ----

export const ToolResultSchema = z.object({
  summary: z.string(),
  evidence: z.array(CitationSchema),
  data: z.unknown().optional(),
  error: z.object({ code: z.string(), message: z.string() }).optional(),
})
export type ToolResult = z.infer<typeof ToolResultSchema>

export const ToolContextSchema = z.object({
  repoVersion: z.string(),
  budget: z.object({ maxToolRounds: z.number().int().positive() }),
})
export type ToolContext = z.infer<typeof ToolContextSchema>

export const GetModuleCardInput = z.object({ moduleId: z.string().min(1) })
export const SearchSymbolsInput = z.object({
  query: z.string().min(1),
  limit: z.number().int().positive().max(50).default(10),
})
export const SearchCodeInput = z.object({
  query: z.string().min(1),
  limit: z.number().int().positive().max(30).default(10),
})
export const ReadSourceInput = z.object({
  path: z.string().min(1),
  startLine: z.number().int().positive(),
  endLine: z.number().int().positive(),
})
export const GetDependenciesInput = z.object({
  path: z.string().min(1),
  direction: z.enum(['dependents', 'dependencies', 'both']).default('both'),
})
export const GetArchitectureInput = z.object({})

// ---- 持久化协调记录（V0.3 启用，ARCHITECTURE §5） ----

export const IntentStateSchema = z.enum([
  'pending',
  'creating',
  'ready',
  'failed',
  'unknown',
])

export const ResourceBindingSchema = z.object({
  scope: z.string(),
  kind: z.enum(['agent', 'environment']),
  configFingerprint: z.string(),
  resourceId: z.string().optional(),
  pinnedVersion: z.string().optional(),
  intentState: IntentStateSchema,
})

export const SessionIntentSchema = z.object({
  userId: z.string(),
  appConversationId: z.string(),
  cloudSessionId: z.string().optional(),
  bindingRef: z.string(),
  lastEventId: z.string().optional(),
  intentState: IntentStateSchema,
})

export const MessageIntentSchema = z.object({
  appRequestId: z.string(),
  fingerprint: z.string(),
  acceptedEventIds: z.array(z.string()),
  deliveryOutcome: z.enum(['accepted', 'rejected', 'unknown']),
})

export const LockLeaseSchema = z.object({
  key: z.string(),
  holder: z.string(),
  expiresAt: z.string(),
  fencingToken: z.number().int(),
})

// ---- 学习闭环（V0.4 启用） ----

export const MasteryStateSchema = z.enum(['unseen', 'learning', 'mastered'])
export type MasteryState = z.infer<typeof MasteryStateSchema>

export const ModuleMasterySchema = z.object({
  userId: z.string(),
  moduleId: z.string(),
  state: MasteryStateSchema,
  attempts: z.number().int().nonnegative(),
  correct: z.number().int().nonnegative(),
  lastAttemptAt: z.string().optional(),
})