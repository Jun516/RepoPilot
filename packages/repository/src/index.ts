import { z } from 'zod'

export const REPOSITORY_ARTIFACT_VERSION = 1 as const

export const RepositoryLanguageSchema = z.enum(['typescript', 'tsx', 'javascript', 'python', 'config'])
export type RepositoryLanguage = z.infer<typeof RepositoryLanguageSchema>

export const CapabilitySchema = z.enum([
  'source',
  'symbolSearch',
  'codeSearch',
  'dependencies',
  'structuralDemo',
  'semanticDemo',
  'agent',
  'challenges',
  'fileImpact',
  'functionImpact',
])
export type Capability = z.infer<typeof CapabilitySchema>

export const CapabilityStatusSchema = z.object({
  state: z.enum(['ready', 'generating', 'partial', 'not-generated', 'unsupported', 'failed']),
  reason: z.string().optional(),
})
export type CapabilityStatus = z.infer<typeof CapabilityStatusSchema>

export const SourceProvenanceSchema = z.object({
  provider: z.enum(['github', 'local', 'preset']),
  url: z.string(),
  license: z.string().nullable(),
  language: z.string().nullable(),
})
export type SourceProvenance = z.infer<typeof SourceProvenanceSchema>

export const RepositoryScopeSchema = z.object({
  scopeRoot: z.string(),
  includedPaths: z.array(z.string()),
  excludedPaths: z.array(z.string()),
  filterHash: z.string(),
  scopeHash: z.string(),
  candidateFiles: z.number().int().nonnegative(),
  candidateLines: z.number().int().nonnegative().nullable(),
  includedFiles: z.number().int().nonnegative(),
  skippedFiles: z.number().int().nonnegative(),
  skipReasons: z.record(z.array(z.string())),
  partialAnalysis: z.boolean(),
})
export type RepositoryScope = z.infer<typeof RepositoryScopeSchema>

export const RepositoryFileSchema = z.object({
  path: z.string(),
  language: RepositoryLanguageSchema,
  declarationFile: z.boolean(),
  bytes: z.number().int().nonnegative(),
  lineCount: z.number().int().nonnegative(),
  contentHash: z.string(),
  errorCount: z.number().int().nonnegative(),
  missingCount: z.number().int().nonnegative(),
})
export type RepositoryFile = z.infer<typeof RepositoryFileSchema>

export const RepositorySymbolSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['function', 'class', 'interface', 'type', 'const', 'variable', 'method']),
  path: z.string(),
  line: z.number().int().positive(),
  endLine: z.number().int().positive(),
  exported: z.boolean(),
  declarationFile: z.boolean(),
}).refine((symbol) => symbol.line <= symbol.endLine, { message: 'symbol line 必须 <= endLine' })
export type RepositorySymbol = z.infer<typeof RepositorySymbolSchema>

export const RepositoryDependencySchema = z.object({
  from: z.string(),
  to: z.string().nullable(),
  specifier: z.string(),
  kind: z.enum(['import', 'reexport']),
  typeOnly: z.boolean(),
  resolution: z.enum(['in-scope', 'out-of-scope', 'external', 'unresolved']),
}).refine((edge) => edge.resolution !== 'in-scope' || Boolean(edge.to), {
  message: 'in-scope 依赖必须提供 to',
})
export type RepositoryDependency = z.infer<typeof RepositoryDependencySchema>

export const RepositoryStatsSchema = z.object({
  files: z.number().int().nonnegative(),
  symbols: z.number().int().nonnegative(),
  dependencies: z.number().int().nonnegative(),
  sourceLines: z.number().int().nonnegative(),
  syntaxErrors: z.number().int().nonnegative(),
  missingNodes: z.number().int().nonnegative(),
  durationMs: z.number().nonnegative(),
  coverage: z.object({
    fileDenominator: z.number().int().nonnegative(),
    fileNumerator: z.number().int().nonnegative(),
    lineDenominator: z.number().int().nonnegative(),
    lineNumerator: z.number().int().nonnegative(),
  }),
})
export type RepositoryStats = z.infer<typeof RepositoryStatsSchema>

