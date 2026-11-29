import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import test from 'node:test'
import { presetPackToLearningRepositoryView } from '@repopilot/repository'
import {
  RepoKnowledgePackSchema,
  ToolResultSchema,
  type RepoKnowledgePack,
  type ToolContext,
  type ToolResult,
} from '@repopilot/schema'
import {
  GetArchitectureDataSchema,
  GetDependenciesDataSchema,
  GetModuleCardDataSchema,
  ReadSourceDataSchema,
  SearchCodeDataSchema,
  SearchSymbolsDataSchema,
  ToolNameSchema,
  createStructuralTools,
  createTools,
  type ToolName,
} from '../src/index.ts'

const artifacts = [
  { repo: 'zustand', commit: '9fed2eb' },
  { repo: 'httpie', commit: '2105caa' },
  { repo: 'fastify', commit: '0c7413a' },
] as const

const packs = Object.fromEntries(await Promise.all(artifacts.map(async ({ repo, commit }) => {
  const url = new URL(`../../../artifacts/${repo}/${commit}/pack.json`, import.meta.url)
  const pack = RepoKnowledgePackSchema.parse(JSON.parse(await readFile(url, 'utf8')))
  return [repo, pack]
}))) as Record<(typeof artifacts)[number]['repo'], RepoKnowledgePack>

function context(pack: RepoKnowledgePack): ToolContext {
  return { repoVersion: pack.repo.commit, budget: { maxToolRounds: 6 } }
}

function expectSuccess(result: ToolResult): ToolResult {
  assert.equal(result.error, undefined, JSON.stringify(result.error))
  ToolResultSchema.parse(result)
  return result
}

function validInputs(pack: RepoKnowledgePack): Record<ToolName, unknown> {
  const firstSymbol = pack.symbols[0]
  const firstEdge = pack.depEdges[0]
  assert.ok(firstSymbol, '工件必须有符号解析产物')
  assert.ok(firstEdge, '工件必须有依赖解析产物')
  return {
    get_module_card: { moduleId: pack.modules[0]!.id },
    search_symbols: { query: firstSymbol.name, limit: 3 },
    search_code: { query: firstSymbol.name, limit: 3 },
    read_source: { path: pack.files[0]!.path, startLine: 1, endLine: 1 },
    get_dependencies: { path: firstEdge.from, direction: 'both' },
    get_architecture: {},
  }
}

test('注册表恰好包含 L7 的六个工具', () => {
  const tools = createTools(packs.zustand)
  assert.deepEqual(Object.keys(tools).sort(), [...ToolNameSchema.options].sort())
  for (const [name, tool] of Object.entries(tools)) {
    assert.equal(tool.name, name)
    assert.ok(tool.description.length > 0)
    assert.ok(tool.inputSchema)
    assert.ok(tool.outputSchema)
  }
})

test('三仓库真实工件：六工具输出契约、证据行界与重复执行确定性', async (t) => {
  for (const { repo } of artifacts) {
    const pack = packs[repo]
    const tools = createTools(pack)
    const inputs = validInputs(pack)
    for (const name of ToolNameSchema.options) {
      await t.test(`${repo}/${name}`, async () => {
        const tool = tools[name]
        const first = expectSuccess(await tool.execute(inputs[name], context(pack)))
        const second = expectSuccess(await tool.execute(inputs[name], context(pack)))
        tool.outputSchema.parse(first)
        assert.deepEqual(second, first)
        for (const citation of first.evidence) {
          const file = pack.files.find((candidate) => candidate.path === citation.path)
          assert.ok(file, `${citation.path} 必须来自文件清单`)
          assert.equal(citation.repoVersion, pack.repo.commit)
          assert.ok(citation.startLine >= 1)
          assert.ok(citation.startLine <= citation.endLine)
          assert.ok(citation.endLine <= file.lineCount)
          if (citation.anchor) {
            const source = pack.source[citation.path]!.split('\n')
              .slice(citation.startLine - 1, citation.endLine)
              .join('\n')
            assert.ok(source.includes(citation.anchor), '锚点必须来自对应源码行')
          }
        }
      })
    }
  }
})

