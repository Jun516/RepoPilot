import { z } from 'zod'
import { AuditSidecarSchema } from '../generation/audit/sidecar'
import {
  RepoAnalysisArtifactSchema,
  SemanticLayerArtifactSchema,
  hashRepositoryAnalysis,
  sha256Hex,
  type RepoAnalysisArtifact,
  type SemanticLayerArtifact,
} from '@repopilot/repository'
import { DemoSceneSchema } from '../demo/scene'
import {
  validateChallenges,
  validateLearningPath,
  validateModuleScopes,
  validateSemanticGraph,
  validateSemanticModules,
} from '../generation/gates'
import type { ImportCacheRecord } from './types'
import { computeImportReuseKey, computeImportScopeHash } from './preflight'

export const REPO_EXPORT_FORMAT = 'repopilot-repository-package'
export const REPO_EXPORT_VERSION = 1

const SourceFileSchema = z.object({
  path: z.string().min(1),
  source: z.string(),
  bytes: z.number().int().nonnegative(),
  contentHash: z.string().optional(),
  etag: z.string().optional(),
})

const SkippedEntrySchema = z.object({
  path: z.string(),
  bytes: z.number().int().nonnegative(),
  included: z.boolean(),
  reason: z.string().optional(),
})

const SourceSnapshotSchema = z.object({
  artifactVersion: z.literal(1),
  provider: z.enum(['github', 'local']),
  repoKey: z.string().min(1),
  repoName: z.string().min(1),
  repoUrl: z.string(),
  repoVersion: z.string().min(1),
  scopeRoot: z.string(),
  scopeHash: z.string().min(1),
  reuseKey: z.string().min(1),
  files: z.array(SourceFileSchema),
  totalBytes: z.number().int().nonnegative(),
  totalLines: z.number().int().nonnegative(),
  skipped: z.array(SkippedEntrySchema),
  fetchedAt: z.string().min(1),
})

export const RepoExportSchema = z.object({
  format: z.literal(REPO_EXPORT_FORMAT),
  schemaVersion: z.literal(REPO_EXPORT_VERSION),
  reuseKey: z.string().min(1),
  repoName: z.string().min(1),
  source: SourceSnapshotSchema,
  analysis: RepoAnalysisArtifactSchema,
  semantic: SemanticLayerArtifactSchema.optional(),
  auditSidecar: AuditSidecarSchema.optional(),
}).refine(pkg => !pkg.auditSidecar || (pkg.semantic &&
  pkg.auditSidecar.analysisHash === pkg.analysis.analysisHash && pkg.auditSidecar.repoVersion === pkg.analysis.repo.version),
  { message: '门禁观察与导出工件身份不一致' })

export type RepoExportPackage = z.infer<typeof RepoExportSchema>

function countSourceLines(source: string): number {
  if (!source) return 0
  return source.split(/\r\n|\n|\r/).length - (source.endsWith('\n') || source.endsWith('\r') ? 1 : 0)
}

