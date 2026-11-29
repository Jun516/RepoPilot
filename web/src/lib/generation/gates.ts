import { checkCitation } from '@repopilot/evidence'
import {
  SemanticChallengeSchema,
  SemanticCitationSchema,
  SemanticLayerArtifactSchema,
  SemanticLearningPathSchema,
  SemanticModuleSchema,
  type RepoAnalysisArtifact,
  type SemanticChallenge,
  type SemanticCitation,
  type SemanticGraphEdge,
  type SemanticLayerArtifact,
  type SemanticLearningPath,
  type SemanticModule,
  type SemanticModuleScope,
} from '@repopilot/repository'
import type { Citation, DepEdge, ModuleCard, RepoSymbol } from '@schema'
import type { DemoGateSource } from './types'

export interface SemanticGateIssue {
  where: string
  message: string
}

interface ShapeIssue {
  path: (string | number)[]
  code: string
  message: string
  expected?: string
  received?: string
  options?: (string | number)[]
  minimum?: number
  type?: string
}

function shapeIssuesOf(parsed: { success: false; error: { issues: unknown } } | { success: true }): ShapeIssue[] {
  return parsed.success ? [] : parsed.error.issues as unknown as ShapeIssue[]
}

function keysOf(value: unknown): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return []
  return Object.keys(value)
}

function joinShapePath(path: (string | number)[]): string {
  let joined = ''
  for (const part of path) {
    if (typeof part === 'number') joined += `[${part}]`
    else joined += joined ? `.${part}` : part
  }
  return joined
}

function shapeIssueText(issue: ShapeIssue): string {
  let detail = issue.message
  if (issue.code === 'invalid_type') {
    detail = `期望 ${issue.expected ?? '未知类型'}，实际收到 ${issue.received ?? '未知'}${issue.received === 'undefined' ? '（字段缺失）' : ''}`
  } else if (issue.code === 'invalid_enum_value') {
    detail = `取值只能是 ${(issue.options ?? []).join('|')}，实际收到 ${issue.received ?? '未知'}`
  } else if (issue.code === 'invalid_literal') {
    detail = `只能是 ${issue.expected ?? '指定值'}，实际收到 ${issue.received ?? '未知'}`
  } else if (issue.code === 'too_small') {
    const unit = issue.type === 'array' ? ' 项' : issue.type === 'string' ? ' 个字符' : ''
    detail = `${issue.type ?? '值'}不足，至少需要 ${issue.minimum ?? 1}${unit}`
  }
  const field = joinShapePath(issue.path ?? [])
  return field ? `${field}: ${detail}` : detail
}

function shapeIssueMessage(label: string, issues: ShapeIssue[], keys: string[]): string {
  const shown = issues.slice(0, 3).map(shapeIssueText).join('；')
  const more = issues.length > 3 ? `；另有 ${issues.length - 3} 项` : ''
  const fields = keys.length > 0 ? `（收到字段：${keys.slice(0, 12).join('/')}）` : ''
  return `${label}形状无效：${shown}${more}${fields}`.slice(0, 260)
}

function citationIssues(cite: SemanticCitation, analysis: RepoAnalysisArtifact, where: string): string[] {
  const parsed = SemanticCitationSchema.safeParse(cite)
  if (!parsed.success) return [`${where}: ${shapeIssueMessage('引用', shapeIssuesOf(parsed), keysOf(cite))}`]
  const file = analysis.files.find((candidate) => candidate.path === cite.path)
  if (!file) return [`${where}: 文件不存在 ${cite.path}`]
  if (cite.repoVersion !== analysis.repo.version) return [`${where}: 仓库版本不匹配`]
  if (cite.endLine > file.lineCount) return [`${where}: 行号越界`]
  return checkCitation(cite as Citation, where, {
    repo: { commit: analysis.repo.version },
    files: analysis.files,
    source: analysis.sourceText,
  }).map((issue) => `${where}: ${issue.message}`)
}

