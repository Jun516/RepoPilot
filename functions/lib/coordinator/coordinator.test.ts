import { deepStrictEqual, strictEqual } from 'node:assert/strict'
import { createCoordinator } from './coordinator.ts'
import { MemoryIntentStore, MemoryLockBackend } from './memory.ts'

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error('预期 Promise 拒绝，但实际成功')
}

Deno.test('L12 withLock：直接委托锁后端，同 key 临界区串行', async () => {
  const coordinator = createCoordinator({
    lock: new MemoryLockBackend(),
    intents: new MemoryIntentStore(),
  })
  const gate = deferred()
  const events: string[] = []

  const first = coordinator.withLock('agent', async () => {
    events.push('first:start')
    await gate.promise
    events.push('first:end')
    return 'first'
  })
  const second = coordinator.withLock('agent', () => {
    events.push('second')
    return Promise.resolve('second')
  })

  await Promise.resolve()
  deepStrictEqual(events, ['first:start'])
  gate.resolve()
  strictEqual(await first, 'first')
  strictEqual(await second, 'second')
  deepStrictEqual(events, ['first:start', 'first:end', 'second'])
})

Deno.test('L12 ensure ①：并发首用只产生一套 Agent/Environment/Session', async () => {
  const intents = new MemoryIntentStore()
  const coordinator = createCoordinator({
    lock: new MemoryLockBackend(),
    intents,
  })
  const keys = ['agent', 'environment', 'session'] as const
  const createCalls = new Map<string, number>()
  const probeCalls = new Map<string, number>()

  const pending = keys.flatMap((key) =>
    Array.from({ length: 8 }, () =>
      coordinator.ensure(key, {
        createResource: () => {
          createCalls.set(key, (createCalls.get(key) ?? 0) + 1)
          return Promise.resolve(`${key}-created-1`)
        },
        probeExisting: (probeKey) => {
          probeCalls.set(probeKey, (probeCalls.get(probeKey) ?? 0) + 1)
          return Promise.resolve(undefined)
        },
        now: () => 100,
      }))
  )
  const resourceIds = await Promise.all(pending)

  for (const [index, key] of keys.entries()) {
    strictEqual(createCalls.get(key), 1)
    strictEqual(probeCalls.get(key) ?? 0, 0)
    deepStrictEqual(
      resourceIds.slice(index * 8, index * 8 + 8),
      Array.from({ length: 8 }, () => `${key}-created-1`),
    )
    const record = await intents.load(key)
    strictEqual(record?.status, 'created')
    strictEqual(record?.attempts, 1)
  }
})

Deno.test('L12 ensure ②：丢失响应现场演示——create 仅 1 次并采纳 probe id', async () => {
  const intents = new MemoryIntentStore()
  const coordinator = createCoordinator({
    lock: new MemoryLockBackend(),
    intents,
  })
  const timeout = new Error('fixture：createResource 响应超时')
  timeout.name = 'TimeoutError'
  let createCalls = 0
  let probeCalls = 0
  const dep = {
    createResource: () => {
      createCalls += 1
      return Promise.reject(timeout)
    },
    probeExisting: () => {
      probeCalls += 1
      return Promise.resolve('agent-probed-existing')
    },
    now: () => 200,
  }

  const returnedId = await coordinator.ensure('agent', dep)
  const adoptedAgain = await coordinator.ensure('agent', dep)
  const record = await intents.load('agent')

  strictEqual(returnedId, 'agent-probed-existing')
  strictEqual(adoptedAgain, 'agent-probed-existing')
  strictEqual(createCalls, 1)
  strictEqual(probeCalls, 1)
  strictEqual(record?.status, 'created')
  strictEqual(record?.resourceId, 'agent-probed-existing')
  strictEqual(record?.attempts, 1)
  console.log(
    'L12_LOST_RESPONSE_DEMO',
    JSON.stringify({
      createCalls,
      probeCalls,
      returnedId,
      adoptedResourceId: record?.resourceId,
      attempts: record?.attempts,
    }),
  )
})

