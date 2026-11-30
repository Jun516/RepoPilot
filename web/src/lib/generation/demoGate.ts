import type { Citation, DepEdge, GraphEdge, ModuleCard } from '@schema'
import { checkCitation } from '@repopilot/evidence'
import type { DemoAction, DemoEvidence, DemoScene, DemoStep, DemoTier, PanelRow, SymbolRef } from '../demo/scene'
import { deriveMetricsForSequence } from '../demo/derive/metrics'
import { detectCapabilities } from '../demo/derive/capabilities'
import { createSourceReader } from '../demo/derive/source'
import { deriveCalls, deriveBranches } from '../demo/derive/calls'
import { deriveStateEvents } from '../demo/derive/stateEvents'
import { dependencyEvidence } from '../demo/derive/buildScene'
import type {
  DemoCandidate,
  DemoGateExpected,
  DemoGateIssue,
  DemoGateIssueCode,
  DemoGateResult,
  DemoGateSource,
} from './types'

// V0.5C C-G1/G2-1RR · 候选演示门禁（纯函数，定点返修）。
// 只校验/降级/拒绝 BYOK 候选演示，不接 provider/UI/存储/IndexedDB/平台；输入不变、确定性。
// 证据源可以是预置 pack 或 analysis + semantic 的只读适配，不依赖数据来源。
// 任何实际裁剪/删除/重算/规范化都发稳定 issue；ready 必须 issues.length === 0。
// 不伪造 invoke、状态执行结果、调用关系或运行时指标。

const ACTION_KINDS = ['focus', 'flow', 'invoke', 'stateDelta', 'branch', 'expand'] as const
const PANEL_KINDS = ['metrics', 'stateDelta', 'ops', 'calls', 'events', 'structure', 'evidenceOnly'] as const
const PROVENANCE_FIELDS = ['providerHost', 'model', 'generationConfigHash', 'promptVersion', 'artifactVersion', 'granularity'] as const

const LIMIT_OUT_FLOW = 4
const LIMIT_IN_FLOW = 4
const LIMIT_INVOKE = 2
const LIMIT_STATE = 2
const LIMIT_BRANCH = 1
const LIMIT_EXPAND_SYMBOLS = 3

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}
function isPositiveInt(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 1
}
function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}
function citationKey(cite: Citation): string {
  return [cite.path, cite.startLine, cite.endLine, cite.repoVersion, cite.anchor ?? ''].join('|')
}
function symbolKey(ref: SymbolRef): string {
  return `${ref.name}|${ref.path}|${ref.line}|${ref.endLine}`
}

interface ClosedSets {
  moduleIds: Set<string>
  moduleById: Map<string, ModuleCard>
  graphEdgeById: Map<string, GraphEdge>
  symbolKeys: Set<string>
  filesOf: Map<string, Set<string>>
  reader: ReturnType<typeof createSourceReader>
  evidencePack: DemoGateSource
}

function buildClosedSets(pack: DemoGateSource): ClosedSets {
  return {
    moduleIds: new Set(pack.modules.map((m) => m.id)),
    moduleById: new Map(pack.modules.map((m) => [m.id, m])),
    graphEdgeById: new Map(pack.graph.edges.map((e) => [e.id, e])),
    symbolKeys: new Set(pack.symbols.map((s) => `${s.name}|${s.path}|${s.line}|${s.endLine}`)),
    filesOf: new Map(pack.modules.map((m) => [m.id, new Set([m.entry.path, ...m.keySymbols.map((k) => k.path)])])),
    reader: createSourceReader(pack),
    evidencePack: { ...pack, challenges: [] },
  }
}

function isSymbolRefShape(value: unknown): value is SymbolRef {
  if (!isObject(value)) return false
  return isNonEmptyString(value.name) && isNonEmptyString(value.path)
    && isPositiveInt(value.line) && isPositiveInt(value.endLine)
    && (value.line as number) <= (value.endLine as number)
}
function isCitationShape(value: unknown): value is Citation {
  if (!isObject(value)) return false
  return isNonEmptyString(value.path) && isPositiveInt(value.startLine) && isPositiveInt(value.endLine)
    && isNonEmptyString(value.repoVersion)
    && (value.startLine as number) <= (value.endLine as number)
    && (value.anchor === undefined || isNonEmptyString(value.anchor))
}
function validEvidence(value: unknown, where: string, sets: ClosedSets): DemoEvidence | undefined {
  if (!isObject(value) || !isNonEmptyString(value.where) || !isCitationShape(value.cite)) return undefined
  const cite = value.cite
  return checkCitation(cite, where, sets.evidencePack).length === 0 ? { cite, where: value.where } : undefined
}
function sourceLine(sets: ClosedSets, path: string, line: number): string {
  return sets.reader.read(path)?.lines[line - 1] ?? ''
}

