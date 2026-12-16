import { checkCitation, type EvidenceIssue } from '@repopilot/evidence'
import type {
  Citation,
  RepoKnowledgePack,
  ToolContext,
  ToolResult,
} from '@repopilot/schema'
import { ToolNameSchema, type ToolRegistry } from '@repopilot/tools'

export const DEFAULT_MAX_DURATION_MS = 60_000
export const DEFAULT_STREAM_TIMEOUT_MS = 10_000
export const DEFAULT_MAX_RECONNECTS = 1

export interface QcaEvent {
  id: string
  type: string
  [key: string]: unknown
}

export interface QcaUserMessageEvent {
  type: 'user.message'
  content: Array<{ type: 'text'; text: string }>
}

export interface QcaCustomToolResultEvent {
  type: 'user.custom_tool_result'
  custom_tool_use_id: string
  /** 官方 send-events 只收 content block 数组，明确不支持字符串：字符串会让任何工具轮整请求 400。 */
  content: Array<{ type: 'text'; text: string }>
}

export type QcaInputEvent = QcaUserMessageEvent | QcaCustomToolResultEvent

export interface QcaStreamRequest {
  sessionId: string
  /** 原 prompt 仅作重连去重护栏；恢复流本身不会再次发送它。 */
  prompt: string
  afterId?: string
  signal: AbortSignal
}

/**
 * 传输适配层由调用方提供。本模块没有 origin、fetch 或凭证，也不会自行联网。
 */
export interface QcaTransport {
  createSession(input: { title: string }): Promise<{ id: string }>
  sendEvents(sessionId: string, events: QcaInputEvent[]): Promise<void>
  getHistory(sessionId: string): Promise<QcaEvent[]>
  streamEvents(request: QcaStreamRequest): AsyncIterable<string>
}

export type CheckCitation = typeof checkCitation

export interface QcaSessionDependencies {
  transport: QcaTransport
  tools: ToolRegistry
  pack: RepoKnowledgePack
  checkCitation?: CheckCitation
  now?: () => number
  maxDurationMs?: number
  streamTimeoutMs?: number
  maxReconnects?: number
}

export type QcaTurnMode = 'new-turn' | 'resume'

export interface QcaRunRequest {
  prompt: string
  context: ToolContext
  sessionId?: string
  title?: string
  /**
   * `resume`（缺省）：本次 prompt 是会话里已存在的那一轮，历史必须逐字认得出它，
   * 否则宁可失败也不重发——这条护栏防的是重复消耗额度。
   * `new-turn`：同一云会话的**新一轮**。历史里没有本次 prompt 是预期，读历史只为
   * 去重与定位游标，不做一致性判定，也不沿用上一轮的文本与终态。
   */
  turnMode?: QcaTurnMode
}

export type QcaDropReason = 'duplicate_event_id' | 'late_after_resume'
export type QcaStopReason =
  | 'max_tool_rounds'
  | 'max_duration_ms'
  | 'stream_timeout'

export interface QcaDroppedFrame {
  eventId: string
  reason: QcaDropReason
}

export interface QcaRunResult {
  sessionId: string
  status: 'completed' | 'timeout' | 'budget_exhausted'
  stopReason?: QcaStopReason
  text: string
  toolRounds: number
  reconnects: number
  droppedFrames: QcaDroppedFrame[]
  evidenceIssues: EvidenceIssue[]
}

interface CustomToolCall {
  id: string
  name: unknown
  input: unknown
}

interface PendingAction {
  eventIds: string[]
}

interface SessionState {
  seenEventIds: Set<string>
  calls: Map<string, CustomToolCall>
  handledCallIds: Set<string>
  countedRoundKeys: Set<string>
  textParts: string[]
  droppedFrames: QcaDroppedFrame[]
  evidenceIssues: EvidenceIssue[]
  pending?: PendingAction
  lastEventId?: string
  promptSeen: boolean
  terminal: boolean
  toolRounds: number
}

/** transport 在超时或响应丢失时抛出此错误，环会先查历史再决定是否恢复。 */
export class QcaTransportTimeoutError extends Error {
  override readonly name = 'QcaTransportTimeoutError'
}