test('get_module_card 保留原模块卡与 fixture 标注并返回 file:line', async () => {
  const pack = packs.zustand
  const module = pack.modules[0]!
  const result = expectSuccess(await createTools(pack).get_module_card.execute(
    { moduleId: module.id },
    context(pack),
  ))
  const data = GetModuleCardDataSchema.parse(result.data)
  assert.deepEqual(data.module, module)
  assert.equal(data.module.fixture, module.fixture)
  assert.ok(result.summary.includes(`${module.entry.path}:${module.entry.startLine}`))
  assert.ok(result.evidence.some((citation) => citation.path === module.entry.path))
})

test('get_module_card 对未知模块返回稳定错误且不编证据', async () => {
  const result = await createTools(packs.zustand).get_module_card.execute(
    { moduleId: 'module-does-not-exist' },
    context(packs.zustand),
  )
  assert.equal(result.error?.code, 'MODULE_NOT_FOUND')
  assert.deepEqual(result.evidence, [])
  assert.equal(result.data, undefined)
})

test('search_symbols 精确匹配排前、支持前缀与大小写不敏感检索', async () => {
  const pack = packs.zustand
  const symbol = pack.symbols.find((candidate) => pack.symbols.some((other) =>
    other.name.length > candidate.name.length
    && other.name.toLowerCase().startsWith(candidate.name.toLowerCase()))) ?? pack.symbols[0]!
  const result = expectSuccess(await createTools(pack).search_symbols.execute(
    { query: symbol.name.toLowerCase(), limit: 50 },
    context(pack),
  ))
  const data = SearchSymbolsDataSchema.parse(result.data)
  assert.ok(data.symbols.length > 0)
  assert.equal(data.symbols[0]!.symbol.name.toLowerCase(), symbol.name.toLowerCase())
  assert.ok(data.symbols.every(({ symbol: item }) =>
    item.name.toLowerCase().startsWith(symbol.name.toLowerCase())))
  const firstPrefixOnly = data.symbols.findIndex(({ symbol: item }) =>
    item.name.toLowerCase() !== symbol.name.toLowerCase())
  if (firstPrefixOnly >= 0) {
    assert.ok(data.symbols.slice(0, firstPrefixOnly).every(({ symbol: item }) =>
      item.name.toLowerCase() === symbol.name.toLowerCase()))
  }
})

test('search_symbols 拒绝非法 limit 与空白查询', async () => {
  const tools = createTools(packs.zustand)
  const badLimit = await tools.search_symbols.execute({ query: 'create', limit: 0 }, context(packs.zustand))
  const blank = await tools.search_symbols.execute({ query: '   ' }, context(packs.zustand))
  assert.equal(badLimit.error?.code, 'INVALID_INPUT')
  assert.equal(blank.error?.code, 'INVALID_INPUT')
})

test('search_code 返回真实命中行、相邻上下文与摘要 file:line', async () => {
  const pack = packs.zustand
  const query = pack.symbols[0]!.name
  const result = expectSuccess(await createTools(pack).search_code.execute(
    { query, limit: 5 },
    context(pack),
  ))
  const data = SearchCodeDataSchema.parse(result.data)
  assert.ok(data.hits.length > 0)
  for (const hit of data.hits) {
    assert.ok(hit.text.toLowerCase().includes(query.toLowerCase()))
    assert.equal(hit.citation.path, hit.path)
    assert.equal(hit.citation.startLine, hit.line)
    assert.ok(result.summary.includes(`${hit.path}:${hit.line}`))
    if (hit.before[0]) assert.equal(hit.before[0].line, hit.line - 1)
    if (hit.after[0]) assert.equal(hit.after[0].line, hit.line + 1)
  }
})

test('search_code 无命中时返回空集而不是伪造位置', async () => {
  const result = expectSuccess(await createTools(packs.zustand).search_code.execute(
    { query: '__repopilot_no_such_code_7f3c9b__' },
    context(packs.zustand),
  ))
  const data = SearchCodeDataSchema.parse(result.data)
  assert.equal(data.total, 0)
  assert.deepEqual(data.hits, [])
  assert.deepEqual(result.evidence, [])
})

test('read_source 逐行返回真实源码与行号', async () => {
  const pack = packs.zustand
  const file = pack.files[0]!
  const endLine = Math.min(3, file.lineCount)
  const result = expectSuccess(await createTools(pack).read_source.execute(
    { path: file.path, startLine: 1, endLine },
    context(pack),
  ))
  const data = ReadSourceDataSchema.parse(result.data)
  const expected = pack.source[file.path]!.replace(/\n$/, '').split('\n').slice(0, endLine)
  assert.deepEqual(data.lines.map((line) => line.text), expected)
  assert.deepEqual(data.lines.map((line) => line.line), expected.map((_, index) => index + 1))
  for (const line of data.lines) assert.ok(result.summary.includes(`${file.path}:${line.line} `))
})

