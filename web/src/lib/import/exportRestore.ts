import {
  deleteSemanticArtifactsByAnalysisHash,
  getSemanticArtifact,
  getSemanticSnapshot,
  putSemanticArtifact,
} from '../generation/storage'
import {
  deleteImportAnalysis,
  deleteImportRecord,
  getImportAnalysis,
  getImportSource,
  restoreImportRecord,
} from './storage'
import {
  REPO_EXPORT_FORMAT,
  REPO_EXPORT_VERSION,
  RepoExportSchema,
  validateRepoExportPackage,
  type RepoExportPackage,
} from './packageValidation'
import type { ImportAnalysisCacheRecord } from '../repository/analyzeImport'

export { REPO_EXPORT_FORMAT, REPO_EXPORT_VERSION, type RepoExportPackage }

export interface RepoExportDownload {
  filename: string
  content: string
}

export interface RepoRestoreResult {
  reuseKey: string
  repoName: string
  repoVersion: string
  scopeRoot: string
  semanticRestored: boolean
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, entry]) => [key, stableValue(entry)]))
  }
  return value
}

function deterministicJson(value: unknown): string {
  return `${JSON.stringify(stableValue(value), null, 2)}\n`
}

export async function buildRepoExport(reuseKey: string): Promise<RepoExportDownload> {
  const [analysisRecord, sourceRecord] = await Promise.all([getImportAnalysis(reuseKey), getImportSource(reuseKey)])
  if (!analysisRecord || !sourceRecord) throw new Error('未找到完整的本机导入记录，无法导出。')
  const { semantic, auditSidecar } = await getSemanticSnapshot(analysisRecord.analysisHash)
  const value: RepoExportPackage = {
    format: REPO_EXPORT_FORMAT,
    schemaVersion: REPO_EXPORT_VERSION,
    reuseKey,
    repoName: sourceRecord.snapshot.repoName,
    source: sourceRecord.snapshot,
    analysis: analysisRecord.artifact,
    auditSidecar,
    ...(semantic ? { semantic } : {}),
  }
  const parsed = RepoExportSchema.safeParse(value)
  if (!parsed.success) throw new Error('本机记录未通过导出校验，未生成下载包。')
  const validated = await validateRepoExportPackage(parsed.data)
  const safePackage: RepoExportPackage = {
    format: REPO_EXPORT_FORMAT,
    schemaVersion: REPO_EXPORT_VERSION,
    reuseKey,
    repoName: sourceRecord.snapshot.repoName,
    source: validated.sourceRecord.snapshot,
    analysis: validated.analysis,
    auditSidecar: parsed.data.auditSidecar,
    ...(validated.semantic ? { semantic: validated.semantic } : {}),
  }
  const name = sourceRecord.snapshot.repoName.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'repository'
  const version = sourceRecord.repoVersion.replace(/[^a-zA-Z0-9._-]+/g, '').slice(0, 12) || 'snapshot'
  return { filename: `repopilot-${name}-${version}.json`, content: deterministicJson(safePackage) }
}

export async function restoreRepoPackage(file: File): Promise<RepoRestoreResult> {
  if (file.size > 128 * 1024 * 1024) throw new Error('恢复包超过 128 MB，未读取。')
  let raw: unknown
  try {
    raw = JSON.parse(await file.text())
  } catch {
    throw new Error('恢复包不是有效的 JSON 文件。')
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const version = (raw as Record<string, unknown>).schemaVersion
    if (version !== undefined && version !== REPO_EXPORT_VERSION) throw new Error('恢复包版本过新或不受支持，未写入本机。')
  }
  const parsed = RepoExportSchema.safeParse(raw)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw new Error(`恢复包结构无效${issue?.path.length ? `（${issue.path.join('.')}）` : ''}。`)
  }
  const validated = await validateRepoExportPackage(parsed.data)
  const [existingAnalysis, existingSource, existingSemantic] = await Promise.all([
    getImportAnalysis(validated.sourceRecord.reuseKey),
    getImportSource(validated.sourceRecord.reuseKey),
    validated.semantic ? getSemanticArtifact(validated.semantic.analysisHash) : Promise.resolve(null),
  ])
  if (existingAnalysis) throw new Error('恢复失败：本机已存在相同仓库版本与范围的结构记录，未覆盖旧数据。')
  if (existingSemantic) throw new Error('恢复失败：本机已存在相同版本的健康语义记录，未覆盖旧数据。')

  const analysisRecord: ImportAnalysisCacheRecord = {
    cacheKey: validated.sourceRecord.reuseKey,
    repoKey: validated.sourceRecord.snapshot.repoKey,
    repoVersion: validated.sourceRecord.repoVersion,
    scopeHash: validated.sourceRecord.scopeHash,
    parserConfigHash: validated.sourceRecord.parserConfigHash,
    analysisHash: validated.analysis.analysisHash,
    artifact: validated.analysis,
    savedAt: validated.sourceRecord.savedAt,
  }
  await restoreImportRecord(analysisRecord, validated.sourceRecord)
  if (validated.semantic) {
    try {
      await putSemanticArtifact(validated.semantic, parsed.data.auditSidecar)
    } catch (error) {
      await deleteImportAnalysis(analysisRecord.cacheKey)
      if (!existingSource) await deleteImportRecord(analysisRecord.cacheKey)
      throw error
    }
  }
  return {
    reuseKey: analysisRecord.cacheKey,
    repoName: validated.sourceRecord.snapshot.repoName,
    repoVersion: analysisRecord.repoVersion,
    scopeRoot: validated.sourceRecord.scopeRoot,
    semanticRestored: Boolean(validated.semantic),
  }
}

export async function deleteImportedRepository(reuseKey: string): Promise<void> {
  const [analysisRecord, sourceRecord] = await Promise.all([getImportAnalysis(reuseKey), getImportSource(reuseKey)])
  if (!analysisRecord || !sourceRecord) throw new Error('未找到完整的本机导入记录，无法删除。')
  await deleteImportRecord(reuseKey)
  try {
    await deleteSemanticArtifactsByAnalysisHash(analysisRecord.analysisHash)
  } catch (error) {
    await restoreImportRecord(analysisRecord, sourceRecord)
    throw error
  }
}
