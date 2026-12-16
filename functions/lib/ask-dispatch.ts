import { checkCitation } from '@repopilot/evidence'
import { CitationSchema, type Citation, type RepoKnowledgePack } from '@repopilot/schema'
import { createTools, type ToolRegistry } from '@repopilot/tools'
import { ChatError } from '../official/sse-chat/handler.mjs'
import { createQcaSessionRunner } from './qca-session.ts'
import type { ResourceCoordinator } from './coordinator/coordinator.ts'
import { assertResourceId, buildAskDefinitions, resourceMetadata, type AskDefinitions } from './ask-config.ts'
import type { ChatService, ConversationRecord } from './chat-service.ts'
import { fail } from './errors.ts'
import { getPack } from './packs.ts'
import { createCloudClient, createRealTransport, type CloudClient } from './qca-transport.ts'
import {
  cloudAgentsConfigured,
  CLOUD_AGENTS_ORIGIN,
  MAX_DURATION_MS,
  MAX_RECONNECTS,
  MAX_TOOL_ROUNDS,
  STREAM_TIMEOUT_MS,
} from './server-config.ts'

// 真实 Managed chat 派发：L12 coordinator 确保 Agent/Environment，session_intent 确保云会话，
// L9 环做 dispatch/证据校验/去重/预算；官方 transport 的 delta 帧 tee 给浏览器快照投影。
// 本模块不发起任何本地真实 QCA 调用——只有部署后带平台 PAT 的请求才会走到网络。

interface LiveRun {
  id: string
  ownerId: string
  conversationId: string
  requestId: string
  controller: AbortController
  state: 'running' | 'completed' | 'failed' | 'interrupted'
  errorCode?: string
  drafts: Map<string, string>
  finalText: string
  lastEventId?: string
  acceptedEventIds: string[]
  revision: number
  subscribers: Set<() => void>
}

export interface AskDispatchDeps {
  service: ChatService
  coordinator: ResourceCoordinator
  // 与 createDbResourceIntents 共享的活对象：ensureConfig 后填入。
  fingerprints: Record<string, string>
}

interface SnapshotMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  state: string
}

interface ConversationSnapshot {
  id: string
  title: string
  revision: number
  state: string
  messages: SnapshotMessage[]
  runId?: string
  requestId?: string
}

const chatFail: (code: string) => never = (code) => {
  throw new ChatError(code)
}

