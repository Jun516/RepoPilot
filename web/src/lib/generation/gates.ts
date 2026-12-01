import { PROMPT_VERSION, ARTIFACT_VERSION } from './version'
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
import type { DemoAction, DemoEvidence, PanelRow, SymbolRef } from '../demo/scene'
import type { DemoGateSource, GenerationBatchPlan, GenerationCandidates } from './types'

export interface SemanticGateIssue {
  code?: 'relation_edge_filtered' | 'step_rejected'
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

type CandidateRecord = Record<string, unknown>

function candidateRecord(value: unknown): CandidateRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as CandidateRecord : {}
}

export function resolveGenerationCandidate(
  input: unknown,
  batch: Pick<GenerationBatchPlan, 'kind' | 'moduleId'>,
  candidates: GenerationCandidates | undefined,
  analysis: RepoAnalysisArtifact,
  graph: SemanticGraphEdge[],
  strict = false,
): { value: unknown; issues: SemanticGateIssue[] } {
  if (batch.kind === 'discover') return { value: input, issues: [] }
  const issues: SemanticGateIssue[] = []
  if (!candidates || !batch.moduleId) {
    return { value: null, issues: [{ where: 'candidates', message: '缺少确定性符号或文件候选字典' }] }
  }
  const symbolById = new Map(candidates.symbols.map((symbol) => [symbol.id, symbol]))
  const fileById = new Map(candidates.files.map((file) => [file.id, file]))
  const root = candidateRecord(input)
  const resolveSymbol = (value: unknown, where: string): SymbolRef | null => {
    const ref = candidateRecord(value)
    const symbol = typeof ref.symbolId === 'string' ? symbolById.get(ref.symbolId) : undefined
    if (!symbol) {
      issues.push({ where, message: `未知符号候选 ${typeof ref.symbolId === 'string' ? ref.symbolId : '（缺失）'}` })
      return null
    }
    return { name: symbol.name, path: symbol.path, line: symbol.line, endLine: symbol.endLine }
  }
  const resolveRange = (value: unknown, where: string): SemanticCitation | null => {
    const ref = candidateRecord(value)
    const file = typeof ref.fileId === 'string' ? fileById.get(ref.fileId) : undefined
    const startLine = ref.startLine
    const endLine = ref.endLine
    if (!file || !Number.isInteger(startLine) || !Number.isInteger(endLine) || (startLine as number) < 1
      || (endLine as number) < (startLine as number) || (endLine as number) > file.lineCount) {
      issues.push({ where, message: `文件候选或行区间无效 ${typeof ref.fileId === 'string' ? ref.fileId : '（缺失）'} ${String(startLine)}-${String(endLine)}` })
      return null
    }
    const cite = { path: file.path, startLine: Number(startLine), endLine: Number(endLine), repoVersion: analysis.repo.version }
    if (candidates.sliced) {
      const slice = symbolById.get(String(ref.symbolId))
      if (strict && (!slice || slice.path !== file.path || cite.startLine < slice.line || cite.endLine > slice.endLine)) {
        issues.push({ where, message: '引用超出本批 AST 片段或 symbolId 与文件不匹配' })
        return null
      }
      if (typeof ref.anchor === 'string' && ref.anchor &&
          !checkCitation({ ...cite, anchor: ref.anchor }, where, { repo: { commit: analysis.repo.version }, files: analysis.files, source: analysis.sourceText }).length) {
        if (strict && slice && !slice.code?.split('\n').slice(cite.startLine - slice.line, cite.endLine - slice.line + 1).join('\n').includes(ref.anchor)) {
          issues.push({ where, message: '引用锚点超出本批 AST 片段' })
          return null
        }
        return { ...cite, anchor: ref.anchor }
      }
    }
    return cite
  }
  const resolveEvidence = (value: unknown, where: string): DemoEvidence | null => {
    const cite = resolveRange(value, where)
    const ref = candidateRecord(value)
    if (!cite || typeof ref.where !== 'string' || ref.where.length === 0) {
      if (cite) issues.push({ where, message: '演示证据缺少 where' })
      return null
    }
    return { cite, where: ref.where }
  }
  const resolveSymbols = (value: unknown, where: string): SymbolRef[] | null => {
    if (!Array.isArray(value)) {
      issues.push({ where, message: '符号候选不是数组' })
      return null
    }
    const resolved = value.flatMap((item, index) => {
      const symbol = resolveSymbol(item, `${where}[${index}]`)
      return symbol ? [symbol] : []
    })
    return resolved
  }
  const resolveRanges = (value: unknown, where: string): SemanticCitation[] | null => {
    if (!Array.isArray(value)) {
      issues.push({ where, message: '证据候选不是数组' })
      return null
    }
    return value.flatMap((item, index) => {
      const cite = resolveRange(item, `${where}[${index}]`)
      return cite ? [cite] : []
    })
  }
  if (batch.kind === 'cards') {
    const modules = Array.isArray(root.modules) ? root.modules.flatMap((item, index) => {
      const raw = candidateRecord(item)
      const where = `modules[${index}]`
      const entry = resolveRange(raw.entry, `${where}.entry`)
      const keySymbols = resolveSymbols(raw.keySymbols, `${where}.keySymbols`)
      if (!entry || !keySymbols) return []
      return [{
        ...raw,
        id: batch.moduleId,
        entry,
        keySymbols: keySymbols.map(({ name, path, line }) => ({ name, path, line })),
        fixture: false,
      }]
    }) : []
    if (!Array.isArray(root.modules) || modules.length === 0) issues.push({ where: 'modules', message: '没有可还原的知识卡' })
    return { value: { modules }, issues }
  }
  if (batch.kind === 'path') {
    const steps = Array.isArray(root.steps) ? root.steps.flatMap((item, index) => {
      const raw = candidateRecord(item)
      const where = `steps[${index}]`
      const evidence = resolveRanges(raw.evidence, `${where}.evidence`)
      if (!evidence) return []
      return [{ ...raw, moduleId: batch.moduleId, evidence }]
    }) : []
    if (!Array.isArray(root.steps) || steps.length === 0) issues.push({ where: 'steps', message: '没有可还原的学习步骤' })
    return { value: { steps }, issues }
  }
  if (batch.kind === 'demo') {
    const edgeById = new Map(graph.map((edge) => [edge.id, edge]))
    const resolveAction = (value: unknown, where: string): DemoAction | null => {
      const raw = candidateRecord(value)
      if (raw.kind === 'focus') {
        const relationEdgeIds: string[] = []
        const neighbors: string[] = []
        for (const id of Array.isArray(raw.relationEdgeIds) ? raw.relationEdgeIds : []) {
          const edge = typeof id === 'string' ? edgeById.get(id) : undefined
          if (!edge || (edge.from !== batch.moduleId && edge.to !== batch.moduleId) || relationEdgeIds.includes(edge.id)) {
            issues.push({ code: 'relation_edge_filtered', where, message: '未知、重复或不属于当前模块的关系边已过滤' })
            continue
          }
          relationEdgeIds.push(edge.id)
          const neighbor = edge.from === batch.moduleId ? edge.to : edge.from
          if (neighbor !== batch.moduleId && !neighbors.includes(neighbor)) neighbors.push(neighbor)
        }
        return { kind: 'focus', moduleId: batch.moduleId!, neighbors, relationEdgeIds }
      }
      if (raw.kind === 'flow') {
        if (typeof raw.fromModuleId !== 'string' || typeof raw.toModuleId !== 'string' || (raw.direction !== 'in' && raw.direction !== 'out')) {
          issues.push({ where, message: 'flow 模块或方向字段无效' })
          return null
        }
        return {
          kind: 'flow',
          direction: raw.direction,
          fromModuleId: raw.fromModuleId,
          toModuleId: raw.toModuleId,
          ...(typeof raw.edgeId === 'string' ? { edgeId: raw.edgeId } : {}),
          ...(typeof raw.payloadLabel === 'string' ? { payloadLabel: raw.payloadLabel } : {}),
        }
      }
      if (raw.kind === 'invoke') {
        const caller = resolveSymbol(raw.caller, `${where}.caller`)
        const callee = resolveSymbol(raw.callee, `${where}.callee`)
        const at = resolveEvidence(raw.at, `${where}.at`)
        return caller && callee && at ? { kind: 'invoke', caller, callee, at } : null
      }
      if (raw.kind === 'stateDelta') {
        const init = resolveEvidence(raw.init, `${where}.init`)
        const update = resolveEvidence(raw.update, `${where}.update`)
        if (typeof raw.symbol !== 'string' || typeof raw.from !== 'string' || typeof raw.to !== 'string') {
          issues.push({ where, message: 'stateDelta 文本字段无效' })
          return null
        }
        return init && update ? { kind: 'stateDelta', symbol: raw.symbol, from: raw.from, to: raw.to, init, update } : null
      }
      if (raw.kind === 'branch') {
        const at = resolveEvidence(raw.at, `${where}.at`)
        const arms = Array.isArray(raw.arms) ? raw.arms.filter((arm): arm is string => typeof arm === 'string') : []
        if (!at || !Array.isArray(raw.arms) || arms.length !== raw.arms.length) {
          issues.push({ where, message: 'branch 证据或分支文本无效' })
          return null
        }
        return { kind: 'branch', at, arms }
      }
      if (raw.kind === 'expand') {
        const symbols = resolveSymbols(raw.symbols, `${where}.symbols`)
        return symbols ? { kind: 'expand', moduleId: batch.moduleId!, symbols } : null
      }
      issues.push({ where, message: `未知演示动作 ${typeof raw.kind === 'string' ? raw.kind : '（缺失）'}` })
      return null
    }
    const resolvePanel = (value: unknown, where: string): PanelRow | null => {
      const raw = candidateRecord(value)
      if (raw.kind === 'metrics') {
        return typeof raw.label === 'string' && typeof raw.value === 'number'
          ? { kind: 'metrics', label: raw.label, value: raw.value, ...(typeof raw.cumulative === 'boolean' ? { cumulative: raw.cumulative } : {}) }
          : null
      }
      if (raw.kind === 'stateDelta') {
        const init = resolveEvidence(raw.init, `${where}.init`)
        const update = resolveEvidence(raw.update, `${where}.update`)
        return typeof raw.text === 'string' && init && update ? { kind: 'stateDelta', text: raw.text, init, update } : null
      }
      if (raw.kind === 'ops' || raw.kind === 'calls' || raw.kind === 'events' || raw.kind === 'structure' || raw.kind === 'evidenceOnly') {
        const evidence = resolveEvidence(raw.evidence, `${where}.evidence`)
        return typeof raw.text === 'string' && evidence ? { kind: raw.kind, text: raw.text, evidence } : null
      }
      issues.push({ where, message: `未知演示面板 ${typeof raw.kind === 'string' ? raw.kind : '（缺失）'}` })
      return null
    }
    const steps = Array.isArray(root.steps) ? root.steps.flatMap((item, index) => {
      const raw = candidateRecord(item)
      const where = `steps[${index}]`
      const actions = Array.isArray(raw.actions) ? raw.actions.flatMap((action, actionIndex) => {
        const resolved = resolveAction(action, `${where}.actions[${actionIndex}]`)
        return resolved ? [resolved] : []
      }) : []
      const panel = Array.isArray(raw.panel) ? raw.panel.flatMap((row, panelIndex) => {
        const resolved = resolvePanel(row, `${where}.panel[${panelIndex}]`)
        return resolved ? [resolved] : []
      }) : []
      if (!Array.isArray(raw.actions) || !Array.isArray(raw.panel) || actions.length === 0 || panel.length === 0) {
        issues.push({ code: 'step_rejected', where, message: '演示步骤缺少可解析的动作或面板' })
        return []
      }
      return [{ ...raw, moduleId: batch.moduleId, actions, panel }]
    }) : []
    if (!Array.isArray(root.steps) || steps.length === 0) issues.push({ where: 'steps', message: '没有可还原的演示步骤' })
    return { value: { steps }, issues }
  }
  const challenges = Array.isArray(root.challenges) ? root.challenges.flatMap((item, index) => {
    const raw = candidateRecord(item)
    const where = `challenges[${index}]`
    const evidence = resolveRanges(raw.evidence, `${where}.evidence`)
    if (!evidence) return []
    return [{ ...raw, moduleId: batch.moduleId, evidence, fixture: false }]
  }) : []
  if (!Array.isArray(root.challenges) || challenges.length === 0) issues.push({ where: 'challenges', message: '没有可还原的挑战' })
  return { value: { challenges }, issues }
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

export function structuralCard(analysis: RepoAnalysisArtifact, scope: SemanticModuleScope): SemanticModule {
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
}

export function semanticDemoSource(
  analysis: RepoAnalysisArtifact,
  artifact: SemanticLayerArtifact,
  acceptedCards?: ReadonlySet<string>,
): DemoGateSource {
  const cards = artifact.features['knowledge-card'].state === 'ready' ? artifact.modules : artifact.modules.filter(card => acceptedCards?.has(card.id))
  const cardById = new Map(cards.map((module) => [module.id, module]))
  const modules: ModuleCard[] = artifact.moduleScopes.map((scope) => {
    const card = cardById.get(scope.id)
    if (card) return card
    return structuralCard(analysis, scope)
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

export function emptySemanticArtifact(analysis: RepoAnalysisArtifact, model: string, providerHost: string, configHash: string): SemanticLayerArtifact {
  const now = new Date().toISOString()
  const provenance = {
    kind: 'byok' as const,
    providerHost,
    model,
    generationConfigHash: configHash,
    promptVersion: PROMPT_VERSION,
    artifactVersion: ARTIFACT_VERSION,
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
