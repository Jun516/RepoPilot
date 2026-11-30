import type { RepoAnalysisArtifact } from '@repopilot/repository'
import { getOrAnalyzeImport } from '../repository/analyzeImport'
import { ContentRequestError, fetchGithubSources } from './content'
import { GithubRequestError } from './github'
import { countSourceLines, sha256Hex } from './preflight'
import {
  clearImportFileCache,
  getCachedFiles,
  getImportAnalysis,
  getImportCheckpoint,
  getImportSource,
  saveCachedFile,
  saveImportAnalysis,
  saveImportCheckpoint,
  saveImportSource,
} from './storage'
import type {
  ImportCacheRecord,
  ImportJobError,
  ImportJobRequest,
  ImportJobSnapshot,
  ImportPreflight,
  ImportProgress,
  ImportSourceSnapshot,
  ImportStage,
  SourceFile,
} from './types'

const ALL_STAGES: ImportStage[] = ['preflight', 'fetch', 'filter', 'parse', 'structure', 'semantic', 'gate', 'persist']
const CACHED_SOURCE_STAGES: ImportStage[] = ['preflight', 'fetch', 'filter']
const activeJobs = new Map<string, ImportJobControllerImpl>()

function isRecoverableNetworkError(error: unknown): boolean {
  return (error instanceof GithubRequestError || error instanceof ContentRequestError) && error.retryable
}

function errorCode(error: unknown): string {
  if (error instanceof GithubRequestError || error instanceof ContentRequestError) return error.code
  if (error instanceof Error && error.name === 'AbortError') return 'cancelled'
  return 'import_failed'
}

function errorSuggestion(error: unknown): string {
  const code = errorCode(error)
  if (code === 'cancelled') return '可重新开始；已缓存且校验通过的文件会复用。'
  if (code === 'rate_limited') return '等待 GitHub 限流窗口结束后重试，不要连续重复提交。'
  if (isRecoverableNetworkError(error)) return '检查网络后重试；已完成文件会从检查点复用。'
  return '请检查预检信息与浏览器存储权限后重试。'
}

async function verifiedCachedFiles(preflight: ImportPreflight, files: Map<string, SourceFile>): Promise<Map<string, SourceFile>> {
  const expectedBytes = new Map(preflight.entries.map((entry) => [entry.path, entry.bytes]))
  const verified = new Map<string, SourceFile>()
  for (const [path, file] of files) {
    if (!expectedBytes.has(path)) continue
    const bytes = new TextEncoder().encode(file.source).byteLength
    const contentHash = await sha256Hex(file.source)
    if (bytes === file.bytes && bytes === expectedBytes.get(path) && file.contentHash === contentHash) verified.set(path, file)
  }
  return verified
}

function cacheMatches(preflight: ImportPreflight, record: ImportCacheRecord | null): record is ImportCacheRecord {
  if (!record) return false
  const snapshot = record.snapshot
  return record.repoVersion === preflight.repoVersion
    && record.scopeHash === preflight.scopeHash
    && record.parserConfigHash === preflight.parserConfigHash
    && record.filterHash === preflight.filterHash
    && snapshot.files.length === preflight.candidatePaths.length
    && snapshot.files.every((file, index) => file.path === preflight.candidatePaths[index] && typeof file.contentHash === 'string')
}

export interface ImportJobController {
  readonly promise: Promise<ImportJobSnapshot>
  getSnapshot(): ImportJobSnapshot
  cancel(): void
}

class ImportJobControllerImpl implements ImportJobController {
  private readonly controller = new AbortController()
  private readonly preflight: ImportPreflight
  private readonly sourceFiles?: SourceFile[]
  private readonly onUpdate?: (snapshot: ImportJobSnapshot) => void
  private readonly externalSignal?: AbortSignal
  private readonly onExternalAbort = () => this.cancel()
  private readonly startedAt = Date.now()
  private readonly jobId = crypto.randomUUID()
  private readonly completedStages: ImportStage[] = []
  private readonly completedPaths = new Set<string>()
  private snapshot: ImportJobSnapshot
  readonly promise: Promise<ImportJobSnapshot>

