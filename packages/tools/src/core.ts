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
  GetArchitectureOutput,
  GetDependenciesOutput,
  GetModuleCardOutput,
  ReadSourceOutput,
  SearchCodeOutput,
  SearchSymbolsOutput,
  type DependencyMatch,
  type DeterministicTool,
  type ToolName,
  type ToolPack,
  type ToolRegistry,
} from './contracts.ts'
import {
  citationForSymbol,
  createCodeSearcher,
  createDependencyMatcher,
  dedupeEvidence,
  formatCitation,
  sourceLines,
} from './internal.ts'

// 六工具只读核心的唯一实现（V0.3A B2）。
// createTools（完整 pack）与 createPublicTools（public pack）都装配这一份逻辑，禁止复制。
// 核心不读取 challenges/answer/explanation，故答案永不进入工具层。

function failure(code: string, message: string): ToolResult {
  return { summary: message, evidence: [], error: { code, message } }
}

interface ToolDefinition<Input, Data> {
  name: ToolName
  description: string
  inputSchema: z.ZodType<Input>
  dataSchema: z.ZodType<Data>
  run(input: Input): ToolResult
}

function defineTool<Input, Data>(
  pack: ToolPack,
  definition: ToolDefinition<Input, Data>,
): DeterministicTool {
  const outputSchema = ToolResultSchema.extend({ data: definition.dataSchema.optional() })
  return {
    name: definition.name,
    description: definition.description,
    inputSchema: definition.inputSchema,
    outputSchema,
    async execute(rawInput: unknown, rawContext: ToolContext): Promise<ToolResult> {
      const context = ToolContextSchema.safeParse(rawContext)
      if (!context.success) return failure('INVALID_CONTEXT', '工具上下文无效')
      if (context.data.repoVersion !== pack.repo.commit) {
        return failure(
          'REPO_VERSION_MISMATCH',
          `工具版本 ${pack.repo.commit} 与请求版本 ${context.data.repoVersion} 不一致`,
        )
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

function dependencyLine(match: DependencyMatch): string {
  const { edge } = match
  const relation = `${edge.from} -> ${edge.to} (${edge.kind}${edge.typeOnly ? ', typeOnly' : ''})`
  return match.citation
    ? `${formatCitation(match.citation)} ${relation}`
    : `${relation}（工件中未定位到导入语句，未补造行号）`
}

export function buildToolRegistry(pack: ToolPack): ToolRegistry {
  const searchCode = createCodeSearcher(pack)
  const matchDependency = createDependencyMatcher(pack)

  const getModuleCard = defineTool(pack, {
    name: 'get_module_card',
    description: '按模块 id 读取既有模块知识卡，并返回入口与关键符号的源码证据。',
    inputSchema: GetModuleCardInput,
    dataSchema: GetModuleCardOutput.shape.data.unwrap(),
    run: ({ moduleId }) => {
      const module = pack.modules.find((candidate) => candidate.id === moduleId)
      if (!module) return failure('MODULE_NOT_FOUND', `模块不存在：${moduleId}`)
      const symbolEvidence = module.keySymbols.map((keySymbol): Citation => {
        const symbol = pack.symbols.find(
          (candidate) => candidate.name === keySymbol.name
            && candidate.path === keySymbol.path
            && candidate.line === keySymbol.line,
        )
        return {
          path: keySymbol.path,
          startLine: keySymbol.line,
          endLine: symbol?.endLine ?? keySymbol.line,
          repoVersion: pack.repo.commit,
        }
      })
      const evidence = dedupeEvidence([module.entry, ...symbolEvidence])
      const keySymbols = module.keySymbols
        .map((symbol) => `${symbol.name} ${symbol.path}:${symbol.line}`)
        .join('，')
      return {
        summary: [
          `模块「${module.name}」（${module.id}，${module.layer}）：${module.tagline}`,
          module.summary,
          `关键事实：${module.details.join('；')}`,
          `入口：${formatCitation(module.entry)}`,
          `关键符号：${keySymbols}`,
        ].join('\n'),
        evidence,
        data: { module },
      }
    },
  })

  const searchSymbols = defineTool(pack, {
    name: 'search_symbols',
    description: '在 tree-sitter 符号索引中做大小写不敏感的精确/前缀匹配。',
    inputSchema: SearchSymbolsInput,
    dataSchema: SearchSymbolsOutput.shape.data.unwrap(),
    run: ({ query, limit }) => {
      const normalized = query.trim().toLowerCase()
      if (!normalized) return failure('INVALID_INPUT', '符号查询不能为空')
      const matches = pack.symbols
        .filter((symbol) => symbol.name.toLowerCase().startsWith(normalized))
        .sort((a, b) => {
          const exactA = a.name.toLowerCase() === normalized ? 0 : 1
          const exactB = b.name.toLowerCase() === normalized ? 0 : 1
          return exactA - exactB
            || a.name.localeCompare(b.name)
            || a.path.localeCompare(b.path)
            || a.line - b.line
        })
      const symbols = matches.slice(0, limit).map((symbol) => ({
        symbol,
        citation: citationForSymbol(pack, symbol),
      }))
      const evidence = dedupeEvidence(symbols.map((match) => match.citation))
      const summary = symbols.length > 0
        ? [
            `符号“${query.trim()}”共匹配 ${matches.length} 项，返回 ${symbols.length} 项：`,
            ...symbols.map(({ symbol, citation }) =>
              `${symbol.name} (${symbol.kind}) ${formatCitation(citation)}`),
          ].join('\n')
        : `未找到名称以“${query.trim()}”开头的符号`
      return {
        summary,
        evidence,
        data: { query: query.trim(), total: matches.length, symbols },
      }
    },
  })

  const searchCodeTool = defineTool(pack, {
    name: 'search_code',
    description: '检索工件内打包源码，返回命中行、相邻上下文与 file:line 证据。',
    inputSchema: SearchCodeInput,
    dataSchema: SearchCodeOutput.shape.data.unwrap(),
    run: ({ query, limit }) => {
      const normalized = query.trim()
      if (!normalized) return failure('INVALID_INPUT', '源码查询不能为空')
      const matches = searchCode(normalized)
      const hits = matches.slice(0, limit)
      const evidence = dedupeEvidence(hits.map((hit) => hit.citation))
      const summary = hits.length > 0
        ? [
            `源码“${normalized}”共命中 ${matches.length} 行，返回 ${hits.length} 行：`,
            ...hits.map((hit) => `${hit.path}:${hit.line} ${hit.text}`),
          ].join('\n')
        : `未在打包源码中找到“${normalized}”`
      return {
        summary,
        evidence,
        data: { query: normalized, total: matches.length, hits },
      }
    },
  })

  const readSource = defineTool(pack, {
    name: 'read_source',
    description: '按路径与行区间读取工件内源码，逐行附带 file:line。',
    inputSchema: ReadSourceInput,
    dataSchema: ReadSourceOutput.shape.data.unwrap(),
    run: ({ path, startLine, endLine }) => {
      const file = pack.files.find((candidate) => candidate.path === path)
      const lines = sourceLines(pack, path)
      if (!file || !lines) return failure('SOURCE_NOT_FOUND', `源码文件不存在：${path}`)
      if (startLine > endLine) {
        return failure('INVALID_LINE_RANGE', `行区间倒置：${path}:${startLine}-${endLine}`)
      }
      if (endLine > file.lineCount || endLine > lines.length) {
        return failure('LINE_OUT_OF_BOUNDS', `行号越界：${path}:${endLine} > ${file.lineCount}`)
      }
      const selected = lines.slice(startLine - 1, endLine).map((text, index) => ({
        line: startLine + index,
        text,
      }))
      const citation: Citation = {
        path,
        startLine,
        endLine,
        repoVersion: pack.repo.commit,
      }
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

  const getDependencies = defineTool(pack, {
    name: 'get_dependencies',
    description: '查询 tree-sitter 依赖边的正向/反向关系，并定位真实导入语句。',
    inputSchema: GetDependenciesInput,
    dataSchema: GetDependenciesOutput.shape.data.unwrap(),
    run: ({ path, direction }) => {
      if (!pack.files.some((file) => file.path === path)) {
        return failure('SOURCE_NOT_FOUND', `源码文件不存在：${path}`)
      }
      const dependencies = direction === 'dependents'
        ? []
        : pack.depEdges.filter((edge) => edge.from === path).map(matchDependency)
      const dependents = direction === 'dependencies'
        ? []
        : pack.depEdges.filter((edge) => edge.to === path).map(matchDependency)
      const matches = [...dependencies, ...dependents]
      const evidence = dedupeEvidence(matches.flatMap((match) => match.citation ? [match.citation] : []))
      const sections: string[] = [
        `${path} 的依赖查询（${direction}）：依赖 ${dependencies.length} 项，被依赖 ${dependents.length} 项。`,
      ]
      if (dependencies.length > 0) {
        sections.push('我依赖谁：', ...dependencies.map(dependencyLine))
      }
      if (dependents.length > 0) {
        sections.push('谁依赖我：', ...dependents.map(dependencyLine))
      }
      if (matches.length === 0) sections.push('该方向没有依赖边。')
      return {
        summary: sections.join('\n'),
        evidence,
        data: { path, direction, dependencies, dependents },
      }
    },
  })

  const getArchitecture = defineTool(pack, {
    name: 'get_architecture',
    description: '返回既有架构图的模块节点与关系边；节点附模块入口证据。',
    inputSchema: GetArchitectureInput,
    dataSchema: GetArchitectureOutput.shape.data.unwrap(),
    run: () => {
      const nodes = pack.graph.nodes.map((node) => {
        const module = pack.modules.find((candidate) => candidate.id === node.moduleId)
        if (!module) throw new Error(`graph node ${node.id} has no module card`)
        return {
          id: node.id,
          moduleId: node.moduleId,
          name: module.name,
          layer: module.layer,
          entry: module.entry,
        }
      })
      const edges = pack.graph.edges
      const evidence = dedupeEvidence(nodes.map((node) => node.entry))
      return {
        summary: [
          `架构共 ${nodes.length} 个模块节点、${edges.length} 条关系边；节点位置使用模块入口证据。`,
          '模块节点：',
          ...nodes.map((node) =>
            `${node.name} (${node.id}, ${node.layer}) ${formatCitation(node.entry)}`),
          '关系边（来自工件 graph.edges，不额外编造源码位置）：',
          ...edges.map((edge) =>
            `${edge.from} -> ${edge.to}${edge.label ? ` [${edge.label}]` : ''}${edge.typeOnly ? ' (typeOnly)' : ''}`),
        ].join('\n'),
        evidence,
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