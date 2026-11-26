import type { IntentRecord, IntentStore, LockBackend } from './coordinator.ts'
import { fail } from '../errors.ts'
import { num, optStr, rows, str, type DbClient, type DbRow } from '../db.ts'

// DB-CONTRACT-V0.3 §7：平台无事务，锁 = lock_lease 单行 CAS，被保护写自带 lease_token。
// unknown / 过期租约一律不删行；释放只置 expires_at。

export interface DbCoordinatorOptions {
  leaseMs?: number
  acquireRetries?: number
  retryDelayMs?: number
  now?: () => number
}

export interface DbCoordinatorDeps {
  lock: LockBackend
  // 当前进程在 withLock(key) 内持有的 fencing token；供被保护写做 CAS 条件。
  currentToken(key: string): number | undefined
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export function createDbLock(db: DbClient, options: DbCoordinatorOptions = {}): DbCoordinatorDeps {
  const leaseMs = options.leaseMs ?? 30_000
  const acquireRetries = options.acquireRetries ?? 50
  const retryDelayMs = options.retryDelayMs ?? 100
  const now = options.now ?? Date.now
  const tokens = new Map<string, number>()

  async function readLease(key: string): Promise<DbRow | undefined> {
    const found = rows(await db.from('lock_lease')
      .select('lock_key,holder,expires_at,fencing_token')
      .eq('lock_key', key).limit(1))
    return found[0]
  }

  async function acquire(key: string): Promise<{ holder: string; token: number }> {
    const holder = crypto.randomUUID()
    for (let attempt = 0; attempt < acquireRetries; attempt++) {
      const expiresAt = new Date(now() + leaseMs).toISOString()
      const inserted = rows(await db.from('lock_lease').insertIfAbsent({
        lock_key: key,
        holder,
        expires_at: expiresAt,
        fencing_token: 1,
        updated_at: new Date(now()).toISOString(),
      }, { onConflict: 'lock_key' }).select('lock_key,holder,fencing_token'))
      if (inserted.length === 1) return { holder, token: 1 }

      const current = await readLease(key)
      if (!current) continue
      if (Date.parse(str(current, 'expires_at')) > now()) {
        await sleep(retryDelayMs)
        continue
      }
      const token = num(current, 'fencing_token') + 1
      // 单条条件更新精确匹配旧值；0 行 = 租约已被取代，重读重试。
      const updated = rows(await db.from('lock_lease').update({
        holder,
        expires_at: expiresAt,
        fencing_token: token,
        updated_at: new Date(now()).toISOString(),
      })
        .eq('lock_key', key)
        .eq('fencing_token', num(current, 'fencing_token'))
        .eq('expires_at', str(current, 'expires_at'))
        .select('lock_key,holder,fencing_token'))
      if (updated.length === 1) return { holder, token }
    }
    fail('lock_busy', 409)
  }

  return {
    currentToken: (key) => tokens.get(key),
    lock: {
      async withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
        const { holder, token } = await acquire(key)
        tokens.set(key, token)
        try {
          return await fn()
        } finally {
          tokens.delete(key)
          // 释放 = 置过期，不删行；0 行 = 已被后继取代，属预期。
          await db.from('lock_lease').update({
            expires_at: new Date(now()).toISOString(),
            updated_at: new Date(now()).toISOString(),
          })
            .eq('lock_key', key)
            .eq('holder', holder)
            .eq('fencing_token', token)
        }
      },
    },
  }
}

export interface ResourceIntentOptions {
  // key = `<scope>:<kind>`；fingerprint 来自服务端可信配置（F3 装配）。
  fingerprints: Record<string, string>
  now?: () => number
}

function parseKey(key: string): { scope: string; kind: string } {
  const match = key.match(/^([A-Za-z0-9_.:-]+):(agent|environment)$/)
  if (!match) fail('invalid_input', 400)
  return { scope: match[1]!, kind: match[2]! }
}

