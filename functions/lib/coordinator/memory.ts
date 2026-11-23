import type { IntentRecord, IntentStore, LockBackend } from './coordinator.ts'

function copy(record: IntentRecord): IntentRecord {
  return { ...record }
}

export class MemoryIntentStore implements IntentStore {
  private readonly records = new Map<string, IntentRecord>()

  load(key: string): Promise<IntentRecord | undefined> {
    const record = this.records.get(key)
    return Promise.resolve(record ? copy(record) : undefined)
  }

  ensurePending(key: string, now: number): Promise<IntentRecord> {
    const existing = this.records.get(key)
    if (existing) return Promise.resolve(copy(existing))

    const record: IntentRecord = {
      key,
      status: 'pending',
      attempts: 1,
      startedAt: now,
      updatedAt: now,
    }
    this.records.set(key, record)
    return Promise.resolve(copy(record))
  }

  markCreated(
    key: string,
    resourceId: string,
    now: number,
  ): Promise<IntentRecord> {
    const existing = this.records.get(key)
    if (!existing) throw new Error(`意图 ${key} 不存在，不能标记已创建`)

    const record: IntentRecord = {
      ...existing,
      status: 'created',
      resourceId,
      updatedAt: now,
    }
    this.records.set(key, record)
    return Promise.resolve(copy(record))
  }

  bumpAttempts(key: string, now: number): Promise<IntentRecord> {
    const existing = this.records.get(key)
    if (!existing) throw new Error(`意图 ${key} 不存在，不能增加尝试次数`)
    if (existing.status !== 'pending') {
      throw new Error(`意图 ${key} 已创建，不能增加尝试次数`)
    }

    const record: IntentRecord = {
      ...existing,
      attempts: existing.attempts + 1,
      updatedAt: now,
    }
    this.records.set(key, record)
    return Promise.resolve(copy(record))
  }
}

export class MemoryLockBackend implements LockBackend {
  private readonly tails = new Map<string, Promise<void>>()

  async withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve()
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const tail = previous.then(() => gate)
    this.tails.set(key, tail)

    await previous
    try {
      return await fn()
    } finally {
      release()
      if (this.tails.get(key) === tail) this.tails.delete(key)
    }
  }
}
