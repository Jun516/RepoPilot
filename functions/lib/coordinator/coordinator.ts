export type LockBackend = {
  withLock<T>(key: string, fn: () => Promise<T>): Promise<T>
}

export type IntentStatus = 'pending' | 'created'

export type IntentRecord = {
  key: string
  status: IntentStatus
  resourceId?: string
  attempts: number
  startedAt: number
  updatedAt: number
}

export type IntentStore = {
  load(key: string): Promise<IntentRecord | undefined>
  ensurePending(key: string, now: number): Promise<IntentRecord>
  markCreated(
    key: string,
    resourceId: string,
    now: number,
  ): Promise<IntentRecord>
  bumpAttempts(key: string, now: number): Promise<IntentRecord>
}

export type ResourceCoordinator = {
  withLock<T>(key: string, fn: () => Promise<T>): Promise<T>
  ensure(
    key: string,
    dep: {
      createResource: () => Promise<string>
      probeExisting: (key: string) => Promise<string | undefined>
      now: () => number
    },
  ): Promise<string>
}

function createdResourceId(record: IntentRecord): string {
  if (record.status !== 'created' || record.resourceId === undefined) {
    throw new Error(`意图 ${record.key} 缺少已创建资源 id`)
  }
  return record.resourceId
}

export function createCoordinator(
  deps: { lock: LockBackend; intents: IntentStore },
): ResourceCoordinator {
  return {
    withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
      return deps.lock.withLock(key, fn)
    },

    async ensure(key, dep): Promise<string> {
      return await deps.lock.withLock(key, async () => {
        const existing = await deps.intents.load(key)
        if (existing?.status === 'created') {
          return createdResourceId(existing)
        }

        if (existing?.status === 'pending') {
          const probedId = await dep.probeExisting(key)
          if (probedId !== undefined) {
            const adopted = await deps.intents.markCreated(
              key,
              probedId,
              dep.now(),
            )
            return createdResourceId(adopted)
          }
          await deps.intents.bumpAttempts(key, dep.now())
        } else {
          const pending = await deps.intents.ensurePending(key, dep.now())
          if (pending.status === 'created') {
            return createdResourceId(pending)
          }
        }

        let resourceId: string
        try {
          resourceId = await dep.createResource()
        } catch (createError) {
          const probedId = await dep.probeExisting(key)
          if (probedId !== undefined) {
            const adopted = await deps.intents.markCreated(
              key,
              probedId,
              dep.now(),
            )
            return createdResourceId(adopted)
          }
          throw createError
        }

        const created = await deps.intents.markCreated(
          key,
          resourceId,
          dep.now(),
        )
        return createdResourceId(created)
      })
    },
  }
}
