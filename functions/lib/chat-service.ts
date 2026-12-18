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

    // PLAT-SESS-1：改名只动 title，不碰 updated_at（列表按 updated_at 倒序，改名不该让会话跳到最前）。
    async renameConversation(ownerId: string, id: string, title: string): Promise<ConversationRecord> {
      const conversation = await ownedConversation(ownerId, id)
      const cleanTitle = title.trim().slice(0, 200)
      if (!cleanTitle) fail('invalid_input', 400)
      const updated = rows(await db.from('conversation').update({ title: cleanTitle })
        .eq('id', conversation.id).eq('owner_id', ownerId)
        .select('id,owner_id,repo_id,repo_version,title,created_at,updated_at'))
      if (updated.length !== 1) fail('write_conflict', 409)
      return toConversation(updated[0]!)
    },

    // PLAT-SESS-1：硬删除（契约 §4.1 已定顺序：message → session_intent → message_intent → 本行）。
    // 与本轮问答共用同一把会话锁：回复进行中时删除拿不到锁（lock_busy），不会留下孤儿消息。
    // 软删/归档需要 deleted_at 列 → 属未批准的迁移，本版本不做。
    async deleteConversation(ownerId: string, id: string): Promise<void> {
      const conversation = await ownedConversation(ownerId, id)
      await coordinator.withLock(sessionLockKey(ownerId, conversation.id), async () => {
        rows(await db.from('message').delete()
          .eq('conversation_id', conversation.id).eq('owner_id', ownerId).select('id'))
        rows(await db.from('session_intent').delete()
          .eq('app_conversation_id', conversation.id).eq('owner_id', ownerId).select('owner_id'))
        rows(await db.from('message_intent').delete()
          .eq('conversation_id', conversation.id).eq('owner_id', ownerId).select('owner_id'))
        // lock_lease 按契约只置过期、不删行，fencing token 保持单调。
        const removed = rows(await db.from('conversation').delete()
          .eq('id', conversation.id).eq('owner_id', ownerId).select('id'))
        if (removed.length !== 1) fail('write_conflict', 409)
      })
    },

    async listMessages(ownerId: string, conversationId: string): Promise<MessageRecord[]> {
      await ownedConversation(ownerId, conversationId)
      const found = rows(await db.from('message')
        .select('id,conversation_id,request_id,role,content,citations,created_at')
        .eq('conversation_id', conversationId).eq('owner_id', ownerId).limit(200))
      // 链式两次 .order() 到平台只剩后一个生效（线上实测按 uuid 排），会话顺序会整个错乱，
      // 因此按 (created_at, id) 在内存里重排；写入用同一个 stamp()，同秒内以 uuid 稳定决胜。
      return found.map(toMessage)
        .sort((a, b) => (a.createdAt === b.createdAt ? (a.id < b.id ? -1 : 1) : a.createdAt < b.createdAt ? -1 : 1))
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

    // 会话意图：锁内读 → 无则插 pending → **每轮提问换一条新云会话** → CAS ready。
    // 不跨轮复用：实测同一条已跑完一轮的云会话再发 user.message 会被上游 400 拒
    // （官方 client 在非 2xx 时丢弃响应体，原因不可见）。跨轮上下文由 ask-dispatch 注入历史承担。
    // 旧会话的游标对新会话无意义，轮换时一并清空。
    async ensureSession(
      ownerId: string,
      conversation: ConversationRecord,
      bindingRef: string,
      createCloudSession: () => Promise<string>,
    ): Promise<{ cloudSessionId: string }> {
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
        const cloudSessionId = await createCloudSession()
        const held = sessionToken(lockKey)
        const updated = rows(await db.from('session_intent').update({
          cloud_session_id: cloudSessionId,
          last_event_id: null,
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