test('read_source 拒绝幽灵路径、倒置区间与越界行号', async () => {
  const pack = packs.zustand
  const file = pack.files[0]!
  const tools = createTools(pack)
  const ghost = await tools.read_source.execute(
    { path: 'ghost/missing.ts', startLine: 1, endLine: 1 },
    context(pack),
  )
  const reversed = await tools.read_source.execute(
    { path: file.path, startLine: 2, endLine: 1 },
    context(pack),
  )
  const outOfBounds = await tools.read_source.execute(
    { path: file.path, startLine: 1, endLine: file.lineCount + 1 },
    context(pack),
  )
  assert.equal(ghost.error?.code, 'SOURCE_NOT_FOUND')
  assert.equal(reversed.error?.code, 'INVALID_LINE_RANGE')
  assert.equal(outOfBounds.error?.code, 'LINE_OUT_OF_BOUNDS')
})

test('get_dependencies 正向/反向一致，命中的证据指向真实导入行', async () => {
  const pack = packs.zustand
  const edge = pack.depEdges[0]!
  const tools = createTools(pack)
  const forward = expectSuccess(await tools.get_dependencies.execute(
    { path: edge.from, direction: 'dependencies' },
    context(pack),
  ))
  const reverse = expectSuccess(await tools.get_dependencies.execute(
    { path: edge.to, direction: 'dependents' },
    context(pack),
  ))
  const both = expectSuccess(await tools.get_dependencies.execute(
    { path: edge.from, direction: 'both' },
    context(pack),
  ))
  const forwardData = GetDependenciesDataSchema.parse(forward.data)
  const reverseData = GetDependenciesDataSchema.parse(reverse.data)
  const bothData = GetDependenciesDataSchema.parse(both.data)
  const forwardMatch = forwardData.dependencies.find((match) => match.edge.to === edge.to)
  const reverseMatch = reverseData.dependents.find((match) => match.edge.from === edge.from)
  assert.ok(forwardMatch)
  assert.ok(reverseMatch)
  assert.equal(forwardData.dependents.length, 0)
  assert.equal(reverseData.dependencies.length, 0)
  assert.ok(bothData.dependencies.length >= forwardData.dependencies.length)
  for (const match of [forwardMatch, reverseMatch]) {
    assert.ok(match.citation, '首条真实依赖边必须能定位导入语句')
    assert.equal(match.citation.path, edge.from)
    const sourceLine = pack.source[edge.from]!.split('\n')[match.citation.startLine - 1]!
    assert.ok(match.citation.anchor && sourceLine.includes(match.citation.anchor))
    assert.ok(forward.summary.includes(`${edge.from}:${match.citation.startLine}`))
  }
})

test('三仓库全部依赖边都定位到真实导入语句，不用文件首行冒充', async () => {
  let checked = 0
  for (const { repo } of artifacts) {
    const pack = packs[repo]
    const tools = createTools(pack)
    for (const edge of pack.depEdges) {
      const result = expectSuccess(await tools.get_dependencies.execute(
        { path: edge.from, direction: 'dependencies' },
        context(pack),
      ))
      const data = GetDependenciesDataSchema.parse(result.data)
      const match = data.dependencies.find((candidate) =>
        candidate.edge.to === edge.to
        && candidate.edge.kind === edge.kind
        && candidate.edge.typeOnly === edge.typeOnly)
      assert.ok(match?.citation, `${repo}: ${edge.from} -> ${edge.to} 缺少导入行证据`)
      assert.equal(match.citation.path, edge.from)
      assert.equal(match.citation.startLine, match.citation.endLine)
      const sourceLine = pack.source[edge.from]!.split('\n')[match.citation.startLine - 1]!
      assert.ok(match.citation.anchor && sourceLine.includes(match.citation.anchor))
      assert.match(sourceLine, /\b(?:import|from|require)\b/)
      checked += 1
    }
  }
  assert.equal(checked, artifacts.reduce((total, { repo }) => total + packs[repo].depEdges.length, 0))
})