// 面板配对需求：每个保留动作（或 expand 的每个 symbol）恰需一条对应面板行。
interface Req {
  kind: 'calls' | 'ops' | 'stateDelta' | 'structure'
  key: string
  key2?: string
  text: string
  evidence?: DemoEvidence
  init?: DemoEvidence
  update?: DemoEvidence
  satisfied: boolean
}
interface KeptAction {
  action: DemoAction
  reqs: Req[]
}

function stateDeltaText(symbol: string, from: string, to: string): string {
  return `${symbol}: ${from} → ${to}（源码赋值，非运行结果）`
}

function panelOrderKey(value: unknown): string {
  if (!isObject(value)) return 'invalid'
  if (value.kind === 'stateDelta') {
    const init = isObject(value.init) && isCitationShape(value.init.cite) ? citationKey(value.init.cite) : 'invalid'
    const update = isObject(value.update) && isCitationShape(value.update.cite) ? citationKey(value.update.cite) : 'invalid'
    return `stateDelta:${init}:${update}`
  }
  const evidence = isObject(value.evidence) && isCitationShape(value.evidence.cite) ? citationKey(value.evidence.cite) : 'invalid'
  return `${String(value.kind)}:${evidence}`
}

function flowEvidence(
  pack: DemoGateSource,
  sets: ClosedSets,
  moduleId: string,
  relationEdgeIds: string[],
  direction: 'in' | 'out',
  from: string,
  to: string,
  edgeId: unknown,
  preferredLabel: unknown,
  occurrence: number,
): { evidence: DemoEvidence; edge: DepEdge } | undefined {
  const moduleFiles = sets.filesOf.get(moduleId)
  if (!moduleFiles) return undefined
  const relationEdges = relationEdgeIds.flatMap((id) => {
    const edge = sets.graphEdgeById.get(id)
    return edge ? [edge] : []
  })
  const matches: { evidence: DemoEvidence; edge: DepEdge; label: string; from: string; to: string; edgeId?: string }[] = []
  const sourceEdges = pack.depEdges.filter((edge) => direction === 'out' ? moduleFiles.has(edge.from) : moduleFiles.has(edge.to))
  const candidateEdges = direction === 'out' ? sourceEdges.slice(0, 4) : sourceEdges
  let incomingCount = 0
  for (const edge of candidateEdges) {
    let actionFrom: string
    let actionTo: string
    let actionEdgeId: string | undefined
    let label: string
    if (direction === 'out') {
      const target = pack.modules.find((module) => module.id !== moduleId && sets.filesOf.get(module.id)?.has(edge.to))
        ?? pack.modules.find((module) => sets.filesOf.get(module.id)?.has(edge.to))
      if (!target) continue
      actionFrom = moduleId
      actionTo = target.id
      actionEdgeId = relationEdges.find((item) => item.from === moduleId && item.to === target.id)?.id
      label = `${edge.kind}${edge.typeOnly ? ' type' : ''}: ${edge.from} → ${edge.to} · 非调用事实`
    } else {
      const graphEdge = relationEdges.find((item) => item.to === moduleId && sets.filesOf.get(item.from)?.has(edge.from))
      if (!graphEdge) continue
      actionFrom = graphEdge.from
      actionTo = graphEdge.to
      actionEdgeId = graphEdge.id
      label = `被依赖 · ${edge.kind}${edge.typeOnly ? ' type' : ''} · 工件结构关系，非调用事实`
    }
    const evidence = dependencyEvidence(pack, sets.reader, edge)
    if (!evidence) continue
    if (direction === 'in') {
      incomingCount += 1
      if (incomingCount > 4) break
    }
    if (actionFrom !== from || actionTo !== to || actionEdgeId !== edgeId || label !== preferredLabel) continue
    matches.push({ evidence, edge, label, from: actionFrom, to: actionTo, ...(actionEdgeId !== undefined ? { edgeId: actionEdgeId } : {}) })
  }
  return matches[occurrence]
}

interface StepOutcome {
  ok: boolean
  step?: DemoStep
}

