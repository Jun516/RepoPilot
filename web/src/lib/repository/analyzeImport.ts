import type { RepoAnalysisArtifact } from '@repopilot/repository'
import { RepoAnalysisArtifactSchema } from '@repopilot/repository'
import { analyzeRepositoryStructure } from './parserClient'

export { RepoAnalysisArtifactSchema }
import type { ImportPreflight, ImportSourceSnapshot } from '../import/types'

export interface ImportAnalysisCacheRecord {
  cacheKey: string
  repoKey: string
  repoVersion: string
  scopeHash: string
  parserConfigHash: string
  analysisHash: string
  artifact: RepoAnalysisArtifact
  savedAt: string
}

function skipReasons(preflight: ImportPreflight): Record<string, string[]> {
  const reasons: Record<string, string[]> = {}
  for (const entry of preflight.skipped) {
    const reason = entry.reason ?? 'unspecified'
    ;(reasons[reason] ??= []).push(entry.path)
  }
  for (const paths of Object.values(reasons)) paths.sort((a, b) => a.localeCompare(b))
  return reasons
}

export async function getOrAnalyzeImport(
  preflight: ImportPreflight,
  snapshot: ImportSourceSnapshot,
  options: {
    signal?: AbortSignal
    onProgress?: (completed: number, total: number, currentPath: string | null, elapsedMs: number) => void
    limits?: { wallClockMs?: number; memoryBytes?: number | null }
  } = {},
): Promise<RepoAnalysisArtifact> {
  return analyzeRepositoryStructure({
    input: {
      repo: {
        id: preflight.repoKey,
        url: preflight.repoUrl,
        ref: preflight.displayVersion,
        commit: preflight.provider === 'github' ? preflight.repoVersion : null,
        contentHash: preflight.repoVersion,
        version: preflight.repoVersion,
      },
      sourceProvenance: {
        provider: preflight.provider,
        url: preflight.repoUrl,
        license: preflight.metadata.license,
        language: preflight.metadata.language,
      },
      scope: {
        scopeRoot: preflight.scopeRoot,
        includedPaths: snapshot.files.map((file) => file.path),
        excludedPaths: preflight.skipped.map((entry) => entry.path),
        filterHash: preflight.filterHash,
        scopeHash: preflight.scopeHash,
        candidateFiles: preflight.candidatePaths.length,
        candidateLines: snapshot.totalLines,
        includedFiles: snapshot.files.length,
        skippedFiles: preflight.skipped.length,
        skipReasons: skipReasons(preflight),
        partialAnalysis: Boolean(preflight.scopeRoot),
      },
      parserVersion: 'web-tree-sitter@0.25.10/tree-sitter-wasms@0.1.13',
      configHash: preflight.parserConfigHash,
      generatedAt: new Date().toISOString(),
    },
    files: snapshot.files,
    signal: options.signal,
    onProgress: options.onProgress,
    limits: options.limits,
  })
}

export function parseAnalysisCacheRecord(value: unknown): ImportAnalysisCacheRecord | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Partial<ImportAnalysisCacheRecord>
  if (typeof record.cacheKey !== 'string' || typeof record.repoKey !== 'string'
    || typeof record.repoVersion !== 'string' || typeof record.scopeHash !== 'string'
    || typeof record.parserConfigHash !== 'string' || typeof record.analysisHash !== 'string') return null
  const parsed = RepoAnalysisArtifactSchema.safeParse(record.artifact)
  if (!parsed.success || parsed.data.analysisHash !== record.analysisHash) return null
  if (parsed.data.repo.id !== record.repoKey
    || parsed.data.repo.version !== record.repoVersion
    || parsed.data.scope.scopeHash !== record.scopeHash
    || parsed.data.generator.configHash !== record.parserConfigHash) return null
  return record as ImportAnalysisCacheRecord
}
