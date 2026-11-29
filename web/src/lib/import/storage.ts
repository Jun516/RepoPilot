import { hashRepositoryAnalysis } from '@repopilot/repository'
import { parseAnalysisCacheRecord, type ImportAnalysisCacheRecord } from '../repository/analyzeImport'
import { computeImportReuseKey, computeImportScopeHash } from './preflight'
import type {
  ImportCacheRecord,
  ImportCheckpointRecord,
  ImportFileCacheRecord,
  SourceFile,
} from './types'

const DATABASE_NAME = 'repopilot-imports'
const DATABASE_VERSION = 2
let databasePromise: Promise<IDBDatabase> | null = null

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise
  databasePromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('当前浏览器不支持 IndexedDB，无法保存或恢复导入。'))
      return
    }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains('sources')) database.createObjectStore('sources', { keyPath: 'reuseKey' })
      if (!database.objectStoreNames.contains('checkpoints')) database.createObjectStore('checkpoints', { keyPath: 'jobKey' })
      if (!database.objectStoreNames.contains('files')) {
        const store = database.createObjectStore('files', { keyPath: 'cacheKey' })
        store.createIndex('reuseKey', 'reuseKey', { unique: false })
      }
      if (!database.objectStoreNames.contains('analyses')) database.createObjectStore('analyses', { keyPath: 'cacheKey' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('无法打开本机导入存储，请检查浏览器存储权限。'))
    request.onblocked = () => reject(new Error('本机导入存储被其他页面阻塞，请关闭旧页面后重试。'))
  })
  return databasePromise
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('本机导入存储操作失败。'))
  })
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('本机导入存储事务失败。'))
    transaction.onabort = () => reject(transaction.error ?? new Error('本机导入存储事务已中止。'))
  })
}

function isQuotaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const value = error as { name?: string; code?: number }
  return value.name === 'QuotaExceededError' || value.name === 'NS_ERROR_DOM_QUOTA_REACHED' || value.code === 22
}

export function importStorageError(action: string, error: unknown): Error {
  if (isQuotaError(error)) {
    return new Error(`${action}失败：本机存储空间不足。请到“我的仓库”删除不再需要的旧记录后重试。`)
  }
  if (error instanceof Error && /schemaVersion|analysisHash|scopeHash|repoVersion|parserConfigHash|哈希|损坏|校验/.test(error.message)) {
    return new Error(`${action}失败：本机工件版本或哈希校验未通过。为保护旧数据，未覆盖原记录；请重新导入或恢复有效备份。`)
  }
  return new Error(`${action}失败：${error instanceof Error ? error.message : '本机导入存储操作失败。'}`)
}

function isSourceFile(value: unknown): value is SourceFile {
  if (!value || typeof value !== 'object') return false
  const file = value as Partial<SourceFile>
  return typeof file.path === 'string' && typeof file.source === 'string'
    && typeof file.bytes === 'number' && Number.isFinite(file.bytes)
    && (file.contentHash === undefined || typeof file.contentHash === 'string')
}

function isSnapshotRecord(value: unknown, reuseKey: string): value is ImportCacheRecord {
  if (!value || typeof value !== 'object') return false
  const record = value as Partial<ImportCacheRecord>
  const snapshot = record.snapshot
  return record.reuseKey === reuseKey && typeof record.repoVersion === 'string'
    && typeof record.scopeHash === 'string' && typeof record.parserConfigHash === 'string'
    && typeof record.filterHash === 'string' && typeof record.savedAt === 'string'
    && Boolean(snapshot) && snapshot?.reuseKey === reuseKey
    && snapshot.repoVersion === record.repoVersion && snapshot.scopeHash === record.scopeHash
    && Array.isArray(snapshot.files) && snapshot.files.every(isSourceFile)
}

function sourceContentKey(record: ImportCacheRecord): string {
  return JSON.stringify([
    record.snapshot.repoKey,
    record.snapshot.repoVersion,
    record.snapshot.files.map((file) => [file.path, file.contentHash ?? '']),
  ])
}

async function assertAnalysisRecord(record: ImportAnalysisCacheRecord): Promise<ImportAnalysisCacheRecord> {
  const parsed = parseAnalysisCacheRecord(record)
  if (!parsed) throw new Error('结构工件版本或哈希校验失败。')
  const expectedAnalysisHash = await hashRepositoryAnalysis({
    repoVersion: parsed.artifact.repo.version,
    scopeHash: parsed.artifact.scope.scopeHash,
    configHash: parsed.artifact.generator.configHash,
    files: [...parsed.artifact.files].sort((a, b) => a.path.localeCompare(b.path)).map((file) => ({ path: file.path, contentHash: file.contentHash })),
  })
  if (expectedAnalysisHash !== parsed.analysisHash) throw new Error('结构工件 analysisHash 校验失败。')
  const expectedReuseKey = await computeImportReuseKey({
    repoKey: parsed.repoKey,
    repoVersion: parsed.repoVersion,
    scopeHash: parsed.scopeHash,
    parserConfigHash: parsed.parserConfigHash,
  })
  if (expectedReuseKey !== parsed.cacheKey) throw new Error('导入 reuseKey 校验失败。')
  return parsed
}