function safeProviderHost(value: string): boolean {
  if (!value || /\s|@|\/|\\|\?|#/.test(value)) return false
  try {
    const parsed = new URL(`https://${value}`)
    return parsed.host === value && !parsed.username && !parsed.password
  } catch {
    return false
  }
}

function assertSafeSemanticProvenance(semantic: SemanticLayerArtifact): void {
  const provenance = [semantic.provenance, ...Object.values(semantic.featureProvenance).flatMap((item) => item ? [item] : [])]
  if (provenance.some((item) => !safeProviderHost(item.providerHost))) {
    throw new Error('语义工件的 providerHost 含有疑似凭证或无效地址。')
  }
  if (provenance.some((item) => /Bearer\s+|sk-[A-Za-z0-9_-]{6,}/i.test(item.model))) {
    throw new Error('语义工件的模型信息含有疑似凭证。')
  }
  for (const [feature, item] of Object.entries(semantic.featureProvenance)) {
    if (item && item.granularity !== feature) throw new Error('语义功能来源标记与功能类型不一致。')
  }
}

export function parseSemanticForRestore(value: SemanticLayerArtifact, analysis: RepoAnalysisArtifact): SemanticLayerArtifact {
  assertSafeSemanticProvenance(value)
  const scopeResult = validateModuleScopes(value.moduleScopes, analysis)
  if (scopeResult.issues.length > 0) throw new Error(`语义模块范围校验失败：${scopeResult.issues[0]!.message}`)
  const moduleResult = validateSemanticModules(value.modules, analysis, scopeResult.scopes)
  if (moduleResult.issues.length > 0) throw new Error(`语义知识卡校验失败：${moduleResult.issues[0]!.message}`)
  const graphResult = validateSemanticGraph(value.graph, scopeResult.scopes, analysis)
  if (graphResult.issues.length > 0) throw new Error(`语义关系校验失败：${graphResult.issues[0]!.message}`)
  if (value.learningPath) {
    const pathResult = validateLearningPath(value.learningPath, analysis, moduleResult.modules, scopeResult.scopes, graphResult.graph)
    if (pathResult.issues.length > 0) throw new Error(`学习路径校验失败：${pathResult.issues[0]!.message}`)
  }
  const challengeResult = validateChallenges(value.challenges, analysis, scopeResult.scopes)
  if (challengeResult.issues.length > 0) throw new Error(`挑战校验失败：${challengeResult.issues[0]!.message}`)
  const challengeIds = new Set(challengeResult.challenges.map((challenge) => challenge.id))
  if (Object.keys(value.answerKey).some((id) => !challengeIds.has(id))) throw new Error('语义答案索引包含未知挑战。')

  const demoScenes = value.demoScenes.map((scene, index) => {
    const parsed = DemoSceneSchema.safeParse(scene)
    if (!parsed.success || parsed.data.repoCommit !== analysis.repo.version) {
      throw new Error(`机制演示 ${index + 1} 的版本或结构校验失败。`)
    }
    validateDemoCitations(parsed.data, analysis, `demoScenes[${index}]`)
    return parsed.data
  })
  return { ...value, moduleScopes: scopeResult.scopes, modules: moduleResult.modules, graph: graphResult.graph, challenges: challengeResult.challenges, demoScenes }
}

function validateDemoCitations(value: unknown, analysis: RepoAnalysisArtifact, where: string): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => validateDemoCitations(item, analysis, `${where}[${index}]`))
    return
  }
  if (!value || typeof value !== 'object') return
  const record = value as Record<string, unknown>
  if (record.cite && typeof record.cite === 'object') {
    const cite = record.cite as Record<string, unknown>
    const file = analysis.files.find((item) => item.path === cite.path)
    if (!file || cite.repoVersion !== analysis.repo.version
      || typeof cite.startLine !== 'number' || typeof cite.endLine !== 'number'
      || cite.startLine < 1 || cite.endLine < cite.startLine || cite.endLine > file.lineCount) {
      throw new Error(`${where} 的演示证据与源码版本或行范围不一致。`)
    }
  }
  Object.entries(record).forEach(([key, entry]) => validateDemoCitations(entry, analysis, `${where}.${key}`))
}

