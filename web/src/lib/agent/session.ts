import { z } from 'zod'
import { BYOK_PROVIDER_NAME, createByokProvider, isDeepSeekBaseUrl, mapAgentError, validateBaseUrl } from './provider'
import type { AgentConfig, AgentError } from './types'

// BYOK 配置会话（V0.3A B1）。
// 红线 9：API Key 只存本模块内存，刷新即清除；不进 zustand 持久化、localStorage、URL、日志。

let config: AgentConfig | null = null
const listeners = new Set<() => void>()

export function subscribeConfig(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function getConfigSnapshot(): AgentConfig | null {
  return config
}

function emit() {
  for (const fn of listeners) fn()
}

export function setConfig(next: AgentConfig): void {
  config = { baseUrl: next.baseUrl.trim(), apiKey: next.apiKey, model: next.model.trim() }
  emit()
}

export function clearConfig(): void {
  config = null
  emit()
}

export function isConfigReady(candidate: AgentConfig | null): candidate is AgentConfig {
  return Boolean(
    candidate
    && candidate.apiKey.trim()
    && candidate.model.trim()
    && validateBaseUrl(candidate.baseUrl),
  )
}

export interface ConnectionLevelResult {
  ok: boolean
  error?: AgentError
}

export interface ConnectionTestResult {
  chat: ConnectionLevelResult
  tool: ConnectionLevelResult
}

const TEST_TIMEOUT = { totalMs: 30_000, stepMs: 30_000 }

/**
 * 两级连接测试：
 *  1. 普通聊天成功（连通性 + 认证）；
 *  2. 一次无副作用工具调用成功（Agent 能力）。
 * 任一级失败返回稳定错误码，不泄漏 Key/原始响应；失败不调用 QCA、不自动重试付费请求。
 */
export async function testConnection(candidate: AgentConfig): Promise<ConnectionTestResult> {
  if (!candidate.apiKey.trim() || !candidate.model.trim()) {
    const error: AgentError = { code: 'missing_config', message: '缺少 Key 或模型名。' }
    return { chat: { ok: false, error }, tool: { ok: false, error } }
  }
  if (!validateBaseUrl(candidate.baseUrl)) {
    const error: AgentError = { code: 'invalid_base_url', message: 'Base URL 无效。' }
    return { chat: { ok: false, error }, tool: { ok: false, error } }
  }

  const { ToolLoopAgent, stepCountIs, tool } = await import('ai')
  const provider = await createByokProvider(candidate)
  const model = provider.chatModel(candidate.model.trim())

  let chat: ConnectionLevelResult
  try {
    const agent = new ToolLoopAgent({
      model,
      instructions: 'You are a connectivity probe. Reply with the single word OK.',
      tools: {},
      stopWhen: stepCountIs(1),
      maxRetries: 0,
      telemetry: { isEnabled: false },
    })
    await agent.generate({ prompt: 'ping', timeout: TEST_TIMEOUT })
    chat = { ok: true }
  } catch (err) {
    chat = { ok: false, error: mapAgentError(err) }
  }

  let toolResult: ConnectionLevelResult
  try {
    const probe = tool({
      description: '无副作用的连接探针，仅返回 ok，不读取任何数据。',
      inputSchema: z.object({}),
      execute: async () => ({ summary: 'connection probe ok', evidence: [] }),
    })
    const agent = new ToolLoopAgent({
      model,
      instructions: 'Call the connection_probe tool exactly once, then reply OK.',
      tools: { connection_probe: probe },
      toolChoice: { type: 'tool', toolName: 'connection_probe' },
      stopWhen: stepCountIs(2),
      maxRetries: 0,
      telemetry: { isEnabled: false },
      // R6：仅 DeepSeek 官方 hostname 的第二级无副作用探针透传 thinking disabled，
      // 化解强制 tool_choice 与默认思考模式的 400 冲突；第一级聊天与真实 runToolLoop 不受影响。
      // providerOptions 键必须匹配 provider 名（BYOK_PROVIDER_NAME）。非 DeepSeek 端点不附加。
      ...(isDeepSeekBaseUrl(candidate.baseUrl)
        ? { providerOptions: { [BYOK_PROVIDER_NAME]: { thinking: { type: 'disabled' } } } }
        : {}),
    })
    const result = await agent.generate({ prompt: 'Run the connection probe.', timeout: TEST_TIMEOUT })
    toolResult = result.toolCalls.length > 0
      ? { ok: true }
      : { ok: false, error: { code: 'tools_unsupported', message: '模型未发起工具调用。' } }
  } catch (err) {
    toolResult = { ok: false, error: mapAgentError(err) }
  }

  return { chat, tool: toolResult }
}