function sanitizeStep(
  pack: DemoGateSource,
  raw: unknown,
  index: number,
  moduleIds: string[],
  sets: ClosedSets,
  issues: DemoGateIssue[],
): StepOutcome {
  const at = `scene.steps[${index}]`
  const fail = (code: DemoGateIssueCode, where: string, message: string): StepOutcome => {
    issues.push({ code, where, message })
    return { ok: false }
  }
  const note = (code: DemoGateIssueCode, where: string, message: string) => issues.push({ code, where, message })

  if (!isObject(raw)) return fail('step_shape_invalid', at, '步骤不是对象')
  if (!isNonEmptyString(raw.id) || !isNonEmptyString(raw.moduleId) || !isNonEmptyString(raw.title)) {
    return fail('step_shape_invalid', at, '步骤缺少 id/moduleId/title')
  }
  const stepId = raw.id
  const moduleId = raw.moduleId
  const title = raw.title
  if (!sets.moduleIds.has(moduleId)) {
    return fail('focus_module_missing', `${at}.moduleId`, `焦点模块不存在于 pack：${moduleId}`)
  }
  if (!Array.isArray(raw.actions) || !Array.isArray(raw.panel)) {
    return fail('step_shape_invalid', at, '步骤 actions/panel 不是数组')
  }
  const moduleFiles = sets.filesOf.get(moduleId)!

  // 唯一 focus。
  const focusActions = raw.actions.filter((a) => isObject(a) && a.kind === 'focus')
  if (focusActions.length !== 1) {
    return fail('focus_invalid', `${at}.actions`, `步骤必须恰有一个 focus 动作，实际 ${focusActions.length}`)
  }
  const rawFocus = focusActions[0] as Record<string, unknown>
  if (rawFocus.moduleId !== moduleId) {
    return fail('focus_invalid', `${at}.actions.focus`, 'focus.moduleId 与步骤 moduleId 不一致')
  }
  // relationEdgeIds 必须存在且与当前模块关联；neighbors 由最终 relationEdgeIds 确定性派生。
  const rawRelationEdges = Array.isArray(rawFocus.relationEdgeIds) ? rawFocus.relationEdgeIds : []
  if (!Array.isArray(rawFocus.relationEdgeIds)) {
    note('action_closed_set_violation', `${at}.actions.focus.relationEdgeIds`, 'relationEdgeIds 不是数组，已规范为空')
  }
  const relationEdgeIds: string[] = []
  for (const id of rawRelationEdges) {
    const edge = isNonEmptyString(id) ? sets.graphEdgeById.get(id) : undefined
    if (!edge || (edge.from !== moduleId && edge.to !== moduleId)) {
      note('action_closed_set_violation', `${at}.actions.focus.relationEdgeIds`, `关系边不存在或未关联当前模块：${String(id)}`)
      continue
    }
    if (relationEdgeIds.includes(id as string)) {
      note('action_closed_set_violation', `${at}.actions.focus.relationEdgeIds`, `关系边重复：${id as string}`)
      continue
    }
    relationEdgeIds.push(id as string)
  }
  const derivedNeighbors = [...new Set(relationEdgeIds.flatMap((id) => {
    const edge = sets.graphEdgeById.get(id)!
    return [edge.from, edge.to]
  }).filter((id) => id !== moduleId))]
  const rawNeighbors = Array.isArray(rawFocus.neighbors) ? rawFocus.neighbors : []
  if (!Array.isArray(rawFocus.neighbors) || JSON.stringify(rawNeighbors) !== JSON.stringify(derivedNeighbors)) {
    note('action_closed_set_violation', `${at}.actions.focus.neighbors`, 'neighbors 非法或与关联边精确顺序派生结果不一致，已规范化')
  }
  const focus: Extract<DemoAction, { kind: 'focus' }> = { kind: 'focus', moduleId, neighbors: derivedNeighbors, relationEdgeIds }

  // 当前模块的源码语义派生（mechanism 证据来源）。
  const derivedInvokes = deriveCalls(sets.reader, moduleFiles)
  const derivedStates = deriveStateEvents(sets.reader, moduleFiles)
  const derivedBranches = deriveBranches(sets.reader, moduleFiles)

  const kept: KeptAction[] = [{ action: focus, reqs: [] }]
  let outFlow = 0
  let inFlow = 0
  let invokeCount = 0
  let stateCount = 0
  let branchCount = 0
  let expandSymbols = 0
  const flowOccurrences = new Map<string, number>()

  for (const [ai, rawAction] of raw.actions.entries()) {
    const aat = `${at}.actions[${ai}]`
    if (!isObject(rawAction)) {
      note('action_kind_invalid', aat, '动作不是对象')
      continue
    }
    if (rawAction.kind === 'focus') continue
    if (!ACTION_KINDS.includes(rawAction.kind as typeof ACTION_KINDS[number])) {
      note('action_kind_invalid', aat, `未知动作 kind：${String(rawAction.kind)}`)
      continue
    }
    const kind = rawAction.kind as typeof ACTION_KINDS[number]

    if (kind === 'flow') {
      const direction = rawAction.direction
      const from = rawAction.fromModuleId
      const to = rawAction.toModuleId
      const edgeId = rawAction.edgeId
      const dirOk = direction === 'in' || direction === 'out'
      const closedOk = dirOk && isNonEmptyString(from) && sets.moduleIds.has(from)
        && isNonEmptyString(to) && sets.moduleIds.has(to)
        && (direction === 'out' ? from === moduleId : to === moduleId)
      if (!closedOk) {
        note('action_closed_set_violation', aat, 'flow 方向/模块归属/闭集无效，已删除')
        continue
      }
      if (edgeId !== undefined) {
        const ge = isNonEmptyString(edgeId) ? sets.graphEdgeById.get(edgeId) : undefined
        if (!ge || ge.from !== from || ge.to !== to) {
          note('action_closed_set_violation', aat, 'flow.edgeId 不存在或端点与 flow 不一致，已删除')
          continue
        }
      }
      if (direction === 'out' && outFlow >= LIMIT_OUT_FLOW) {
        note('action_limit_exceeded', aat, `outgoing flow 超过 ${LIMIT_OUT_FLOW}，已裁剪`)
        continue
      }
      if (direction === 'in' && inFlow >= LIMIT_IN_FLOW) {
        note('action_limit_exceeded', aat, `incoming flow 超过 ${LIMIT_IN_FLOW}，已裁剪`)
        continue
      }
      if (direction === 'out') outFlow += 1
      else inFlow += 1
      const flowKey = JSON.stringify([direction, from, to, edgeId, rawAction.payloadLabel])
      const occurrence = flowOccurrences.get(flowKey) ?? 0
      flowOccurrences.set(flowKey, occurrence + 1)
      const matched = flowEvidence(
        pack,
        sets,
        moduleId,
        relationEdgeIds,
        direction as 'in' | 'out',
        from as string,
        to as string,
        edgeId,
        rawAction.payloadLabel,
        occurrence,
      )
      if (!matched) {
        note('action_evidence_invalid', aat, 'flow 无真实 depEdge 源码证据，已删除')
        continue
      }
      const { evidence, edge } = matched
      const payloadLabel = direction === 'out'
        ? `${edge.kind}${edge.typeOnly ? ' type' : ''}: ${edge.from} → ${edge.to} · 非调用事实`
        : `被依赖 · ${edge.kind}${edge.typeOnly ? ' type' : ''} · 工件结构关系，非调用事实`
      if (rawAction.payloadLabel !== payloadLabel) {
        note('action_evidence_invalid', `${aat}.payloadLabel`, 'flow.payloadLabel 与确定性派生值不一致，已规范化')
      }
      const flowAction: Extract<DemoAction, { kind: 'flow' }> = {
        kind: 'flow',
        ...(edgeId !== undefined ? { edgeId: edgeId as string } : {}),
        direction: direction as 'in' | 'out',
        fromModuleId: from as string,
        toModuleId: to as string,
        payloadLabel,
      }
      const text = sourceLine(sets, evidence.cite.path, evidence.cite.startLine)
      kept.push({ action: flowAction, reqs: [{ kind: 'structure', key: citationKey(evidence.cite), text, evidence, satisfied: false }] })
      continue
    }

    if (kind === 'invoke') {
      if (invokeCount >= LIMIT_INVOKE) {
        note('action_limit_exceeded', aat, `invoke 超过 ${LIMIT_INVOKE}，已裁剪`)
        continue
      }
      const caller = rawAction.caller
      const callee = rawAction.callee
      const at = rawAction.at
      let matched: Extract<DemoAction, { kind: 'invoke' }> | undefined
      if (isSymbolRefShape(caller) && isSymbolRefShape(callee) && isObject(at) && isCitationShape(at.cite)) {
        const callerKey = symbolKey(caller)
        const calleeKey = symbolKey(callee)
        const atKey = citationKey(at.cite)
        const semanticMatches = derivedInvokes.filter((d) => symbolKey(d.caller) === callerKey
          && symbolKey(d.callee) === calleeKey && citationKey(d.at.cite) === atKey)
        matched = semanticMatches.find((d) => d.at.where === at.where) ?? semanticMatches[0]
      }
      if (!matched) {
        note('action_evidence_invalid', aat, 'invoke 与源码派生调用不精确匹配，已删除')
        continue
      }
      if (at.where !== matched.at.where) {
        note('panel_evidence_invalid', `${aat}.at.where`, 'invoke.at.where 与确定性派生值不一致，已规范化')
      }
      const text = sourceLine(sets, matched.at.cite.path, matched.at.cite.startLine)
      kept.push({ action: matched, reqs: [{ kind: 'calls', key: citationKey(matched.at.cite), text, evidence: matched.at, satisfied: false }] })
      invokeCount += 1
      continue
    }

    if (kind === 'stateDelta') {
      if (stateCount >= LIMIT_STATE) {
        note('action_limit_exceeded', aat, `stateDelta 超过 ${LIMIT_STATE}，已裁剪`)
        continue
      }
      const init = rawAction.init
      const update = rawAction.update
      let matched: Extract<DemoAction, { kind: 'stateDelta' }> | undefined
      if (isNonEmptyString(rawAction.symbol) && isNonEmptyString(rawAction.from) && isNonEmptyString(rawAction.to)
        && isObject(init) && isCitationShape(init.cite) && isObject(update) && isCitationShape(update.cite)) {
        const symbol = rawAction.symbol
        const from = rawAction.from
        const to = rawAction.to
        const initKey = citationKey(init.cite)
        const updateKey = citationKey(update.cite)
        const semanticMatches = derivedStates.filter((d) => d.symbol === symbol && d.from === from && d.to === to
          && citationKey(d.init.cite) === initKey && citationKey(d.update.cite) === updateKey)
        matched = semanticMatches.find((d) => d.init.where === init.where && d.update.where === update.where) ?? semanticMatches[0]
      }
      if (!matched) {
        note('action_evidence_invalid', aat, 'stateDelta 与源码派生赋值不精确匹配，已删除')
        continue
      }
      if (init.where !== matched.init.where) {
        note('panel_evidence_invalid', `${aat}.init.where`, 'stateDelta.init.where 与确定性派生值不一致，已规范化')
      }
      if (update.where !== matched.update.where) {
        note('panel_evidence_invalid', `${aat}.update.where`, 'stateDelta.update.where 与确定性派生值不一致，已规范化')
      }
      const text = stateDeltaText(matched.symbol, matched.from, matched.to)
      kept.push({
        action: matched,
        reqs: [{ kind: 'stateDelta', key: citationKey(matched.init.cite), key2: citationKey(matched.update.cite), text, init: matched.init, update: matched.update, satisfied: false }],
      })
      stateCount += 1
      continue
    }

    if (kind === 'branch') {
      if (branchCount >= LIMIT_BRANCH) {
        note('action_limit_exceeded', aat, `branch 超过 ${LIMIT_BRANCH}，已裁剪`)
        continue
      }
      const at = rawAction.at
      const armsOk = Array.isArray(rawAction.arms) && rawAction.arms.length > 0 && rawAction.arms.every((arm) => isNonEmptyString(arm))
      let matched: Extract<DemoAction, { kind: 'branch' }> | undefined
      if (armsOk && isObject(at) && isCitationShape(at.cite)) {
        const atKey = citationKey(at.cite)
        const semanticMatches = derivedBranches.filter((d) => citationKey(d.at.cite) === atKey)
        matched = semanticMatches.find((d) => d.at.where === at.where) ?? semanticMatches[0]
      }
      if (!matched) {
        note('action_evidence_invalid', aat, 'branch 非真实条件行或 arms 为空，已删除')
        continue
      }
      if (at.where !== matched.at.where) {
        note('panel_evidence_invalid', `${aat}.at.where`, 'branch.at.where 与确定性派生值不一致，已规范化')
      }
      const branchAction: Extract<DemoAction, { kind: 'branch' }> = { kind: 'branch', at: matched.at, arms: rawAction.arms as string[] }
      const text = sourceLine(sets, matched.at.cite.path, matched.at.cite.startLine)
      kept.push({ action: branchAction, reqs: [{ kind: 'ops', key: citationKey(matched.at.cite), text, evidence: matched.at, satisfied: false }] })
      branchCount += 1
      continue
    }

    // expand：moduleId 必须等于步骤模块；symbols 必须来自当前模块 keySymbols 且精确匹配 pack.symbols。
    if (rawAction.moduleId !== moduleId || !Array.isArray(rawAction.symbols)) {
      note('action_closed_set_violation', aat, 'expand.moduleId 与步骤不一致或 symbols 非数组，已删除')
      continue
    }
    const module = sets.moduleById.get(moduleId)!
    const validSymbols: SymbolRef[] = []
    const reqs: Req[] = []
    for (const rawSymbol of rawAction.symbols as unknown[]) {
      if (expandSymbols >= LIMIT_EXPAND_SYMBOLS) {
        note('action_limit_exceeded', aat, `expand 累计 symbols 超过 ${LIMIT_EXPAND_SYMBOLS}，已裁剪`)
        break
      }
      if (!isSymbolRefShape(rawSymbol)) {
        note('action_closed_set_violation', aat, 'expand 符号形状无效，已删除')
        continue
      }
      const keySymbol = module.keySymbols.find((k) => k.name === rawSymbol.name && k.path === rawSymbol.path && k.line === rawSymbol.line)
      const packSymbol = keySymbol ? pack.symbols.find((s) => s.name === keySymbol.name && s.path === keySymbol.path && s.line === keySymbol.line) : undefined
      if (!keySymbol || !packSymbol || symbolKey(packSymbol) !== symbolKey(rawSymbol)) {
        note('action_closed_set_violation', aat, 'expand 符号不属于当前模块 keySymbols 或与 pack 不精确匹配，已删除')
        continue
      }
      const cite = sets.reader.cite(packSymbol.path, packSymbol.line, `expand:${stepId}:${packSymbol.name}`)
      if (!cite) {
        note('action_evidence_invalid', aat, 'expand 符号声明位置无有效证据，已删除')
        continue
      }
      const ref: SymbolRef = { name: packSymbol.name, path: packSymbol.path, line: packSymbol.line, endLine: packSymbol.endLine }
      validSymbols.push(ref)
      reqs.push({ kind: 'structure', key: citationKey(cite.cite), text: sourceLine(sets, packSymbol.path, packSymbol.line), evidence: cite, satisfied: false })
      expandSymbols += 1
    }
    if (validSymbols.length > 0) {
      kept.push({ action: { kind: 'expand', moduleId, symbols: validSymbols }, reqs })
    }
  }

  // 面板处理：metrics 规范化；mechanism/structure 双向配对；evidenceOnly/events 文案规范。
  const canonicalMetrics = deriveMetricsForSequence(pack, moduleIds, index)
  const candidateMetrics = raw.panel.filter((r) => isObject(r) && r.kind === 'metrics')
  const metricsAtFront = raw.panel.slice(0, canonicalMetrics.length)
    .every((r, i) => isObject(r) && r.kind === 'metrics' && JSON.stringify(r) === JSON.stringify(canonicalMetrics[i]))
  if (candidateMetrics.length !== canonicalMetrics.length || !metricsAtFront
    || JSON.stringify(candidateMetrics) !== JSON.stringify(canonicalMetrics)) {
    note('metrics_recomputed', `${at}.panel.metrics`, 'metrics 缺失/额外/顺序/位置/数值/cumulative 不一致，已按候选序列重算为固定 8 行')
  }

  const allReqs = kept.flatMap((k) => k.reqs)
  const keptEvidenceOnly: PanelRow[] = []
  const keptEvents: PanelRow[] = []
  for (const [pi, rawRow] of raw.panel.entries()) {
    const pat = `${at}.panel[${pi}]`
    if (!isObject(rawRow)) {
      note('panel_kind_invalid', pat, '面板行不是对象')
      continue
    }
    if (!PANEL_KINDS.includes(rawRow.kind as typeof PANEL_KINDS[number])) {
      note('panel_kind_invalid', pat, `未知面板 kind：${String(rawRow.kind)}`)
      continue
    }
    const kind = rawRow.kind as typeof PANEL_KINDS[number]
    if (kind === 'metrics') continue

    if (kind === 'evidenceOnly') {
      const evidence = validEvidence(rawRow.evidence, `${pat}.evidence`, sets)
      if (!evidence) {
        note('panel_evidence_invalid', pat, 'evidenceOnly 引用无效，已删除')
        continue
      }
      if (rawRow.text !== title) {
        note('panel_evidence_invalid', pat, 'evidenceOnly.text 已规范为 step.title')
      }
      keptEvidenceOnly.push({ kind: 'evidenceOnly', text: title, evidence })
      continue
    }

    if (kind === 'events') {
      const evidence = validEvidence(rawRow.evidence, `${pat}.evidence`, sets)
      const textOk = isNonEmptyString(rawRow.text) && evidence && rawRow.text === sourceLine(sets, evidence.cite.path, evidence.cite.startLine)
      if (!evidence || !textOk) {
        note('panel_evidence_invalid', pat, 'events 引用或源码文案无效，已删除')
        continue
      }
      keptEvents.push({ kind: 'events', text: rawRow.text as string, evidence })
      continue
    }

    if (kind === 'stateDelta') {
      const init = validEvidence(rawRow.init, `${pat}.init`, sets)
      const update = validEvidence(rawRow.update, `${pat}.update`, sets)
      if (!init || !update) {
        note('panel_evidence_invalid', pat, 'stateDelta 面板引用无效，已删除')
        continue
      }
      const req = allReqs.find((r) => !r.satisfied && r.kind === 'stateDelta' && r.key === citationKey(init.cite) && r.key2 === citationKey(update.cite))
      if (!req) {
        note('panel_orphan_mechanism', pat, 'stateDelta 面板行无对应保留动作，已删除')
        continue
      }
      if (rawRow.text !== req.text) note('panel_evidence_invalid', pat, 'stateDelta 面板文案与动作不一致，已规范化')
      req.satisfied = true
      continue
    }

    // calls / ops / structure
    const evidence = validEvidence(rawRow.evidence, `${pat}.evidence`, sets)
    if (!evidence) {
      note('panel_evidence_invalid', pat, `${kind} 面板引用无效，已删除`)
      continue
    }
    const reqKind = kind === 'calls' ? 'calls' : kind === 'ops' ? 'ops' : 'structure'
    const req = allReqs.find((r) => !r.satisfied && r.kind === reqKind && r.key === citationKey(evidence.cite))
    if (!req) {
      note(kind === 'structure' ? 'panel_orphan_structure' : 'panel_orphan_mechanism', pat, `${kind} 面板行无对应保留动作，已删除`)
      continue
    }
    if (rawRow.text !== req.text) note('panel_evidence_invalid', pat, `${kind} 面板文案与源码原文不一致，已规范化`)
    req.satisfied = true
  }

  // 缺配对的动作/symbol 删除；expand 清空则删除动作。
  const surviving: KeptAction[] = []
  for (const k of kept) {
    if (k.action.kind === 'focus') {
      surviving.push(k)
      continue
    }
    if (k.action.kind === 'expand') {
      const symbols: SymbolRef[] = []
      const reqs: Req[] = []
      k.action.symbols.forEach((symbol, si) => {
        const req = k.reqs[si]!
        if (req.satisfied) {
          symbols.push(symbol)
          reqs.push(req)
        } else {
          note('action_evidence_invalid', `${at}.actions.expand`, `expand 符号 ${symbol.name} 缺对应 structure 面板，已删除`)
        }
      })
      if (symbols.length > 0) surviving.push({ action: { kind: 'expand', moduleId, symbols }, reqs })
      continue
    }
    if (k.reqs.every((r) => r.satisfied)) {
      surviving.push(k)
    } else {
      note('action_evidence_invalid', `${at}.actions.${k.action.kind}`, '动作缺对应面板行，已删除')
    }
  }

  // tier 由最终动作重算。
  const finalActions = surviving.map((k) => k.action)
  const mechanism = finalActions.some((a) => a.kind === 'invoke' || a.kind === 'stateDelta' || a.kind === 'branch')
  const structural = finalActions.some((a) => a.kind === 'flow')
  const tier: DemoTier = mechanism ? 'mechanism' : structural ? 'structural' : 'narration'
  if (raw.tier !== tier) {
    note('tier_corrected', `${at}.tier`, `tier 由 ${String(raw.tier)} 重算为 ${tier}`)
  }

  // 规范化面板：metrics 固定 8 行开头 + 保留动作的规范行 + events + evidenceOnly。
  const actionRows: PanelRow[] = []
  for (const k of surviving) {
    if (k.action.kind === 'focus') continue
    for (const req of k.reqs) {
      if (req.kind === 'stateDelta') {
        actionRows.push({ kind: 'stateDelta', text: req.text, init: req.init!, update: req.update! })
      } else {
        actionRows.push({ kind: req.kind, text: req.text, evidence: req.evidence! } as PanelRow)
      }
    }
  }
  let panel: PanelRow[] = [...canonicalMetrics, ...actionRows, ...keptEvents, ...keptEvidenceOnly]
  let actions = finalActions
  if (tier === 'narration') {
    const disallowed = finalActions.filter((action) => action.kind !== 'focus')
    if (disallowed.length > 0) {
      note('action_closed_set_violation', `${at}.actions`, `narration 不允许 ${disallowed.map((action) => action.kind).join(', ')}，已删除`)
    }
    if (keptEvents.length > 0) {
      note('panel_evidence_invalid', `${at}.panel.events`, 'narration 不允许 events 面板，已删除')
    }
    actions = [focus]
    panel = [...canonicalMetrics, ...keptEvidenceOnly]
  }
  const candidatePanelOrder = raw.panel.filter((row) => !isObject(row) || row.kind !== 'metrics').map(panelOrderKey)
  const canonicalPanelOrder = panel.filter((row) => row.kind !== 'metrics').map(panelOrderKey)
  if (JSON.stringify(candidatePanelOrder) !== JSON.stringify(canonicalPanelOrder)) {
    note('panel_evidence_invalid', `${at}.panel`, 'panel 非 metrics 行顺序或组成与规范结果不一致，已规范化')
  }

  // camera/duration 固定重算；合法但不相等也发 issue。
  const canonicalCamera = { focusModuleIds: [moduleId, ...focus.neighbors], zoom: 1 }
  const rawCamera = raw.camera
  const cameraEqual = isObject(rawCamera) && JSON.stringify(rawCamera.focusModuleIds) === JSON.stringify(canonicalCamera.focusModuleIds)
    && rawCamera.zoom === canonicalCamera.zoom
  if (!cameraEqual) {
    note('camera_recomputed', `${at}.camera`, 'camera 已固定重算为 [moduleId,...neighbors]/zoom 1')
  }
  const canonicalDuration = 1600 + actions.length * 420
  if (raw.durationMs !== canonicalDuration) {
    note('duration_recomputed', `${at}.durationMs`, 'durationMs 已固定重算为 1600 + actions.length * 420')
  }

  return {
    ok: true,
    step: { id: stepId, moduleId, title, tier, actions, panel, camera: canonicalCamera, durationMs: canonicalDuration },
  }
}

