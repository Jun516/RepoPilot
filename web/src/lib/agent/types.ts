import type { Citation } from '@schema'

// BYOK Agent 运行层共享类型（V0.3A B1）。形状依据 docs/ARCHITECTURE.md §2.2，
// 仅客户端使用，不进 packages/schema、不进工件（红线 3）。

export interface AgentConfig {
  baseUrl: string
  apiKey: string
  model: string
}

export type AgentStatus =
  | 'idle'
  | 'testing'
  | 'streaming'
  | 'tool-running'
  | 'stopping'
  | 'done'
  | 'error'

export type ToolCallStatus = 'running' | 'done' | 'error'

export interface ToolCallRecord {
  id: string
  toolName: string
  inputSummary: string
  status: ToolCallStatus
  evidenceIds?: string[]
  errorCode?: string
  truncated?: boolean
}

export interface AgentMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  status: AgentStatus
  citations?: Citation[]
  toolCalls?: ToolCallRecord[]
}

// 工具执行输出约定：summary 给模型读，evidence 给程序校验/展示，error 为稳定失败。
export interface AgentToolOutput {
  summary: string
  evidence?: Citation[]
  error?: { code: string; message: string }
  truncated?: boolean
}

export type AgentErrorCode =
  | 'invalid_base_url'
  | 'missing_config'
  | 'cors'
  | 'auth'
  | 'rate_limit'
  | 'tools_unsupported'
  | 'tool_probe_conflict'
  | 'invalid_tool_input'
  | 'context_overflow'
  | 'timeout'
  | 'aborted'
  | 'server'
  | 'network'
  | 'bad_request'
  | 'unknown'

export interface AgentError {
  code: AgentErrorCode
  message: string
}

export type LimitReached = 'rounds' | 'total-timeout' | 'request-timeout' | 'output-limit' | 'content-filter' | null

export interface AgentRunResult {
  text: string
  toolCalls: ToolCallRecord[]
  citations: Citation[]
  // E 编号 → 引用，供 UI 把 ToolCallRecord.evidenceIds 还原为可校验引用。
  evidence: Record<string, Citation>
  finishReason: string
  stoppedBy: string
  limitReached: LimitReached
  error?: AgentError
}

export interface AgentBudget {
  maxToolRounds: number
  requestTimeoutMs: number
  totalTimeoutMs: number
}

export const DEFAULT_BUDGET: AgentBudget = {
  maxToolRounds: 6,
  requestTimeoutMs: 30_000,
  totalTimeoutMs: 90_000,
}

export const AGENT_ERROR_TEXT: Record<AgentErrorCode, string> = {
  invalid_base_url: 'Base URL 无效，只接受 http(s) 地址。',
  missing_config: '请先填写 Base URL、API Key 与模型名。',
  cors: '浏览器无法直连该服务（CORS 或网络受限）。请确认端点允许跨域 POST 与 Authorization 头。',
  auth: '认证失败（401/403）。请检查 API Key 是否正确、是否有权限。',
  rate_limit: '请求被限流（429）。请稍后重试或降低频率。',
  tools_unsupported: '该模型或端点不支持工具调用。请更换支持 OpenAI 风格 function calling 的模型。',
  tool_probe_conflict: '探针与当前端点模式冲突，不代表模型不支持工具。可直接发起真实问答验证工具调用。',
  invalid_tool_input: '模型给出的工具参数非法，已拒绝执行。可重试或换模型。',
  context_overflow: '上下文超出模型限制。请缩短问题或减少工具结果。',
  timeout: '请求超时。可点击重试。',
  aborted: '已停止生成。',
  server: '服务端错误（5xx）。请稍后重试。',
  network: '网络连接失败。请检查地址与网络。',
  bad_request: '请求被拒绝（400）。请检查模型名与参数。',
  unknown: '发生未知错误。可点击重试。',
}

export function agentErrorText(code: AgentErrorCode | string | undefined): string {
  if (code && code in AGENT_ERROR_TEXT) return AGENT_ERROR_TEXT[code as AgentErrorCode]
  return AGENT_ERROR_TEXT.unknown
}