export function validateModuleScopes(
  input: unknown,
  analysis: RepoAnalysisArtifact,
): { scopes: SemanticModuleScope[]; issues: SemanticGateIssue[] } {
  const issues: SemanticGateIssue[] = []
  if (!Array.isArray(input)) return { scopes: [], issues: [{ where: 'moduleScopes', message: '模块范围不是数组' }] }
  const known = new Set(analysis.files.map((file) => file.path))
  const ids = new Set<string>()
  const assigned = new Set<string>()
  const scopes: SemanticModuleScope[] = []
  for (const [index, raw] of input.entries()) {
    const where = `moduleScopes[${index}]`
    if (!raw || typeof raw !== 'object') {
      issues.push({ where, message: '模块范围不是对象' })
      continue
    }
    const value = raw as SemanticModuleScope
    const filePaths = Array.isArray(value.filePaths) ? [...new Set(value.filePaths)].sort() : []
    if (!value.id || !value.name || filePaths.length === 0 || filePaths.some((path) => !known.has(path))) {
      issues.push({ where, message: '模块 id/name/filePaths 无效或包含未知文件' })
      continue
    }
    if (ids.has(value.id) || filePaths.some((path) => assigned.has(path))) {
      issues.push({ where, message: '模块 id 或文件归属重复' })
      continue
    }
    ids.add(value.id)
    filePaths.forEach((path) => assigned.add(path))
    scopes.push({ id: value.id, name: value.name, filePaths })
  }
  return { scopes, issues }
}

export function validateSemanticModules(
  input: unknown,
  analysis: RepoAnalysisArtifact,
  scopes: SemanticModuleScope[],
): { modules: SemanticModule[]; issues: SemanticGateIssue[] } {
  const issues: SemanticGateIssue[] = []
  if (!Array.isArray(input)) {
    const keys = keysOf(input)
    const seen = keys.length > 0 ? `，收到字段：${keys.slice(0, 8).join('/')}` : ''
    return { modules: [], issues: [{ where: 'modules', message: `模块卡不是数组（实际收到 ${input === null ? 'null' : typeof input}${seen}）` }] }
  }
  const scopeById = new Map(scopes.map((scope) => [scope.id, scope]))
  const ids = new Set<string>()
  const modules: SemanticModule[] = []
  for (const [index, raw] of input.entries()) {
    const where = `modules[${index}]`
    const parsed = SemanticModuleSchema.safeParse(raw)
    if (!parsed.success) {
      issues.push({ where, message: shapeIssueMessage('模块卡', shapeIssuesOf(parsed), keysOf(raw)) })
      continue
    }
    const module = parsed.data
    const scope = scopeById.get(module.id)
    if (!scope || ids.has(module.id)) {
      issues.push({ where, message: '模块 id 未知或重复' })
      continue
    }
    const citeIssues = citationIssues(module.entry, analysis, `${where}.entry`)
    if (!scope.filePaths.includes(module.entry.path)) citeIssues.push(`${where}.entry: 入口不在模块范围`)
    const keySymbols = module.keySymbols.filter((key) => analysis.symbols.some((symbol) =>
      symbol.name === key.name && symbol.path === key.path && symbol.line === key.line))
    if (keySymbols.length === 0) citeIssues.push(`${where}.keySymbols: 没有真实符号`)
    if (keySymbols.length !== module.keySymbols.length) citeIssues.push(`${where}.keySymbols: 包含未知符号，已剔除`)
    if (citeIssues.length > 0) {
      issues.push(...citeIssues.map((message) => ({ where, message })))
      if (!scope.filePaths.includes(module.entry.path) || keySymbols.length === 0) continue
    }
    ids.add(module.id)
    modules.push({ ...module, keySymbols })
  }
  return { modules, issues }
}

export function buildSemanticGraph(
  scopes: SemanticModuleScope[],
  depEdges: RepoAnalysisArtifact['depEdges'],
): SemanticGraphEdge[] {
  const ownerByPath = new Map(scopes.flatMap((scope) => scope.filePaths.map((path) => [path, scope.id] as const)))
  const pairs = new Map<string, { from: string; to: string; typeOnly: boolean }>()
  for (const edge of depEdges) {
    if (edge.resolution !== 'in-scope' || !edge.to) continue
    const from = ownerByPath.get(edge.from)
    const to = ownerByPath.get(edge.to)
    if (!from || !to || from === to) continue
    const key = `${from}\0${to}`
    const previous = pairs.get(key)
    pairs.set(key, { from, to, typeOnly: previous ? previous.typeOnly && edge.typeOnly : edge.typeOnly })
  }
  return [...pairs.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, edge]) => ({
    id: `semantic:${key.replace('\0', ':')}`,
    from: edge.from,
    to: edge.to,
    typeOnly: edge.typeOnly,
  }))
}

