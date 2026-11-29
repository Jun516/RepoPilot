import { ToolNameSchema } from '@repopilot/tools'
import { createChatHandler } from './official/sse-chat/handler.mjs'
import { createAskDispatch } from './lib/ask-dispatch.ts'
import { createCoordinator } from './lib/coordinator/coordinator.ts'
import { createDbLock, createDbResourceIntents } from './lib/coordinator/db.ts'
import { createChatService } from './lib/chat-service.ts'
import { AppError, fail } from './lib/errors.ts'
import { isUuid, type DbClient } from './lib/db.ts'
import { getPublicPack, REPO_IDS, repoSummaries } from './lib/packs.ts'
import { generateSemanticCandidate } from './lib/semantic-generation.ts'

export interface SiteContext {
  request: Request
  requestId?: string
  user?: { id: string } | null
}

export interface AppDeps {
  db: DbClient
  requireUser: (ctx: SiteContext) => { id: string }
  BackendError: new (code: string, status: number) => Error
}

export function stripFunctionPrefix(pathname: string): string | undefined {
  const match = pathname.match(/^\/(?:functions\/v1\/)?(?:app|app-d[0-9a-f]{32})(\/.*)?$/)
  if (!match) return undefined
  return match[1] ?? '/'
}

function json(value: unknown, status = 200): Response {
  return Response.json(value, { status, headers: { 'cache-control': 'no-store' } })
}

async function readJson(request: Request, maxBytes = 16_384): Promise<Record<string, unknown>> {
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
      if (size > maxBytes) {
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

export function application(deps: AppDeps) {
  const leases = createDbLock(deps.db)
  // 活对象：ask-dispatch 的 ensureConfig 解析定义后填入 fingerprint。
  const fingerprints: Record<string, string> = {}
  const intents = createDbResourceIntents(deps.db, leases, { fingerprints })
  const coordinator = createCoordinator({ lock: leases.lock, intents })
  const service = createChatService({ db: deps.db, coordinator, leases })
  const dispatch = createAskDispatch({ service, coordinator, fingerprints })
  const chat = createChatHandler({ service: dispatch.serviceAdapter })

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

    // 官方 SSE chat handler（零修改复制）：/api/chat/config|conversations|.../messages|events|interrupt。
    // owner 仍只来自 SDK requireUser；handler 内部再做 authorize 谓词。
    if (path.startsWith('/api/chat/')) {
      const user = deps.requireUser(ctx)
      return await chat(request, user)
    }

    // 以下路由全部 requireUser；owner 只来自平台 SDK，忽略浏览器提交的任何 owner 字段。
    const user = deps.requireUser(ctx)

    if (path === '/api/semantic/generate' && request.method === 'POST') {
      const body = await readJson(request, 1_000_000)
      return json(await generateSemanticCandidate(body, request.signal))
    }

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

    const detail = path.match(/^\/api\/conversations\/([0-9a-f-]{36})$/)
    if (detail && isUuid(detail[1]) && request.method === 'GET') {
      const conversation = await service.getConversation(user.id, detail[1])
      const messages = await service.listMessages(user.id, conversation.id)
      return json({ conversation, messages })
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