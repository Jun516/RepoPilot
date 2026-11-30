import { SemanticLayerArtifactSchema, type SemanticLayerArtifact } from '@repopilot/repository'
import { AuditSidecarSchema, type AuditSidecar } from './audit/sidecar'
import {
  type GenerationBatchEvent,
  type GenerationJob,
  type NewGenerationBatchEvent,
} from './types'

const DATABASE_NAME = 'repopilot-semantic-generation'
const DATABASE_VERSION = 2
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
      if (!database.objectStoreNames.contains('jobs')) {
        const store = database.createObjectStore('jobs', { keyPath: 'jobId' })
        store.createIndex('analysisHash', 'analysisHash', { unique: false })
        store.createIndex('updatedAt', 'updatedAt', { unique: false })
      }
      if (!database.objectStoreNames.contains('job_events')) {
        const store = database.createObjectStore('job_events', { keyPath: 'eventKey' })
        store.createIndex('jobId', 'jobId', { unique: false })
        store.createIndex('jobSequence', ['jobId', 'sequence'], { unique: true })
        store.createIndex('cacheKey', 'cacheKey', { unique: false })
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

function generationStorageError(action: string, error: unknown): Error {
  const quota = error && typeof error === 'object'
    && ((error as { name?: string }).name === 'QuotaExceededError'
      || (error as { name?: string }).name === 'NS_ERROR_DOM_QUOTA_REACHED'
      || (error as { code?: number }).code === 22)
  if (quota) return new Error(`${action}失败：本机存储空间不足。请到“我的仓库”删除不再需要的旧记录后重试。`)
  if (error instanceof Error && /schemaVersion|analysisHash|scopeHash|repoVersion|哈希|损坏|校验/.test(error.message)) {
    return new Error(`${action}失败：语义工件版本或哈希校验未通过，未覆盖旧数据。`)
  }
  return new Error(`${action}失败：${error instanceof Error ? error.message : '语义生成缓存操作失败。'}`)
}

export async function getGenerationBatch(cacheKey: string): Promise<unknown | null> {
  const database = await openDatabase()
  const transaction = database.transaction('batches', 'readonly')
  const record = await requestResult<{ cacheKey: string; value: unknown } | undefined>(transaction.objectStore('batches').get(cacheKey))
  return record?.cacheKey === cacheKey ? record.value : null
}

export async function putGenerationBatch(cacheKey: string, value: unknown): Promise<void> {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('batches', 'readwrite')
    transaction.objectStore('batches').put({ cacheKey, value, savedAt: new Date().toISOString() })
    await transactionComplete(transaction)
  } catch (error) {
    throw generationStorageError('写入生成缓存', error)
  }
}

export async function getSemanticSnapshot(analysisHash: string) {
  const database = await openDatabase()
  const transaction = database.transaction('artifacts', 'readonly')
  const values = await requestResult<unknown[]>(transaction.objectStore('artifacts').index('analysisHash').getAll(analysisHash))
  const valid = values.flatMap((value) => {
    const parsed = SemanticLayerArtifactSchema.safeParse(value)
    return parsed.success && parsed.data.analysisHash === analysisHash
      ? [{ semantic: parsed.data, record: value as { auditSidecar?: AuditSidecar } }] : []
  })
  const latest = valid.sort((a, b) => b.semantic.provenance.generatedAt.localeCompare(a.semantic.provenance.generatedAt))[0]
  return { semantic: latest?.semantic ?? null, auditSidecar: latest?.record.auditSidecar }
}

export async function getSemanticArtifact(analysisHash: string): Promise<SemanticLayerArtifact | null> {
  return (await getSemanticSnapshot(analysisHash)).semantic
}