export function validateSemanticGraph(
  input: unknown,
  scopes: SemanticModuleScope[],
  analysis: RepoAnalysisArtifact,
): { graph: SemanticGraphEdge[]; issues: SemanticGateIssue[] } {
  const expected = buildSemanticGraph(scopes, analysis.depEdges)
  const byId = new Map(expected.map((edge) => [edge.id, edge]))
  if (!Array.isArray(input)) return { graph: [], issues: [{ where: 'graph', message: '语义关系不是数组' }] }
  const graph: SemanticGraphEdge[] = []
  const issues: SemanticGateIssue[] = []
  const seen = new Set<string>()
  for (const [index, raw] of input.entries()) {
    const edge = raw as SemanticGraphEdge
    const actual = edge && byId.get(edge.id)
    if (!actual || seen.has(edge.id) || edge.from !== actual.from || edge.to !== actual.to || edge.typeOnly !== actual.typeOnly) {
      issues.push({ where: `graph[${index}]`, message: '关系不对应真实范围内文件依赖，已剔除' })
      continue
    }
    seen.add(edge.id)
    graph.push(actual)
  }
  return { graph, issues }
}

function evidenceIssueMessage(
  evidence: SemanticCitation[],
  files: Set<string>,
  analysis: RepoAnalysisArtifact,
  where: string,
): string {
  if (evidence.length === 0) return '没有给出源码证据'
  const outside = evidence.find((cite) => !files.has(cite.path))
  if (outside) return `证据文件不在模块范围内：${outside.path}`
  return evidence.flatMap((cite) => citationIssues(cite, analysis, where))[0] ?? '证据未通过引用校验'
}

export function validateLearningPath(
  input: unknown,
  analysis: RepoAnalysisArtifact,
  modules: SemanticModule[],
  scopes: SemanticModuleScope[],
  graph: SemanticGraphEdge[],
): { path?: SemanticLearningPath; issues: SemanticGateIssue[] } {
  const issues: SemanticGateIssue[] = []
  const parsed = SemanticLearningPathSchema.safeParse(input)
  if (!parsed.success) return { issues: [{ where: 'learningPath', message: shapeIssueMessage('学习路径', shapeIssuesOf(parsed), keysOf(input)) }] }
  const moduleById = new Map(modules.map((module) => [module.id, module]))
  const scopeById = new Map(scopes.map((scope) => [scope.id, scope]))
  const edgeById = new Map(graph.map((edge) => [edge.id, edge]))
  const ids = new Set<string>()
  const steps = parsed.data.steps.flatMap((step, index) => {
    const where = `learningPath.steps[${index}]`
    if (ids.has(step.id)) {
      issues.push({ where, message: '步骤 id 重复' })
      return []
    }
    const module = moduleById.get(step.moduleId)
    if (!module) {
      issues.push({ where, message: scopeById.has(step.moduleId)
        ? `该模块知识卡未通过门禁：${step.moduleId}`
        : `moduleId 不在模块范围内：${step.moduleId}` })
      return []
    }
    const files = new Set([
      ...(scopeById.get(step.moduleId)?.filePaths ?? []),
      module.entry.path,
      ...module.keySymbols.map((symbol) => symbol.path),
    ])
    const evidence = step.evidence.filter((cite) => files.has(cite.path) && citationIssues(cite, analysis, `${where}.evidence`).length === 0)
    const relationEdgeIds = step.relationEdgeIds.filter((id) => {
      const edge = edgeById.get(id)
      return edge && (edge.from === module.id || edge.to === module.id)
    })
    if (evidence.length === 0) {
      issues.push({ where, message: evidenceIssueMessage(step.evidence, files, analysis, `${where}.evidence`) })
      return []
    }
    ids.add(step.id)
    return [{ ...step, evidence, relationEdgeIds }]
  })
  if (steps.length === 0) {
    issues.push({ where: 'learningPath', message: '没有通过校验的学习步骤' })
    return { issues }
  }
  return { path: { steps }, issues }
}

export function validateChallenges(
  input: unknown,
  analysis: RepoAnalysisArtifact,
  scopes: SemanticModuleScope[],
): { challenges: SemanticChallenge[]; issues: SemanticGateIssue[] } {
  const issues: SemanticGateIssue[] = []
  if (!Array.isArray(input)) return { challenges: [], issues: [{ where: 'challenges', message: '挑战不是数组' }] }
  const scopeById = new Map(scopes.map((scope) => [scope.id, scope]))
  const ids = new Set<string>()
  const challenges: SemanticChallenge[] = []
  for (const [index, raw] of input.entries()) {
    const where = `challenges[${index}]`
    const parsed = SemanticChallengeSchema.safeParse(raw)
    if (!parsed.success) {
      issues.push({ where, message: shapeIssueMessage('挑战', shapeIssuesOf(parsed), keysOf(raw)) })
      continue
    }
    const challenge = parsed.data
    const scope = scopeById.get(challenge.moduleId)
    const optionIds = new Set(challenge.options?.map((option) => option.id) ?? [])
    const answerValid = challenge.type === 'judge'
      ? challenge.answer === 'true' || challenge.answer === 'false'
      : optionIds.has(challenge.answer)
    const evidence = challenge.evidence.filter((cite) => scope?.filePaths.includes(cite.path)
      && citationIssues(cite, analysis, `${where}.evidence`).length === 0)
    if (!scope || ids.has(challenge.id) || !answerValid || evidence.length === 0
      || (challenge.type === 'choice' && (challenge.options?.length ?? 0) < 2)) {
      issues.push({ where, message: '模块/答案/选项/证据无效或 id 重复，已剔除' })
      continue
    }
    ids.add(challenge.id)
    challenges.push({ ...challenge, evidence })
  }
  return { challenges, issues }
}

