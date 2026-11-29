import type { ModelMessage } from 'ai'

// BYOK 会话历史 → 模型上下文（V0.3A R1）。
// 仅当前 repoId@commit 会话的历史进入请求；不持久化 Key 或会话。

export interface HistoryMessage {
  role: 'user' | 'assistant'
  text: string
}

export function sessionHistory(messages: HistoryMessage[]): HistoryMessage[] {
  return [...messages]
}

export function toModelMessages(messages: HistoryMessage[]): ModelMessage[] {
  return messages.map((message) => ({ role: message.role, content: message.text }))
}
