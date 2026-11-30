import { z } from 'zod'
import {
  CitationSchema,
  DepEdgeSchema,
  GraphEdgeSchema,
  ModuleCardSchema,
  ModuleLayerSchema,
  RepoSymbolSchema,
  ToolResultSchema,
  type RepoKnowledgePack,
  type ToolContext,
  type ToolResult,
} from '@repopilot/schema'

// 六工具只读核心所需的结构子集：不含 challenges，故完整 pack 与 public pack 都可传入。
// 浏览器入口据此复用同一份工具逻辑，答案/解析永不进入工具层（红线 6 / B2）。
export const ToolSymbolSchema = RepoSymbolSchema.extend({
  kind: z.enum(['function', 'class', 'interface', 'type', 'const', 'variable', 'method']),
})
export type ToolSymbol = z.infer<typeof ToolSymbolSchema>

export type ToolPack = Pick<RepoKnowledgePack, 'repo' | 'files' | 'depEdges' | 'modules' | 'graph' | 'source'> & {
  symbols: ToolSymbol[]
}

export const ToolNameSchema = z.enum([
  'get_module_card',
  'search_symbols',
  'search_code',
  'read_source',
  'get_dependencies',
  'get_architecture',
])
export type ToolName = z.infer<typeof ToolNameSchema>

export const GetModuleCardDataSchema = z.object({
  module: ModuleCardSchema,
})
export type GetModuleCardData = z.infer<typeof GetModuleCardDataSchema>

export const SymbolMatchSchema = z.object({
  symbol: ToolSymbolSchema,
  citation: CitationSchema,
})
export const SearchSymbolsDataSchema = z.object({
  query: z.string().min(1),
  total: z.number().int().nonnegative(),
  symbols: z.array(SymbolMatchSchema),
})
export type SearchSymbolsData = z.infer<typeof SearchSymbolsDataSchema>

export const SourceLineSchema = z.object({
  line: z.number().int().positive(),
  text: z.string(),
})
export type SourceLine = z.infer<typeof SourceLineSchema>

export const CodeHitSchema = z.object({
  path: z.string().min(1),
  line: z.number().int().positive(),
  text: z.string(),
  before: z.array(SourceLineSchema),
  after: z.array(SourceLineSchema),
  citation: CitationSchema,
})
export type CodeHit = z.infer<typeof CodeHitSchema>

export const SearchCodeDataSchema = z.object({
  query: z.string().min(1),
  total: z.number().int().nonnegative(),
  hits: z.array(CodeHitSchema),
})
export type SearchCodeData = z.infer<typeof SearchCodeDataSchema>

export const ReadSourceDataSchema = z.object({
  path: z.string().min(1),
  startLine: z.number().int().positive(),
  endLine: z.number().int().positive(),
  lines: z.array(SourceLineSchema).min(1),
})
export type ReadSourceData = z.infer<typeof ReadSourceDataSchema>

export const DependencyMatchSchema = z.object({
  edge: DepEdgeSchema,
  citation: CitationSchema.optional(),
})
export type DependencyMatch = z.infer<typeof DependencyMatchSchema>

export const GetDependenciesDataSchema = z.object({
  path: z.string().min(1),
  direction: z.enum(['dependents', 'dependencies', 'both']),
  dependencies: z.array(DependencyMatchSchema),
  dependents: z.array(DependencyMatchSchema),
})
export type GetDependenciesData = z.infer<typeof GetDependenciesDataSchema>

export const ArchitectureNodeSchema = z.object({
  id: z.string().min(1),
  moduleId: z.string().min(1),
  name: z.string().min(1),
  layer: ModuleLayerSchema,
  entry: CitationSchema,
})
export const GetArchitectureDataSchema = z.object({
  nodes: z.array(ArchitectureNodeSchema),
  edges: z.array(GraphEdgeSchema),
})
export type GetArchitectureData = z.infer<typeof GetArchitectureDataSchema>

export const GetModuleCardOutput = ToolResultSchema.extend({
  data: GetModuleCardDataSchema.optional(),
})
export const SearchSymbolsOutput = ToolResultSchema.extend({
  data: SearchSymbolsDataSchema.optional(),
})
export const SearchCodeOutput = ToolResultSchema.extend({
  data: SearchCodeDataSchema.optional(),
})
export const ReadSourceOutput = ToolResultSchema.extend({
  data: ReadSourceDataSchema.optional(),
})
export const GetDependenciesOutput = ToolResultSchema.extend({
  data: GetDependenciesDataSchema.optional(),
})
export const GetArchitectureOutput = ToolResultSchema.extend({
  data: GetArchitectureDataSchema.optional(),
})

export interface DeterministicTool {
  readonly name: ToolName
  readonly description: string
  readonly inputSchema: z.ZodTypeAny
  readonly outputSchema: z.ZodTypeAny
  execute(input: unknown, context: ToolContext): Promise<ToolResult>
}

export type ToolRegistry = Record<ToolName, DeterministicTool>
