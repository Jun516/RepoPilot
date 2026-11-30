import { checkCitation, type CitationSource } from '@repopilot/evidence'
import type { DemoGateIssue, GenerationBatchPlan } from '../types'

/** 只读事实来自适配视图或同版本的结构分析快照。 */
interface ShadowSnapshot {
  repo: { id: string; version: string }
  files: CitationSource['files']
  sourceText: Record<string, string>
  symbols: readonly { name: string; path: string; line: number }[]
}

interface ShadowScope {
  id: string
  filePaths: readonly string[]
}

type ShadowBatch = Pick<GenerationBatchPlan, 'kind' | 'moduleId' | 'candidates'> & {
  /** 在线使用解析候选 ID 之前的 JSON，离线使用工件中的模块/步骤。 */
  value: unknown
  demoIssues?: readonly DemoGateIssue[]
  resolutionIssues?: readonly { where: string; message: string }[]
}

export interface ShadowIssue {
  repo: string
  moduleOrBatch: string
  checkType: 'a' | 'b' | 'c'
  citationLoc: string
  reason: string
  sourceSnippet: string
  anchor?: string
  symbolId?: string
  batchKey?: string
}

type Fields = Record<string, unknown>
const object = (value: unknown): Fields =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {}
const items = (value: unknown): unknown[] => Array.isArray(value) ? value : []
const text = (value: unknown): string => typeof value === 'string' ? value : ''

interface Location {
  path: string
  start: number
  end: number
}

const symbolKey = (name: string, path: string, line: number) => JSON.stringify([name, path, line])

/** 只为报告截取原文。锚点判定由共享 checkCitation 完成。 */
function sourceReader(snapshot: ShadowSnapshot) {
  const cache = new Map<string, string[]>()
  return ({ path, start, end }: Location): string | undefined => {
    if (!Object.hasOwn(snapshot.sourceText, path)) return undefined
    let lines = cache.get(path)
    if (!lines) {
      lines = snapshot.sourceText[path]?.split('\n') ?? []
      cache.set(path, lines)
    }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start || end > lines.length) return undefined
    return lines.slice(start - 1, end).join('\n')
  }
}

type AnchorSample = Location & { moduleId: string; where: string; anchor: string; snapshotIssues: string[] }

