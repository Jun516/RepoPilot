import { createPublicTools, createStructuralTools, ToolNameSchema } from '@repopilot/tools'
import type { LearningRepositoryView } from '@repopilot/repository'
import type { ToolContext } from '@schema'
import type { DisplayKnowledgePack } from '../store'
import type { ToolSet } from 'ai'
import { DEFAULT_BUDGET, type AgentToolOutput } from './types'

const toolResultCache = new Map<string, Promise<AgentToolOutput>>()

function cacheHash(text: string): string {
  let value = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 16777619)
  }
  return (value >>> 0).toString(16).padStart(8, '0')
}

function stableCacheValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableCacheValue)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, stableCacheValue(item)]),
    )
  }
  return value
}

function toolCacheKey(
  repositoryIdentity: string,
  semanticIdentity: string,
  name: string,
  input: unknown,
): string {
  return cacheHash(JSON.stringify([repositoryIdentity, semanticIdentity, name, stableCacheValue(input)]))
}

// 浏览器 Agent 工具适配层（V0.3A B2）。
// 白名单 = ToolNameSchema 六名字；只读当前仓库/当前版本；无 shell/写文件/任意 URL/数据库。
// 复用 packages/tools 的 createPublicTools（public pack 校验 + 单一核心），答案不进浏览器。
// 工具输出只回 summary + evidence（+error），data 留给程序、不发往模型。

export async function createAgentTools(input: DisplayKnowledgePack | LearningRepositoryView): Promise<ToolSet> {
  const { tool } = await import('ai')
  const structural = 'sourceText' in input
  const registry = structural ? createStructuralTools(input) : createPublicTools(input)
  const repoVersion = structural ? input.repo.version : input.repo.commit
  const context: ToolContext = {
    repoVersion,
    budget: { maxToolRounds: DEFAULT_BUDGET.maxToolRounds },
  }
  const repositoryIdentity = cacheHash(JSON.stringify(structural
    ? { kind: 'analysis', id: input.repo.id, version: input.repo.version, analysis: input.provenance.analysis }
    : { kind: 'pack', id: `${input.repo.owner}/${input.repo.name}`, version: input.repo.commit }))
  const semanticIdentity = cacheHash(JSON.stringify(structural
    ? { modules: input.modules ?? null, semanticGraph: input.semanticGraph ?? null }
    : { modules: input.modules, graph: input.graph }))

  const entries = ToolNameSchema.options.map((name) => {
    const deterministic = registry[name]
    const adapted = tool({
      description: deterministic.description,
      inputSchema: deterministic.inputSchema,
      execute: async (input): Promise<AgentToolOutput> => {
        const parsedInput = deterministic.inputSchema.safeParse(input)
        const cacheKey = parsedInput.success
          ? toolCacheKey(
              repositoryIdentity,
              name === 'get_module_card' || name === 'get_architecture' ? semanticIdentity : '',
              name,
              parsedInput.data,
            )
          : null
        if (cacheKey) {
          const cached = toolResultCache.get(cacheKey)
          if (cached) {
            try {
              return structuredClone(await cached)
            } catch (error) {
              if (toolResultCache.get(cacheKey) === cached) toolResultCache.delete(cacheKey)
              throw error
            }
          }
        }
        const pending = (async (): Promise<AgentToolOutput> => {
          const result = await deterministic.execute(input, context)
          return {
            summary: result.summary,
            evidence: result.evidence,
            ...(result.error ? { error: result.error } : {}),
          }
        })()
        if (cacheKey) toolResultCache.set(cacheKey, pending)
        try {
          const output = await pending
          if (cacheKey && output.error) toolResultCache.delete(cacheKey)
          return structuredClone(output)
        } catch (error) {
          if (cacheKey) toolResultCache.delete(cacheKey)
          throw error
        }
      },
    })
    return [name, adapted] as const
  })

  return Object.fromEntries(entries) as ToolSet
}