class BudgetStop extends Error {
  constructor(readonly reason: 'max_tool_rounds' | 'max_duration_ms') {
    super(reason)
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

/** 解析一个完整 SSE block；心跳/注释块返回 undefined。 */
export function parseSseBlock(block: string): QcaEvent | undefined {
  let id: string | undefined
  let eventType: string | undefined
  const dataLines: string[] = []

  for (const line of block.split(/\r?\n/)) {
    if (!line || line.startsWith(':')) continue
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '')
    if (field === 'id') id = value
    else if (field === 'event') eventType = value
    else if (field === 'data') dataLines.push(value)
  }

  if (dataLines.length === 0) return undefined
  const parsed: unknown = JSON.parse(dataLines.join('\n'))
  const data = asRecord(parsed)
  if (!data) throw new Error('QCA SSE data 必须是 JSON object')

  const eventId = id ?? (typeof data.id === 'string' ? data.id : undefined)
  const type = eventType ??
    (typeof data.type === 'string' ? data.type : undefined)
  if (!eventId || !type) throw new Error('QCA SSE 缺少事件 id 或 type')
  return { ...data, id: eventId, type }
}

/** 将原始 SSE chunk 流解码为带稳定事件 id 的 QCA 事件。 */
export async function* parseSseStream(
  chunks: AsyncIterable<string>,
): AsyncGenerator<QcaEvent> {
  let buffer = ''
  for await (const chunk of chunks) {
    buffer += chunk
    while (true) {
      const match = /\r?\n\r?\n/.exec(buffer)
      if (!match) break
      const block = buffer.slice(0, match.index)
      buffer = buffer.slice(match.index + match[0].length)
      const event = parseSseBlock(block)
      if (event) yield event
    }
  }
  if (buffer.trim()) {
    const event = parseSseBlock(buffer)
    if (event) yield event
  }
}

function textFromContent(value: unknown): string {
  if (!Array.isArray(value)) return ''
  return value.map((block) => {
    const record = asRecord(block)
    return record?.type === 'text' && typeof record.text === 'string'
      ? record.text
      : ''
  }).join('')
}

function customToolCall(event: QcaEvent): CustomToolCall {
  return { id: event.id, name: event.name, input: event.input }
}

function requiredAction(event: QcaEvent): PendingAction | undefined {
  const stopReason = asRecord(event.stop_reason)
  if (stopReason?.type !== 'requires_action') return undefined
  if (
    !Array.isArray(stopReason.event_ids) ||
    !stopReason.event_ids.every((id): id is string => typeof id === 'string')
  ) {
    throw new Error(`requires_action ${event.id} 缺少有效 event_ids`)
  }
  return { eventIds: [...stopReason.event_ids] }
}

function failure(code: string, message: string): ToolResult {
  return { summary: message, evidence: [], error: { code, message } }
}

async function nextWithTimeout(
  iterator: AsyncIterator<QcaEvent>,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<IteratorResult<QcaEvent>> {
  let timer: ReturnType<typeof setTimeout> | undefined
  let rejectAbort: ((error: Error) => void) | undefined
  const onAbort = () =>
    rejectAbort?.(new QcaTransportTimeoutError('QCA SSE 已中止'))
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new QcaTransportTimeoutError('QCA SSE 读取超时')),
      timeoutMs,
    )
  })
  const aborted = new Promise<never>((_, reject) => {
    rejectAbort = reject
    if (signal.aborted) onAbort()
    else signal.addEventListener('abort', onAbort, { once: true })
  })
  try {
    return await Promise.race([iterator.next(), timeout, aborted])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
    signal.removeEventListener('abort', onAbort)
  }
}

/**
 * 创建单请求 QCA 会话环。三个运行依赖均注入；证据校验缺省为共享包的纯函数。
 */