async function assertSourceRecord(record: ImportCacheRecord): Promise<ImportCacheRecord> {
  if (!isSnapshotRecord(record, record.reuseKey)) throw new Error('源码快照版本或范围校验失败。')
  if (record.analysis) {
    const parsed = parseAnalysisCacheRecord({
      cacheKey: record.reuseKey,
      repoKey: record.snapshot.repoKey,
      repoVersion: record.repoVersion,
      scopeHash: record.scopeHash,
      parserConfigHash: record.parserConfigHash,
      analysisHash: record.analysis.analysisHash,
      artifact: record.analysis,
      savedAt: record.savedAt,
    })
    if (!parsed) throw new Error('源码快照内的结构工件校验失败。')
  }
  const expectedScopeHash = await computeImportScopeHash({
    scopeRoot: record.snapshot.scopeRoot,
    filterHash: record.filterHash,
    parserConfigHash: record.parserConfigHash,
    entries: record.snapshot.files.map((file) => ({ path: file.path, bytes: file.bytes })),
  })
  if (expectedScopeHash !== record.scopeHash) throw new Error('源码快照 scopeHash 校验失败。')
  return record
}

export async function getImportSource(reuseKey: string): Promise<ImportCacheRecord | null> {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('sources', 'readonly')
    const value = await requestResult<unknown>(transaction.objectStore('sources').get(reuseKey))
    return isSnapshotRecord(value, reuseKey) ? value : null
  } catch (error) {
    throw importStorageError('读取源码快照', error)
  }
}

export async function listImportSources(): Promise<ImportCacheRecord[]> {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('sources', 'readonly')
    const values = await requestResult<unknown[]>(transaction.objectStore('sources').getAll())
    return values.filter((value): value is ImportCacheRecord => Boolean(value)
      && typeof value === 'object'
      && isSnapshotRecord(value, (value as ImportCacheRecord).reuseKey))
      .sort((a, b) => a.snapshot.repoKey.localeCompare(b.snapshot.repoKey)
        || a.repoVersion.localeCompare(b.repoVersion)
        || a.scopeHash.localeCompare(b.scopeHash))
  } catch (error) {
    throw importStorageError('读取本机导入记录', error)
  }
}

export async function saveImportSource(record: ImportCacheRecord): Promise<void> {
  try {
    await assertSourceRecord(record)
    const database = await openDatabase()
    const transaction = database.transaction('sources', 'readwrite')
    transaction.objectStore('sources').put(record)
    await transactionComplete(transaction)
  } catch (error) {
    throw importStorageError('保存源码快照', error)
  }
}

export async function getCachedFiles(reuseKey: string): Promise<Map<string, SourceFile>> {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('files', 'readonly')
    const values = await requestResult<ImportFileCacheRecord[]>(transaction.objectStore('files').index('reuseKey').getAll(reuseKey))
    const files = new Map<string, SourceFile>()
    for (const record of values) {
      if (record.reuseKey === reuseKey && isSourceFile(record.file)) files.set(record.file.path, record.file)
    }
    return files
  } catch (error) {
    throw importStorageError('读取源码缓存', error)
  }
}

export async function saveCachedFile(reuseKey: string, file: SourceFile): Promise<void> {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('files', 'readwrite')
    const record: ImportFileCacheRecord = {
      cacheKey: `${reuseKey}\0${file.path}`,
      reuseKey,
      file,
      savedAt: new Date().toISOString(),
    }
    transaction.objectStore('files').put(record)
    await transactionComplete(transaction)
  } catch (error) {
    throw importStorageError('保存源码缓存', error)
  }
}

export async function getImportCheckpoint(reuseKey: string): Promise<ImportCheckpointRecord | null> {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('checkpoints', 'readonly')
    const value = await requestResult<ImportCheckpointRecord | undefined>(transaction.objectStore('checkpoints').get(reuseKey))
    if (!value || value.reuseKey !== reuseKey || !Array.isArray(value.completedPaths)) return null
    return value
  } catch (error) {
    throw importStorageError('读取导入检查点', error)
  }
}

export async function saveImportCheckpoint(record: ImportCheckpointRecord): Promise<void> {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('checkpoints', 'readwrite')
    transaction.objectStore('checkpoints').put(record)
    await transactionComplete(transaction)
  } catch (error) {
    throw importStorageError('保存导入检查点', error)
  }
}

export async function clearImportFileCache(reuseKey: string): Promise<void> {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('files', 'readwrite')
    const store = transaction.objectStore('files')
    const completion = transactionComplete(transaction)
    const keys = await requestResult<IDBValidKey[]>(store.index('reuseKey').getAllKeys(reuseKey))
    for (const key of keys) store.delete(key)
    await completion
  } catch (error) {
    throw importStorageError('清理源码缓存', error)
  }
}