Deno.test('L12 ensure ②④：create 抛错且 probe 未命中时原错抛出并释放锁', async () => {
  const intents = new MemoryIntentStore()
  const coordinator = createCoordinator({
    lock: new MemoryLockBackend(),
    intents,
  })
  const createError = new Error('fixture：createResource 失败')
  let createCalls = 0
  let probeCalls = 0

  const error = await rejectionOf(coordinator.ensure('agent', {
    createResource: () => {
      createCalls += 1
      return Promise.reject(createError)
    },
    probeExisting: () => {
      probeCalls += 1
      return Promise.resolve(undefined)
    },
    now: () => 300,
  }))

  strictEqual(error, createError)
  strictEqual(createCalls, 1)
  strictEqual(probeCalls, 1)
  strictEqual((await intents.load('agent'))?.attempts, 1)
  strictEqual(
    await coordinator.withLock('agent', () => Promise.resolve('lock-released')),
    'lock-released',
  )
})

Deno.test('L12 ensure ③：已有 pending 先 probe，命中即采纳且不 bump、不重建', async () => {
  const intents = new MemoryIntentStore()
  await intents.ensurePending('environment', 400)
  const coordinator = createCoordinator({
    lock: new MemoryLockBackend(),
    intents,
  })
  let createCalls = 0
  let probeCalls = 0

  const resourceId = await coordinator.ensure('environment', {
    createResource: () => {
      createCalls += 1
      return Promise.resolve('environment-must-not-create')
    },
    probeExisting: () => {
      probeCalls += 1
      return Promise.resolve('environment-probed-existing')
    },
    now: () => 450,
  })
  const record = await intents.load('environment')

  strictEqual(resourceId, 'environment-probed-existing')
  strictEqual(createCalls, 0)
  strictEqual(probeCalls, 1)
  strictEqual(record?.status, 'created')
  strictEqual(record?.attempts, 1)
  strictEqual(record?.startedAt, 400)
  strictEqual(record?.updatedAt, 450)
})

Deno.test('L12 ensure ③：pending probe 未命中才 bump 后重建，attempts 单调递增', async () => {
  const intents = new MemoryIntentStore()
  const initial = await intents.ensurePending('session', 500)
  const restarted = await intents.bumpAttempts('session', 510)
  const coordinator = createCoordinator({
    lock: new MemoryLockBackend(),
    intents,
  })
  let createCalls = 0
  let probeCalls = 0

  const resourceId = await coordinator.ensure('session', {
    createResource: () => {
      createCalls += 1
      return Promise.resolve('session-recreated')
    },
    probeExisting: () => {
      probeCalls += 1
      return Promise.resolve(undefined)
    },
    now: () => 550,
  })
  const record = await intents.load('session')

  strictEqual(initial.attempts, 1)
  strictEqual(restarted.attempts, 2)
  strictEqual(resourceId, 'session-recreated')
  strictEqual(createCalls, 1)
  strictEqual(probeCalls, 1)
  strictEqual(record?.attempts, 3)
  strictEqual(record?.startedAt, 500)
  strictEqual(record?.updatedAt, 550)
  strictEqual(record?.status, 'created')
})

Deno.test('L12 ensure ④：已有 pending 的 probe 抛错时释放锁且不 bump、不重建', async () => {
  const intents = new MemoryIntentStore()
  await intents.ensurePending('agent', 600)
  await intents.bumpAttempts('agent', 610)
  const coordinator = createCoordinator({
    lock: new MemoryLockBackend(),
    intents,
  })
  const probeError = new Error('fixture：probeExisting 失败')
  let createCalls = 0

  const error = await rejectionOf(coordinator.ensure('agent', {
    createResource: () => {
      createCalls += 1
      return Promise.resolve('agent-must-not-create')
    },
    probeExisting: () => Promise.reject(probeError),
    now: () => 650,
  }))
  const record = await intents.load('agent')

  strictEqual(error, probeError)
  strictEqual(createCalls, 0)
  strictEqual(record?.status, 'pending')
  strictEqual(record?.attempts, 2)
  strictEqual(record?.updatedAt, 610)
  strictEqual(
    await coordinator.withLock('agent', () => Promise.resolve('lock-released')),
    'lock-released',
  )
})
