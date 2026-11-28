import { SemanticLayerArtifactSchema, type SemanticLayerArtifact } from '@repopilot/repository'

const DATABASE_NAME = 'repopilot-semantic-generation'
const DATABASE_VERSION = 1
let databasePromise: Promise<IDBDatabase> | null = null

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise
  databasePromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('当前浏览器不支持 IndexedDB，无法缓存语义生成结果。'))
      return
    }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains('batches')) database.createObjectStore('batches', { keyPath: 'cacheKey' })
      if (!database.objectStoreNames.contains('artifacts')) {
        const store = database.createObjectStore('artifacts', { keyPath: 'cacheKey' })
        store.createIndex('analysisHash', 'analysisHash', { unique: false })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('无法打开语义生成缓存，请检查浏览器存储权限。'))
    request.onblocked = () => reject(new Error('语义生成缓存被其他页面阻塞，请关闭旧页面后重试。'))
  })
  return databasePromise
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('语义生成缓存操作失败。'))
  })
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('语义生成缓存事务失败。'))
    transaction.onabort = () => reject(transaction.error ?? new Error('语义生成缓存事务已中止。'))
  })
}

export async function getGenerationBatch(cacheKey: string): Promise<unknown | null> {
  const database = await openDatabase()
  const transaction = database.transaction('batches', 'readonly')
  const record = await requestResult<{ cacheKey: string; value: unknown } | undefined>(transaction.objectStore('batches').get(cacheKey))
  return record?.cacheKey === cacheKey ? record.value : null
}

export async function putGenerationBatch(cacheKey: string, value: unknown): Promise<void> {
  const database = await openDatabase()
  const transaction = database.transaction('batches', 'readwrite')
  transaction.objectStore('batches').put({ cacheKey, value, savedAt: new Date().toISOString() })
  await transactionComplete(transaction)
}

export async function getSemanticArtifact(analysisHash: string): Promise<SemanticLayerArtifact | null> {
  const database = await openDatabase()
  const transaction = database.transaction('artifacts', 'readonly')
  const values = await requestResult<unknown[]>(transaction.objectStore('artifacts').index('analysisHash').getAll(analysisHash))
  const valid = values.flatMap((value) => {
    const parsed = SemanticLayerArtifactSchema.safeParse(value)
    return parsed.success && parsed.data.analysisHash === analysisHash ? [parsed.data] : []
  })
  return valid.sort((a, b) => b.provenance.generatedAt.localeCompare(a.provenance.generatedAt))[0] ?? null
}

export async function putSemanticArtifact(artifact: SemanticLayerArtifact): Promise<void> {
  const parsed = SemanticLayerArtifactSchema.parse(artifact)
  const database = await openDatabase()
  const transaction = database.transaction('artifacts', 'readwrite')
  transaction.objectStore('artifacts').put({ ...parsed, cacheKey: `semantic:${parsed.analysisHash}` })
  await transactionComplete(transaction)
}
