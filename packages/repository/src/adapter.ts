import {
  REPOSITORY_ARTIFACT_VERSION,
  type Capability,
  type CapabilityStatus,
  LearningRepositoryViewSchema,
  SemanticLayerArtifactSchema,
  type LearningRepositoryView,
  type RepoAnalysisArtifact,
  type SemanticLayerArtifact,
  type RepositoryDependency,
  type RepositoryFile,
  type RepositoryLanguage,
  type RepositorySymbol,
} from './index.ts'

export interface PresetPackInput {
  repo: { owner: string; name: string; url: string; commit: string; version: string; tag?: string }
  files: Array<{ path: string; size: number; lineCount: number; contentHash?: string }>
  symbols: Array<{ name: string; kind: string; path: string; line: number; endLine: number; exported: boolean }>
  depEdges: Array<{ from: string; to: string; kind: 'import' | 'reexport'; typeOnly: boolean }>
  source: Record<string, string>
  learningPath?: unknown
  challenges?: unknown[]
  demoScenes?: unknown[]
  analysisHash?: string
  scopeHash?: string
}

export interface ArtifactViewOptions {
  name?: string
  semantic?: string | null
  semanticLayer?: SemanticLayerArtifact | null
  callgraph?: unknown
}

const capabilityNames: Capability[] = [
  'source', 'symbolSearch', 'codeSearch', 'dependencies', 'structuralDemo',
  'semanticDemo', 'agent', 'challenges', 'fileImpact', 'functionImpact',
]

function statuses(overrides: Partial<Record<Capability, CapabilityStatus>>) {
  const result = {} as Record<Capability, CapabilityStatus>
  for (const name of capabilityNames) {
    result[name] = overrides[name] ?? { state: 'not-generated' }
  }
  return result
}

export function repositoryLanguage(path: string): RepositoryLanguage {
  const lower = path.toLowerCase()
  if (lower.endsWith('.d.ts') || lower.endsWith('.ts')) return 'typescript'
  if (lower.endsWith('.tsx')) return 'tsx'
  if (lower.endsWith('.py')) return 'python'
  if (/\.(?:js|mjs|cjs|jsx)$/.test(lower)) return 'javascript'
  return 'config'
}

function directoryParts(path: string): string[] {
  const parts = path.split('/').filter(Boolean)
  parts.pop()
  return parts
}

export function buildStructuralGroups(files: Array<{ path: string }>) {
  const directories = new Map<string, Set<string>>()
  for (const file of [...files].sort((a, b) => a.path.localeCompare(b.path))) {
    const parts = directoryParts(file.path)
    for (let index = 0; index <= parts.length; index++) {
      const path = parts.slice(0, index).join('/')
      const members = directories.get(path) ?? new Set<string>()
      members.add(file.path)
      directories.set(path, members)
    }
  }
  return [...directories.entries()].map(([path, members]) => ({
    id: `dir:${path}`,
    label: path ? path.slice(path.lastIndexOf('/') + 1) : '.',
    kind: (path ? 'directory' : 'root') as 'directory' | 'root',
    path,
    filePaths: [...members].sort((a, b) => a.localeCompare(b)),
  }))
}

export function buildStructuralGraph(files: Array<{ path: string }>, edges: RepositoryDependency[]) {
  const nodes = [...files].sort((a, b) => a.path.localeCompare(b.path)).map((file) => ({
    id: `file:${file.path}`,
    label: file.path,
    path: file.path,
    kind: 'file' as const,
  }))
  const known = new Set(nodes.map((node) => node.path))
  return {
    nodes,
    edges: edges.flatMap((edge, index) => edge.resolution === 'in-scope'
      && known.has(edge.from) && edge.to && known.has(edge.to)
      ? [{ id: `dep:${index}:${edge.from}:${edge.to}`, from: `file:${edge.from}`, to: `file:${edge.to}`, kind: edge.kind, typeOnly: edge.typeOnly }]
      : []),
  }
}

function passedCallgraph(value: unknown, id: string, version: string): boolean {
  if (!value || typeof value !== 'object') return false
  const artifact = value as { repo?: { id?: string; commit?: string }; status?: string; gate?: { status?: string } }
  return artifact.repo?.id === id && artifact.repo.commit === version
    && artifact.status === 'complete' && artifact.gate?.status === 'passed'
}