export const RepoAnalysisArtifactSchema = z.object({
  astDeclarations: z.record(z.object({
    startColumn: z.number().int().nonnegative(),
    endColumn: z.number().int().nonnegative(),
    signature: z.string().max(256).optional(),
  })).optional(),
  schemaVersion: z.literal(REPOSITORY_ARTIFACT_VERSION),
  analysisHash: z.string(),
  repo: z.object({
    id: z.string(),
    url: z.string(),
    ref: z.string(),
    commit: z.string().nullable(),
    contentHash: z.string(),
    version: z.string(),
  }),
  sourceProvenance: SourceProvenanceSchema,
  scope: RepositoryScopeSchema,
  files: z.array(RepositoryFileSchema),
  symbols: z.array(RepositorySymbolSchema),
  depEdges: z.array(RepositoryDependencySchema),
  sourceText: z.record(z.string()),
  generator: z.object({
    kind: z.literal('static-analysis'),
    parserVersion: z.string(),
    configHash: z.string(),
    generatedAt: z.string(),
  }),
  stats: RepositoryStatsSchema,
  memory: z.object({
    metric: z.enum(['user-agent-specific-memory', 'unavailable']),
    bytes: z.number().nonnegative().nullable(),
    limitBytes: z.number().nonnegative().nullable(),
    exceeded: z.boolean(),
  }),
})
export type RepoAnalysisArtifact = z.infer<typeof RepoAnalysisArtifactSchema>

export const SEMANTIC_ARTIFACT_VERSION = 1 as const
export const SemanticFeatureSchema = z.enum(['knowledge-card', 'mechanism-demo', 'challenges'])
export type SemanticFeature = z.infer<typeof SemanticFeatureSchema>
export const SemanticFeatureStateSchema = z.enum(['pending', 'running', 'generated', 'gate-failed', 'ready', 'failed'])
export type SemanticFeatureState = z.infer<typeof SemanticFeatureStateSchema>

export const SemanticCitationSchema = z.object({
  path: z.string().min(1),
  startLine: z.number().int().positive(),
  endLine: z.number().int().positive(),
  repoVersion: z.string().min(1),
  anchor: z.string().optional(),
}).refine((cite) => cite.startLine <= cite.endLine, { message: '引用行区间倒置' })
export type SemanticCitation = z.infer<typeof SemanticCitationSchema>

export const SemanticModuleScopeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  filePaths: z.array(z.string().min(1)).min(1),
})
export type SemanticModuleScope = z.infer<typeof SemanticModuleScopeSchema>

export const SemanticModuleSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  tagline: z.string().min(1),
  layer: z.enum(['core', 'binding', 'middleware', 'utility']),
  summary: z.string().min(1),
  details: z.array(z.string().min(1)).min(1),
  entry: SemanticCitationSchema,
  keySymbols: z.array(z.object({
    name: z.string().min(1),
    path: z.string().min(1),
    line: z.number().int().positive(),
  })).min(1),
  fixture: z.literal(false),
})
export type SemanticModule = z.infer<typeof SemanticModuleSchema>

export const SemanticGraphEdgeSchema = z.object({
  id: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
  label: z.string().optional(),
  typeOnly: z.boolean(),
})
export type SemanticGraphEdge = z.infer<typeof SemanticGraphEdgeSchema>

export const SemanticLearningStepSchema = z.object({
  id: z.string().min(1),
  moduleId: z.string().min(1),
  title: z.string().min(1),
  relationEdgeIds: z.array(z.string().min(1)),
  evidence: z.array(SemanticCitationSchema).min(1),
})
export const SemanticLearningPathSchema = z.object({
  steps: z.array(SemanticLearningStepSchema).min(1),
})
export type SemanticLearningPath = z.infer<typeof SemanticLearningPathSchema>

export const SemanticChallengeSchema = z.object({
  id: z.string().min(1),
  moduleId: z.string().min(1),
  type: z.enum(['choice', 'judge']),
  prompt: z.string().min(1),
  options: z.array(z.object({ id: z.string().min(1), text: z.string().min(1) })).optional(),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  evidence: z.array(SemanticCitationSchema).min(1),
  answer: z.string().min(1),
  explanation: z.string().min(1),
  fixture: z.literal(false),
})
export type SemanticChallenge = z.infer<typeof SemanticChallengeSchema>

export const SemanticUsageSchema = z.object({
  estimatedInputTokens: z.number().int().nonnegative(),
  estimatedOutputTokens: z.number().int().nonnegative(),
  providerInputTokens: z.number().int().nonnegative().nullable(),
  providerOutputTokens: z.number().int().nonnegative().nullable(),
  providerTotalTokens: z.number().int().nonnegative().nullable(),
})
export type SemanticUsage = z.infer<typeof SemanticUsageSchema>