export async function validateRepoExportPackage(value: RepoExportPackage): Promise<{
  analysis: RepoAnalysisArtifact
  sourceRecord: ImportCacheRecord
  semantic?: SemanticLayerArtifact
}> {
  const { source, analysis } = value
  if (source.reuseKey !== value.reuseKey || source.repoName !== value.repoName) throw new Error('导出包仓库身份不一致。')
  if (analysis.repo.id !== source.repoKey || analysis.repo.version !== source.repoVersion
    || analysis.repo.contentHash !== source.repoVersion
    || (source.provider === 'github' ? analysis.repo.commit !== source.repoVersion : analysis.repo.commit !== null)
    || analysis.scope.scopeHash !== source.scopeHash || analysis.scope.scopeRoot !== source.scopeRoot) {
    throw new Error('结构工件与源码快照的仓库、版本或 scope 不一致。')
  }
  if (analysis.sourceProvenance.provider !== source.provider || analysis.sourceProvenance.url !== source.repoUrl) {
    throw new Error('结构工件与源码快照的来源信息不一致。')
  }
  if (analysis.files.length !== source.files.length || Object.keys(analysis.sourceText).length !== source.files.length) {
    throw new Error('源码快照与结构工件文件清单不一致。')
  }

  const files = await Promise.all(source.files.map(async (file) => {
    const structural = analysis.files.find((item) => item.path === file.path)
    const sourceText = analysis.sourceText[file.path]
    if (!structural || sourceText === undefined) throw new Error(`源码文件缺失：${file.path}`)
    const bytes = new TextEncoder().encode(file.source).byteLength
    const contentHash = await sha256Hex(file.source)
    const normalized = file.source.replace(/\r\n/g, '\n')
    const lineCount = countSourceLines(normalized)
    if (bytes !== file.bytes || bytes !== structural.bytes || contentHash !== structural.contentHash
      || (file.contentHash !== undefined && file.contentHash !== contentHash)
      || sourceText !== normalized || structural.lineCount !== lineCount) {
      throw new Error(`源码内容哈希或行数校验失败：${file.path}`)
    }
    return { ...file, bytes, contentHash }
  }))
  if (new Set(files.map((file) => file.path)).size !== files.length) throw new Error('源码快照包含重复文件路径。')
  if (analysis.scope.includedFiles !== files.length
    || analysis.scope.includedPaths.length !== files.length
    || analysis.scope.includedPaths.some((path, index) => path !== files[index]?.path)
    || analysis.scope.excludedPaths.length !== source.skipped.length
    || analysis.scope.excludedPaths.some((path, index) => path !== source.skipped[index]?.path)
    || analysis.scope.candidateLines !== source.totalLines
    || analysis.scope.skippedFiles !== source.skipped.length) {
    throw new Error('结构工件范围统计与源码快照不一致。')
  }
  const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0)
  const totalLines = files.reduce((sum, file) => sum + countSourceLines(file.source.replace(/\r\n/g, '\n')), 0)
  if (source.totalBytes !== totalBytes || source.totalLines !== totalLines) throw new Error('源码快照总字节数或总行数不一致。')

  const scopeHash = await computeImportScopeHash({
    scopeRoot: source.scopeRoot,
    filterHash: analysis.scope.filterHash,
    parserConfigHash: analysis.generator.configHash,
    entries: files.map((file) => ({ path: file.path, bytes: file.bytes })),
  })
  if (scopeHash !== source.scopeHash) throw new Error('源码快照 scopeHash 校验失败。')
  const reuseKey = await computeImportReuseKey({
    repoKey: source.repoKey,
    repoVersion: source.repoVersion,
    scopeHash,
    parserConfigHash: analysis.generator.configHash,
  })
  if (reuseKey !== value.reuseKey) throw new Error('导出包 reuseKey 校验失败。')
  const analysisHash = await hashRepositoryAnalysis({
    repoVersion: analysis.repo.version,
    scopeHash,
    configHash: analysis.generator.configHash,
    files: [...analysis.files].sort((a, b) => a.path.localeCompare(b.path)).map((file) => ({ path: file.path, contentHash: file.contentHash })),
  })
  if (analysisHash !== analysis.analysisHash) throw new Error('结构工件 analysisHash 校验失败。')

  const snapshot: ImportCacheRecord['snapshot'] = { ...source, files }
  const sourceRecord: ImportCacheRecord = {
    reuseKey,
    repoVersion: source.repoVersion,
    scopeHash,
    parserConfigHash: analysis.generator.configHash,
    filterHash: analysis.scope.filterHash,
    snapshot,
    analysis,
    savedAt: source.fetchedAt,
  }
  let semantic: SemanticLayerArtifact | undefined
  if (value.semantic) {
    if (value.semantic.repoId !== source.repoKey || value.semantic.repoVersion !== source.repoVersion
      || value.semantic.scopeHash !== scopeHash || value.semantic.analysisHash !== analysisHash) {
      throw new Error('语义工件与结构工件身份不一致。')
    }
    semantic = parseSemanticForRestore(value.semantic, analysis)
  }
  return { analysis, sourceRecord, semantic }
}