export async function getImportAnalysis(reuseKey: string): Promise<ImportAnalysisCacheRecord | null> {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('analyses', 'readonly')
    const value = await requestResult<unknown>(transaction.objectStore('analyses').get(reuseKey))
    const record = parseAnalysisCacheRecord(value)
    return record?.cacheKey === reuseKey ? record : null
  } catch (error) {
    throw importStorageError('读取结构工件', error)
  }
}

export async function listImportAnalyses(): Promise<ImportAnalysisCacheRecord[]> {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('analyses', 'readonly')
    const values = await requestResult<unknown[]>(transaction.objectStore('analyses').getAll())
    return values.flatMap((value) => {
      const record = parseAnalysisCacheRecord(value)
      return record ? [record] : []
    }).sort((a, b) => a.repoKey.localeCompare(b.repoKey)
      || a.repoVersion.localeCompare(b.repoVersion)
      || a.scopeHash.localeCompare(b.scopeHash))
  } catch (error) {
    throw importStorageError('读取本机仓库', error)
  }
}

export async function saveImportAnalysis(record: ImportAnalysisCacheRecord): Promise<void> {
  try {
    await assertAnalysisRecord(record)
    const database = await openDatabase()
    const transaction = database.transaction('analyses', 'readwrite')
    transaction.objectStore('analyses').put(record)
    await transactionComplete(transaction)
  } catch (error) {
    throw importStorageError('保存结构工件', error)
  }
}

export async function restoreImportRecord(
  analysisRecord: ImportAnalysisCacheRecord,
  sourceRecord: ImportCacheRecord,
): Promise<void> {
  try {
    await assertAnalysisRecord(analysisRecord)
    await assertSourceRecord(sourceRecord)
    if (sourceRecord.reuseKey !== analysisRecord.cacheKey
      || sourceRecord.repoVersion !== analysisRecord.repoVersion
      || sourceRecord.scopeHash !== analysisRecord.scopeHash
      || sourceRecord.parserConfigHash !== analysisRecord.parserConfigHash
      || sourceRecord.snapshot.repoKey !== analysisRecord.repoKey) {
      throw new Error('源码快照与结构工件身份不一致。')
    }
    const database = await openDatabase()
    const transaction = database.transaction(['sources', 'analyses'], 'readwrite')
    const sources = transaction.objectStore('sources')
    const analyses = transaction.objectStore('analyses')
    const existingAnalysis = analyses.get(analysisRecord.cacheKey)
    const existingSource = sources.get(sourceRecord.reuseKey)
    const completion = transactionComplete(transaction)
    let conflict = false
    existingAnalysis.onsuccess = () => {
      if (existingAnalysis.result !== undefined) {
        conflict = true
        transaction.abort()
        return
      }
      existingSource.onsuccess = () => {
        const current = existingSource.result as ImportCacheRecord | undefined
        if (current) {
          if (!isSnapshotRecord(current, sourceRecord.reuseKey) || sourceContentKey(current) !== sourceContentKey(sourceRecord)) {
            conflict = true
            transaction.abort()
            return
          }
        } else {
          sources.put(sourceRecord)
        }
        analyses.put(analysisRecord)
      }
    }
    await completion
  } catch (error) {
    if (conflict) {
      throw new Error('恢复失败：本机已存在相同仓库版本与范围的记录，未覆盖旧数据。')
    }
    throw importStorageError('恢复仓库', error)
  }
}

export async function deleteImportAnalysis(reuseKey: string): Promise<void> {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('analyses', 'readwrite')
    transaction.objectStore('analyses').delete(reuseKey)
    await transactionComplete(transaction)
  } catch (error) {
    throw importStorageError('删除结构工件', error)
  }
}

export async function deleteImportRecord(reuseKey: string): Promise<{ sourceRetained: boolean }> {
  try {
    const database = await openDatabase()
    const transaction = database.transaction(['analyses', 'sources', 'checkpoints', 'files'], 'readwrite')
    const analyses = transaction.objectStore('analyses')
    const sources = transaction.objectStore('sources')
    const checkpoints = transaction.objectStore('checkpoints')
    const files = transaction.objectStore('files')
    const completion = transactionComplete(transaction)
    const result: { sourceRetained: boolean } = { sourceRetained: false }
    analyses.delete(reuseKey)
    const allSources = sources.getAll()
    allSources.onsuccess = () => {
      const target = (allSources.result as ImportCacheRecord[]).find((record) => record.reuseKey === reuseKey)
      const referencedElsewhere = Boolean(target && (allSources.result as ImportCacheRecord[]).some((record) =>
        record.reuseKey !== reuseKey && sourceContentKey(record) === sourceContentKey(target)))
      result.sourceRetained = referencedElsewhere
      if (referencedElsewhere) return
      sources.delete(reuseKey)
      checkpoints.delete(reuseKey)
      const fileKeys = files.index('reuseKey').getAllKeys(reuseKey)
      fileKeys.onsuccess = () => {
        for (const key of fileKeys.result) files.delete(key)
      }
    }
    await completion
    return result
  } catch (error) {
    throw importStorageError('删除本机导入记录', error)
  }
}
