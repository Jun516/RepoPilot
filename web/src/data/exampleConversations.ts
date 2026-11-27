import type { Citation } from '@schema'

// 无 Key 示例问答库契约（V0.3A B3 建契约，B4 填真实数据）。
// 标注 curated-example：内容来自真实工件与源码，不冒充 QCA 或实时 Agent。
// 每条引用带 path/startLine/endLine/anchor/repoVersion，展示前用当前 pack 逐条 checkCitation。

export interface ExampleTurn {
  question: string
  answer: string
  citations: Citation[]
}

export interface ExampleConversation {
  id: string
  repoId: string
  title: string
  turns: ExampleTurn[]
}

// B4 填充：zustand / httpie / fastify / preact 各 ≥2 问，引用对应 repo.commit 的真实源码。
export const EXAMPLE_CONVERSATIONS: ExampleConversation[] = []

export function getExamples(repoId: string): ExampleConversation[] {
  return EXAMPLE_CONVERSATIONS.filter((conversation) => conversation.repoId === repoId)
}