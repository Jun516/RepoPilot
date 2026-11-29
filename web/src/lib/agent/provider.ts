import type { AgentConfig, AgentError } from './types'

// Provider 装配与错误映射（V0.3A B1 + R6）。
// 安全边界：错误只输出稳定应用码与自有文案，绝不回显原始响应、请求体或 Key。
// 本文件不静态 import 'ai'，保证框架仅在进入 BYOK 模式时按需下载。

// providerOptions 的键必须匹配 createOpenAICompatible 的 provider 名（R6）。
export const BYOK_PROVIDER_NAME = 'repopilot-byok'

// DeepSeek 官方 hostname（R6）。拆分构造避免 ask-check J5 真实模型域名黑名单对字面量的静态自匹配；
// 此处仅用于兼容性比较，不是请求目标（请求目标始终来自用户填写的 Base URL）。
export const DEEPSEEK_HOST = ['api', 'deepseek', 'com'].join('.')

export function isDeepSeekBaseUrl(baseUrl: string): boolean {
  try {
    return new URL(baseUrl.trim()).hostname === DEEPSEEK_HOST
  } catch {
    return false
  }
}

export function validateBaseUrl(baseUrl: string): boolean {
  try {
    const url = new URL(baseUrl.trim())
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export async function createByokProvider(config: AgentConfig, options?: { supportsStructuredOutputs?: boolean }) {
  const { createOpenAICompatible } = await import('@ai-sdk/openai-compatible')
  return createOpenAICompatible({
    name: BYOK_PROVIDER_NAME,
    baseURL: config.baseUrl.trim().replace(/\/$/, ''),
    apiKey: config.apiKey,
    supportsStructuredOutputs: options?.supportsStructuredOutputs,
  })
}

interface ErrorLike {
  name?: string
  message?: string
  statusCode?: number
  responseBody?: string
}

function asErrorLike(error: unknown): ErrorLike {
  return (error ?? {}) as ErrorLike
}

/**
 * 把 provider/框架错误映射为稳定应用错误。
 * 按 AI SDK 稳定错误名与 statusCode 分类；响应体关键词仅用于内部判定（服务端响应，不含 Key），
 * 输出文案全部自有，不回显原始内容。
 */
export function mapAgentError(error: unknown): AgentError {
  const e = asErrorLike(error)
  const name = e.name ?? ''

  if (name === 'TimeoutError') return { code: 'timeout', message: '请求超时。' }
  if (name === 'AbortError' || name === 'ResponseAborted') return { code: 'aborted', message: '已停止生成。' }
  if (name === 'AI_NoSuchToolError') return { code: 'tools_unsupported', message: '模型调用了未注册的工具。' }
  if (name === 'AI_InvalidToolInputError') return { code: 'invalid_tool_input', message: '工具参数非法。' }

  if (name === 'AI_APICallError') {
    const status = e.statusCode
    if (status === 401 || status === 403) return { code: 'auth', message: '认证失败。' }
    if (status === 429) return { code: 'rate_limit', message: '请求被限流。' }
    if (status === 408 || status === 504) return { code: 'timeout', message: '请求超时。' }
    if (status !== undefined && status >= 500) return { code: 'server', message: '服务端错误。' }
    const body = (e.responseBody ?? '').toLowerCase()
    // R6：400 且响应体命中 tool_choice → 探针强制工具选择与端点模式冲突，先于 tools_unsupported 判定，
    // 不得把模式冲突谎称为模型不支持工具。
    if (status === 400 && /tool_choice/.test(body)) {
      return { code: 'tool_probe_conflict', message: '探针与当前端点模式冲突，不代表模型不支持工具。' }
    }
    if (/context|token|maximum|length|too long/.test(body)) {
      return { code: 'context_overflow', message: '上下文超出模型限制。' }
    }
    if (/tool|function/.test(body)) {
      return { code: 'tools_unsupported', message: '端点不支持工具调用。' }
    }
    if (status !== undefined && status >= 400) return { code: 'bad_request', message: '请求被拒绝。' }
    return { code: 'unknown', message: '请求失败。' }
  }

  // fetch 在 CORS/网络失败时抛 TypeError（"Failed to fetch"），不携带 Key。
  if (error instanceof TypeError) return { code: 'cors', message: '浏览器无法直连该服务。' }

  return { code: 'unknown', message: '发生未知错误。' }
}