export function applySemanticLayerToLearningRepositoryView(
  view: LearningRepositoryView,
  input: SemanticLayerArtifact | null,
): LearningRepositoryView {
  if (!input) return view
  const parsed = SemanticLayerArtifactSchema.safeParse(input)
  if (!parsed.success
    || parsed.data.repoId !== view.repo.id
    || parsed.data.repoVersion !== view.repo.version
    || parsed.data.scopeHash !== view.scope.scopeHash
    || parsed.data.analysisHash !== view.provenance.analysis) return view
  const semantic = parsed.data
  const cardsReady = semantic.features['knowledge-card'].state === 'ready' && semantic.modules.length > 0
  const demoFeature = semantic.features['mechanism-demo']
  const demoAvailable = (demoFeature.state === 'ready' || demoFeature.state === 'generated') && semantic.demoScenes.length > 0
  const challengesReady = semantic.features.challenges.state === 'ready' && semantic.challenges.length > 0
  const modules = cardsReady ? semantic.modules : undefined
  const semanticGraph = cardsReady || demoAvailable ? semantic.graph : undefined
  return LearningRepositoryViewSchema.parse({
    ...view,
    moduleScopes: semantic.moduleScopes,
    modules,
    semanticGraph,
    learningPath: cardsReady ? semantic.learningPath : undefined,
    challenges: challengesReady ? semantic.challenges.map(({ answer: _answer, explanation: _explanation, ...challenge }) => challenge) : [],
    answerKey: challengesReady ? semantic.answerKey : undefined,
    demoScenes: demoAvailable ? semantic.demoScenes : [],
    capabilities: {
      ...view.capabilities,
      semanticDemo: demoAvailable,
      challenges: challengesReady,
      agent: view.capabilities.agent,
    },
    capabilityStatus: {
      ...view.capabilityStatus,
      semanticDemo: demoAvailable
        ? { state: demoFeature.state === 'ready' ? 'ready' : 'partial', reason: demoFeature.reason ?? 'BYOK 机制演示已通过演示门禁' }
        : { state: demoFeature.state === 'failed' || demoFeature.state === 'gate-failed' ? 'failed' : 'not-generated', reason: demoFeature.reason ?? '尚未生成通过的 BYOK 机制演示' },
      challenges: challengesReady
        ? { state: 'ready', reason: 'BYOK 挑战已通过结构与引用门禁' }
        : { state: semantic.features.challenges.state === 'failed' ? 'failed' : 'not-generated', reason: semantic.features.challenges.reason ?? '尚未生成通过的 BYOK 挑战' },
      agent: cardsReady
        ? { state: 'ready', reason: '结构工具与 BYOK 模块语义工具可用' }
        : view.capabilityStatus.agent,
    },
    provenance: { ...view.provenance, semantic: 'byok' },
  })
}

export function analysisArtifactToLearningRepositoryView(
  artifact: RepoAnalysisArtifact,
  options: ArtifactViewOptions = {},
): LearningRepositoryView {
  const semantic = options.semantic ?? null
  const graph = buildStructuralGraph(artifact.files, artifact.depEdges)
  const structuralReady = artifact.files.length > 0
  const functionReady = passedCallgraph(options.callgraph, artifact.repo.id, artifact.repo.version)
  const view = LearningRepositoryViewSchema.parse({
    repo: {
      id: artifact.repo.id,
      name: options.name ?? artifact.repo.id.split('/').at(-1) ?? artifact.repo.id,
      url: artifact.repo.url,
      version: artifact.repo.version,
    },
    scope: artifact.scope,
    files: artifact.files,
    symbols: artifact.symbols,
    depEdges: artifact.depEdges,
    sourceText: artifact.sourceText,
    groups: buildStructuralGroups(artifact.files),
    graph,
    learningPath: undefined,
    challenges: [],
    callgraph: options.callgraph,
    capabilities: {
      source: structuralReady,
      symbolSearch: artifact.symbols.length > 0,
      codeSearch: structuralReady,
      dependencies: true,
      structuralDemo: structuralReady,
      semanticDemo: Boolean(semantic),
      agent: structuralReady,
      challenges: false,
      fileImpact: structuralReady,
      functionImpact: functionReady,
    },
    capabilityStatus: statuses({
      source: structuralReady ? { state: 'ready' } : { state: 'failed', reason: '没有纳入分析的源码文件' },
      symbolSearch: artifact.symbols.length > 0 ? { state: 'ready' } : { state: 'partial', reason: '未提取到符号' },
      codeSearch: structuralReady ? { state: 'ready' } : { state: 'failed', reason: '没有可检索源码' },
      dependencies: { state: 'ready' },
      structuralDemo: structuralReady ? { state: 'ready' } : { state: 'unsupported', reason: '没有可演示的文件结构' },
      semanticDemo: { state: 'not-generated', reason: '免费结构模式尚未生成语义层' },
      agent: structuralReady ? { state: 'partial', reason: '仅结构工具可用；语义工具独立返回 semantic_unavailable' } : { state: 'failed', reason: '结构工件不可用' },
      challenges: { state: 'not-generated', reason: '该仓库尚未生成学习挑战' },
      fileImpact: structuralReady ? { state: 'ready', reason: '仅文件级反向依赖；范围外目标不计入' } : { state: 'failed', reason: '没有结构依赖' },
      functionImpact: functionReady ? { state: 'ready' } : { state: 'not-generated', reason: '函数级调用图未完成准确性门禁' },
    }),
    provenance: {
      analysis: artifact.analysisHash,
      semantic,
      callgraph: functionReady ? artifact.repo.version : null,
    },
  })
  return applySemanticLayerToLearningRepositoryView(view, options.semanticLayer ?? null)
}