export function createDbResourceIntents(
  db: DbClient,
  deps: DbCoordinatorDeps,
  options: ResourceIntentOptions,
): IntentStore {
  const now = options.now ?? Date.now
  // 契约无 attempts 列：attempts 只在进程内单调，跨重启以 DB 状态对账为准。
  const attempts = new Map<string, number>()

  async function readRow(scope: string, kind: string): Promise<DbRow | undefined> {
    const found = rows(await db.from('resource_binding')
      .select('scope,kind,config_fingerprint,resource_id,pinned_version,intent_state,lease_token,created_at,updated_at')
      .eq('scope', scope).eq('kind', kind).limit(1))
    return found[0]
  }

  function token(key: string): number {
    const current = deps.currentToken(key)
    if (current === undefined) fail('write_conflict', 409)
    return current
  }

  // 取得租约后先把本行 lease_token CAS 到当前 token；之后所有写都带它。
  async function claim(key: string, scope: string, kind: string, row: DbRow): Promise<void> {
    const held = token(key)
    if (num(row, 'lease_token') === held) return
    const updated = rows(await db.from('resource_binding')
      .update({ lease_token: held, updated_at: new Date(now()).toISOString() })
      .eq('scope', scope).eq('kind', kind)
      .eq('lease_token', num(row, 'lease_token'))
      .select('scope,kind'))
    if (updated.length !== 1) fail('write_conflict', 409)
  }

  function toRecord(key: string, row: DbRow): IntentRecord {
    const resourceId = optStr(row, 'resource_id')
    return {
      key,
      status: str(row, 'intent_state') === 'ready' ? 'created' : 'pending',
      ...(resourceId !== undefined ? { resourceId } : {}),
      attempts: attempts.get(key) ?? 1,
      startedAt: Date.parse(str(row, 'created_at')),
      updatedAt: Date.parse(str(row, 'updated_at')),
    }
  }

  function assertFingerprint(key: string, row: DbRow): void {
    const expected = options.fingerprints[key]
    if (expected !== undefined && str(row, 'config_fingerprint') !== expected) {
      // 配置变化必须换绑定；不静默覆盖，交 owner 修复路径。
      fail('resource_config_changed', 409)
    }
  }

  return {
    async load(key) {
      const { scope, kind } = parseKey(key)
      const row = await readRow(scope, kind)
      if (!row) return undefined
      assertFingerprint(key, row)
      return toRecord(key, row)
    },

    async ensurePending(key, at) {
      const { scope, kind } = parseKey(key)
      const fingerprint = options.fingerprints[key]
      if (fingerprint === undefined) fail('ai_not_configured', 503)
      const existing = await readRow(scope, kind)
      if (existing) {
        assertFingerprint(key, existing)
        await claim(key, scope, kind, existing)
        return toRecord(key, existing)
      }
      const inserted = rows(await db.from('resource_binding').insertIfAbsent({
        scope,
        kind,
        config_fingerprint: fingerprint,
        resource_id: null,
        pinned_version: null,
        intent_state: 'pending',
        lease_token: token(key),
        updated_at: new Date(at).toISOString(),
      }, { onConflict: 'scope,kind' }).select('scope,kind,config_fingerprint,resource_id,pinned_version,intent_state,lease_token,created_at,updated_at'))
      if (inserted.length === 1) {
        attempts.set(key, 1)
        return toRecord(key, inserted[0]!)
      }
      const raced = await readRow(scope, kind)
      if (!raced) fail('service_unavailable', 503)
      assertFingerprint(key, raced)
      await claim(key, scope, kind, raced)
      return toRecord(key, raced)
    },

    async markCreated(key, resourceId, at) {
      const { scope, kind } = parseKey(key)
      const row = await readRow(scope, kind)
      if (!row) fail('service_unavailable', 503)
      await claim(key, scope, kind, row)
      const held = token(key)
      const updated = rows(await db.from('resource_binding').update({
        intent_state: 'ready',
        resource_id: resourceId,
        updated_at: new Date(at).toISOString(),
      })
        .eq('scope', scope).eq('kind', kind).eq('lease_token', held)
        .select('scope,kind,config_fingerprint,resource_id,pinned_version,intent_state,lease_token,created_at,updated_at'))
      if (updated.length !== 1) fail('write_conflict', 409)
      return toRecord(key, updated[0]!)
    },

    async bumpAttempts(key, at) {
      const { scope, kind } = parseKey(key)
      const row = await readRow(scope, kind)
      if (!row) fail('service_unavailable', 503)
      await claim(key, scope, kind, row)
      const held = token(key)
      const updated = rows(await db.from('resource_binding').update({
        intent_state: 'creating',
        updated_at: new Date(at).toISOString(),
      })
        .eq('scope', scope).eq('kind', kind).eq('lease_token', held)
        .select('scope,kind,config_fingerprint,resource_id,pinned_version,intent_state,lease_token,created_at,updated_at'))
      if (updated.length !== 1) fail('write_conflict', 409)
      attempts.set(key, (attempts.get(key) ?? 1) + 1)
      return toRecord(key, updated[0]!)
    },
  }
}