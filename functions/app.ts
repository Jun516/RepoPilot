import { ToolNameSchema } from '@repopilot/tools'
import { createCoordinator } from './lib/coordinator/coordinator.ts'
import { createDbLock, createDbResourceIntents } from './lib/coordinator/db.ts'
import { createChatService, type ConversationRecord } from './lib/chat-service.ts'
import { AppError, fail } from './lib/errors.ts'
import { isUuid, type DbClient } from './lib/db.ts'
import { getPublicPack, REPO_IDS, repoSummaries } from './lib/packs.ts'

export interface SiteContext {
  request: Request
  requestId?: string
  user?: { id: string } | null
}

// F3 注入真实 QCA 派发；未注入时 chat 路由稳定 503，不做任何持久化写。
export interface ChatDispatch {
  start(input: {
    ownerId: string
    conversation: ConversationRecord
    requestId: string
    prompt: string
  }): Promise<void>
}

export interface AppDeps {
  db: DbClient
  requireUser: (ctx: SiteContext) => { id: string }
  BackendError: new (code: string, status: number) => Error
  dispatch?: ChatDispatch
  resourceFingerprints?: Record<string, string>
}

export function stripFunctionPrefix(pathname: string): string | undefined {
  const match = pathname.match(/^\/(?:functions\/v1\/)?(?:app|app-d[0-9a-f]{32})(\/.*)?$/)
  if (!match) return undefined
  return match[1] ?? '/'
}

function json(value: unknown, status = 200): Response {
  return Response.json(value, { status, headers: { 'cache-control': 'no-store' } })
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  if (!request.headers.get('content-type')?.startsWith('application/json')) fail('invalid_input', 400)
  const reader = request.body?.getReader()
  if (!reader) fail('invalid_input', 400)
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 16_384) {
        await reader.cancel()
        fail('payload_too_large', 413)
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    const parsed: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) fail('invalid_input', 400)
    return parsed as Record<string, unknown>
  } catch (error) {
    if (error instanceof AppError) throw error
    fail('invalid_input', 400)
  }
}

function requestIdHeader(request: Request): string {
  const value = request.headers.get('idempotency-key')
  if (!isUuid(value)) fail('invalid_input', 400)
  return value
}

export function application(deps: AppDeps) {
  const leases = createDbLock(deps.db)
  const intents = createDbResourceIntents(deps.db, leases, {
    fingerprints: deps.resourceFingerprints ?? {},
  })
  const coordinator = createCoordinator({ lock: leases.lock, intents })
  const service = createChatService({ db: deps.db, coordinator, leases })

  async function route(ctx: SiteContext): Promise<Response> {
    const { request } = ctx
    const url = new URL(request.url)
    const path = stripFunctionPrefix(url.pathname)
    if (path === undefined) fail('not_found', 404)

    if (path === '/api/health' && request.method === 'GET') {
      return json({ ok: true, tools: ToolNameSchema.options, repos: REPO_IDS })
    }
    if (path === '/api/repos' && request.method === 'GET') {
      return json({ repos: repoSummaries() })
    }
    if (path === '/api/pack' && request.method === 'GET') {
      const repoId = url.searchParams.get('repo') ?? ''
      return json(getPublicPack(repoId))
    }

    // 以下路由全部 requireUser；owner 只来自平台 SDK，忽略浏览器提交的任何 owner 字段。
    const user = deps.requireUser(ctx)

    if (path === '/api/conversations' && request.method === 'GET') {
      const repoId = url.searchParams.get('repo') ?? undefined
      const conversations = await service.listConversations(user.id, repoId)
      return json({ conversations })
    }
    if (path === '/api/conversations' && request.method === 'POST') {
      const body = await readJson(request)
      const repoId = body['repoId']
      if (typeof repoId !== 'string' || !REPO_IDS.includes(repoId)) fail('invalid_input', 400)
      const title = body['title']
      if (title !== undefined && (typeof title !== 'string' || title.length > 200)) fail('invalid_input', 400)
      const conversation = await service.createConversation(user.id, repoId, title)
      return json({ conversation }, 201)
    }

    const detail = path.match(/^\/api\/conversations\/([0-9a-f-]{36})(\/messages)?$/)
    if (detail && isUuid(detail[1])) {
      const conversation = await service.getConversation(user.id, detail[1])
      if (!detail[2] && request.method === 'GET') {
        const messages = await service.listMessages(user.id, conversation.id)
        return json({ conversation, messages })
      }
      if (detail[2] === '/messages' && request.method === 'POST') {
        if (!deps.dispatch) fail('chat_not_configured', 503)
        const requestId = requestIdHeader(request)
        const body = await readJson(request)
        const text = body['text']
        if (typeof text !== 'string') fail('invalid_input', 400)
        const begun = await service.beginRequest(user.id, conversation, requestId, text)
        if (begun.kind === 'replay') {
          return json({ requestId, status: begun.deliveryOutcome })
        }
        await deps.dispatch.start({
          ownerId: user.id,
          conversation,
          requestId,
          prompt: text.trim(),
        })
        return json({ requestId, status: 'pending' }, 202)
      }
    }
    fail('not_found', 404)
  }

  return async (ctx: SiteContext): Promise<Response> => {
    try {
      return await route(ctx)
    } catch (error) {
      if (error instanceof AppError) throw new deps.BackendError(error.code, error.status)
      throw error
    }
  }
}