export const SemanticProvenanceSchema = z.object({
  kind: z.literal('byok'),
  providerHost: z.string().min(1),
  model: z.string().min(1),
  generationConfigHash: z.string().min(1),
  promptVersion: z.string().min(1),
  artifactVersion: z.string().min(1),
  granularity: SemanticFeatureSchema,
  generatedAt: z.string().min(1),
})
export type SemanticProvenance = z.infer<typeof SemanticProvenanceSchema>

export const SemanticLayerArtifactSchema = z.object({
  schemaVersion: z.literal(SEMANTIC_ARTIFACT_VERSION),
  repoId: z.string().min(1),
  repoVersion: z.string().min(1),
  scopeHash: z.string().min(1),
  analysisHash: z.string().min(1),
  provenance: SemanticProvenanceSchema,
  featureProvenance: z.record(SemanticFeatureSchema, SemanticProvenanceSchema.nullable()),
  moduleScopes: z.array(SemanticModuleScopeSchema),
  modules: z.array(SemanticModuleSchema),
  graph: z.array(SemanticGraphEdgeSchema),
  learningPath: SemanticLearningPathSchema.optional(),
  challenges: z.array(SemanticChallengeSchema),
  answerKey: z.record(z.object({ answer: z.string().min(1), explanation: z.string().min(1) })),
  demoScenes: z.array(z.unknown()),
  features: z.record(SemanticFeatureSchema, z.object({
    state: SemanticFeatureStateSchema,
    reason: z.string().optional(),
    updatedAt: z.string().optional(),
  })),
  generation: z.object({
    status: z.enum(['idle', 'running', 'completed', 'partial', 'failed', 'paused-budget', 'cancelled']),
    completedFeatures: z.array(SemanticFeatureSchema),
    failedFeatures: z.array(SemanticFeatureSchema),
    requests: z.number().int().nonnegative(),
    durationMs: z.number().int().nonnegative(),
    stopReason: z.string().nullable(),
    usage: SemanticUsageSchema,
  }),
  gate: z.object({
    structure: z.enum(['passed', 'degraded', 'failed', 'not-run']),
    citations: z.enum(['passed', 'failed', 'not-run']),
    dependencies: z.enum(['passed', 'failed', 'not-run']),
    challenges: z.enum(['passed', 'failed', 'not-run']),
    demo: z.enum(['passed', 'degraded', 'failed', 'not-run']),
  }),
})
export type SemanticLayerArtifact = z.infer<typeof SemanticLayerArtifactSchema>

export const StructuralGroupSchema = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(['directory', 'file', 'root']),
  path: z.string(),
  filePaths: z.array(z.string()),
})
export type StructuralGroup = z.infer<typeof StructuralGroupSchema>

export const StructuralGraphSchema = z.object({
  nodes: z.array(z.object({
    id: z.string(),
    label: z.string(),
    path: z.string(),
    kind: z.enum(['file', 'directory']),
  })),
  edges: z.array(z.object({
    id: z.string(),
    from: z.string(),
    to: z.string(),
    kind: z.enum(['import', 'reexport']),
    typeOnly: z.boolean(),
  })),
})
export type StructuralGraph = z.infer<typeof StructuralGraphSchema>

export const RepositoryChallengeSchema = SemanticChallengeSchema.omit({
  answer: true,
  explanation: true,
  fixture: true,
}).extend({ fixture: z.boolean() })
export type RepositoryChallenge = z.infer<typeof RepositoryChallengeSchema>
export const RepositoryAnswerKeySchema = z.record(
  z.string(),
  z.object({
    answer: z.string().min(1),
    explanation: z.string().min(1),
  }),
)

export const ByokPresetRepoSchema = z.object({
  owner: z.string().min(1),
  name: z.string().min(1),
  url: z.string().url(),
  commit: z.string().min(7),
  version: z.string().min(1),
  tag: z.string().optional(),
})

export const ByokPresetGeneratorSchema = z.object({
  deterministic: z.string().min(1),
  semantic: z.literal('byok'),
  indexedAt: z.string().min(1),
})

export const ByokPresetFileSchema = z.object({
  path: z.string().min(1),
  size: z.number().int().nonnegative(),
  lineCount: z.number().int().positive(),
  contentHash: z.string().min(1),
})

export const ByokPresetSymbolSchema = z.object({
  name: z.string().min(1),
  kind: z.enum(['function', 'class', 'interface', 'type', 'const', 'variable', 'method']),
  path: z.string().min(1),
  line: z.number().int().positive(),
  endLine: z.number().int().positive(),
  exported: z.boolean(),
}).refine((symbol) => symbol.line <= symbol.endLine, { message: 'symbol line 必须 <= endLine' })

