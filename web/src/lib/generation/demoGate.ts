import type { Citation, PublicKnowledgePack, RepoKnowledgePack } from '@schema'
import { checkCitation } from '@repopilot/evidence'
import type { DemoAction, DemoEvidence, DemoScene, DemoStep, DemoTier, PanelRow, SymbolRef } from '../demo/scene'
import { deriveMetrics } from '../demo/derive/metrics'
import { detectCapabilities } from '../demo/derive/capabilities'
import type {
  DemoCandidate,
  DemoGateExpected,
  DemoGateIssue,
  DemoGateIssueCode,
  DemoGateResult,
} from './types'

// V0.5C C-G1/G2-1 · 候选演示门禁（纯函数）。
// 只校验/降级/拒绝 BYOK 候选演示，不接 provider/UI/存储/IndexedDB/平台；输入不变、确定性。
// 当前只支持 PublicKnowledgePack；不声称支持 RepoAnalysisArtifact 或陌生导入仓库。
// metrics 由 pack 结构事实重算（deriveMetrics），不信任 AI 数值或运行时指标；
// 无效证据/无效 mechanism 动作删除对应动作与面板行，重算 tier/camera/duration/capabilities；
// 允许整体或单步降为 structural/narration，不伪造 invoke、状态执行结果或调用关系。

const ACTION_KINDS = ['focus', 'flow', 'invoke', 'stateDelta', 'branch', 'expand'] as const
const PANEL_KINDS = ['metrics', 'stateDelta', 'ops', 'calls', 'events', 'structure', 'evidenceOnly'] as const
const PROVENANCE_FIELDS = ['providerHost', 'model', 'generationConfigHash', 'promptVersion', 'artifactVersion', 'granularity'] as const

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

interface ClosedSets {
  moduleIds: Set<string>
  graphEdgeIds: Set<string>
  symbolKeys: Set<string>
  evidencePack: RepoKnowledgePack
}

function buildClosedSets(pack: PublicKnowledgePack): ClosedSets {
  return {
    moduleIds: new Set(pack.modules.map((m) => m.id)),
    graphEdgeIds: new Set(pack.graph.edges.map((e) => e.id)),
    symbolKeys: new Set(pack.symbols.map((s) => `${s.name}|${s.path}|${s.line}|${s.endLine}`)),
    evidencePack: { ...pack, challenges: [] },
  }
}

function isSymbolRef(value: unknown, sets: ClosedSets): value is SymbolRef {
  if (!isObject(value)) return false
  if (!isNonEmptyString(value.name) || !isNonEmptyString(value.path)) return false
  if (!isPositiveInt(value.line) || !isPositiveInt(value.endLine)) return false
  if ((value.line as number) > (value.endLine as number)) return false
  return sets.symbolKeys.has(`${value.name}|${value.path}|${value.line}|${value.endLine}`)
}

function isCitationShape(value: unknown): value is Citation {
  if (!isObject(value)) return false
  return isNonEmptyString(value.path)
    && isPositiveInt(value.startLine)
    && isPositiveInt(value.endLine)
    && isNonEmptyString(value.repoVersion)
    && (value.startLine as number) <= (value.endLine as number)
    && (value.anchor === undefined || isNonEmptyString(value.anchor))
}

// 返回有效证据；无效返回 undefined（不伪造）。
function validEvidence(value: unknown, where: string, sets: ClosedSets): DemoEvidence | undefined {
  if (!isObject(value) || !isNonEmptyString(value.where)) return undefined
  if (!isCitationShape(value.cite)) return undefined
  const cite = value.cite
  return checkCitation(cite, where, sets.evidencePack).length === 0 ? { cite, where: value.where } : undefined
}

interface StepOutcome {
  ok: boolean
  step?: DemoStep
}

