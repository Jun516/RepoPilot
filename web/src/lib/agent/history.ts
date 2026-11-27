import type { ModelMessage } from 'ai'

// BYOK 会话历史 → 模型上下文（V0.3A R1）。
// 历史按明确字符预算确定性裁剪：优先保留最近消息，超出丢弃最旧；单条超预算则截断并显式标记。
// 仅当前 repoId@commit 会话的历史进入请求；不持久化 Key 或会话。

export interface HistoryMessage {
  role: 'user' | 'assistant'
  text: string
}

export const HISTORY_BUDGET_CHARS = 12_000
const TRUNCATION_MARKER = '…[历史已按上下文预算裁剪]'

export function trimHistory(messages: HistoryMessage[], budget: number = HISTORY_BUDGET_CHARS): HistoryMessage[] {
  const kept: HistoryMessage[] = []
  let used = 0
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i]!
    const length = message.text.length
    if (used + length <= budget) {
      kept.unshift(message)
      used += length
    } else if (kept.length === 0) {
      kept.unshift({ role: message.role, text: message.text.slice(0, budget) + TRUNCATION_MARKER })
      break
    } else {
      break
    }
  }
  return kept
}

export function toModelMessages(messages: HistoryMessage[]): ModelMessage[] {
  return messages.map((message) => ({ role: message.role, content: message.text }))
}