export function presetPackToLearningRepositoryView(
  pack: PresetPackInput,
  options: ArtifactViewOptions = {},
): LearningRepositoryView {
  const known = new Set(pack.files.map((file) => file.path))
  const files: RepositoryFile[] = pack.files.map((file) => ({
    path: file.path,
    language: repositoryLanguage(file.path),
    declarationFile: file.path.toLowerCase().endsWith('.d.ts'),
    bytes: file.size,
    lineCount: file.lineCount,
    contentHash: file.contentHash ?? pack.repo.commit,
    errorCount: 0,
    missingCount: 0,
  }))
  const symbols: RepositorySymbol[] = pack.symbols.map((symbol) => ({
    ...symbol,
    id: `${symbol.path}#${symbol.kind}:${symbol.name}@${symbol.line}`,
    kind: symbol.kind as RepositorySymbol['kind'],
    declarationFile: symbol.path.toLowerCase().endsWith('.d.ts'),
  }))
  const depEdges: RepositoryDependency[] = pack.depEdges.map((edge) => ({
    ...edge,
    // 预置 pack 未保存原始导入字符串，规范化 specifier 使用已解析目标路径。
    specifier: edge.to,
    resolution: known.has(edge.to) ? 'in-scope' : 'out-of-scope',
  }))
  const graph = buildStructuralGraph(files, depEdges)
  const semantic = options.semantic ?? null
  const functionReady = passedCallgraph(options.callgraph, pack.repo.name, pack.repo.commit)
  const included = files.filter((file) => Object.hasOwn(pack.source, file.path))
  const lineCount = included.reduce((sum, file) => sum + file.lineCount, 0)
  const semanticDemo = semantic === 'byok' ? (pack.demoScenes?.length ?? 0) > 0 : Boolean(semantic)
  return LearningRepositoryViewSchema.parse({
    repo: { id: pack.repo.name, name: pack.repo.name, url: pack.repo.url, version: pack.repo.commit },
    scope: {
      scopeRoot: '',
      includedPaths: included.map((file) => file.path),
      excludedPaths: [],
      filterHash: pack.repo.commit,
      scopeHash: pack.scopeHash ?? pack.repo.commit,
      candidateFiles: files.length,
      candidateLines: lineCount,
      includedFiles: included.length,
      skippedFiles: files.length - included.length,
      skipReasons: {},
      partialAnalysis: false,
    },
    files,
    symbols,
    depEdges,
    sourceText: pack.source,
    groups: buildStructuralGroups(files),
    graph,
    learningPath: pack.learningPath,
    challenges: pack.challenges ?? [],
    demoScenes: pack.demoScenes ?? [],
    callgraph: options.callgraph,
    capabilities: {
      source: true, symbolSearch: true, codeSearch: true, dependencies: true,
      structuralDemo: true, semanticDemo, agent: true,
      challenges: (pack.challenges?.length ?? 0) > 0,
      fileImpact: true, functionImpact: functionReady,
    },
    capabilityStatus: statuses({
      source: { state: 'ready' }, symbolSearch: { state: 'ready' }, codeSearch: { state: 'ready' },
      dependencies: { state: 'ready' }, structuralDemo: { state: 'ready' },
      semanticDemo: semanticDemo ? { state: 'ready' } : { state: 'not-generated', reason: '未提供语义层来源' },
      agent: { state: 'ready' },
      challenges: { state: (pack.challenges?.length ?? 0) > 0 ? 'ready' : 'not-generated', reason: '该仓库尚未生成学习挑战' },
      fileImpact: { state: 'ready', reason: '仅文件级反向依赖，不代表运行时影响' },
      functionImpact: functionReady ? { state: 'ready' } : { state: 'not-generated', reason: '函数级调用图未完成准确性门禁' },
    }),
    provenance: { analysis: pack.analysisHash ?? pack.repo.commit, semantic, callgraph: functionReady ? pack.repo.commit : null },
  })
}

export { REPOSITORY_ARTIFACT_VERSION }