export const ByokPresetBaseSchema = z.object({
  schemaVersion: z.literal(1),
  repo: ByokPresetRepoSchema,
  generator: ByokPresetGeneratorSchema,
  analysisHash: z.string().min(1),
  scopeHash: z.string().min(1),
  provenance: SemanticProvenanceSchema,
  featureProvenance: z.record(SemanticFeatureSchema, SemanticProvenanceSchema.nullable()),
  files: z.array(ByokPresetFileSchema).min(1),
  symbols: z.array(ByokPresetSymbolSchema),
  depEdges: z.array(z.object({
    from: z.string().min(1),
    to: z.string().min(1),
    kind: z.enum(['import', 'reexport']),
    typeOnly: z.boolean(),
  })),
  modules: z.array(SemanticModuleSchema).min(1),
  graph: z.object({
    nodes: z.array(z.object({ id: z.string().min(1), moduleId: z.string().min(1), x: z.number(), y: z.number() })).min(1),
    edges: z.array(SemanticGraphEdgeSchema),
  }),
  learningPath: SemanticLearningPathSchema.optional(),
  challenges: z.array(SemanticChallengeSchema).min(1),
  demoScenes: z.array(z.unknown()),
  source: z.record(z.string(), z.string()),
})

export const ByokKnowledgePackSchema = ByokPresetBaseSchema
export type ByokKnowledgePack = z.infer<typeof ByokKnowledgePackSchema>

export const ByokPublicPackSchema = ByokPresetBaseSchema.extend({
  challenges: z.array(SemanticChallengeSchema.omit({ answer: true, explanation: true })).min(1),
})
export type ByokPublicPack = z.infer<typeof ByokPublicPackSchema>

export function toPublicByokPack(pack: ByokKnowledgePack): ByokPublicPack {
  return {
    ...pack,
    challenges: pack.challenges.map(({ answer: _answer, explanation: _explanation, ...challenge }) => challenge),
  }
}

export function toByokAnswerKey(pack: ByokKnowledgePack): Record<string, { answer: string; explanation: string }> {
  return Object.fromEntries(pack.challenges.map((challenge) => [challenge.id, {
    answer: challenge.answer,
    explanation: challenge.explanation,
  }]))
}

export const LearningRepositoryViewSchema = z.object({
  repo: z.object({
    id: z.string(),
    name: z.string(),
    url: z.string(),
    version: z.string(),
  }),
  scope: RepositoryScopeSchema,
  files: z.array(RepositoryFileSchema),
  symbols: z.array(RepositorySymbolSchema),
  depEdges: z.array(RepositoryDependencySchema),
  sourceText: z.record(z.string()),
  groups: z.array(StructuralGroupSchema),
  graph: StructuralGraphSchema,
  moduleScopes: z.array(SemanticModuleScopeSchema).optional(),
  modules: z.array(SemanticModuleSchema).optional(),
  semanticGraph: z.array(SemanticGraphEdgeSchema).optional(),
  learningPath: SemanticLearningPathSchema.optional(),
  challenges: z.array(RepositoryChallengeSchema).optional(),
  answerKey: RepositoryAnswerKeySchema.optional(),
  demoScenes: z.array(z.unknown()).optional(),
  callgraph: z.unknown().optional(),
  capabilities: z.record(CapabilitySchema, z.boolean()),
  capabilityStatus: z.record(CapabilitySchema, CapabilityStatusSchema),
  provenance: z.object({
    analysis: z.string(),
    semantic: z.string().nullable().optional(),
    callgraph: z.string().nullable().optional(),
  }),
})
export type LearningRepositoryView = z.infer<typeof LearningRepositoryViewSchema>

export async function sha256Hex(value: string | Uint8Array): Promise<string> {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function hashRepositoryAnalysis(input: {
  repoVersion: string
  scopeHash: string
  configHash: string
  files: Array<{ path: string; contentHash: string }>
}): Promise<string> {
  return sha256Hex(JSON.stringify([
    'repopilot-analysis-v1',
    input.repoVersion,
    input.scopeHash,
    input.configHash,
    input.files.map((file) => [file.path, file.contentHash]),
  ]))
}

export {
  analysisArtifactToLearningRepositoryView,
  applySemanticLayerToLearningRepositoryView,
  buildStructuralGraph,
  buildStructuralGroups,
  presetPackToLearningRepositoryView,
  repositoryLanguage,
  type ArtifactViewOptions,
  type PresetPackInput,
} from './adapter.ts'