  constructor(request: ImportJobRequest) {
    this.preflight = request.preflight
    this.sourceFiles = request.sourceFiles
    this.onUpdate = request.onUpdate
    this.externalSignal = request.signal
    this.snapshot = {
      jobId: this.jobId,
      reuseKey: this.preflight.reuseKey,
      status: 'queued',
      progress: {
        stage: 'preflight',
        status: 'queued',
        unit: 'unknown',
        completed: 0,
        total: 0,
        indeterminate: true,
        elapsedMs: 0,
        currentPath: null,
      },
      completedStages: [],
      pendingStages: [...ALL_STAGES],
      error: null,
      result: null,
      analysis: null,
      checkpoint: { completedPaths: [], totalPaths: this.preflight.candidatePaths.length, updatedAt: new Date().toISOString() },
      resumable: false,
    }
    if (this.externalSignal?.aborted) this.controller.abort()
    else this.externalSignal?.addEventListener('abort', this.onExternalAbort, { once: true })
    this.promise = Promise.resolve().then(() => this.run())
  }

  getSnapshot(): ImportJobSnapshot {
    return this.snapshot
  }

  cancel(): void {
    if (this.snapshot.status === 'succeeded' || this.snapshot.status === 'failed' || this.snapshot.status === 'cancelled') return
    this.controller.abort()
    this.snapshot = {
      ...this.snapshot,
      status: 'cancelled',
      resumable: true,
      progress: { ...this.snapshot.progress, status: 'cancelled', elapsedMs: Date.now() - this.startedAt, currentPath: null },
    }
    this.emit()
  }

  private emit(): void {
    this.snapshot = {
      ...this.snapshot,
      completedStages: [...this.completedStages],
      pendingStages: ALL_STAGES.filter((stage) => !this.completedStages.includes(stage)),
      checkpoint: {
        completedPaths: [...this.completedPaths].sort((a, b) => a.localeCompare(b)),
        totalPaths: this.preflight.candidatePaths.length,
        updatedAt: new Date().toISOString(),
      },
      progress: { ...this.snapshot.progress, elapsedMs: Date.now() - this.startedAt },
    }
    this.onUpdate?.(this.snapshot)
  }

  private setStage(stage: ImportStage, unit: ImportProgress['unit'], total: number, indeterminate = false): void {
    this.snapshot = {
      ...this.snapshot,
      status: 'running',
      progress: { stage, status: 'running', unit, completed: 0, total, indeterminate, elapsedMs: Date.now() - this.startedAt, currentPath: null },
    }
    this.emit()
  }

  private updateProgress(progress: Partial<ImportProgress>): void {
    this.snapshot = { ...this.snapshot, progress: { ...this.snapshot.progress, ...progress } }
    this.emit()
  }

  private completeStage(stage: ImportStage): void {
    if (!this.completedStages.includes(stage)) this.completedStages.push(stage)
    this.emit()
  }

