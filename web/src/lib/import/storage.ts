import { parseAnalysisCacheRecord, type ImportAnalysisCacheRecord } from '../repository/analyzeImport'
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
  return record.reuseKey === reuseKey && typeof record.repoVersion === 'string'
    && typeof record.scopeHash === 'string' && typeof record.parserConfigHash === 'string'
    && typeof record.filterHash === 'string' && typeof record.savedAt === 'string'
    && Boolean(record.snapshot) && record.snapshot?.reuseKey === reuseKey
    && Array.isArray(record.snapshot?.files) && record.snapshot.files.every(isSourceFile)
}

export async function getImportSource(reuseKey: string): Promise<ImportCacheRecord | null> {
  const database = await openDatabase()
  const transaction = database.transaction('sources', 'readonly')
  const value = await requestResult<unknown>(transaction.objectStore('sources').get(reuseKey))
  return isSnapshotRecord(value, reuseKey) ? value : null
}

export async function listImportSources(): Promise<ImportCacheRecord[]> {
  const database = await openDatabase()
  const transaction = database.transaction('sources', 'readonly')
  const values = await requestResult<unknown[]>(transaction.objectStore('sources').getAll())
  return values.filter((value): value is ImportCacheRecord => Boolean(value)
    && typeof value === 'object'
    && isSnapshotRecord(value, (value as ImportCacheRecord).reuseKey))
}

export async function saveImportSource(record: ImportCacheRecord): Promise<void> {
  const database = await openDatabase()
  const transaction = database.transaction('sources', 'readwrite')
  transaction.objectStore('sources').put(record)
  await transactionComplete(transaction)
}

export async function getCachedFiles(reuseKey: string): Promise<Map<string, SourceFile>> {
  const database = await openDatabase()
  const transaction = database.transaction('files', 'readonly')
  const values = await requestResult<ImportFileCacheRecord[]>(transaction.objectStore('files').index('reuseKey').getAll(reuseKey))
  const files = new Map<string, SourceFile>()
  for (const record of values) {
    if (record.reuseKey === reuseKey && isSourceFile(record.file)) files.set(record.file.path, record.file)
  }
  return files
}

export async function saveCachedFile(reuseKey: string, file: SourceFile): Promise<void> {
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
}

export async function getImportCheckpoint(reuseKey: string): Promise<ImportCheckpointRecord | null> {
  const database = await openDatabase()
  const transaction = database.transaction('checkpoints', 'readonly')
  const value = await requestResult<ImportCheckpointRecord | undefined>(transaction.objectStore('checkpoints').get(reuseKey))
  if (!value || value.reuseKey !== reuseKey || !Array.isArray(value.completedPaths)) return null
  return value
}

export async function saveImportCheckpoint(record: ImportCheckpointRecord): Promise<void> {
  const database = await openDatabase()
  const transaction = database.transaction('checkpoints', 'readwrite')
  transaction.objectStore('checkpoints').put(record)
  await transactionComplete(transaction)
}

export async function clearImportFileCache(reuseKey: string): Promise<void> {
  const database = await openDatabase()
  const transaction = database.transaction('files', 'readwrite')
  const store = transaction.objectStore('files')
  const completion = transactionComplete(transaction)
  const keys = await requestResult<IDBValidKey[]>(store.index('reuseKey').getAllKeys(reuseKey))
  for (const key of keys) store.delete(key)
  await completion
}

export async function getImportAnalysis(reuseKey: string): Promise<ImportAnalysisCacheRecord | null> {
  const database = await openDatabase()
  const transaction = database.transaction('analyses', 'readonly')
  const value = await requestResult<unknown>(transaction.objectStore('analyses').get(reuseKey))
  const record = parseAnalysisCacheRecord(value)
  return record?.cacheKey === reuseKey ? record : null
}

export async function saveImportAnalysis(record: ImportAnalysisCacheRecord): Promise<void> {
  const database = await openDatabase()
  const transaction = database.transaction('analyses', 'readwrite')
  transaction.objectStore('analyses').put(record)
  await transactionComplete(transaction)
}

export async function deleteImportAnalysis(reuseKey: string): Promise<void> {
  const database = await openDatabase()
  const transaction = database.transaction('analyses', 'readwrite')
  transaction.objectStore('analyses').delete(reuseKey)
  await transactionComplete(transaction)
}
