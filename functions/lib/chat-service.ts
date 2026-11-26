import type { Citation } from '@repopilot/schema'
import type { ResourceCoordinator } from './coordinator/coordinator.ts'
import type { DbCoordinatorDeps } from './coordinator/db.ts'
import { fail } from './errors.ts'
import { isUuid, num, optStr, rows, sha256Hex, str, strArray, type DbClient, type DbRow } from './db.ts'
import { getPack } from './packs.ts'

// DB-CONTRACT-V0.3 的 Function 侧读写层。owner 只来自 requireUser；
// 所有用户数据读取带 owner_id 过滤；写子表前先按 (id, owner_id) 确认归属。

export interface ConversationRecord {
  id: string
  ownerId: string
  repoId: string
  repoVersion: string
  title: string
  createdAt: string
  updatedAt: string
}

export interface MessageRecord {
  id: string
  conversationId: string
  requestId: string
  role: 'user' | 'assistant'
  content: string
  citations: Citation[]
  createdAt: string
}

export interface SessionIntentRecord {
  cloudSessionId?: string
  lastEventId?: string
  intentState: string
}

export interface ChatServiceDeps {
  db: DbClient
  coordinator: ResourceCoordinator
  leases: DbCoordinatorDeps
  now?: () => number
}

const DEFAULT_TITLE = '新对话'

function toConversation(row: DbRow): ConversationRecord {
  return {
    id: str(row, 'id'),
    ownerId: str(row, 'owner_id'),
    repoId: str(row, 'repo_id'),
    repoVersion: str(row, 'repo_version'),
    title: str(row, 'title'),
    createdAt: str(row, 'created_at'),
    updatedAt: str(row, 'updated_at'),
  }
}

function toMessage(row: DbRow): MessageRecord {
  const role = str(row, 'role')
  if (role !== 'user' && role !== 'assistant') fail('service_unavailable', 503)
  const raw = row['citations']
  if (!Array.isArray(raw)) fail('service_unavailable', 503)
  return {
    id: str(row, 'id'),
    conversationId: str(row, 'conversation_id'),
    requestId: str(row, 'request_id'),
    role,
    content: str(row, 'content'),
    citations: raw as Citation[],
    createdAt: str(row, 'created_at'),
  }
}

