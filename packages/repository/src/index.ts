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
  learningPath: z.unknown().optional(),
  challenges: z.unknown().optional(),
  answerKey: z.record(z.unknown()).optional(),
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