function sanitizeStep(
  pack: PublicKnowledgePack,
  raw: unknown,
  index: number,
  sets: ClosedSets,
  issues: DemoGateIssue[],
): StepOutcome {
  const at = `scene.steps[${index}]`
  const fail = (code: DemoGateIssueCode, where: string, message: string): StepOutcome => {
    issues.push({ code, where, message })
    return { ok: false }
  }

  if (!isObject(raw)) return fail('step_shape_invalid', at, '步骤不是对象')
  if (!isNonEmptyString(raw.id) || !isNonEmptyString(raw.moduleId) || !isNonEmptyString(raw.title)) {
    return fail('step_shape_invalid', at, '步骤缺少 id/moduleId/title')
  }
  const stepId = raw.id
  const moduleId = raw.moduleId
  if (!sets.moduleIds.has(moduleId)) {
    return fail('focus_module_missing', `${at}.moduleId`, `焦点模块不存在于 pack：${moduleId}`)
  }
  if (!Array.isArray(raw.actions) || !Array.isArray(raw.panel)) {
    return fail('step_shape_invalid', at, '步骤 actions/panel 不是数组')
  }

  // 唯一 focus：必须恰有一个 focus 动作且 moduleId 与步骤一致。
  const focusActions = raw.actions.filter((a) => isObject(a) && a.kind === 'focus')
  if (focusActions.length !== 1) {
    return fail('focus_invalid', `${at}.actions`, `步骤必须恰有一个 focus 动作，实际 ${focusActions.length}`)
  }
  const rawFocus = focusActions[0] as Record<string, unknown>
  if (rawFocus.moduleId !== moduleId) {
    return fail('focus_invalid', `${at}.actions.focus`, 'focus.moduleId 与步骤 moduleId 不一致')
  }
  const rawNeighbors = Array.isArray(rawFocus.neighbors) ? rawFocus.neighbors : []
  const neighbors = rawNeighbors.filter((id): id is string => isNonEmptyString(id) && sets.moduleIds.has(id) && id !== moduleId)
  const rawRelationEdges = Array.isArray(rawFocus.relationEdgeIds) ? rawFocus.relationEdgeIds : []
  const relationEdgeIds = rawRelationEdges.filter((id): id is string => isNonEmptyString(id) && sets.graphEdgeIds.has(id))
  if (neighbors.length !== rawNeighbors.length || relationEdgeIds.length !== rawRelationEdges.length) {
    issues.push({ code: 'action_closed_set_violation', where: `${at}.actions.focus`, message: 'focus 的邻居/关系边超出 pack 闭集，已裁剪' })
  }
  const focus: Extract<DemoAction, { kind: 'focus' }> = { kind: 'focus', moduleId, neighbors: [...new Set(neighbors)], relationEdgeIds: [...new Set(relationEdgeIds)] }

  // 其余动作：闭集 + 证据校验，无效则删除（降级），保留 mechanism 证据键供面板对齐。
  const keptActions: DemoAction[] = [focus]
  const invokeKeys = new Set<string>()
  const stateDeltaKeys = new Set<string>()
  const branchKeys = new Set<string>()

  for (const [ai, rawAction] of raw.actions.entries()) {
    const aat = `${at}.actions[${ai}]`
    if (!isObject(rawAction)) {
      issues.push({ code: 'action_kind_invalid', where: aat, message: '动作不是对象' })
      continue
    }
    if (rawAction.kind === 'focus') continue
    if (!ACTION_KINDS.includes(rawAction.kind as typeof ACTION_KINDS[number])) {
      issues.push({ code: 'action_kind_invalid', where: aat, message: `未知动作 kind：${String(rawAction.kind)}` })
      continue
    }
    const kind = rawAction.kind as typeof ACTION_KINDS[number]

    if (kind === 'flow') {
      const direction = rawAction.direction
      const from = rawAction.fromModuleId
      const to = rawAction.toModuleId
      const edgeId = rawAction.edgeId
      const closedOk = (direction === 'in' || direction === 'out')
        && isNonEmptyString(from) && sets.moduleIds.has(from)
        && isNonEmptyString(to) && sets.moduleIds.has(to)
        && (edgeId === undefined || (isNonEmptyString(edgeId) && sets.graphEdgeIds.has(edgeId)))
      if (!closedOk) {
        issues.push({ code: 'action_closed_set_violation', where: aat, message: 'flow 的方向/模块/图边超出闭集，已删除' })
        continue
      }
      keptActions.push({
        kind: 'flow',
        ...(edgeId !== undefined ? { edgeId: edgeId as string } : {}),
        direction: direction as 'in' | 'out',
        fromModuleId: from as string,
        toModuleId: to as string,
        ...(isNonEmptyString(rawAction.payloadLabel) ? { payloadLabel: rawAction.payloadLabel } : {}),
      })
      continue
    }

    if (kind === 'invoke') {
      const callerOk = isSymbolRef(rawAction.caller, sets)
      const calleeOk = isSymbolRef(rawAction.callee, sets)
      const evidence = validEvidence(rawAction.at, `${aat}.at`, sets)
      if (!callerOk || !calleeOk || !evidence) {
        issues.push({ code: !evidence ? 'action_evidence_invalid' : 'action_closed_set_violation', where: aat, message: 'invoke 的符号闭集或证据无效，已删除' })
        continue
      }
      invokeKeys.add(citationKey(evidence.cite))
      keptActions.push({ kind: 'invoke', caller: rawAction.caller as SymbolRef, callee: rawAction.callee as SymbolRef, at: evidence })
      continue
    }

    if (kind === 'stateDelta') {
      const init = validEvidence(rawAction.init, `${aat}.init`, sets)
      const update = validEvidence(rawAction.update, `${aat}.update`, sets)
      if (!isNonEmptyString(rawAction.symbol) || !isNonEmptyString(rawAction.from) || !isNonEmptyString(rawAction.to) || !init || !update) {
        issues.push({ code: !init || !update ? 'action_evidence_invalid' : 'action_closed_set_violation', where: aat, message: 'stateDelta 字段或证据无效，已删除' })
        continue
      }
      stateDeltaKeys.add(citationKey(init.cite))
      stateDeltaKeys.add(citationKey(update.cite))
      keptActions.push({ kind: 'stateDelta', symbol: rawAction.symbol as string, from: rawAction.from as string, to: rawAction.to as string, init, update })
      continue
    }

    if (kind === 'branch') {
      const evidence = validEvidence(rawAction.at, `${aat}.at`, sets)
      const armsOk = Array.isArray(rawAction.arms) && rawAction.arms.every((arm) => isNonEmptyString(arm))
      if (!evidence || !armsOk) {
        issues.push({ code: !evidence ? 'action_evidence_invalid' : 'action_closed_set_violation', where: aat, message: 'branch 证据或 arms 无效，已删除' })
        continue
      }
      branchKeys.add(citationKey(evidence.cite))
      keptActions.push({ kind: 'branch', at: evidence, arms: rawAction.arms as string[] })
      continue
    }

    // expand
    if (!isNonEmptyString(rawAction.moduleId) || !sets.moduleIds.has(rawAction.moduleId) || !Array.isArray(rawAction.symbols)) {
      issues.push({ code: 'action_closed_set_violation', where: aat, message: 'expand 模块或符号列表无效，已删除' })
      continue
    }
    const symbols = (rawAction.symbols as unknown[]).filter((s): s is SymbolRef => isSymbolRef(s, sets))
    if (symbols.length === 0) {
      issues.push({ code: 'action_closed_set_violation', where: aat, message: 'expand 无闭集内符号，已删除' })
      continue
    }
    if (symbols.length !== (rawAction.symbols as unknown[]).length) {
      issues.push({ code: 'action_closed_set_violation', where: aat, message: 'expand 含闭集外符号，已裁剪' })
    }
    keptActions.push({ kind: 'expand', moduleId: rawAction.moduleId as string, symbols })
  }

  // 面板：metrics 强制重算；mechanism 行须与保留动作证据对齐；其余行须证据有效。
  const recomputedMetrics = deriveMetrics(pack, index)
  const candidateMetrics = raw.panel.filter((r) => isObject(r) && r.kind === 'metrics')
  if (candidateMetrics.length > 0 && JSON.stringify(candidateMetrics) !== JSON.stringify(recomputedMetrics)) {
    issues.push({ code: 'metrics_recomputed', where: `${at}.panel.metrics`, message: 'metrics 与 pack 结构事实不符，已按 deriveMetrics 重算' })
  }
  const keptPanel: PanelRow[] = [...recomputedMetrics]
  for (const [pi, rawRow] of raw.panel.entries()) {
    const pat = `${at}.panel[${pi}]`
    if (!isObject(rawRow)) {
      issues.push({ code: 'panel_kind_invalid', where: pat, message: '面板行不是对象' })
      continue
    }
    if (!PANEL_KINDS.includes(rawRow.kind as typeof PANEL_KINDS[number])) {
      issues.push({ code: 'panel_kind_invalid', where: pat, message: `未知面板 kind：${String(rawRow.kind)}` })
      continue
    }
    const kind = rawRow.kind as typeof PANEL_KINDS[number]
    if (kind === 'metrics') continue

    if (kind === 'stateDelta') {
      const init = validEvidence(rawRow.init, `${pat}.init`, sets)
      const update = validEvidence(rawRow.update, `${pat}.update`, sets)
      if (!isNonEmptyString(rawRow.text) || !init || !update) {
        issues.push({ code: 'panel_evidence_invalid', where: pat, message: 'stateDelta 面板行证据无效，已删除' })
        continue
      }
      if (!stateDeltaKeys.has(citationKey(init.cite)) || !stateDeltaKeys.has(citationKey(update.cite))) {
        issues.push({ code: 'panel_orphan_mechanism', where: pat, message: 'stateDelta 面板行无对应保留动作，已删除' })
        continue
      }
      keptPanel.push({ kind: 'stateDelta', text: rawRow.text as string, init, update })
      continue
    }

    if (kind === 'calls' || kind === 'ops') {
      const evidence = validEvidence(rawRow.evidence, `${pat}.evidence`, sets)
      if (!isNonEmptyString(rawRow.text) || !evidence) {
        issues.push({ code: 'panel_evidence_invalid', where: pat, message: `${kind} 面板行证据无效，已删除` })
        continue
      }
      const keys = kind === 'calls' ? invokeKeys : branchKeys
      if (!keys.has(citationKey(evidence.cite))) {
        issues.push({ code: 'panel_orphan_mechanism', where: pat, message: `${kind} 面板行无对应保留动作，已删除` })
        continue
      }
      keptPanel.push({ kind, text: rawRow.text as string, evidence })
      continue
    }

    // events / structure / evidenceOnly
    const evidence = validEvidence(rawRow.evidence, `${pat}.evidence`, sets)
    if (!isNonEmptyString(rawRow.text) || !evidence) {
      issues.push({ code: 'panel_evidence_invalid', where: pat, message: `${kind} 面板行证据无效，已删除` })
      continue
    }
    keptPanel.push({ kind, text: rawRow.text as string, evidence } as PanelRow)
  }

  // tier 由保留动作重算；narration 仅保留 focus 与 metrics/evidenceOnly。
  const mechanism = keptActions.some((a) => a.kind === 'invoke' || a.kind === 'stateDelta' || a.kind === 'branch')
  const structural = keptActions.some((a) => a.kind === 'flow')
  const tier: DemoTier = mechanism ? 'mechanism' : structural ? 'structural' : 'narration'
  if (raw.tier !== tier) {
    issues.push({ code: 'tier_corrected', where: `${at}.tier`, message: `tier 由 ${String(raw.tier)} 重算为 ${tier}` })
  }
  let actions = keptActions
  let panel = keptPanel
  if (tier === 'narration') {
    actions = [focus]
    panel = [...recomputedMetrics, ...keptPanel.filter((r) => r.kind === 'evidenceOnly')]
  }

  // camera 合法性：focusModuleIds 闭集 + zoom 正有限数；非法则重算。
  const rawCamera = raw.camera
  const cameraLegal = isObject(rawCamera)
    && Array.isArray(rawCamera.focusModuleIds)
    && rawCamera.focusModuleIds.every((id) => isNonEmptyString(id) && sets.moduleIds.has(id))
    && isFiniteNumber(rawCamera.zoom) && (rawCamera.zoom as number) > 0
  const camera = cameraLegal
    ? { focusModuleIds: rawCamera.focusModuleIds as string[], zoom: rawCamera.zoom as number }
    : { focusModuleIds: [moduleId, ...focus.neighbors], zoom: 1 }
  if (!cameraLegal) {
    issues.push({ code: 'camera_recomputed', where: `${at}.camera`, message: 'camera 非法，已重算' })
  }

  // duration 合法性：正有限数；非法则按动作数重算。
  const durationLegal = isFiniteNumber(raw.durationMs) && (raw.durationMs as number) > 0
  const durationMs = durationLegal ? raw.durationMs as number : 1600 + actions.length * 420
  if (!durationLegal) {
    issues.push({ code: 'duration_recomputed', where: `${at}.durationMs`, message: 'durationMs 非法，已重算' })
  }

  return {
    ok: true,
    step: { id: stepId, moduleId, title: raw.title as string, tier, actions, panel, camera, durationMs },
  }
}

