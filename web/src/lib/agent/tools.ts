import { createPublicTools, createStructuralTools, ToolNameSchema } from '@repopilot/tools'
import type { LearningRepositoryView } from '@repopilot/repository'
import type { PublicKnowledgePack, ToolContext, ToolResult } from '@schema'
import type { ToolSet } from 'ai'
import { DEFAULT_BUDGET, type AgentToolOutput } from './types'

// 浏览器 Agent 工具适配层（V0.3A B2 + R2）。
// 白名单 = ToolNameSchema 六名字；只读当前仓库/当前版本；无 shell/写文件/任意 URL/数据库。
// 复用 packages/tools 的 createPublicTools（public pack 校验 + 单一核心），答案不进浏览器。
// 工具输出只回 summary + evidence（+error），data 留给程序、不发往模型。
// R2：确定性上下文预算——summary 字符上限 + evidence 条数上限，优先保留 evidence，
// 截断显式标记（不静默丢弃）；只作用于浏览器 Agent 路径，不改 Function 六工具语义与冻结输入 schema。

export const MAX_TOOL_RESULT_CHARS = 6_000
export const MAX_EVIDENCE_ITEMS = 60
const TRUNCATION_MARKER = '\n…[工具结果已按上下文预算截断]'

function budgetOutput(result: ToolResult): AgentToolOutput {
  let summary = result.summary
  let evidence = result.evidence
  let truncated = false
  if (evidence.length > MAX_EVIDENCE_ITEMS) {
    evidence = evidence.slice(0, MAX_EVIDENCE_ITEMS)
    truncated = true
  }
  if (summary.length > MAX_TOOL_RESULT_CHARS) {
    summary = summary.slice(0, MAX_TOOL_RESULT_CHARS)
    truncated = true
  }
  if (truncated) summary += TRUNCATION_MARKER
  return {
    summary,
    evidence,
    ...(truncated ? { truncated: true } : {}),
    ...(result.error ? { error: result.error } : {}),
  }
}

export async function createAgentTools(input: PublicKnowledgePack | LearningRepositoryView): Promise<ToolSet> {
  const { tool } = await import('ai')
  const structural = 'sourceText' in input
  const registry = structural ? createStructuralTools(input) : createPublicTools(input)
  const repoVersion = structural ? input.repo.version : input.repo.commit
  const context: ToolContext = {
    repoVersion,
    budget: { maxToolRounds: DEFAULT_BUDGET.maxToolRounds },
  }

  const entries = ToolNameSchema.options.map((name) => {
    const deterministic = registry[name]
    const adapted = tool({
      description: deterministic.description,
      inputSchema: deterministic.inputSchema,
      execute: async (input): Promise<AgentToolOutput> => {
        const result = await deterministic.execute(input, context)
        return budgetOutput(result)
      },
    })
    return [name, adapted] as const
  })

  return Object.fromEntries(entries) as ToolSet
}