export function auditShadow(snapshot: ShadowSnapshot, scopes: readonly ShadowScope[], batch: ShadowBatch,
  recordAnchor?: (sample: AnchorSample) => void): ShadowIssue[] {
  if (batch.kind === 'discover') return []
  const result: ShadowIssue[] = []
  const filesById = new Map(batch.candidates?.files.map(file => [file.id, file.path]))
  const symbolsById = new Map(batch.candidates?.symbols.map(symbol => [symbol.id, symbol]))
  const allowed = batch.candidates ? new Set(filesById.values()) : undefined
  const scopeById = new Map(scopes.map(scope => [scope.id, new Set(scope.filePaths)]))
  const symbols = new Set(snapshot.symbols.map(s => symbolKey(s.name, s.path, s.line)))
  const source = { repo: { commit: snapshot.repo.version }, files: snapshot.files, source: snapshot.sourceText }
  const lineCounts = new Map(snapshot.files.map(file => [file.path, file.lineCount]))
  const read = sourceReader(snapshot)
  const value = object(batch.value)

  function locate(ref: Fields): Location {
    const symbol = symbolsById.get(text(ref.symbolId))
    const path = typeof ref.fileId === 'string' ? filesById.get(ref.fileId)
      : typeof ref.symbolId === 'string' ? symbol?.path : text(ref.path)
    const start = ref.startLine ?? ref.lineNumber ?? ref.line ?? symbol?.line
    const end = ref.endLine ?? (ref.lineNumber === undefined && ref.startLine === undefined ? symbol?.endLine : undefined) ?? start
    return { path: path ?? '', start: typeof start === 'number' ? start : 0, end: typeof end === 'number' ? end : 0 }
  }

  function note(moduleId: string, type: ShadowIssue['checkType'], where: string, reason: string, loc?: Location,
    original?: Pick<ShadowIssue, 'anchor' | 'symbolId'>) {
    const actual = loc && read(loc)
    const suffix = loc?.path ? ' · ' + loc.path + ':' + loc.start + '-' + loc.end : ''
    result.push({
      repo: snapshot.repo.id, moduleOrBatch: moduleId || batch.kind, checkType: type,
      citationLoc: where + suffix, reason, sourceSnippet: actual?.slice(0, 320) ?? '', ...original,
    })
  }

  function citation(raw: unknown, moduleId: string, where: string, bind: boolean) {
    const outer = object(raw)
    const ref = outer.cite !== undefined ? object(outer.cite) : outer
    const loc = locate(ref)
    const anchor = text(ref.anchor)
    const cite = { path: loc.path, startLine: loc.start, endLine: loc.end, anchor,
      repoVersion: ref.repoVersion === undefined ? snapshot.repo.version : text(ref.repoVersion) }
    const failures = new Set<string>()
    const original = { anchor, symbolId: text(ref.symbolId) }
    const citationIssues = checkCitation(cite, where, source)
    if (batch.candidates?.sliced) {
      const slice = batch.candidates.symbols.find(item => item.path === loc.path &&
        loc.start >= item.line && loc.end <= item.endLine && (ref.symbolId === undefined || item.id === ref.symbolId))
      if (!slice) failures.add('slice_boundary')
      else if (!citationIssues.length && anchor && !slice.code?.split('\n').slice(loc.start - slice.line, loc.end - slice.line + 1).join('\n').includes(anchor)) {
        failures.add('slice_boundary')
      }
    }
    for (const issue of citationIssues) {
      if (issue.message.startsWith('锚点文本与源码不一致')) failures.add('anchor_mismatch')
      else if (issue.message.startsWith('repoVersion 不匹配')) failures.add('version_mismatch')
      else failures.add('invalid_source_range')
    }
    // 原始候选尚未过 CitationSchema 的正整数检查。
    if (!Number.isSafeInteger(loc.start) || !Number.isSafeInteger(loc.end) || loc.start < 1) failures.add('invalid_source_range')
    if (!anchor) note(moduleId, 'a', where, 'missing_anchor', loc, original)
    else recordAnchor?.({ ...loc, moduleId, where, anchor, snapshotIssues: [...failures] })
    for (const reason of failures) note(moduleId, 'a', where, reason, loc, original)
    if (bind) {
      if (!scopeById.get(moduleId)?.has(loc.path) || (allowed && !allowed.has(loc.path))) {
        note(moduleId, 'c', where, 'outside_module_evidence', loc, original)
      } else if (failures.size > 0) {
        note(moduleId, 'c', where, 'unbound_snapshot:' + [...failures].join(','), loc, original)
      }
    }
  }

  function structuralRef(raw: unknown, moduleId: string, where: string) {
    const ref = object(raw)
    const loc = locate(ref)
    const count = lineCounts.get(loc.path)
    if (count === undefined || !Number.isSafeInteger(loc.start) || !Number.isSafeInteger(loc.end) ||
        loc.start < 1 || loc.end < loc.start || loc.end > count) {
      note(moduleId, 'b', where, 'invalid_source_range', loc)
    } else if (!scopeById.get(moduleId)?.has(loc.path) || (allowed && !allowed.has(loc.path))) {
      note(moduleId, 'b', where, 'symbol_outside_module', loc)
    }
    return loc
  }

  function keySymbol(raw: unknown, moduleId: string, where: string) {
    const ref = object(raw)
    const loc = structuralRef(ref, moduleId, where)
    const named = symbolsById.get(text(ref.symbolId))
    const name = typeof ref.symbolId === 'string' ? named?.name : text(ref.name)
    if (!name || (named && named.line !== loc.start) || !symbols.has(symbolKey(name, loc.path, loc.start))) {
      note(moduleId, 'b', where, 'unknown_symbol', loc)
    }
  }

  // 识别显式源位置及结构化引用；不判断讲解词句本身的正确性。
  function explanation(value: unknown, moduleId: string, field: string) {
    const pending = [{ raw: value, where: field }]
    while (pending.length > 0) {
      const { raw, where } = pending.pop()!
      if (typeof raw === 'string') {
        const inline = /(?<![\p{L}\p{N}_./@-])([\p{L}\p{N}_./@-]+\.\w+)(?::L?|#L)(\d+)(?:[-–]L?(\d+))?/gu
        for (const match of raw.matchAll(inline)) {
          citation({ path: match[1], startLine: Number(match[2]), endLine: Number(match[3] ?? match[2]) },
            moduleId, where + '@' + match.index, true)
        }
      } else if (raw && typeof raw === 'object') {
        const ref = object(raw)
        if ('cite' in ref || 'path' in ref || 'symbolId' in ref || 'fileId' in ref) {
          citation(ref, moduleId, where, true)
        } else {
          for (const [key, part] of Object.entries(raw).reverse()) {
            pending.push({ raw: part, where: where + (Array.isArray(raw) ? '[' + key + ']' : '.' + key) })
          }
        }
      }
    }
  }

  if (batch.kind === 'cards') {
    items(value.modules).forEach((raw, i) => {
      const card = object(raw)
      const moduleId = batch.moduleId ?? text(card.id)
      const at = 'modules[' + i + ']'
      citation(card.entry, moduleId, at + '.entry', true)
      items(card.keySymbols).forEach((s, j) => keySymbol(s, moduleId, at + '.keySymbols[' + j + ']'))
      for (const field of ['tagline', 'summary', 'details', 'evidence', 'citations', 'references']) {
        explanation(card[field], moduleId, at + '.' + field)
      }
    })
    return result
  }

  const steps = items(batch.kind === 'challenges' ? value.challenges : value.steps)
  steps.forEach((raw, i) => {
    const step = object(raw)
    const moduleId = batch.moduleId ?? text(step.moduleId)
    const at = (batch.kind === 'challenges' ? 'challenges[' : 'steps[') + i + ']'
    if (batch.kind !== 'demo') {
      const evidence = items(step.evidence)
      if (!evidence.length && batch.kind === 'path') note(moduleId, 'c', at + '.evidence', 'missing_evidence')
      evidence.forEach((ref, j) => citation(ref, moduleId, at + '.evidence[' + j + ']', batch.kind === 'path'))
      return
    }
    for (const section of ['actions', 'panel']) {
      items(step[section]).forEach((part, j) => {
        const row = object(part)
        const prefix = at + '.' + section + '[' + j + '].'
        if (section === 'actions') {
          for (const key of ['caller', 'callee']) {
            if (row[key] !== undefined) structuralRef(row[key], moduleId, prefix + key)
          }
          items(row.symbols).forEach((symbol, k) => structuralRef(symbol, moduleId, prefix + 'symbols[' + k + ']'))
        }
        for (const key of ['at', 'init', 'update', 'evidence']) {
          if (row[key] !== undefined) citation(row[key], moduleId, prefix + key, false)
        }
      })
    }
  })

  // An unresolved action never reaches demoGate. Preserve the resolver's actual diagnostic as well.
  if (batch.kind === 'demo') {
    for (const issue of batch.resolutionIssues ?? []) {
      if (/\.actions(?:\[|\.)/.test(issue.where)) {
        note(batch.moduleId ?? '', 'c', issue.where, 'unresolved_action: ' + issue.message)
      }
    }
  }
  for (const issue of batch.demoIssues ?? []) {
    // 原有 demoGate 已核对动作、闭集与证据的双向配对。忽略数值、相机、面板排序等格式修正。
    const actionIssue = issue.where.includes('.actions') && (
      issue.code === 'action_evidence_invalid' || issue.code === 'action_closed_set_violation' || issue.code === 'panel_evidence_invalid')
    if (!actionIssue && issue.code !== 'panel_orphan_structure' && issue.code !== 'panel_orphan_mechanism' &&
        issue.code !== 'focus_invalid' && issue.code !== 'focus_module_missing') continue
    const match = /steps\[(\d+)\](?:\.(actions|panel)\[(\d+)\])?/.exec(issue.where)
    const step = object(steps[Number(match?.[1])])
    const part = match?.[2] ? object(items(step[match[2]])[Number(match[3])]) : {}
    const rawRef = part.at ?? part.update ?? part.init ?? part.evidence ?? items(part.symbols)[0]
    const ref = object(rawRef)
    note(batch.moduleId ?? text(step.moduleId), 'c', issue.where, issue.code + ': ' + issue.message, locate(object(ref.cite ?? ref)))
  }
  return result
}
