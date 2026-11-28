import { z } from 'zod'
import {
  GetArchitectureInput,
  GetDependenciesInput,
  GetModuleCardInput,
  ReadSourceInput,
  SearchCodeInput,
  SearchSymbolsInput,
  ToolContextSchema,
  ToolResultSchema,
  type Citation,
  type ToolContext,
  type ToolResult,
} from '@repopilot/schema'
import {
  LearningRepositoryViewSchema,
  type LearningRepositoryView,
} from '@repopilot/repository'
import {
  GetDependenciesOutput,
  GetModuleCardOutput,
  GetArchitectureOutput,
  ReadSourceOutput,
  SearchCodeOutput,
  SearchSymbolsOutput,
  type DeterministicTool,
  type ToolName,
  type ToolRegistry,
} from './contracts.ts'
import {
  citationForSymbol,
  createCodeSearcher,
  createDependencyMatcher,
  dedupeEvidence,
  formatCitation,
  sourceLines,
  type ToolSource,
} from './internal.ts'

function failure(code: string, message: string): ToolResult {
  return { summary: message, evidence: [], error: { code, message } }
}

interface StructuralToolDefinition<Input, Data> {
  name: ToolName
  description: string
  inputSchema: z.ZodType<Input>
  dataSchema?: z.ZodType<Data>
  run(input: Input): ToolResult
}

function defineStructuralTool<Input, Data>(
  source: ToolSource,
  definition: StructuralToolDefinition<Input, Data>,
): DeterministicTool {
  const outputSchema = ToolResultSchema.extend({
    data: (definition.dataSchema ?? z.unknown()).optional(),
  })
  return {
    name: definition.name,
    description: definition.description,
    inputSchema: definition.inputSchema,
    outputSchema,
    async execute(rawInput: unknown, rawContext: ToolContext): Promise<ToolResult> {
      const context = ToolContextSchema.safeParse(rawContext)
      if (!context.success) return failure('INVALID_CONTEXT', '工具上下文无效')
      if (context.data.repoVersion !== source.repo.commit) {
        return failure('REPO_VERSION_MISMATCH', `工具版本 ${source.repo.commit} 与请求版本 ${context.data.repoVersion} 不一致`)
      }
      const input = definition.inputSchema.safeParse(rawInput)
      if (!input.success) return failure('INVALID_INPUT', `工具 ${definition.name} 输入无效`)
      try {
        const result = definition.run(input.data)
        const output = outputSchema.safeParse(result)
        if (!output.success) return failure('INVALID_TOOL_OUTPUT', `工具 ${definition.name} 输出未通过契约校验`)
        return output.data
      } catch {
        return failure('TOOL_EXECUTION_FAILED', `工具 ${definition.name} 执行失败`)
      }
    },
  }
}