export function createQcaSessionRunner(dependencies: QcaSessionDependencies) {
  const {
    transport,
    tools,
    pack,
    now = Date.now,
    maxDurationMs = DEFAULT_MAX_DURATION_MS,
    streamTimeoutMs = DEFAULT_STREAM_TIMEOUT_MS,
    maxReconnects = DEFAULT_MAX_RECONNECTS,
  } = dependencies
  const validateCitation = dependencies.checkCitation ?? checkCitation

  if (
    !Number.isFinite(maxDurationMs) || maxDurationMs <= 0 ||
    !Number.isFinite(streamTimeoutMs) || streamTimeoutMs <= 0 ||
    !Number.isInteger(maxReconnects) || maxReconnects < 0
  ) {
    throw new Error('QCA 时长预算必须为正数，maxReconnects 必须为非负整数')
  }

  async function run(request: QcaRunRequest): Promise<QcaRunResult> {
    if (!request.prompt.trim()) throw new Error('QCA prompt 不能为空')
    const startedAt = now()
    const deadline = startedAt + maxDurationMs
    const sessionId = request.sessionId ??
      (await transport.createSession({
        title: request.title ?? 'RepoPilot QCA session',
      })).id
    const state: SessionState = {
      seenEventIds: new Set(),
      calls: new Map(),
      handledCallIds: new Set(),
      countedRoundKeys: new Set(),
      textParts: [],
      droppedFrames: [],
      evidenceIssues: [],
      promptSeen: false,
      terminal: false,
      toolRounds: 0,
    }
    let reconnects = 0
    let needsHistory = request.sessionId !== undefined
    let resumeMode = needsHistory
    // 只有「恢复本轮已发出的 prompt」才做逐字一致性判定；新一轮跳过判定。
    let resumeStrict = request.turnMode !== 'new-turn'
    let needsPrompt = true

    const result = (
      status: QcaRunResult['status'],
      stopReason?: QcaStopReason,
    ): QcaRunResult => ({
      sessionId,
      status,
      stopReason,
      text: state.textParts.join('\n'),
      toolRounds: state.toolRounds,
      reconnects,
      droppedFrames: [...state.droppedFrames],
      evidenceIssues: [...state.evidenceIssues],
    })

    const ensureDuration = () => {
      if (now() >= deadline) throw new BudgetStop('max_duration_ms')
    }

    const acceptEvent = (event: QcaEvent) => {
      state.seenEventIds.add(event.id)
      state.lastEventId = event.id
      if (event.type === 'agent.custom_tool_use') {
        state.calls.set(event.id, customToolCall(event))
      } else if (event.type === 'user.custom_tool_result') {
        if (typeof event.custom_tool_use_id === 'string') {
          state.handledCallIds.add(event.custom_tool_use_id)
        }
      } else if (event.type === 'agent.message') {
        const text = textFromContent(event.content)
        if (text) state.textParts.push(text)
      } else if (event.type === 'user.message') {
        if (textFromContent(event.content) === request.prompt) {
          state.promptSeen = true
        }
      } else if (event.type === 'session.status_idle') {
        const pending = requiredAction(event)
        state.pending = pending
        state.terminal = pending === undefined
      }
    }

    const sendPrompt = async () => {
      await transport.sendEvents(sessionId, [{
        type: 'user.message',
        content: [{ type: 'text', text: request.prompt }],
      }])
      state.promptSeen = true
      needsPrompt = false
    }

    const executeCall = async (
      call: CustomToolCall,
    ): Promise<QcaCustomToolResultEvent> => {
      const parsedName = ToolNameSchema.safeParse(call.name)
      let output: ToolResult
      if (!parsedName.success) {
        output = failure('INVALID_INPUT', 'QCA 请求了未知工具')
      } else {
        const tool = tools[parsedName.data]
        if (!tool) {
          output = failure('INVALID_INPUT', `工具 ${parsedName.data} 未注册`)
        } else {
          try {
            const executed = await tool.execute(call.input, request.context)
            const validated = tool.outputSchema.safeParse(executed)
            output = validated.success ? validated.data as ToolResult : failure(
              'INVALID_TOOL_OUTPUT',
              `工具 ${parsedName.data} 输出未通过契约校验`,
            )
          } catch {
            output = failure(
              'TOOL_EXECUTION_FAILED',
              `工具 ${parsedName.data} 执行失败`,
            )
          }
        }
      }

      const validEvidence: Citation[] = []
      let invalidCitations = 0
      output.evidence.forEach((citation, index) => {
        const issues = validateCitation(
          citation,
          `requires_action.${call.id}.evidence[${index}]`,
          pack,
        )
        if (issues.length > 0) {
          invalidCitations += 1
          state.evidenceIssues.push(...issues)
        } else {
          validEvidence.push(citation)
        }
      })
      const summary = invalidCitations > 0
        ? `${output.summary}\n证据校验：${invalidCitations} 条无效引用未回填。`
        : output.summary

      return {
        type: 'user.custom_tool_result',
        custom_tool_use_id: call.id,
        content: [{ type: 'text', text: JSON.stringify({ summary, evidence: validEvidence }) }],
      }
    }

    const dispatchPending = async () => {
      const pending = state.pending
      if (!pending) return
      const missingIds = pending.eventIds.filter((id) =>
        !state.handledCallIds.has(id)
      )
      if (missingIds.length === 0) {
        state.pending = undefined
        return
      }

      const roundKey = [...pending.eventIds].sort().join('\u0000')
      if (!state.countedRoundKeys.has(roundKey)) {
        if (state.toolRounds >= request.context.budget.maxToolRounds) {
          throw new BudgetStop('max_tool_rounds')
        }
        state.countedRoundKeys.add(roundKey)
        state.toolRounds += 1
      }

      const results: QcaCustomToolResultEvent[] = []
      for (const id of missingIds) {
        ensureDuration()
        const call = state.calls.get(id)
        if (!call) {
          throw new Error(`requires_action 引用了未知 custom_tool_use: ${id}`)
        }
        results.push(await executeCall(call))
      }
      ensureDuration()
      // 同一轮所有结果只回填一次；data 通道不发送给 QCA。
      await transport.sendEvents(sessionId, results)
      for (const id of missingIds) state.handledCallIds.add(id)
      state.pending = undefined
    }

    while (true) {
      let iterator: AsyncIterator<QcaEvent> | undefined
      const controller = new AbortController()
      try {
        ensureDuration()
        if (needsHistory) {
          const history = await transport.getHistory(sessionId)
          for (const event of history) {
            if (!state.seenEventIds.has(event.id)) acceptEvent(event)
          }
          needsHistory = false
          if (resumeStrict) {
            const historyPrompts = history
              .filter((event) => event.type === 'user.message')
              .map((event) => textFromContent(event.content))
            if (!state.promptSeen && historyPrompts.length > 0) {
              throw new Error('恢复会话的 prompt 与历史 user.message 不一致')
            }
            if (state.promptSeen) needsPrompt = false
            if (state.terminal) return result('completed')
            await dispatchPending()
          } else {
            // 历史里的终态、待办与回答属于上一轮：沿用会让本轮直接拿到上一轮文本或空回答。
            state.terminal = false
            state.pending = undefined
            state.textParts.length = 0
            state.evidenceIssues.length = 0
            state.promptSeen = false
          }
        }
        if (needsPrompt) await sendPrompt()
        ensureDuration()

        const chunks = transport.streamEvents({
          sessionId,
          prompt: request.prompt,
          afterId: state.lastEventId,
          signal: controller.signal,
        })
        iterator = parseSseStream(chunks)[Symbol.asyncIterator]()

        while (true) {
          ensureDuration()
          const remainingMs = deadline - now()
          const next = await nextWithTimeout(
            iterator,
            Math.min(streamTimeoutMs, remainingMs),
            controller.signal,
          )
          if (next.done) {
            throw new QcaTransportTimeoutError('QCA SSE 在终态前结束')
          }
          const event = next.value
          if (state.seenEventIds.has(event.id)) {
            state.droppedFrames.push({
              eventId: event.id,
              reason: resumeMode ? 'late_after_resume' : 'duplicate_event_id',
            })
            continue
          }
          acceptEvent(event)
          if (state.pending) await dispatchPending()
          if (state.terminal) return result('completed')
        }
      } catch (error) {
        if (error instanceof BudgetStop) {
          return result('budget_exhausted', error.reason)
        }
        if (!(error instanceof QcaTransportTimeoutError)) throw error
        if (reconnects >= maxReconnects) {
          return result('timeout', 'stream_timeout')
        }
        reconnects += 1
        needsHistory = true
        resumeMode = true
        // 断流后恢复的是本轮已发出的 prompt：改回严格判定，认不出就不重发。
        resumeStrict = true
      } finally {
        controller.abort()
        if (iterator?.return) await iterator.return()
      }
    }
  }

  return { run }
}