test('get_architecture 返回既有节点/边，节点证据来自模块入口', async () => {
  const pack = packs.zustand
  const result = expectSuccess(await createTools(pack).get_architecture.execute({}, context(pack)))
  const data = GetArchitectureDataSchema.parse(result.data)
  assert.equal(data.nodes.length, pack.graph.nodes.length)
  assert.deepEqual(data.edges, pack.graph.edges)
  for (const node of data.nodes) {
    const module = pack.modules.find((candidate) => candidate.id === node.moduleId)
    assert.ok(module)
    assert.deepEqual(node.entry, module.entry)
    assert.ok(result.summary.includes(`${node.entry.path}:${node.entry.startLine}`))
  }
})

test('所有工具拒绝无效上下文与错误 repoVersion', async () => {
  const pack = packs.zustand
  const tools = createTools(pack)
  const inputs = validInputs(pack)
  for (const name of ToolNameSchema.options) {
    // 接口静态类型为 ToolContext；此处故意绕过静态类型，保留运行时无效上下文负例。
    const invalid = await tools[name].execute(inputs[name], {} as ToolContext)
    const mismatch = await tools[name].execute(inputs[name], {
      repoVersion: '0000000',
      budget: { maxToolRounds: 6 },
    })
    tools[name].outputSchema.parse(invalid)
    tools[name].outputSchema.parse(mismatch)
    assert.equal(invalid.error?.code, 'INVALID_CONTEXT')
    assert.equal(mismatch.error?.code, 'REPO_VERSION_MISMATCH')
  }
})

test('工具层源码不 import 前端代码', async () => {
  const sourceDir = new URL('../src/', import.meta.url)
  const files = (await readdir(sourceDir)).filter((file) => file.endsWith('.ts'))
  assert.ok(files.length > 0)
  for (const file of files) {
    const source = await readFile(new URL(file, sourceDir), 'utf8')
    assert.doesNotMatch(source, /(?:from\s+|import\s*\()['"][^'"]*(?:web\/|@web)/)
  }
})

test('两条工具入口按 BM25 排真实子串，保留未分词命中与版本门禁', async (t) => {
  const path = 'test/search-fixture.ts'
  const lines = [
    'prequasarpost',
    'readQuasarValue',
    'read_quasar_value',
    'quasar filler extended text with several unrelated terms',
    'quasar quasar quasar',
    '// 更新缓存条目',
    '// 缓 和 存 分开',
    'left?.right',
    'left + right',
  ]
  const source = { [path]: lines.join('\n') }
  const files = [{ path, size: Buffer.byteLength(source[path]), lineCount: lines.length }]
  const base = packs.zustand
  const preset = createTools({
    ...base, files: [...base.files, ...files], source: { ...base.source, ...source },
  })
  const structural = createStructuralTools(presetPackToLearningRepositoryView({
    repo: base.repo, files, source, symbols: [], depEdges: [],
  }))

  for (const [name, registry] of Object.entries({ preset, structural })) {
    await t.test(name, async () => {
      const search = async (query: string) => {
        const result = expectSuccess(await registry.search_code.execute({ query, limit: 30 }, context(base)))
        const data = SearchCodeDataSchema.parse(result.data)
        for (const hit of data.hits) assert.ok(hit.text.toLowerCase().includes(query.toLowerCase()))
        return data.hits
      }
      const ranked = await search('quasar')
      assert.deepEqual(ranked, await search('QUASAR'))
      assert.deepEqual(ranked, await search('quasar'))
      assert.equal(ranked[0]?.line, 5)
      const order = ranked.filter((hit) => hit.path === path).map((hit) => hit.line)
      assert.deepEqual([...order].sort((a, b) => a - b), [1, 2, 3, 4, 5])
      assert.equal(order.at(-1), 1) // 完整标识符中段只走字面召回，排在拆词命中之后。
      assert.deepEqual((await search('UASARV')).map((hit) => hit.line), [2])
      assert.deepEqual((await search('缓存')).filter((hit) => hit.path === path).map((hit) => hit.line), [6])
      assert.deepEqual((await search('left?.right')).map((hit) => hit.line), [8])
      assert.deepEqual(await search('Quasar Value'), [])
      assert.deepEqual(await search('缓存幽灵'), [])
      const mismatch = await registry.search_code.execute({ query: 'quasar' }, {
        ...context(base), repoVersion: 'another-version',
      })
      assert.equal(mismatch.error?.code, 'REPO_VERSION_MISMATCH')
      assert.deepEqual(mismatch.evidence, [])
    })
  }
})