export function validateDemoCandidate(
  pack: DemoGateSource,
  candidate: DemoCandidate,
  expected: DemoGateExpected,
): DemoGateResult {
  const reject = (code: DemoGateIssueCode, where: string, message: string): DemoGateResult =>
    ({ status: 'rejected', issues: [{ code, where, message }] })

  if (!isObject(candidate)) return reject('candidate_shape_invalid', 'candidate', '候选不是对象')
  if (!isNonEmptyString(candidate.repoVersion) || !isNonEmptyString(candidate.analysisHash) || !('scene' in candidate)) {
    return reject('candidate_shape_invalid', 'candidate', '候选缺少 repoVersion/analysisHash/scene')
  }

  const provenance = candidate.provenance
  if (!isObject(provenance)) return reject('provenance_kind_invalid', 'candidate.provenance', 'provenance 不是对象')
  if (provenance.kind !== 'byok') {
    return reject('provenance_kind_invalid', 'candidate.provenance.kind', `provenance.kind 必须为 byok，实际 ${String(provenance.kind)}`)
  }
  for (const field of PROVENANCE_FIELDS) {
    if (!isNonEmptyString(provenance[field])) {
      return reject('provenance_field_missing', `candidate.provenance.${field}`, `provenance.${field} 缺失或为空`)
    }
  }

  if (candidate.repoVersion !== expected.repoVersion) {
    return reject('repo_version_mismatch', 'candidate.repoVersion', 'repoVersion 与 expected 不一致')
  }
  if (candidate.analysisHash !== expected.analysisHash) {
    return reject('analysis_hash_mismatch', 'candidate.analysisHash', 'analysisHash 与 expected 不一致')
  }

  return validateDemoScene(pack, candidate.scene)
}

