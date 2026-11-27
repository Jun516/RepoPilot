import { createPublicTools, ToolNameSchema } from '@repopilot/tools'
import type { PublicKnowledgePack, ToolContext } from '@schema'
import type { ToolSet } from 'ai'
import { DEFAULT_BUDGET, type AgentToolOutput } from './types'

// 浏览器 Agent 工具适配层（V0.3A B2）。
// 白名单 = ToolNameSchema 六名字；只读当前仓库/当前版本；无 shell/写文件/任意 URL/数据库。
// 复用 packages/tools 的 createPublicTools（public pack 校验 + 单一核心），答案不进浏览器。
// 工具输出只回 summary + evidence（+error），data 留给程序、不发往模型。

export async function createAgentTools(pack: PublicKnowledgePack): Promise<ToolSet> {
  const { tool } = await import('ai')
  const registry = createPublicTools(pack)
  const context: ToolContext = {
    repoVersion: pack.repo.commit,
    budget: { maxToolRounds: DEFAULT_BUDGET.maxToolRounds },
  }

  const entries = ToolNameSchema.options.map((name) => {
    const deterministic = registry[name]
    const adapted = tool({
      description: deterministic.description,
      inputSchema: deterministic.inputSchema,
      execute: async (input): Promise<AgentToolOutput> => {
        const result = await deterministic.execute(input, context)
        return {
          summary: result.summary,
          evidence: result.evidence,
          ...(result.error ? { error: result.error } : {}),
        }
      },
    })
    return [name, adapted] as const
  })

  return Object.fromEntries(entries) as ToolSet
}