export async function putSemanticArtifact(artifact: SemanticLayerArtifact, sidecar?: AuditSidecar): Promise<void> {
  try {
    const parsed = SemanticLayerArtifactSchema.parse(artifact)
    if (sidecar && (sidecar.analysisHash !== parsed.analysisHash || sidecar.repoVersion !== parsed.repoVersion)) {
      throw new Error('门禁观察与语义工件版本不匹配')
    }
    const incoming = sidecar?.batches.length ? AuditSidecarSchema.parse(sidecar) : undefined
    const database = await openDatabase()
    const transaction = database.transaction('artifacts', 'readwrite')
    const store = transaction.objectStore('artifacts')
    const cacheKey = `semantic:${parsed.analysisHash}`
    const prior = store.get(cacheKey)
    prior.onsuccess = () => {
      let auditSidecar: AuditSidecar | undefined = prior.result?.auditSidecar
      if (incoming) {
        const batches = new Map(auditSidecar?.batches.map(batch => [batch.responseId, batch]))
        for (const batch of incoming.batches) batches.set(batch.responseId, batch)
        auditSidecar = { ...incoming, batches: [...batches.values()] }
      }
      store.put({ ...parsed, cacheKey, auditSidecar })
    }
    await transactionComplete(transaction)
  } catch (error) {
    throw generationStorageError('写入语义工件', error)
  }
}

type StoredGenerationJob = GenerationJob & { analysisHash: string }
const OPEN_JOB_STATUSES: GenerationJob['status'][] = ['running', 'partial', 'failed', 'cancelled']

// 事件与任务快照是本机可持久化诊断信息，绝不允许携带 Key、Authorization 头或原始供应商响应体。
function sanitizePersisted(value: string | undefined): string | undefined {
  if (!value) return value
  return value
    .replace(/Bearer\s+[A-Za-z0-9._~+\/=-]+/gi, 'Bearer [redacted]')
    .replace(/sk-[A-Za-z0-9_-]{6,}/g, '[redacted]')
    .slice(0, 400)
}

function toStoredJob(job: GenerationJob): StoredGenerationJob {
  return {
    ...job,
    analysisHash: job.fingerprint.analysisHash,
    error: job.error ? { ...job.error, message: sanitizePersisted(job.error.message) ?? job.error.message } : undefined,
    missingMaterials: job.missingMaterials.map((item) => ({ ...item, reason: sanitizePersisted(item.reason) ?? item.reason })),
  }
}

function fromStoredJob(record: StoredGenerationJob): GenerationJob {
  const { analysisHash: _ignored, ...job } = record
  return { ...job, missingMaterials: job.missingMaterials ?? [] }
}

export async function putGenerationJob(job: GenerationJob): Promise<void> {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('jobs', 'readwrite')
    transaction.objectStore('jobs').put(toStoredJob(job))
    await transactionComplete(transaction)
  } catch (error) {
    throw generationStorageError('写入生成任务', error)
  }
}

export async function getGenerationJob(jobId: string): Promise<GenerationJob | null> {
  const database = await openDatabase()
  const transaction = database.transaction('jobs', 'readonly')
  const record = await requestResult<StoredGenerationJob | undefined>(transaction.objectStore('jobs').get(jobId))
  return record && record.jobId === jobId ? fromStoredJob(record) : null
}

export async function getLatestOpenGenerationJob(analysisHash: string): Promise<GenerationJob | null> {
  const database = await openDatabase()
  const transaction = database.transaction('jobs', 'readonly')
  const records = await requestResult<StoredGenerationJob[]>(transaction.objectStore('jobs').index('analysisHash').getAll(analysisHash))
  const open = records
    .filter((record) => OPEN_JOB_STATUSES.includes(record.status))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  return open.length > 0 ? fromStoredJob(open[0]!) : null
}

export async function getLatestGenerationJob(analysisHash: string): Promise<GenerationJob | null> {
  const database = await openDatabase()
  const transaction = database.transaction('jobs', 'readonly')
  const records = await requestResult<StoredGenerationJob[]>(transaction.objectStore('jobs').index('analysisHash').getAll(analysisHash))
  const latest = records.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  return latest ? fromStoredJob(latest) : null
}