/** 只读复验可直接提供场景，无需为预置工件填写 BYOK 来源。 */
export function validateDemoScene(pack: DemoGateSource, scene: unknown): DemoGateResult {
  const issues: DemoGateIssue[] = []
  const reject = (code: DemoGateIssueCode, where: string, message: string): DemoGateResult =>
    ({ status: 'rejected', issues: [...issues, { code, where, message }] })
  if (!isObject(scene) || !isNonEmptyString(scene.repoCommit) || !Array.isArray(scene.steps)) {
    return reject('scene_shape_invalid', 'candidate.scene', 'scene 缺少 repoCommit/steps')
  }
  if (scene.repoCommit !== pack.repo.commit) {
    return reject('scene_commit_mismatch', 'candidate.scene.repoCommit', 'scene.repoCommit 与 pack.repo.commit 不一致')
  }
  if (scene.steps.length === 0) {
    return reject('scene_shape_invalid', 'candidate.scene.steps', 'scene 无法形成合法步骤（steps 为空）')
  }

  const sets = buildClosedSets(pack)
  const moduleIds = scene.steps.map((s) => (isObject(s) && isNonEmptyString(s.moduleId) ? s.moduleId : ''))
  const steps: DemoStep[] = []
  const seenIds = new Set<string>()
  for (const [index, rawStep] of scene.steps.entries()) {
    if (isObject(rawStep) && isNonEmptyString(rawStep.id)) {
      if (seenIds.has(rawStep.id)) {
        return reject('step_id_duplicate', `scene.steps[${index}].id`, `步骤 id 重复：${rawStep.id}`)
      }
      seenIds.add(rawStep.id)
    }
    const outcome = sanitizeStep(pack, rawStep, index, moduleIds, sets, issues)
    if (!outcome.ok || !outcome.step) return { status: 'rejected', issues }
    steps.push(outcome.step)
  }

  // capabilities 用最终步骤重算；缺失/形状错误/不相等都发 issue。
  const capabilities = detectCapabilities(pack, steps)
  const rawCaps = scene.capabilities
  const capsEqual = Array.isArray(rawCaps) && JSON.stringify(rawCaps) === JSON.stringify(capabilities)
  if (!capsEqual) {
    issues.push({ code: 'capabilities_recomputed', where: 'scene.capabilities', message: 'capabilities 缺失/形状错误/不相等，已用 detectCapabilities 重算' })
  }
  const sanitized: DemoScene = { repoCommit: pack.repo.commit, steps, capabilities }

  return issues.length === 0
    ? { status: 'ready', scene: sanitized, issues }
    : { status: 'degraded', scene: sanitized, issues }
}
