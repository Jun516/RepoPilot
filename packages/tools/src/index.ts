import {
  PublicKnowledgePackSchema,
  RepoKnowledgePackSchema,
  type PublicKnowledgePack,
  type RepoKnowledgePack,
} from '@repopilot/schema'
import { buildToolRegistry } from './core.ts'
import type { ToolRegistry } from './contracts.ts'

export * from './contracts.ts'
export { createStructuralTools } from './structural.ts'

// Function 侧入口：保留完整 pack 校验（含 challenges.min(1) 与答案字段）。
export function createTools(packInput: RepoKnowledgePack): ToolRegistry {
  return buildToolRegistry(RepoKnowledgePackSchema.parse(packInput))
}

// 浏览器侧入口（V0.3A B2）：只接收 public pack 与已打包源码，校验 PublicKnowledgePackSchema。
// 六工具逻辑与 createTools 共用 buildToolRegistry 一份实现；答案/解析不进浏览器。
export function createPublicTools(packInput: PublicKnowledgePack): ToolRegistry {
  return buildToolRegistry(PublicKnowledgePackSchema.parse(packInput))
}