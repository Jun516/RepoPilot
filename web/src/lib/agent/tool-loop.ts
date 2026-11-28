import type { ModelMessage, ToolSet } from 'ai'
import type { Citation } from '@schema'
import { createByokProvider, mapAgentError, validateBaseUrl } from './provider'
import {
  DEFAULT_BUDGET,
  type AgentBudget,
  type AgentConfig,
  type AgentError,
  type AgentRunResult,
  type AgentStatus,
  type AgentToolOutput,
  type LimitReached,
  type ToolCallRecord,
} from './types'

// ToolLoopAgent 运行层（V0.3A B1）。
// 工具记录只来自框架真实事件（tool-call / tool-result / tool-error），不伪造模型思考或调用。
// 预算：stopWhen stepCountIs(maxToolRounds)；单请求 stepMs 超时；总运行独立 AbortController。

export interface RunToolLoopOptions {
  config: AgentConfig
  prompt?: string
  messages?: ModelMessage[]
  tools: ToolSet
  instructions: string
  signal?: AbortSignal
  budget?: AgentBudget
  onTextDelta?: (text: string) => void
  onToolCall?: (record: ToolCallRecord) => void
  onStatus?: (status: AgentStatus) => void
}

function summarizeInput(input: unknown): string {
  let raw: string
  try {
    raw = JSON.stringify(input ?? {})
  } catch {
    raw = String(input)
  }
  return raw.length > 160 ? `${raw.slice(0, 157)}…` : raw
}

function citationKey(cite: Citation): string {
  return [cite.path, cite.startLine, cite.endLine, cite.repoVersion, cite.anchor ?? ''].join('|')
}

const EMPTY: AgentRunResult = {
  text: '',
  toolCalls: [],
  citations: [],
  evidence: {},
  finishReason: '',
  stoppedBy: '',
  limitReached: null,
}

export async function runToolLoop(opts: RunToolLoopOptions): Promise<AgentRunResult> {
  const budget = opts.budget ?? DEFAULT_BUDGET
  const { config } = opts

  if (!config.apiKey.trim() || !config.model.trim()) {
    return { ...EMPTY, error: { code: 'missing_config', message: '缺少 Key 或模型名。' } }
  }
  if (!validateBaseUrl(config.baseUrl)) {
    return { ...EMPTY, error: { code: 'invalid_base_url', message: 'Base URL 无效。' } }
  }

  const { ToolLoopAgent, stepCountIs } = await import('ai')
  const provider = await createByokProvider(config)
  const model = provider.chatModel(config.model.trim())

  // 总运行独立 AbortSignal；与外部停止/切仓库信号合并。单请求超时交给 timeout.stepMs。
  const totalController = new AbortController()
  const totalTimer = setTimeout(
    () => totalController.abort(new DOMException(`Total run timeout of ${budget.totalTimeoutMs}ms exceeded`, 'TimeoutError')),
    budget.totalTimeoutMs,
  )
  const signals: AbortSignal[] = [totalController.signal]
  if (opts.signal) signals.push(opts.signal)
  const abortSignal = AbortSignal.any(signals)

  const agent = new ToolLoopAgent({
    model,
    instructions: opts.instructions,
    tools: opts.tools,
    stopWhen: stepCountIs(budget.maxToolRounds),
    maxRetries: 0,
    telemetry: { isEnabled: false },
  })

  const toolCalls = new Map<string, ToolCallRecord>()
  const evidence = new Map<string, Citation>()
  const evidenceIdByKey = new Map<string, string>()
  let evidenceCounter = 0
  let text = ''
  let finishReason = ''
  let stoppedBy = ''
  let limitReached: LimitReached = null
  let runError: AgentError | undefined

  const evidenceIdFor = (cite: Citation): string => {
    const key = citationKey(cite)
    const existing = evidenceIdByKey.get(key)
    if (existing) return existing
    evidenceCounter += 1
    const id = `E${String(evidenceCounter).padStart(2, '0')}`
    evidenceIdByKey.set(key, id)
    evidence.set(id, cite)
    return id
  }

  const upsertTool = (record: ToolCallRecord) => {
    toolCalls.set(record.id, record)
    opts.onToolCall?.(record)
  }

  try {
    const result = await agent.stream({
      ...(opts.messages ? { messages: opts.messages } : { prompt: opts.prompt ?? '' }),
      abortSignal,
      timeout: { stepMs: budget.requestTimeoutMs },
    })
    opts.onStatus?.('streaming')

    for await (const part of result.fullStream) {
      switch (part.type) {
        case 'text-delta':
          text += part.text
          opts.onTextDelta?.(part.text)
          break
        case 'tool-call': {
          upsertTool({
            id: part.toolCallId,
            toolName: part.toolName,
            inputSummary: summarizeInput(part.input),
            status: 'running',
          })
          opts.onStatus?.('tool-running')
          break
        }
        case 'tool-result': {
          const output = (part.output ?? {}) as AgentToolOutput
          const evidenceIds = (output.evidence ?? []).map(evidenceIdFor)
          const prev = toolCalls.get(part.toolCallId)
          upsertTool({
            id: part.toolCallId,
            toolName: part.toolName,
            inputSummary: prev?.inputSummary ?? summarizeInput(part.input),
            status: output.error ? 'error' : 'done',
            evidenceIds,
            ...(output.error ? { errorCode: output.error.code } : {}),
            ...(output.truncated ? { truncated: true } : {}),
          })
          opts.onStatus?.('streaming')
          break
        }
        case 'tool-error': {
          const prev = toolCalls.get(part.toolCallId)
          upsertTool({
            id: part.toolCallId,
            toolName: part.toolName,
            inputSummary: prev?.inputSummary ?? summarizeInput(part.input),
            status: 'error',
            errorCode: mapAgentError(part.error).code,
          })
          break
        }
        case 'finish':
          finishReason = part.finishReason
          stoppedBy = part.stoppedBy ?? ''
          if (finishReason === 'length') limitReached = 'output-limit'
          else if (finishReason === 'content-filter') limitReached = 'content-filter'
          else if (stoppedBy === 'stop-condition') limitReached = 'rounds'
          break
        case 'error':
          runError = mapAgentError(part.error)
          break
        default:
          break
      }
    }
  } catch (err) {
    runError = mapAgentError(err)
  } finally {
    clearTimeout(totalTimer)
  }

  if (opts.signal?.aborted) {
    runError = { code: 'aborted', message: '已停止生成。' }
    limitReached = null
  } else if (totalController.signal.aborted) {
    limitReached = 'total-timeout'
    runError = runError ?? { code: 'timeout', message: '达到总时长上限。' }
  } else if (runError?.code === 'timeout') {
    limitReached = limitReached ?? 'request-timeout'
  }

  return {
    text,
    toolCalls: [...toolCalls.values()],
    citations: [...evidence.values()],
    evidence: Object.fromEntries(evidence),
    finishReason,
    stoppedBy,
    limitReached,
    ...(runError ? { error: runError } : {}),
  }
}