export function semanticDemoSource(
  analysis: RepoAnalysisArtifact,
  artifact: SemanticLayerArtifact,
): DemoGateSource {
  const cards = artifact.features['knowledge-card'].state === 'ready' ? artifact.modules : []
  const cardById = new Map(cards.map((module) => [module.id, module]))
  const modules: ModuleCard[] = artifact.moduleScopes.map((scope) => {
    const card = cardById.get(scope.id)
    if (card) return card
    const symbols = analysis.symbols.filter((symbol) => scope.filePaths.includes(symbol.path))
      .sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line)
    const entry = symbols[0]
    return {
      id: scope.id,
      name: scope.name,
      tagline: '结构范围 · 尚无知识卡',
      layer: 'utility',
      summary: '此步骤只展示真实文件、符号与静态依赖。',
      details: ['未生成知识卡，不补充语义结论。'],
      entry: {
        path: entry?.path ?? scope.filePaths[0]!,
        startLine: entry?.line ?? 1,
        endLine: entry?.endLine ?? 1,
        repoVersion: analysis.repo.version,
      },
      keySymbols: symbols.slice(0, 3).map((symbol) => ({ name: symbol.name, path: symbol.path, line: symbol.line })),
      fixture: false,
    }
  })
  const known = new Set(analysis.files.map((file) => file.path))
  const depEdges: DepEdge[] = analysis.depEdges.flatMap((edge) => edge.resolution === 'in-scope' && edge.to && known.has(edge.to)
    ? [{ from: edge.from, to: edge.to, kind: edge.kind, typeOnly: edge.typeOnly }]
    : [])
  const symbols: RepoSymbol[] = analysis.symbols.map((symbol) => ({
    name: symbol.name,
    kind: symbol.kind,
    path: symbol.path,
    line: symbol.line,
    endLine: symbol.endLine,
    exported: symbol.exported,
  }))
  return {
    repo: { commit: analysis.repo.version },
    files: analysis.files,
    source: analysis.sourceText,
    symbols,
    depEdges,
    modules,
    graph: { edges: artifact.graph },
    learningPath: artifact.learningPath,
  }
}

export function emptySemanticArtifact(analysis: RepoAnalysisArtifact, model: string, providerHost: string, configHash: string, provider: 'byok' | 'qca' = 'byok'): SemanticLayerArtifact {
  const now = new Date().toISOString()
  const provenance = {
    kind: provider,
    providerHost,
    model,
    generationConfigHash: configHash,
    promptVersion: 'v1',
    artifactVersion: '1',
    granularity: 'knowledge-card' as const,
    generatedAt: now,
  }
  return SemanticLayerArtifactSchema.parse({
    schemaVersion: 1,
    repoId: analysis.repo.id,
    repoVersion: analysis.repo.version,
    scopeHash: analysis.scope.scopeHash,
    analysisHash: analysis.analysisHash,
    provenance,
    featureProvenance: { 'knowledge-card': null, 'mechanism-demo': null, challenges: null },
    moduleScopes: [],
    modules: [],
    graph: [],
    challenges: [],
    answerKey: {},
    demoScenes: [],
    features: {
      'knowledge-card': { state: 'pending' },
      'mechanism-demo': { state: 'pending' },
      challenges: { state: 'pending' },
    },
    generation: {
      status: 'idle', completedFeatures: [], failedFeatures: [], requests: 0,
      durationMs: 0, stopReason: null,
      usage: { estimatedInputTokens: 0, estimatedOutputTokens: 0, providerInputTokens: null, providerOutputTokens: null, providerTotalTokens: null },
    },
    gate: { structure: 'not-run', citations: 'not-run', dependencies: 'not-run', challenges: 'not-run', demo: 'not-run' },
  })
}