export function createAskDispatch(deps: AskDispatchDeps) {
  const { service, coordinator } = deps
  const configured = cloudAgentsConfigured()
  const runs = new Map<string, LiveRun>()
  const toolsCache = new Map<string, ToolRegistry>()
  let configPromise: Promise<{ cloud: CloudClient; definitions: AskDefinitions }> | undefined

  function ensureConfig() {
    configPromise ??= (async () => {
      const definitions = await buildAskDefinitions()
      Object.assign(deps.fingerprints, definitions.fingerprints)
      const cloud = createCloudClient(CLOUD_AGENTS_ORIGIN)
      return { cloud, definitions }
    })()
    return configPromise
  }

  function toolsFor(pack: RepoKnowledgePack): ToolRegistry {
    let registry = toolsCache.get(pack.repo.commit)
    if (!registry) {
      registry = createTools(pack)
      toolsCache.set(pack.repo.commit, registry)
    }
    return registry
  }

  function notify(run: LiveRun): void {
    run.revision += 1
    for (const subscriber of run.subscribers) subscriber()
  }

  function applyDelta(run: LiveRun, event: Record<string, unknown>): void {
    if (event.type === 'event_start') {
      const id = typeof event.id === 'string' ? event.id : typeof event.event_id === 'string' ? event.event_id : undefined
      if (id !== undefined) run.drafts.set(id, '')
    } else if (event.type === 'event_delta') {
      const id = typeof event.event_id === 'string' ? event.event_id : undefined
      const delta = event.delta as Record<string, unknown> | undefined
      const content = delta?.content as Record<string, unknown> | undefined
      if (id !== undefined && content?.type === 'text' && typeof content.text === 'string') {
        run.drafts.set(id, (run.drafts.get(id) ?? '') + content.text)
      }
    } else {
      return
    }
    notify(run)
  }

  function draftText(run: LiveRun): string {
    return [...run.drafts.values()].join('\n').slice(0, 32_000)
  }

  async function ensureResources(cloud: CloudClient, definitions: AskDefinitions): Promise<{ agentId: string; environmentId: string }> {
    async function ensureKind(kind: 'agent' | 'environment'): Promise<string> {
      const key = `site:${kind}`
      const fingerprint = definitions.fingerprints[key]!
      const metadata = resourceMetadata(kind, fingerprint)
      const definition = kind === 'agent' ? definitions.agent : definitions.environment
      return await coordinator.ensure(key, {
        now: Date.now,
        async createResource() {
          const body = { ...definition, metadata: { ...(definition.metadata as Record<string, unknown>), ...metadata } }
          const created = await cloud.request(`/api/v1/cloud/${kind === 'agent' ? 'agents' : 'environments'}`, {
            method: 'POST',
            body,
            ...(kind === 'agent' ? { idempotencyKey: `repopilot-agent-${fingerprint}` } : {}),
          }) as { id?: unknown }
          return assertResourceId(kind, created?.id)
        },
        async probeExisting() {
          const matches = await cloud.findResources(kind === 'agent' ? 'agents' : 'environments', metadata)
          if (matches.length > 1) chatFail('request_conflict')
          return matches[0]?.id
        },
      })
    }
    const environmentId = await ensureKind('environment')
    const agentId = await ensureKind('agent')
    return { agentId, environmentId }
  }

  function parseFinal(text: string, pack: RepoKnowledgePack): { content: string; citations: Citation[] } {
    const match = text.match(/\{[\s\S]*\}/)
    if (match) {
      try {
        const parsed = JSON.parse(match[0]) as { answer?: unknown; citations?: unknown }
        if (typeof parsed.answer === 'string' && Array.isArray(parsed.citations)) {
          const citations: Citation[] = []
          for (const [index, raw] of parsed.citations.entries()) {
            const shaped = CitationSchema.safeParse(raw)
            if (!shaped.success) continue
            if (checkCitation(shaped.data, `dispatch.citations[${index}]`, pack).length === 0) {
              citations.push(shaped.data)
            }
          }
          return { content: parsed.answer.slice(0, 32_000), citations }
        }
      } catch {
        // 非 JSON 终稿：原文投影、零引用，不臆造。
      }
    }
    return { content: text.slice(0, 32_000), citations: [] }
  }

  async function runQca(run: LiveRun, conversation: ConversationRecord, prompt: string, cloud: CloudClient, cloudSessionId: string): Promise<void> {
    const pack = getPack(conversation.repoId)
    const transport = createRealTransport(cloud, {
      onDelta: (event) => applyDelta(run, event),
      onBuffered: (event) => {
        run.lastEventId = event.id
        if (run.acceptedEventIds.length < 500) run.acceptedEventIds.push(event.id)
      },
    }, run.controller.signal)
    const runner = createQcaSessionRunner({
      transport,
      tools: toolsFor(pack),
      pack,
      maxDurationMs: MAX_DURATION_MS,
      streamTimeoutMs: STREAM_TIMEOUT_MS,
      maxReconnects: MAX_RECONNECTS,
    })
    try {
      const result = await runner.run({
        prompt,
        context: { repoVersion: conversation.repoVersion, budget: { maxToolRounds: MAX_TOOL_ROUNDS } },
        sessionId: cloudSessionId,
        title: conversation.title.slice(0, 120),
        // 本轮按「新一轮」处理：跳过逐字历史护栏，也不继承上一轮的终态/待办/文本。
        // 轮换后拿到的通常是空会话，护栏本不会触发；保留 new-turn 是为了轮换失效
        // （写冲突或重启后读到旧 id）时仍能正常出本轮答案而不是整轮失败。
        turnMode: 'new-turn',
      })
      // interrupt 已把 run 置为 interrupted：不再覆盖状态或补写终稿。
      if (run.state !== 'running') return
      if (run.lastEventId !== undefined) {
        await service.advanceCursor(run.ownerId, run.conversationId, run.lastEventId)
      }
      if (result.status === 'completed') {
        const final = parseFinal(result.text, pack)
        run.finalText = final.content
        await service.completeRequest(run.ownerId, conversation, run.requestId, {
          content: final.content,
          citations: final.citations,
          acceptedEventIds: run.acceptedEventIds,
        })
        run.state = 'completed'
      } else {
        // timeout / budget_exhausted：unknown 是合法持久状态，对账后再迁移，不自动重发。
        await service.markOutcome(run.ownerId, run.requestId, 'unknown')
        run.state = 'failed'
        run.errorCode = result.stopReason === 'max_tool_rounds' ? 'ai_budget_exhausted' : 'ai_timeout'
      }
    } catch (error) {
      if (run.state !== 'running') return
      const code = (error as { code?: unknown })?.code
      const outcome = (error as { outcome?: unknown })?.outcome
      await service.markOutcome(run.ownerId, run.requestId, outcome === 'rejected' ? 'rejected' : 'unknown').catch(() => {})
      run.state = 'failed'
      run.errorCode = typeof code === 'string' ? code : 'service_unavailable'
    } finally {
      notify(run)
    }
  }

  // 每轮换一条新云会话（见 chat-service.ensureSession），云端因此不记得上一轮：
  // 多轮上下文只能由 app 侧注入。只喂已落库的用户问题与回答原文，不喂工具输出——
  // 后者体积大且会诱导模型复述，破坏 ask.md 的终稿 JSON 契约。
  const HISTORY_MESSAGES = 12
  const HISTORY_MAX_CHARS = 6_000

  async function composeTurnPrompt(
    ownerId: string,
    conversation: ConversationRecord,
    requestId: string,
    prompt: string,
  ): Promise<string> {
    const persisted = await service.listMessages(ownerId, conversation.id)
    const prior = persisted.filter((message) => message.requestId !== requestId && message.content.trim())
    const turns: string[] = []
    let used = 0
    for (let i = prior.length - 1; i >= 0 && turns.length < HISTORY_MESSAGES; i--) {
      const message = prior[i]!
      const line = `${message.role === 'user' ? '用户' : '助手'}：${message.content.trim()}`
      if (used + line.length > HISTORY_MAX_CHARS) break
      used += line.length
      turns.unshift(line)
    }
    if (turns.length === 0) return prompt
    return `[本轮之前的对话记录，仅用于理解指代，不要复述]\n${turns.join('\n')}\n\n[本轮问题]\n${prompt}`
  }

  async function start(input: { ownerId: string; conversation: ConversationRecord; requestId: string; prompt: string }): Promise<void> {
    if (!configured) chatFail('chat_not_configured')
    const existing = runs.get(input.conversation.id)
    if (existing?.state === 'running') chatFail('conversation_busy')
    const { cloud, definitions } = await ensureConfig()
    const resources = await ensureResources(cloud, definitions)
    const turnPrompt = await composeTurnPrompt(input.ownerId, input.conversation, input.requestId, input.prompt)
    const session = await service.ensureSession(input.ownerId, input.conversation, 'site:agent', async () => {
      const created = await cloud.request('/api/v1/cloud/sessions', {
        method: 'POST',
        body: {
          agent: { type: 'agent', id: resources.agentId },
          environment_id: resources.environmentId,
          title: input.conversation.title.slice(0, 120),
          metadata: { app: 'repopilot', conversation: input.conversation.id },
        },
      }) as { id?: unknown }
      const id = created?.id
      if (typeof id !== 'string' || !/^sess_[A-Za-z0-9_-]+$/.test(id)) fail('service_unavailable', 503)
      return id
    })
    const run: LiveRun = {
      id: crypto.randomUUID(),
      ownerId: input.ownerId,
      conversationId: input.conversation.id,
      requestId: input.requestId,
      controller: new AbortController(),
      state: 'running',
      drafts: new Map(),
      finalText: '',
      acceptedEventIds: [],
      revision: 1,
      subscribers: new Set(),
    }
    runs.set(input.conversation.id, run)
    // 后台执行；HTTP 202 先回，watch 投影进度。发送的是注入历史后的整轮 prompt，
    // 页面与 DB 里存的仍是用户原始问题。
    void runQca(run, input.conversation, turnPrompt, cloud, session.cloudSessionId)
  }

  async function buildSnapshot(ownerId: string, conversation: ConversationRecord): Promise<ConversationSnapshot> {
    const persisted = await service.listMessages(ownerId, conversation.id)
    const messages: SnapshotMessage[] = persisted.slice(-100).map((message) => ({
      id: message.id,
      role: message.role,
      text: message.content.slice(0, 32_000),
      state: 'completed',
    }))
    const run = runs.get(conversation.id)
    let state = 'idle'
    if (run?.state === 'running') {
      state = 'running'
      messages.push({ id: `draft-${run.requestId}`, role: 'assistant', text: draftText(run), state: 'running' })
    } else if (run?.state === 'failed' || run?.state === 'interrupted') {
      state = run.state
      if (!persisted.some((message) => message.requestId === run.requestId && message.role === 'assistant')) {
        messages.push({ id: `draft-${run.requestId}`, role: 'assistant', text: run.finalText, state: run.state })
      }
    } else if (messages.length > 0) {
      state = messages[messages.length - 1]!.role === 'assistant' ? 'completed' : 'pending'
    }
    const revision = run ? run.revision : Date.parse(conversation.updatedAt)
    return {
      id: conversation.id,
      title: conversation.title.slice(0, 120),
      revision: Number.isSafeInteger(revision) && revision >= 0 ? revision : 0,
      state,
      messages: messages.slice(-100),
      ...(run ? { runId: run.id, requestId: run.requestId } : {}),
    }
  }

  function waitForChange(run: LiveRun, signal: AbortSignal, timeoutMs: number): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer)
        run.subscribers.delete(done)
        signal.removeEventListener('abort', done)
        resolve()
      }
      const timer = setTimeout(done, timeoutMs)
      run.subscribers.add(done)
      signal.addEventListener('abort', done, { once: true })
    })
  }

  const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

  async function* watch(ownerId: string, conversationId: string, signal: AbortSignal): AsyncGenerator<ConversationSnapshot> {
    let lastRevision = -1
    while (!signal.aborted) {
      const conversation = await service.getConversation(ownerId, conversationId)
      const snapshot = await buildSnapshot(ownerId, conversation)
      if (snapshot.revision > lastRevision) {
        lastRevision = snapshot.revision
        yield snapshot
      }
      if (['completed', 'failed', 'interrupted'].includes(snapshot.state)) {
        // 官方 handler 只在「非首帧的终态」关流；补一帧保证重连后也能正常收尾。
        yield { ...snapshot, revision: snapshot.revision + 1 }
        return
      }
      const run = runs.get(conversationId)
      if (run?.state === 'running') await waitForChange(run, signal, 1_000)
      else await sleep(1_000)
    }
  }

  // 官方 createChatHandler 的 service 适配面。principal.repoId 由 authorize 从 create URL
  // query 解析（官方 create 命令只带 requestId，不改 handler 本体）。
  const serviceAdapter = {
    async authorize(request: Request, user?: { id: string } | null): Promise<{ id: string; repoId?: string }> {
      if (!user?.id) chatFail('login_required')
      const repoId = new URL(request.url).searchParams.get('repo') ?? undefined
      return { id: user.id, repoId }
    },
    info() {
      return { mode: 'live' as const, persistence: 'sites-function-backend' }
    },
    async list(principal: { id: string }) {
      const conversations = await service.listConversations(principal.id)
      return conversations.map((conversation) => ({
        id: conversation.id,
        title: conversation.title.slice(0, 120),
        revision: Date.parse(conversation.updatedAt),
        state: 'idle',
        messages: [],
      }))
    },
    async create(principal: { id: string; repoId?: string }, _command: { requestId: string }) {
      const repoId = principal.repoId
      if (typeof repoId !== 'string') chatFail('invalid_request')
      try {
        const conversation = await service.createConversation(principal.id, repoId)
        return await buildSnapshot(principal.id, conversation)
      } catch (error) {
        throw asChatError(error)
      }
    },
    async get(principal: { id: string }, id: string) {
      try {
        const conversation = await service.getConversation(principal.id, id)
        return await buildSnapshot(principal.id, conversation)
      } catch (error) {
        throw asChatError(error)
      }
    },
    async send(principal: { id: string }, id: string, command: { requestId: string; text: string }, _request: Request) {
      try {
        const conversation = await service.getConversation(principal.id, id)
        if (!configured) chatFail('chat_not_configured')
        const begun = await service.beginRequest(principal.id, conversation, command.requestId, command.text)
        if (begun.kind === 'fresh') {
          await start({ ownerId: principal.id, conversation, requestId: command.requestId, prompt: command.text.trim() })
        }
        return await buildSnapshot(principal.id, conversation)
      } catch (error) {
        throw asChatError(error)
      }
    },
    async interrupt(principal: { id: string }, id: string, command: { requestId: string; runId: string }) {
      try {
        const conversation = await service.getConversation(principal.id, id)
        const run = runs.get(id)
        if (run && run.id === command.runId && run.state === 'running') {
          run.controller.abort()
          run.state = 'interrupted'
          await service.markOutcome(principal.id, run.requestId, 'unknown')
          notify(run)
        }
        return await buildSnapshot(principal.id, conversation)
      } catch (error) {
        throw asChatError(error)
      }
    },
    async *watch(principal: { id: string }, id: string, options: { signal: AbortSignal }) {
      yield* watch(principal.id, id, options.signal)
    },
  }

  return { configured, start, serviceAdapter }
}