  private async run(): Promise<ImportJobSnapshot> {
    const throwIfCancelled = () => {
      if (this.controller.signal.aborted) throw new ContentRequestError('cancelled', '获取已取消。')
    }
    try {
      throwIfCancelled()
      if (this.preflight.status !== 'ready') throw new Error('预检未通过，不能开始获取。')
      this.setStage('preflight', 'unknown', 1, true)
      this.completeStage('preflight')

      let snapshot: ImportSourceSnapshot | null = null
      let analysis: RepoAnalysisArtifact | null = null
      const cachedRecord = await getImportSource(this.preflight.reuseKey)
      throwIfCancelled()
      if (cacheMatches(this.preflight, cachedRecord)) {
        const verifiedSnapshot = await verifiedCachedFiles(
          this.preflight,
          new Map(cachedRecord.snapshot.files.map((file) => [file.path, file])),
        )
        throwIfCancelled()
        if (verifiedSnapshot.size === cachedRecord.snapshot.files.length) {
          snapshot = cachedRecord.snapshot
          this.completedPaths.clear()
          for (const file of snapshot.files) this.completedPaths.add(file.path)
          for (const stage of CACHED_SOURCE_STAGES) {
            if (!this.completedStages.includes(stage)) this.completedStages.push(stage)
          }
          const cachedAnalysis = await getImportAnalysis(this.preflight.reuseKey)
          throwIfCancelled()
          if (cachedAnalysis
            && cachedAnalysis.repoKey === this.preflight.repoKey
            && cachedAnalysis.repoVersion === this.preflight.repoVersion
            && cachedAnalysis.scopeHash === this.preflight.scopeHash
            && cachedAnalysis.parserConfigHash === this.preflight.parserConfigHash) {
            analysis = cachedAnalysis.artifact
            this.completeStage('parse')
            this.completeStage('structure')
          }
          this.emit()
        }
      }

      if (!snapshot) {
        const [cachedFiles, checkpoint] = await Promise.all([
          getCachedFiles(this.preflight.reuseKey),
          getImportCheckpoint(this.preflight.reuseKey),
        ])
        const preparedFiles = new Map(cachedFiles)
        for (const file of this.sourceFiles ?? []) preparedFiles.set(file.path, file)
        const verified = await verifiedCachedFiles(this.preflight, preparedFiles)
        throwIfCancelled()
        for (const path of checkpoint?.completedPaths ?? []) {
          if (verified.has(path)) this.completedPaths.add(path)
        }
        for (const path of verified.keys()) this.completedPaths.add(path)
        this.emit()

        let files: SourceFile[]
        if (this.preflight.provider === 'github') {
          const [owner, repo] = this.preflight.repoKey.split('/')
          if (!owner || !repo) throw new Error('GitHub 仓库标识无效。')
          this.setStage('fetch', 'files', this.preflight.candidatePaths.length, true)
          let checkpointQueue = Promise.resolve()
          if (verified.size === this.preflight.candidatePaths.length) {
            files = this.preflight.candidatePaths.map((path) => verified.get(path)!)
            for (const file of files) this.completedPaths.add(file.path)
            this.updateProgress({ completed: files.length, currentPath: null })
          } else {
            files = await fetchGithubSources({
              owner,
              repo,
              commit: this.preflight.repoVersion,
              entries: this.preflight.entries,
              cached: verified,
              signal: this.controller.signal,
              concurrency: 8,
              onProgress: (completed, total, currentPath) => this.updateProgress({ completed, total, currentPath }),
              onFile: async (file) => {
                await saveCachedFile(this.preflight.reuseKey, file)
                if (this.controller.signal.aborted) throw new ContentRequestError('cancelled', '获取已取消。')
                this.completedPaths.add(file.path)
                checkpointQueue = checkpointQueue.then(async () => {
                  await saveImportCheckpoint({
                    jobKey: this.preflight.reuseKey,
                    reuseKey: this.preflight.reuseKey,
                    completedPaths: [...this.completedPaths],
                    updatedAt: new Date().toISOString(),
                  })
                })
                await checkpointQueue
                this.emit()
              },
            })
          }
          this.completeStage('fetch')
        } else {
          const localFiles = this.preflight.localFiles
          if (!localFiles) throw new Error('本地文件夹内容缺失，请重新选择文件夹。')
          this.setStage('fetch', 'files', localFiles.length, true)
          throwIfCancelled()
          files = [...localFiles].sort((a, b) => a.path.localeCompare(b.path))
          for (const file of files) this.completedPaths.add(file.path)
          this.updateProgress({ completed: files.length, currentPath: null })
          this.completeStage('fetch')
        }

        this.setStage('filter', 'files', files.length)
        const actualPaths = files.map((file) => file.path)
        if (actualPaths.length !== this.preflight.candidatePaths.length
          || actualPaths.some((path, index) => path !== this.preflight.candidatePaths[index])) {
          throw new Error('获取结果与预检文件清单不一致，已停止导入。')
        }
        files = await Promise.all(files.map(async (file) => ({
          ...file,
          bytes: new TextEncoder().encode(file.source).byteLength,
          contentHash: await sha256Hex(file.source),
        })))
        throwIfCancelled()
        this.completeStage('filter')

        snapshot = {
          artifactVersion: 1,
          provider: this.preflight.provider,
          repoKey: this.preflight.repoKey,
          repoName: this.preflight.repoName,
          repoUrl: this.preflight.repoUrl,
          repoVersion: this.preflight.repoVersion,
          scopeRoot: this.preflight.scopeRoot,
          scopeHash: this.preflight.scopeHash,
          reuseKey: this.preflight.reuseKey,
          files,
          totalBytes: files.reduce((sum, file) => sum + file.bytes, 0),
          totalLines: files.reduce((sum, file) => sum + countSourceLines(file.source), 0),
          skipped: this.preflight.skipped,
          fetchedAt: new Date().toISOString(),
        }
        await saveImportSource({
          reuseKey: this.preflight.reuseKey,
          repoVersion: this.preflight.repoVersion,
          scopeHash: this.preflight.scopeHash,
          parserConfigHash: this.preflight.parserConfigHash,
          filterHash: this.preflight.filterHash,
          snapshot,
          savedAt: new Date().toISOString(),
        })
        throwIfCancelled()
      }

      if (!analysis) {
        this.setStage('parse', 'files', snapshot.files.length)
        analysis = await getOrAnalyzeImport(this.preflight, snapshot, {
          signal: this.controller.signal,
          onProgress: (completed, total, currentPath, elapsedMs) => {
            this.updateProgress({ completed, total, currentPath, elapsedMs })
          },
        })
        throwIfCancelled()
        this.completeStage('parse')
        this.setStage('structure', 'unknown', 1, true)
        this.completeStage('structure')
      }

      this.setStage('persist', 'unknown', 1, true)
      await saveImportSource({
        reuseKey: this.preflight.reuseKey,
        repoVersion: this.preflight.repoVersion,
        scopeHash: this.preflight.scopeHash,
        parserConfigHash: this.preflight.parserConfigHash,
        filterHash: this.preflight.filterHash,
        snapshot,
        analysis,
        savedAt: new Date().toISOString(),
      })
      await saveImportAnalysis({
        cacheKey: this.preflight.reuseKey,
        repoKey: this.preflight.repoKey,
        repoVersion: this.preflight.repoVersion,
        scopeHash: this.preflight.scopeHash,
        parserConfigHash: this.preflight.parserConfigHash,
        analysisHash: analysis.analysisHash,
        artifact: analysis,
        savedAt: new Date().toISOString(),
      })
      throwIfCancelled()
      await clearImportFileCache(this.preflight.reuseKey)
      throwIfCancelled()
      this.completeStage('persist')
      this.snapshot = { ...this.snapshot, status: 'succeeded', result: snapshot, analysis, resumable: false }
      this.updateProgress({ status: 'succeeded', completed: 1, total: 1, indeterminate: false, currentPath: null })
      return this.snapshot
    } catch (error) {
      const cancelled = this.controller.signal.aborted || errorCode(error) === 'cancelled'
      const importError: ImportJobError = cancelled ? null : {
        code: errorCode(error),
        stage: this.snapshot.progress.stage,
        message: error instanceof Error ? error.message : '导入失败。',
        retryable: isRecoverableNetworkError(error),
        suggestion: errorSuggestion(error),
      }
      this.snapshot = {
        ...this.snapshot,
        status: cancelled ? 'cancelled' : 'failed',
        error: importError,
        resumable: cancelled && this.completedPaths.size > 0,
      }
      this.updateProgress({ status: cancelled ? 'cancelled' : 'failed', currentPath: null })
      return this.snapshot
    } finally {
      this.externalSignal?.removeEventListener('abort', this.onExternalAbort)
      activeJobs.delete(this.preflight.reuseKey)
    }
  }
}

export function startImportJob(request: ImportJobRequest): ImportJobController {
  if (activeJobs.has(request.preflight.reuseKey)) {
    throw new Error('同一仓库版本与范围已有导入任务，请等待完成或取消后重试。')
  }
  const job = new ImportJobControllerImpl(request)
  activeJobs.set(request.preflight.reuseKey, job)
  return job
}

export function hasActiveImport(reuseKey: string): boolean {
  return activeJobs.has(reuseKey)
}