export async function deleteSemanticArtifactsByAnalysisHash(analysisHash: string): Promise<void> {
  try {
    const database = await openDatabase()
    const transaction = database.transaction(['artifacts', 'jobs', 'job_events'], 'readwrite')
    const artifacts = transaction.objectStore('artifacts')
    const jobs = transaction.objectStore('jobs')
    const events = transaction.objectStore('job_events')
    const completion = transactionComplete(transaction)
    const artifactKeys = artifacts.index('analysisHash').getAllKeys(analysisHash)
    artifactKeys.onsuccess = () => {
      for (const key of artifactKeys.result) artifacts.delete(key)
    }
    const jobKeys = jobs.index('analysisHash').getAllKeys(analysisHash)
    jobKeys.onsuccess = () => {
      for (const key of jobKeys.result) jobs.delete(key)
      for (const jobId of jobKeys.result) {
        const eventKeys = events.index('jobId').getAllKeys(jobId)
        eventKeys.onsuccess = () => {
          for (const key of eventKeys.result) events.delete(key)
        }
      }
    }
    await completion
  } catch (error) {
    throw generationStorageError('删除语义工件与生成日志', error)
  }
}

// 新任务会取代同一结构工件下的旧未完成任务，否则旧检查点会在新一轮完成后重新冒出来。
export async function supersedeOpenGenerationJobs(analysisHash: string, exceptJobId: string): Promise<void> {
  const database = await openDatabase()
  const transaction = database.transaction('jobs', 'readwrite')
  const store = transaction.objectStore('jobs')
  const history: IDBRequest<StoredGenerationJob[]> = store.index('analysisHash').getAll(analysisHash)
  const now = new Date().toISOString()
  history.onsuccess = () => {
    for (const record of history.result) {
      if (record.jobId === exceptJobId || !OPEN_JOB_STATUSES.includes(record.status)) continue
      store.put({ ...record, status: 'cancelled', stopReason: 'cancelled', updatedAt: now, finishedAt: now, error: { code: 'aborted', message: '已被同一仓库的新一次生成任务取代。' } })
    }
  }
  await transactionComplete(transaction)
}

let eventQueue: Promise<unknown> = Promise.resolve()

function serializeEvents<T>(task: () => Promise<T>): Promise<T> {
  const next = eventQueue.then(task, task)
  eventQueue = next.then(() => undefined, () => undefined)
  return next
}

export async function appendGenerationBatchEvent(event: NewGenerationBatchEvent): Promise<GenerationBatchEvent | null> {
  return serializeEvents(async () => {
    const database = await openDatabase()
    const base: Omit<GenerationBatchEvent, 'sequence' | 'eventKey'> = {
      ...event,
      label: sanitizePersisted(event.label) ?? event.label,
      reason: sanitizePersisted(event.reason),
      issues: (event.issues ?? []).map((issue) => sanitizePersisted(issue) ?? issue).slice(0, 12),
    }
    const holder: { value: GenerationBatchEvent | null } = { value: null }
    const transaction = database.transaction('job_events', 'readwrite')
    const store = transaction.objectStore('job_events')
    const history = store.index('jobId').getAll(event.jobId)
    history.onsuccess = () => {
      // 序号在同一事务内取最大值 +1，保证并发批次下严格递增且不重复。
      const sequence = history.result.reduce((max, item) => (item.jobId === event.jobId && item.sequence > max ? item.sequence : max), 0) + 1
      const record: GenerationBatchEvent = { ...base, sequence, eventKey: `${event.jobId}:${sequence}` }
      holder.value = record
      store.put(record)
    }
    try {
      await transactionComplete(transaction)
    } catch (error) {
      const quota = error && typeof error === 'object'
        && ((error as { name?: string }).name === 'QuotaExceededError'
          || (error as { name?: string }).name === 'NS_ERROR_DOM_QUOTA_REACHED'
          || (error as { code?: number }).code === 22)
      if (quota) throw generationStorageError('写入生成事件', error)
      return null
    }
    return holder.value
  })
}

export async function listGenerationBatchEvents(jobId: string): Promise<GenerationBatchEvent[]> {
  const database = await openDatabase()
  const transaction = database.transaction('job_events', 'readonly')
  const records = await requestResult<GenerationBatchEvent[]>(transaction.objectStore('job_events').index('jobId').getAll(jobId))
  return records.filter((record) => record.jobId === jobId).sort((a, b) => a.sequence - b.sequence)
}