export function validateDemoCandidate(
  pack: PublicKnowledgePack,
  candidate: DemoCandidate,
  expected: DemoGateExpected,
): DemoGateResult {
  const issues: DemoGateIssue[] = []
  const reject = (code: DemoGateIssueCode, where: string, message: string): DemoGateResult => {
    issues.push({ code, where, message })
    return { status: 'rejected', issues }
  }

  // 1. 候选形状
  if (!isObject(candidate)) return reject('candidate_shape_invalid', 'candidate', '候选不是对象')
  if (!isNonEmptyString(candidate.repoVersion) || !isNonEmptyString(candidate.analysisHash) || !('scene' in candidate)) {
    return reject('candidate_shape_invalid', 'candidate', '候选缺少 repoVersion/analysisHash/scene')
  }

  // 2. provenance：仅 byok，字段完整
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

  // 3. 版本/哈希/commit 一致
  if (candidate.repoVersion !== expected.repoVersion) {
    return reject('repo_version_mismatch', 'candidate.repoVersion', 'repoVersion 与 expected 不一致')
  }
  if (candidate.analysisHash !== expected.analysisHash) {
    return reject('analysis_hash_mismatch', 'candidate.analysisHash', 'analysisHash 与 expected 不一致')
  }

  // 4. scene 运行时形状
  const scene = candidate.scene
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
  const steps: DemoStep[] = []
  const seenIds = new Set<string>()
  for (const [index, rawStep] of scene.steps.entries()) {
    if (isObject(rawStep) && isNonEmptyString(rawStep.id)) {
      if (seenIds.has(rawStep.id)) {
        return reject('step_id_duplicate', `scene.steps[${index}].id`, `步骤 id 重复：${rawStep.id}`)
      }
      seenIds.add(rawStep.id)
    }
    const outcome = sanitizeStep(pack, rawStep, index, sets, issues)
    if (!outcome.ok || !outcome.step) return { status: 'rejected', issues }
    steps.push(outcome.step)
  }

  // capabilities 由 pack 与净化步骤重算，不信任候选。
  const capabilities = detectCapabilities(pack, steps)
  const sanitized: DemoScene = { repoCommit: pack.repo.commit, steps, capabilities }

  return issues.length === 0
    ? { status: 'ready', scene: sanitized, issues }
    : { status: 'degraded', scene: sanitized, issues }
}