export function createStructuralTools(input: LearningRepositoryView): ToolRegistry {
  const repository = LearningRepositoryViewSchema.parse(input)
  const source: ToolSource = {
    repo: { commit: repository.repo.version },
    files: repository.files,
    source: repository.sourceText,
  }
  const searchCode = createCodeSearcher(source)
  const matchDependency = createDependencyMatcher(source)
  const unavailable = (name: string): ToolResult => failure(
    'semantic_unavailable',
    `${name} 属于语义层；当前只有真实结构工件，未生成对应语义内容。`,
  )

  const getModuleCard = defineStructuralTool(source, {
    name: 'get_module_card',
    description: '读取已校验的 BYOK 模块知识卡；未生成语义卡时明确返回 semantic_unavailable。',
    inputSchema: GetModuleCardInput,
    dataSchema: GetModuleCardOutput.shape.data.unwrap(),
    run: ({ moduleId }) => {
      if (!repository.modules?.length) return unavailable('模块知识卡')
      const module = repository.modules.find((candidate) => candidate.id === moduleId)
      if (!module) return failure('MODULE_NOT_FOUND', `模块不存在：${moduleId}`)
      const symbolEvidence = module.keySymbols.map((keySymbol): Citation => {
        const symbol = repository.symbols.find(
          (candidate) => candidate.name === keySymbol.name
            && candidate.path === keySymbol.path
            && candidate.line === keySymbol.line,
        )
        return {
          path: keySymbol.path,
          startLine: keySymbol.line,
          endLine: symbol?.endLine ?? keySymbol.line,
          repoVersion: repository.repo.version,
        }
      })
      return {
        summary: [
          `模块「${module.name}」（${module.id}，${module.layer}）：${module.tagline}`,
          module.summary,
          `关键事实：${module.details.join('；')}`,
          `入口：${formatCitation(module.entry)}`,
          `关键符号：${module.keySymbols.map((symbol) => `${symbol.name} ${symbol.path}:${symbol.line}`).join('，')}`,
        ].join('\n'),
        evidence: dedupeEvidence([module.entry, ...symbolEvidence]),
        data: { module },
      }
    },
  })

  const searchSymbols = defineStructuralTool(source, {
    name: 'search_symbols',
    description: '在真实符号索引中做大小写不敏感的精确/前缀匹配，并返回源码证据。',
    inputSchema: SearchSymbolsInput,
    dataSchema: SearchSymbolsOutput.shape.data.unwrap(),
    run: ({ query, limit }) => {
      const normalized = query.trim().toLowerCase()
      if (!normalized) return failure('INVALID_INPUT', '符号查询不能为空')
      const matches = repository.symbols
        .filter((symbol) => symbol.name.toLowerCase().startsWith(normalized))
        .sort((a, b) => {
          const exactA = a.name.toLowerCase() === normalized ? 0 : 1
          const exactB = b.name.toLowerCase() === normalized ? 0 : 1
          return exactA - exactB
            || a.name.localeCompare(b.name)
            || a.path.localeCompare(b.path)
            || a.line - b.line
        })
      const symbols = matches.slice(0, limit).map((symbol) => {
        const publicSymbol = {
          name: symbol.name,
          kind: symbol.kind,
          path: symbol.path,
          line: symbol.line,
          endLine: symbol.endLine,
          exported: symbol.exported,
        }
        return { symbol: publicSymbol, citation: citationForSymbol(source, symbol) }
      })
      return {
        summary: symbols.length > 0
          ? [
              `符号“${query.trim()}”共匹配 ${matches.length} 项，返回 ${symbols.length} 项：`,
              ...symbols.map(({ symbol, citation }) => `${symbol.name} (${symbol.kind}) ${formatCitation(citation)}`),
            ].join('\n')
          : `未找到名称以“${query.trim()}”开头的符号`,
        evidence: dedupeEvidence(symbols.map((match) => match.citation)),
        data: { query: query.trim(), total: matches.length, symbols },
      }
    },
  })

  const searchCodeTool = defineStructuralTool(source, {
    name: 'search_code',
    description: '检索导入的真实源码，返回命中行、相邻上下文与 file:line 证据。',
    inputSchema: SearchCodeInput,
    dataSchema: SearchCodeOutput.shape.data.unwrap(),
    run: ({ query, limit }) => {
      const normalized = query.trim()
      if (!normalized) return failure('INVALID_INPUT', '源码查询不能为空')
      const matches = searchCode(normalized)
      const hits = matches.slice(0, limit)
      return {
        summary: hits.length > 0
          ? [
              `源码“${normalized}”共命中 ${matches.length} 行，返回 ${hits.length} 行：`,
              ...hits.map((hit) => `${hit.path}:${hit.line} ${hit.text}`),
            ].join('\n')
          : `未在导入源码中找到“${normalized}”`,
        evidence: dedupeEvidence(hits.map((hit) => hit.citation)),
        data: { query: normalized, total: matches.length, hits },
      }
    },
  })

  const readSource = defineStructuralTool(source, {
    name: 'read_source',
    description: '按路径与行区间读取导入源码，逐行附带 file:line。',
    inputSchema: ReadSourceInput,
    dataSchema: ReadSourceOutput.shape.data.unwrap(),
    run: ({ path, startLine, endLine }) => {
      const file = repository.files.find((candidate) => candidate.path === path)
      const lines = sourceLines(source, path)
      if (!file || !lines) return failure('SOURCE_NOT_FOUND', `源码文件不存在：${path}`)
      if (startLine > endLine) return failure('INVALID_LINE_RANGE', `行区间倒置：${path}:${startLine}-${endLine}`)
      if (endLine > file.lineCount || endLine > lines.length) {
        return failure('LINE_OUT_OF_BOUNDS', `行号越界：${path}:${endLine} > ${file.lineCount}`)
      }
      const selected = lines.slice(startLine - 1, endLine).map((text, index) => ({ line: startLine + index, text }))
      const citation: Citation = { path, startLine, endLine, repoVersion: repository.repo.version }
      return {
        summary: [
          `以下来源为 ${formatCitation(citation)}（共 ${selected.length} 行）：`,
          ...selected.map((line) => `${path}:${line.line} ${line.text}`),
        ].join('\n'),
        evidence: [citation],
        data: { path, startLine, endLine, lines: selected },
      }
    },
  })

  const getDependencies = defineStructuralTool(source, {
    name: 'get_dependencies',
    description: '查询文件级 import/reexport 依赖；范围外、外部与未解析目标单独计数，不补造节点。',
    inputSchema: GetDependenciesInput,
    dataSchema: GetDependenciesOutput.shape.data.unwrap(),
    run: ({ path, direction }) => {
      if (!repository.files.some((file) => file.path === path)) return failure('SOURCE_NOT_FOUND', `源码文件不存在：${path}`)
      const inScope = repository.depEdges.filter((edge) => edge.resolution === 'in-scope' && edge.to)
      const dependencies = direction === 'dependents'
        ? []
        : inScope.filter((edge) => edge.from === path).map((edge) => matchDependency({
            from: edge.from,
            to: edge.to!,
            kind: edge.kind,
            typeOnly: edge.typeOnly,
          }))
      const dependents = direction === 'dependencies'
        ? []
        : inScope.filter((edge) => edge.to === path).map((edge) => matchDependency({
            from: edge.from,
            to: edge.to!,
            kind: edge.kind,
            typeOnly: edge.typeOnly,
          }))
      const excluded = direction === 'dependents'
        ? 0
        : repository.depEdges.filter((edge) => edge.from === path && edge.resolution !== 'in-scope').length
      const matches = [...dependencies, ...dependents]
      const sections = [
        `${path} 的文件级依赖查询（${direction}）：范围内依赖 ${dependencies.length} 项，范围内被依赖 ${dependents.length} 项。`,
        `范围外/外部/未解析出边 ${excluded} 项，未生成虚假目标节点。`,
      ]
      for (const match of matches) {
        const { edge } = match
        const relation = `${edge.from} -> ${edge.to} (${edge.kind}${edge.typeOnly ? ', typeOnly' : ''})`
        sections.push(match.citation ? `${formatCitation(match.citation)} ${relation}` : `${relation}（未定位导入语句，未补造行号）`)
      }
      if (matches.length === 0) sections.push('该方向没有范围内依赖边。')
      return {
        summary: sections.join('\n'),
        evidence: dedupeEvidence(matches.flatMap((match) => match.citation ? [match.citation] : [])),
        data: { path, direction, dependencies, dependents },
      }
    },
  })

  const getArchitecture = defineStructuralTool(source, {
    name: 'get_architecture',
    description: '读取已校验的 BYOK 语义模块架构；未生成知识卡时明确返回 semantic_unavailable。',
    inputSchema: GetArchitectureInput,
    dataSchema: GetArchitectureOutput.shape.data.unwrap(),
    run: () => {
      if (!repository.modules?.length || !repository.semanticGraph) return unavailable('语义模块架构')
      const nodes = repository.modules.map((module) => ({
        id: module.id,
        moduleId: module.id,
        name: module.name,
        layer: module.layer,
        entry: module.entry,
      }))
      const edges = repository.semanticGraph
      return {
        summary: [
          `BYOK 语义架构共 ${nodes.length} 个模块、${edges.length} 条真实文件依赖聚合边。`,
          ...nodes.map((node) => `${node.name} (${node.id}, ${node.layer}) ${formatCitation(node.entry)}`),
          ...edges.map((edge) => `${edge.from} -> ${edge.to}${edge.typeOnly ? ' (typeOnly)' : ''}`),
        ].join('\n'),
        evidence: dedupeEvidence(nodes.map((node) => node.entry)),
        data: { nodes, edges },
      }
    },
  })

  return {
    get_module_card: getModuleCard,
    search_symbols: searchSymbols,
    search_code: searchCodeTool,
    read_source: readSource,
    get_dependencies: getDependencies,
    get_architecture: getArchitecture,
  }
}