// AppError/未知异常 → 官方 handler 可识别的稳定码；provider 原文不出边界。
// 官方 snapshot/handler 只认 codes 表里的 10 个码（表外一律塌成 service_unavailable），
// 所以 ai_* 这类「重试也不会变好」的失败必须映射进官方词表才看得见。
const CHAT_CODE_MAP: Record<string, string> = {
  invalid_input: 'invalid_request',
  lock_busy: 'conversation_busy',
  ai_not_configured: 'chat_not_configured',
  ai_configuration_invalid: 'chat_not_configured',
  ai_access_denied: 'forbidden',
  ai_request_invalid: 'invalid_request',
}

function asChatError(error: unknown): unknown {
  if (error instanceof ChatError) return error
  const code = (error as { code?: unknown })?.code
  if (typeof code === 'string' && [
    'invalid_input', 'not_found', 'payload_too_large', 'request_conflict',
    'conversation_busy', 'chat_not_configured', 'lock_busy',
    'ai_not_configured', 'ai_configuration_invalid', 'ai_access_denied', 'ai_request_invalid',
  ].includes(code)) {
    return new ChatError(CHAT_CODE_MAP[code] ?? code)
  }
  return new ChatError('service_unavailable')
}

export type AskDispatch = ReturnType<typeof createAskDispatch>