export function createChatService(deps: ChatServiceDeps) {
  const { db, coordinator, leases } = deps
  const now = deps.now ?? Date.now
  const stamp = () => new Date(now()).toISOString()

  async function ownedConversation(ownerId: string, id: string): Promise<ConversationRecord> {
    if (!isUuid(id)) fail('invalid_input', 400)
    const found = rows(await db.from('conversation')
      .select('id,owner_id,repo_id,repo_version,title,created_at,updated_at')
      .eq('id', id).eq('owner_id', ownerId).limit(1))
    if (!found.length) fail('not_found', 404)
    return toConversation(found[0]!)
  }

  function sessionLockKey(ownerId: string, conversationId: string): string {
    return `session:${ownerId}:${conversationId}`
  }

  function sessionToken(lockKey: string): number {
    const token = leases.currentToken(lockKey)
    if (token === undefined) fail('write_conflict', 409)
    return token
  }

  async function readSession(ownerId: string, conversationId: string): Promise<DbRow | undefined> {
    const found = rows(await db.from('session_intent')
      .select('owner_id,app_conversation_id,cloud_session_id,binding_ref,last_event_id,intent_state,lease_token,created_at,updated_at')
      .eq('owner_id', ownerId).eq('app_conversation_id', conversationId).limit(1))
    return found[0]
  }

  async function claimSession(ownerId: string, conversationId: string, lockKey: string, row: DbRow): Promise<void> {
    const held = sessionToken(lockKey)
    if (num(row, 'lease_token') === held) return
    const updated = rows(await db.from('session_intent')
      .update({ lease_token: held, updated_at: stamp() })
      .eq('owner_id', ownerId).eq('app_conversation_id', conversationId)
      .eq('lease_token', num(row, 'lease_token'))
      .select('owner_id,app_conversation_id'))
    if (updated.length !== 1) fail('write_conflict', 409)
  }

  function toSession(row: DbRow): SessionIntentRecord {
    const cloudSessionId = optStr(row, 'cloud_session_id')
    const lastEventId = optStr(row, 'last_event_id')
    return {
      ...(cloudSessionId !== undefined ? { cloudSessionId } : {}),
      ...(lastEventId !== undefined ? { lastEventId } : {}),
      intentState: str(row, 'intent_state'),
    }
  }

  return {
    async listConversations(ownerId: string, repoId?: string): Promise<ConversationRecord[]> {
      let query = db.from('conversation')
        .select('id,owner_id,repo_id,repo_version,title,created_at,updated_at')
        .eq('owner_id', ownerId)
      if (repoId !== undefined) query = query.eq('repo_id', repoId)
      const found = rows(await query.order('updated_at', { ascending: false }).limit(100))
      return found.map(toConversation)
    },

    async createConversation(ownerId: string, repoId: string, title?: string): Promise<ConversationRecord> {
      const pack = getPack(repoId)
      const cleanTitle = (title ?? DEFAULT_TITLE).trim().slice(0, 200) || DEFAULT_TITLE
      const id = crypto.randomUUID()
      const inserted = rows(await db.from('conversation').insert({
        id,
        owner_id: ownerId,
        repo_id: repoId,
        repo_version: pack.repo.commit,
        title: cleanTitle,
        updated_at: stamp(),
      }).select('id,owner_id,repo_id,repo_version,title,created_at,updated_at'))
      if (inserted.length !== 1) fail('service_unavailable', 503)
      return toConversation(inserted[0]!)
    },

    getConversation: ownedConversation,

    async listMessages(ownerId: string, conversationId: string): Promise<MessageRecord[]> {
      await ownedConversation(ownerId, conversationId)
      const found = rows(await db.from('message')
        .select('id,conversation_id,request_id,role,content,citations,created_at')
        .eq('conversation_id', conversationId).eq('owner_id', ownerId)
        .order('created_at', { ascending: true }).order('id', { ascending: true })
        .limit(200))
      return found.map(toMessage)
    },

    // 幂等前置：先插 message_intent（冲突比 fingerprint），再插 user message。
    async beginRequest(
      ownerId: string,
      conversation: ConversationRecord,
      requestId: string,
      text: string,
    ): Promise<{ kind: 'fresh' | 'replay'; deliveryOutcome: string }> {
      if (!isUuid(requestId)) fail('invalid_input', 400)
      const prompt = text.trim()
      if (!prompt || prompt.length > 4000) fail('invalid_input', 400)
      const fingerprint = await sha256Hex(JSON.stringify({
        prompt,
        repoVersion: conversation.repoVersion,
        repoId: conversation.repoId,
      }))
      const inserted = rows(await db.from('message_intent').insertIfAbsent({
        owner_id: ownerId,
        app_request_id: requestId,
        conversation_id: conversation.id,
        fingerprint,
        accepted_event_ids: [],
        delivery_outcome: 'unknown',
        updated_at: stamp(),
      }, { onConflict: 'owner_id,app_request_id' })
        .select('owner_id,app_request_id,fingerprint,delivery_outcome'))
      if (inserted.length === 0) {
        const existing = rows(await db.from('message_intent')
          .select('owner_id,app_request_id,fingerprint,delivery_outcome')
          .eq('owner_id', ownerId).eq('app_request_id', requestId).limit(1))
        if (!existing.length) fail('service_unavailable', 503)
        if (str(existing[0]!, 'fingerprint') !== fingerprint) fail('request_conflict', 409)
        return { kind: 'replay', deliveryOutcome: str(existing[0]!, 'delivery_outcome') }
      }

      rows(await db.from('message').insertIfAbsent({
        id: crypto.randomUUID(),
        owner_id: ownerId,
        conversation_id: conversation.id,
        request_id: requestId,
        role: 'user',
        content: prompt,
        citations: [],
      }, { onConflict: 'conversation_id,request_id,role' }).select('id'))

      const patch: Record<string, unknown> = { updated_at: stamp() }
      if (conversation.title === DEFAULT_TITLE) patch['title'] = prompt.slice(0, 200)
      rows(await db.from('conversation').update(patch)
        .eq('id', conversation.id).eq('owner_id', ownerId).select('id'))
      return { kind: 'fresh', deliveryOutcome: 'unknown' }
    },

    async completeRequest(
      ownerId: string,
      conversation: ConversationRecord,
      requestId: string,
      result: { content: string; citations: Citation[]; acceptedEventIds: string[] },
    ): Promise<void> {
      rows(await db.from('message').insertIfAbsent({
        id: crypto.randomUUID(),
        owner_id: ownerId,
        conversation_id: conversation.id,
        request_id: requestId,
        role: 'assistant',
        content: result.content,
        citations: result.citations,
      }, { onConflict: 'conversation_id,request_id,role' }).select('id'))
      rows(await db.from('message_intent').update({
        delivery_outcome: 'accepted',
        accepted_event_ids: result.acceptedEventIds,
        updated_at: stamp(),
      }).eq('owner_id', ownerId).eq('app_request_id', requestId).select('owner_id'))
      rows(await db.from('conversation').update({ updated_at: stamp() })
        .eq('id', conversation.id).eq('owner_id', ownerId).select('id'))
    },

    // unknown 是合法持久状态；只在拿到 QCA 历史/终态后迁移，不自动重试写。
    async markOutcome(ownerId: string, requestId: string, outcome: 'accepted' | 'rejected' | 'unknown'): Promise<void> {
      rows(await db.from('message_intent').update({ delivery_outcome: outcome, updated_at: stamp() })
        .eq('owner_id', ownerId).eq('app_request_id', requestId).select('owner_id'))
    },

    async readOutcome(ownerId: string, requestId: string): Promise<{ deliveryOutcome: string; acceptedEventIds: string[] } | undefined> {
      const found = rows(await db.from('message_intent')
        .select('owner_id,app_request_id,delivery_outcome,accepted_event_ids')
        .eq('owner_id', ownerId).eq('app_request_id', requestId).limit(1))
      if (!found.length) return undefined
      return {
        deliveryOutcome: str(found[0]!, 'delivery_outcome'),
        acceptedEventIds: strArray(found[0]!, 'accepted_event_ids'),
      }
    },

    // 会话意图：锁内读 → 无则插 pending → 创建云会话由调用方注入 → CAS ready。
    async ensureSession(
      ownerId: string,
      conversation: ConversationRecord,
      bindingRef: string,
      createCloudSession: () => Promise<string>,
    ): Promise<{ cloudSessionId: string; lastEventId?: string }> {
      const lockKey = sessionLockKey(ownerId, conversation.id)
      return await coordinator.withLock(lockKey, async () => {
        let row = await readSession(ownerId, conversation.id)
        if (!row) {
          const inserted = rows(await db.from('session_intent').insertIfAbsent({
            owner_id: ownerId,
            app_conversation_id: conversation.id,
            cloud_session_id: null,
            binding_ref: bindingRef,
            last_event_id: null,
            intent_state: 'pending',
            lease_token: sessionToken(lockKey),
            updated_at: stamp(),
          }, { onConflict: 'owner_id,app_conversation_id' })
            .select('owner_id,app_conversation_id,cloud_session_id,binding_ref,last_event_id,intent_state,lease_token,created_at,updated_at'))
          row = inserted[0] ?? await readSession(ownerId, conversation.id)
          if (!row) fail('service_unavailable', 503)
        }
        await claimSession(ownerId, conversation.id, lockKey, row)
        const existingId = optStr(row, 'cloud_session_id')
        if (str(row, 'intent_state') === 'ready' && existingId !== undefined) {
          const lastEventId = optStr(row, 'last_event_id')
          return { cloudSessionId: existingId, ...(lastEventId !== undefined ? { lastEventId } : {}) }
        }
        // pending / creating / unknown：先对账（调用方 probe），未命中才创建；不删行。
        const cloudSessionId = await createCloudSession()
        const held = sessionToken(lockKey)
        const updated = rows(await db.from('session_intent').update({
          cloud_session_id: cloudSessionId,
          intent_state: 'ready',
          updated_at: stamp(),
        })
          .eq('owner_id', ownerId).eq('app_conversation_id', conversation.id)
          .eq('lease_token', held)
          .select('owner_id,app_conversation_id'))
        if (updated.length !== 1) fail('write_conflict', 409)
        return { cloudSessionId }
      })
    },

    async readSessionIntent(ownerId: string, conversationId: string): Promise<SessionIntentRecord | undefined> {
      const row = await readSession(ownerId, conversationId)
      return row ? toSession(row) : undefined
    },

    // 重连只前进游标，不重置 NULL；CAS 带 lease_token。
    async advanceCursor(ownerId: string, conversationId: string, lastEventId: string): Promise<void> {
      const lockKey = sessionLockKey(ownerId, conversationId)
      await coordinator.withLock(lockKey, async () => {
        const row = await readSession(ownerId, conversationId)
        if (!row) return
        await claimSession(ownerId, conversationId, lockKey, row)
        const held = sessionToken(lockKey)
        rows(await db.from('session_intent').update({ last_event_id: lastEventId, updated_at: stamp() })
          .eq('owner_id', ownerId).eq('app_conversation_id', conversationId)
          .eq('lease_token', held)
          .select('owner_id'))
      })
    },
  }
}

export type ChatService = ReturnType<typeof createChatService>