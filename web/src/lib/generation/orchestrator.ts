import {
  SemanticLayerArtifactSchema,
  type RepoAnalysisArtifact,
  type SemanticFeature,
  type SemanticLayerArtifact,
  type SemanticProvenance,
} from '@repopilot/repository'
import { deriveMetricsForSequence } from '../demo/derive/metrics'
import { detectCapabilities } from '../demo/derive/capabilities'
import type { DemoGateSource } from './types'
import type { DemoScene, DemoStep } from '../demo/scene'
import type { AgentConfig, AgentError } from '../agent/types'
import { validateDemoCandidate } from './demoGate'
import { legacyReplayCandidates } from './slices'
import { bindEvidence, wireItems } from './evidenceFirst'
import { PROMPT_VERSION, ARTIFACT_VERSION, GATE_AUDIT_MODE } from './version'
import { auditShadow } from './audit/shadow'
import type { AuditSidecar } from './audit/sidecar'
import { countRemovedContent } from './audit/removed'
import {
  buildSemanticGraph,
  emptySemanticArtifact,
  resolveGenerationCandidate,
  semanticDemoSource,
  structuralCard,
  validateChallenges,
  validateLearningPath,
  validateModuleScopes,
  validateSemanticModules,
} from './gates'
import { createGenerationPlan, discoveredGenerationScopes, generationConfigHash, generationModuleScopes, generationProviderHost, parseJsonCandidate, resolveGenerationPlan } from './planner'
import { requestGenerationBatch } from './provider'
import {
  appendGenerationBatchEvent,
  getGenerationBatch,
  getGenerationJob,
  listGenerationBatchEvents,
  putGenerationBatch,
  putGenerationJob,
  putSemanticArtifact,
  supersedeOpenGenerationJobs,
} from './storage'
import {
  EMPTY_GENERATION_USAGE,
  type GenerationBatchEvent,
  type GenerationBatchPlan,
  type GenerationBatchResult,
  batchProgressCounts,
  finishedBatchOutcomes,
  type GenerationConfig,
  type GenerationEnvironmentFingerprint,
  type DemoGateIssue,
  type GenerationObservation,
  type GenerationJob,
  type GenerationJobProgress,
  type GenerationJobStatus,
  type GenerationMissingMaterial,
  type GenerationProgress,
  type GenerationResult,
  type GenerationScope,
  type GenerationStopReason,
  type GenerationUsage,
} from './types'

export interface GenerateSemanticOptions {
  analysis: RepoAnalysisArtifact
  current: SemanticLayerArtifact | null
  config: AgentConfig
  model?: string
  features: SemanticFeature[]
  scope: GenerationScope
  budget: GenerationConfig['budget']
  signal?: AbortSignal
  onProgress?: (progress: GenerationProgress) => void
  onObservation?: (report: GenerationObservation) => void
  regenerate?: boolean
  resumeJobId?: string
}

const DEMO_SCENE_ID = 'repopilot:byok-demo'

function mergeById<T extends { id: string }>(previous: T[], next: T[]): T[] {
  const values = new Map(previous.map((item) => [item.id, item]))
  for (const item of next) values.set(item.id, item)
  return [...values.values()]
}

function asDemoScene(value: unknown): (DemoScene & { id: string }) | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as Partial<DemoScene & { id: string }>
  return candidate.id === DEMO_SCENE_ID ? (candidate as DemoScene & { id: string }) : null
}

function mergeDemoScene(previous: unknown[], scene: DemoScene, steps: DemoStep[], source: DemoGateSource): unknown[] {
  const current = previous.map(asDemoScene).find((item): item is DemoScene & { id: string } => item !== null)
  const incomingModules = new Set(steps.map(step => step.moduleId))
  const retained = (current?.steps ?? []).filter(step => !incomingModules.has(step.moduleId))
  const occupied = new Set(retained.map(step => step.id))
  const incoming = steps.map(step => {
    let id = step.id
    while (occupied.has(id)) id = JSON.stringify([step.moduleId, id])
    occupied.add(id)
    return id === step.id ? step : { ...step, id }
  })
  const insertion = current?.steps.findIndex(step => incomingModules.has(step.moduleId)) ?? -1
  retained.splice(insertion < 0 ? retained.length : insertion, 0, ...incoming)
  const merged: DemoScene & { id: string } = {
    id: DEMO_SCENE_ID,
    repoCommit: scene.repoCommit,
    capabilities: detectCapabilities(source, retained),
    steps: retained,
  }
  const moduleIds = merged.steps.map(step => step.moduleId)
  merged.steps = merged.steps.map((step, i) => ({ ...step, panel: [
    ...deriveMetricsForSequence(source, moduleIds, i), ...step.panel.filter(row => row.kind !== 'metrics'),
  ] }))
  return [...previous.filter((item) => asDemoScene(item) === null), merged]
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function parseValue(value: unknown): unknown {
  return typeof value === 'string' ? parseJsonCandidate(value) : value
}

function aggregateUsage(current: GenerationUsage, next: GenerationUsage): GenerationUsage {
  return {
    estimatedInputTokens: current.estimatedInputTokens + next.estimatedInputTokens,
    estimatedOutputTokens: current.estimatedOutputTokens + next.estimatedOutputTokens,
    providerInputTokens: next.providerInputTokens === null ? current.providerInputTokens : (current.providerInputTokens ?? 0) + next.providerInputTokens,
    providerOutputTokens: next.providerOutputTokens === null ? current.providerOutputTokens : (current.providerOutputTokens ?? 0) + next.providerOutputTokens,
    providerTotalTokens: next.providerTotalTokens === null ? current.providerTotalTokens : (current.providerTotalTokens ?? 0) + next.providerTotalTokens,
    requests: current.requests + next.requests,
    durationMs: current.durationMs + next.durationMs,
    stopReason: current.stopReason,
  }
}

function budgetStop(usage: GenerationUsage, budget: GenerationConfig['budget'], projected: GenerationBatchPlan): GenerationStopReason | null {
  if (budget.maxRequests > 0 && usage.requests >= budget.maxRequests) return 'request-limit'
  const input = (usage.providerInputTokens ?? usage.estimatedInputTokens) + projected.estimatedInputTokens
  const output = (usage.providerOutputTokens ?? usage.estimatedOutputTokens) + projected.estimatedOutputTokens
  const total = (usage.providerTotalTokens
    ?? ((usage.providerInputTokens ?? usage.estimatedInputTokens)
      + (usage.providerOutputTokens ?? usage.estimatedOutputTokens)))
    + projected.estimatedInputTokens + projected.estimatedOutputTokens
  if (budget.maxInputTokens > 0 && input > budget.maxInputTokens) return 'input-token-limit'
  if (budget.maxOutputTokens > 0 && output > budget.maxOutputTokens) return 'output-token-limit'
  if (budget.maxTotalTokens > 0 && total > budget.maxTotalTokens) return 'total-token-limit'
  return null
}

function retryDelay(ms: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) { resolve(false); return }
    const onAbort = () => {
      clearTimeout(timer)
      resolve(false)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve(true)
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

function featureState(artifact: SemanticLayerArtifact, feature: SemanticFeature, state: SemanticLayerArtifact['features'][SemanticFeature]['state'], reason?: string): void {
  artifact.features[feature] = { state, reason, updatedAt: new Date().toISOString() }
}

function requestedModules(artifact: SemanticLayerArtifact, scope: GenerationScope): string[] {
  return scope.kind === 'repository' ? discoveredGenerationScopes(artifact).map((module) => module.id) : [scope.moduleId ?? ''].filter(Boolean)
}

export async function generateSemanticLayer(options: GenerateSemanticOptions): Promise<GenerationResult> {
  const startedAt = Date.now()
  const model = options.model?.trim() || options.config.model.trim()
  const providerHost = generationProviderHost(options.config.baseUrl)
  const generationConfig = { model, providerHost, budget: options.budget }
  const configHash = generationConfigHash(generationConfig)
  const fingerprint: GenerationEnvironmentFingerprint = {
    repoVersion: options.analysis.repo.version,
    scopeHash: options.analysis.scope.scopeHash,
    analysisHash: options.analysis.analysisHash,
    generationConfigHash: configHash,
  }
  const resumedJob = options.resumeJobId ? await getGenerationJob(options.resumeJobId) : null
  const fingerprintLabels: Record<keyof GenerationEnvironmentFingerprint, string> = {
    repoVersion: '仓库版本', scopeHash: '分析范围', analysisHash: '结构工件', generationConfigHash: '模型与服务商',
  }
  const fingerprintDiff = (previous: GenerationEnvironmentFingerprint): string[] =>
    (Object.keys(fingerprintLabels) as (keyof GenerationEnvironmentFingerprint)[])
      .filter((key) => previous[key] !== fingerprint[key])
      .map((key) => `${fingerprintLabels[key]}（上次 ${previous[key] || '未记录'} ≠ 本次 ${fingerprint[key] || '未记录'}）`)
  const stopBeforeStart = (message: string, stop: GenerationStopReason): GenerationResult => ({
    artifact: options.current && options.current.analysisHash === options.analysis.analysisHash
      ? options.current
      : emptySemanticArtifact(options.analysis, model, providerHost, configHash),
    usage: { ...EMPTY_GENERATION_USAGE, durationMs: Date.now() - startedAt, stopReason: stop },
    error: { code: 'unknown', message },
    cachedBatches: 0,
    job: resumedJob ?? undefined,
  })
  if (options.resumeJobId && !resumedJob) {
    return stopBeforeStart('本机已找不到要恢复的生成任务记录，请重新开始一次生成。', 'failed')
  }
  if (resumedJob && options.resumeJobId) {
    const diff = fingerprintDiff(resumedJob.fingerprint)
    if (diff.length > 0) {
      return stopBeforeStart(`恢复前的环境指纹校验未通过：${diff.join('；')}。已停止且未发起任何请求；如需继续请用回上次的模型、范围与结构工件，否则重新开始一个新任务。`, 'resume-mismatch')
    }
  }
  const provenance: SemanticProvenance = {
    kind: 'byok', providerHost, model, generationConfigHash: configHash,
    promptVersion: PROMPT_VERSION, artifactVersion: ARTIFACT_VERSION, granularity: options.features[0] ?? 'knowledge-card',
    generatedAt: new Date().toISOString(),
  }
  const artifact = SemanticLayerArtifactSchema.parse(options.current && options.current.analysisHash === options.analysis.analysisHash
    ? structuredClone(options.current)
    : emptySemanticArtifact(options.analysis, model, providerHost, configHash))
  const previousArtifact = structuredClone(artifact)
  if (options.scope.kind !== 'repository') {
    const selectedModuleId = options.scope.moduleId
    const selected = generationModuleScopes(options.analysis, artifact).find((module) => module.id === selectedModuleId)
    if (selected && !artifact.moduleScopes.some((module) => module.id === selected.id)) {
      artifact.moduleScopes = mergeById(artifact.moduleScopes, [selected])
      artifact.graph = buildSemanticGraph(artifact.moduleScopes, options.analysis.depEdges)
    }
  }
  const previousStates = new Map(options.features.map((feature) => [feature, artifact.features[feature].state]))
  for (const feature of options.features) featureState(artifact, feature, 'running')
  const signals = new AbortController()
  const callerAbort = () => signals.abort()
  if (options.signal?.aborted) signals.abort()
  else options.signal?.addEventListener('abort', callerAbort, { once: true })
  let usage = resumedJob ? { ...resumedJob.usage, stopReason: null } : { ...EMPTY_GENERATION_USAGE }
  let completedBatches = 0
  let totalBatches = 0
  let cachedBatches = 0
  let appliedInRun = 0
  let recoveredBatches = 0
  let stopReason: GenerationStopReason | null = null
  let error: AgentError | undefined
  const cardIds = new Set<string>()
  const pathModuleIds = new Set<string>()
  const challengeModuleIds = new Set<string>()
  const demoModuleIds = new Set<string>()
  let demoFailure: 'failed' | 'gate-failed' | undefined
  let demoDegraded = false
  const pathDegradations: string[] = []
  const boundaryModules = new Map<string, string>()
  const gateFailures = new Map<SemanticFeature, string[]>()
  const observation: GenerationObservation = {
    analysisHash: options.analysis.analysisHash, checked: 0, unavailable: [], issues: [],
    removed: 0, gateReasons: [], structuralModules: [], repairs: [], blockedItems: 0,
  }
  const auditSidecar: AuditSidecar = { version: 1, analysisHash: options.analysis.analysisHash,
    repoVersion: options.analysis.repo.version, batches: [] }
  const attemptedCards = new Set<string>()
  const clip = (text: string, max: number) => {
    // 诊断信息在句子尾部（如候选符号计数），只切头部会让它整段消失。
    if (text.length <= max) return text
    return `${text.slice(0, max - 61)}…${text.slice(-60)}`
  }
  const gateFailureText = (feature: SemanticFeature) => {
    const messages = gateFailures.get(feature) ?? []
    if (messages.length === 0) return ''
    if (messages.length === 1) return messages[0]!
    return `${messages.length} 批未通过语义门禁：${clip(messages[0]!, 160)}；最近一批：${clip(messages[messages.length - 1]!, 160)}`
  }
  const recordGateFailure = (batch: GenerationBatchPlan, message: string) => {
    gateFailures.set(batch.feature, [...(gateFailures.get(batch.feature) ?? []), message])
    const reason = gateFailureText(batch.feature)
    error = { code: 'bad_request', message: reason }
    featureState(artifact, batch.feature, 'gate-failed', reason)
    markMissing(batch, message)
  }
  const missingMaterials: GenerationMissingMaterial[] = []
  const missingKeys = new Set<string>()
  const markMissing = (batch: GenerationBatchPlan, reason: string): void => {
    const key = `${batch.cacheKey}|${reason.slice(0, 40)}`
    if (missingKeys.has(key)) return
    missingKeys.add(key)
    missingMaterials.push({ feature: batch.feature, moduleId: batch.moduleId, label: batch.label, reason })
  }
  const emptyProgress = (): GenerationJobProgress => ({
    totalBatches: 0, completedBatches: 0, appliedBatches: 0, recoveredBatches: 0, skippedCacheBatches: 0,
    failedBatches: 0, gateFailedBatches: 0, providerFailedBatches: 0, boundaryBatches: 0, cancelledBatches: 0, unresolvedBatches: 0,
  })
  const job: GenerationJob = resumedJob
    ? {
        ...resumedJob,
        model, providerHost, features: [...options.features], scope: { ...options.scope },
        status: 'running', updatedAt: new Date().toISOString(), stopReason: null, error: undefined, lastLabel: undefined, missingMaterials: [],
      }
    : {
        jobId: crypto.randomUUID(), fingerprint, model, providerHost,
        features: [...options.features], scope: { ...options.scope },
        status: 'running', startedAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        lastSequence: 0, openRequests: 0, progress: emptyProgress(),
        usage: { ...EMPTY_GENERATION_USAGE }, stopReason: null, missingMaterials: [],
      }
  // Keep planning stable across refresh even after a card has published new keySymbols.
  const planningKeys = job.planningKeys ?? Object.fromEntries(artifact.modules.map(card => [card.id, card.keySymbols]))
  job.planningKeys = planningKeys
  job.regenerate = options.regenerate
  const repairBatches = new Map(Object.entries(job.repairBatches ?? {}))
  const fallbackModules = new Set(job.structuralFallbacks)
  const logBatchEvent = async (
    kind: GenerationBatchEvent['kind'],
    batch: GenerationBatchPlan,
    extra?: { result?: GenerationBatchResult; usageDelta?: GenerationUsage; reason?: string; issues?: string[] },
  ): Promise<void> => {
    try {
      const record = await appendGenerationBatchEvent({
        jobId: job.jobId, kind, at: new Date().toISOString(), cacheKey: batch.cacheKey,
        feature: batch.feature, moduleId: batch.moduleId, label: batch.label, fingerprint, ...extra,
      })
      if (record) job.lastSequence = record.sequence
    } catch {
      error ??= { code: 'unknown', message: '批次事件写入本机事件日志失败，刷新后可能无法按事件恢复这一批。' }
    }
  }
  const persistJob = async (patch: Partial<GenerationJob>): Promise<void> => {
    Object.assign(job, patch, { updatedAt: new Date().toISOString() })
    try { await putGenerationJob(job) } catch { error ??= { code: 'unknown', message: '生成任务记录写入本机失败，刷新后可能无法恢复进度。' } }
  }
  const appliedCacheKeys = new Set<string>()
  const legacyEvents = new Map<string, string>()
  const deriveState = async (): Promise<{ outcomes: Map<string, GenerationBatchResult>; openRequests: number; usage: GenerationUsage; progress: GenerationJobProgress }> => {
    const events = (await listGenerationBatchEvents(job.jobId)).filter(event => event.fingerprint?.analysisHash === fingerprint.analysisHash)
    const outcomes = finishedBatchOutcomes(events)
    const open = new Set<string>()
    let total = { ...EMPTY_GENERATION_USAGE }
    for (const event of events) {
      if (event.kind === 'request_usage') {
        if (event.usageDelta) total = aggregateUsage(total, event.usageDelta)
        continue
      }
      if (event.kind === 'batch_started') { open.add(event.cacheKey); continue }
      if (event.kind !== 'batch_finished' || !event.result) continue
      open.delete(event.cacheKey)
      if (resumedJob && (event.cacheKey.startsWith('semantic-v3:') || event.feature === 'mechanism-demo') &&
          (event.result === 'applied' || event.result === 'skipped-cache')) {
        legacyEvents.set(JSON.stringify([event.feature, event.moduleId, event.label]), event.cacheKey)
      }
      if (event.usageDelta) total = aggregateUsage(total, event.usageDelta)
    }
    const progress: GenerationJobProgress = {
      ...batchProgressCounts(outcomes, Math.max(totalBatches, resumedJob?.progress.totalBatches ?? 0)),
      recoveredBatches,
    }
    return { outcomes, openRequests: open.size, usage: total, progress }
  }
  const syncFromEventLog = async (): Promise<void> => {
    const derived = await deriveState()
    job.progress = derived.progress
    job.usage = derived.usage
    job.openRequests = derived.openRequests
    for (const [cacheKey, result] of derived.outcomes) {
      if (result === 'applied' || result === 'skipped-cache') appliedCacheKeys.add(cacheKey)
    }
  }
  const checkpointJob = async (): Promise<void> => {
    try { await syncFromEventLog() } catch { error ??= { code: 'unknown', message: '读取本机事件日志失败，进度与用量可能不完整。' } }
    await persistJob({})
  }
  if (resumedJob) {
    // 恢复前先从事件日志重建进度与真实用量：工件和计数都是派生缓存，事件日志才是事实来源。
    try {
      await syncFromEventLog()
    } catch {
      options.signal?.removeEventListener('abort', callerAbort)
      return stopBeforeStart('无法读取本机批次事件日志，已停止恢复以避免重复请求与重复计费。请重试，或重新开始一次全新任务。', 'failed')
    }
  }
  await persistJob({})
  if (!resumedJob) {
    try { await supersedeOpenGenerationJobs(fingerprint.analysisHash, job.jobId) } catch { error ??= { code: 'unknown', message: '旧任务记录未能标记为已被取代。' } }
  }
  const startedBatchKeys = new Set<string>()
  const recordBatchStart = async (batch: GenerationBatchPlan): Promise<void> => {
    startedBatchKeys.add(batch.cacheKey)
    await logBatchEvent('batch_started', batch)
  }
  const recordBatchFinish = async (
    batch: GenerationBatchPlan,
    result: GenerationBatchResult,
    batchUsage: GenerationUsage,
    detail?: { reason?: string; issues?: string[] },
  ): Promise<void> => {
    if (batch.kind === 'demo') {
      if (result === 'provider-error' || result === 'truncated') demoFailure = 'failed'
      if (result === 'gate-failed') demoFailure ??= 'gate-failed'
    }
    await logBatchEvent('batch_finished', batch, { result, usageDelta: batchUsage, ...detail })
    job.lastLabel = batch.label
    await checkpointJob()
  }
  const recordBoundary = (batch: GenerationBatchPlan, message: string) => {
    completedBatches += 1
    emit('running', batch.label, message)
  }
  const emit = (status: GenerationProgress['status'], label: string | null, message?: string) => {
    options.onProgress?.({
      status, completedBatches, totalBatches,
      remainingBatches: Math.max(0, totalBatches - completedBatches),
      inFlightBatches: inFlight.length,
      currentLabel: label,
      usage: { ...usage, stopReason }, error, message,
    })
  }

  const inFlight: GenerationUsage[] = []
  const reservedUsage = (batch: GenerationBatchPlan): GenerationUsage => ({
    ...EMPTY_GENERATION_USAGE,
    estimatedInputTokens: batch.estimatedInputTokens,
    estimatedOutputTokens: batch.estimatedOutputTokens,
    requests: 1,
  })
  const requestBatch = async (batch: GenerationBatchPlan, purpose: 'generate' | 'repair' = 'generate') => {
    if (signals.signal.aborted) { stopReason ??= 'cancelled'; return undefined }
    if (options.budget.totalTimeoutMs > 0 && Date.now() - startedAt >= options.budget.totalTimeoutMs) { stopReason ??= 'total-timeout'; return undefined }
    const reservations = inFlight.reduce((sum, item) => aggregateUsage(sum, item), EMPTY_GENERATION_USAGE)
    const stop = budgetStop(aggregateUsage(usage, reservations), options.budget, batch)
    if (stop) { stopReason ??= stop; return undefined }
    const reservation = reservedUsage(batch)
    inFlight.push(reservation)
    try {
      if (purpose === 'repair' && batch.moduleId) {
        repairBatches.set(batch.moduleId, batch.cacheKey)
        job.repairBatches = Object.fromEntries(repairBatches)
        await putGenerationJob(job)
      }
      if (!startedBatchKeys.has(batch.cacheKey)) await recordBatchStart(batch)
      const requestTimeoutMs = options.budget.requestTimeoutMs > 0
        ? options.budget.totalTimeoutMs > 0
          ? Math.max(1, Math.min(options.budget.requestTimeoutMs, options.budget.totalTimeoutMs - (Date.now() - startedAt)))
          : options.budget.requestTimeoutMs
        : 0
      const response = await requestGenerationBatch({ ...options.config, model }, batch, signals.signal, requestTimeoutMs, purpose)
      usage = aggregateUsage(usage, response.usage)
      await logBatchEvent('request_usage', batch, { usageDelta: response.usage })
      return response
    } finally {
      const index = inFlight.indexOf(reservation)
      if (index >= 0) inFlight.splice(index, 1)
    }
  }
  type BatchOutcome = { status: 'applied' | 'skipped' | 'gate-failed' | 'stopped'; issues?: string[] }
  const publishBatch = (batch: GenerationBatchPlan, countsAsProgress = true) => {
    artifact.featureProvenance[batch.feature] = { ...provenance,
      ...(batch.cacheKey.startsWith('semantic-v3:') ? { promptVersion: 'v3', artifactVersion: '1' } : {}),
      granularity: batch.feature, generatedAt: new Date().toISOString() }
    featureState(artifact, batch.feature, 'generated')
    completedBatches += 1
    if (countsAsProgress) appliedInRun += 1
    emit('running', batch.label)
  }
  function inspectCandidate(batch: GenerationBatchPlan, raw: unknown, allowDegraded: boolean) {
    const issueOffset = observation.issues.length
    const bound = bindEvidence(parseValue(raw), batch.kind)
    const strict = GATE_AUDIT_MODE === 'strict' && batch.kind !== 'discover'
    const flags = new Set(bound.issues)
    if (batch.kind !== 'discover') {
      const rows = auditShadow(options.analysis, artifact.moduleScopes, { ...batch, value: bound.value })
      observation.checked++
      observation.issues.push(...rows)
      for (const row of rows) flags.add(row.citationLoc + ': ' + row.reason)
    }
    const outcome: ReturnType<typeof applyBatch> = strict && flags.size ? { applied: false, issues: [...flags] }
      : applyBatch(batch, bound.value, allowDegraded, strict)
    if (outcome.demoIssues || outcome.resolutionIssues) {
      const rows = auditShadow(options.analysis, artifact.moduleScopes, { ...batch, value: bound.value,
        demoIssues: outcome.demoIssues, resolutionIssues: outcome.resolutionIssues })
      observation.issues.push(...rows.filter(row => row.checkType === 'c' &&
        (row.citationLoc.includes('.actions') || row.citationLoc.includes('.panel') || row.reason.startsWith('focus_'))))
    }
    if (outcome.retainedSteps && (batch.kind === 'demo' || batch.kind === 'path')) {
      observation.removed += countRemovedContent(batch.kind, outcome.resolvedSteps, outcome.retainedSteps)
    }
    for (const detail of new Set([...flags, ...(outcome.gateDetails ?? outcome.issues)])) {
      observation.gateReasons.push(batch.label + '：' + detail)
    }
    if (strict && !outcome.applied) {
      observation.blockedItems += wireItems(raw).filter(item => !String(item.where).startsWith('evidenceRefs[')).length
    }
    if (batch.kind !== 'discover') {
      const responseId = crypto.randomUUID()
      const slices = batch.candidates?.symbols.map(s => ({ symbolId: s.id, path: s.path,
        fileId: batch.candidates!.files.find(f => f.path === s.path)!.id, start: s.line, end: s.endLine })) ?? []
      const issues = observation.issues.slice(issueOffset)
      for (const row of issues) row.batchKey = batch.cacheKey
      auditSidecar.batches.push({ responseId, batchKey: batch.cacheKey, moduleId: batch.moduleId ?? '', slices, issues })
    }
    options.onObservation?.({ ...observation })
    return { outcome, value: bound.value }
  }
  const executeBatch = async (batch: GenerationBatchPlan, cachedRaw?: unknown): Promise<BatchOutcome> => {
    const feedback: string[] = []
    const batchUsage = { ...EMPTY_GENERATION_USAGE } // request_usage events already carry the real charges
    let raw = cachedRaw
    if (appliedCacheKeys.has(batch.cacheKey)) {
      // 事件日志已认定该批次成功：只做幂等回放，不再请求、不再计用量、不再写批次缓存。
      const replay = raw == null
        ? { applied: false, issues: ['事件日志记录该批次已成功，但本机批次缓存已缺失，无法回放内容。'] }
        : applyBatch(batch, raw, true)
      recoveredBatches += 1
      if (!replay.applied) {
        markMissing(batch, '事件日志显示该批次此前已通过门禁，但本机缓存缺失或回放未通过，内容未恢复。')
        return { status: 'gate-failed', issues: replay.issues }
      }
      publishBatch(batch, false)
      emit('running', batch.label, `${batch.label}：按事件日志幂等回放，未发起请求。`)
      return { status: 'applied' }
    }
    if (raw) {
      const cached = applyBatch(batch, raw, true)
      if (cached.applied) {
        cachedBatches += 1
        publishBatch(batch)
        await recordBatchFinish(batch, 'skipped-cache', batchUsage, { reason: '命中本机批次缓存，未发起供应商请求。' })
        return { status: 'applied' }
      }
      feedback.push(...cached.issues)
    }
    let repair: GenerationObservation['repairs'][number] | undefined
    const moduleId = batch.moduleId
    const strict = GATE_AUDIT_MODE === 'strict' && !!moduleId
    const downgrade = async (reason: string) => {
      if (repair) repair.status = '仍未通过，已降级'
      fallbackModules.add(moduleId!)
      job.structuralFallbacks = [...fallbackModules]
      recordGateFailure(batch, reason)
      await recordBatchFinish(batch, 'gate-failed', batchUsage, { reason, issues: feedback })
      return { status: 'gate-failed' as const, issues: [reason] }
    }
    if (strict && resumedJob && moduleId && repairBatches.get(moduleId) === batch.cacheKey) {
      return downgrade('该模块已记录一次重修，恢复时未找到可回放的成功结果。')
    }
    let lastSignature: string | null = null
    for (let attempt = 0; attempt <= options.budget.maxRetries + Number(!!repair); attempt += 1) {
      const request = feedback.length > 0
        ? { ...batch, prompt: `${batch.prompt}\nPREVIOUS BATCH ISSUES ${JSON.stringify((repair ? feedback : feedback.slice(0, 12)))}\nCorrect every listed field and return the complete candidate again.` }
        : batch
      if (feedback.length) request.estimatedInputTokens = Math.ceil(request.prompt.length / 4)
      const response = await requestBatch(request, repair ? 'repair' : 'generate')
      if (!response) {
        if (repair) repair.status = '因预算或停止而未发起'
        return { status: 'stopped' }
      }
      if (repair) repair.requests += response.usage.requests
      if (signals.signal.aborted) stopReason ??= 'cancelled'
      if (repair && !signals.signal.aborted && (response.error || response.truncated || response.value == null)) {
        return downgrade(response.error?.message ?? (response.truncated ? '重修响应被截断' : '重修返回空内容'))
      }
      if (signals.signal.aborted) {
        if (repair) repair.status = '已停止'
        await recordBatchFinish(batch, 'cancelled', batchUsage, { reason: '用户已停止' })
        return { status: 'stopped' }
      }
      const shapeIssues = moduleId && response.error ? response.issues?.map(item => item.where + ': ' + item.message) : undefined
      if (response.error && !shapeIssues?.length) {
        const responseIssues = response.issues?.map((issue) => `${issue.where}: ${issue.message}`) ?? []
        const retryable = ['timeout', 'rate_limit', 'server', 'network'].includes(response.error.code)
          || (response.error.code === 'bad_request' && /JSON|候选内容|候选/.test(response.error.message))
        if (retryable && attempt < options.budget.maxRetries && !signals.signal.aborted) {
          const signature = `provider|${(responseIssues.length > 0 ? responseIssues : [response.error.message]).slice(0, 6).join('|')}`
          if (signature === lastSignature) {
            stopReason = 'failed'
            error = response.error
            markMissing(batch, `供应商错误重试的诊断与上一轮完全一致，按无进展提前停止以免重复计费：${response.error.message}`)
            await recordBatchFinish(batch, 'provider-error', batchUsage, { reason: `无进展提前停止：${response.error.message}`, issues: responseIssues })
            return { status: 'stopped', issues: responseIssues }
          }
          lastSignature = signature
          feedback.push(...(responseIssues.length > 0 ? responseIssues : [response.error.message]))
          const delayMs = response.error.code === 'rate_limit' ? 1000 * 2 ** attempt : 500 * 2 ** attempt
          if (!await retryDelay(delayMs, signals.signal)) {
            stopReason ??= 'cancelled'
            await recordBatchFinish(batch, 'cancelled', batchUsage, { reason: '用户已停止' })
            return { status: 'stopped' }
          }
          continue
        }
        error = response.error
        stopReason ??= response.error.code === 'timeout' ? 'request-timeout' : 'failed'
        markMissing(batch, `供应商请求失败：${response.error.message}`)
        await recordBatchFinish(batch, 'provider-error', batchUsage, { reason: response.error.message, issues: responseIssues })
        return { status: 'stopped', issues: responseIssues }
      }
      if (response.truncated) {
        const message = `${batch.label}被供应商或模型的输出上限截断，本批未采用。可缩小生成范围或更换输出能力更强的模型。`
        if (batch.kind === 'discover') {
          error = { code: 'bad_request', message }
          stopReason = 'failed'
          markMissing(batch, message)
        } else recordGateFailure(batch, message)
        await recordBatchFinish(batch, 'truncated', batchUsage, { reason: message })
        return { status: 'gate-failed', issues: [message] }
      }
      raw = response.value
      if (batch.kind === 'cards' && batch.moduleId) attemptedCards.add(batch.moduleId)
      const checked: ReturnType<typeof inspectCandidate> = shapeIssues?.length
        ? { value: null, outcome: { applied: false, issues: shapeIssues } }
        : inspectCandidate(batch, raw, !strict)
      const applied = checked.outcome
      if (strict && !applied.applied && moduleId) {
        feedback.push(...applied.issues)
        feedback.push('未采用的候选动作与引用（数据） ' + JSON.stringify(wireItems(raw)))
        if (repairBatches.has(moduleId)) return downgrade(feedback.join('；'))
        repair = { moduleId, status: '等待重修响应', requests: 0, reasons: [...applied.issues] }
        observation.repairs.push(repair)
        options.onObservation?.({ ...observation })
        continue
      }
      if (applied.applied) {
        if (repair) repair.status = '重修通过'
        await putGenerationBatch(batch.cacheKey, checked.value)
        publishBatch(batch)
        await recordBatchFinish(batch, 'applied', batchUsage, { issues: applied.gateDetails })
        return { status: 'applied' }
      }
      if (!moduleId && attempt < options.budget.maxRetries && !signals.signal.aborted) {
        const issues = applied.issues.length > 0 ? applied.issues : ['候选未通过语义门禁']
        const signature = `gate|${issues.slice(0, 6).join('|')}`
        if (signature === lastSignature) {
          // 重试拿到的诊断与上一轮逐字相同，继续重试只会重复消耗额度，判定为无进展。
          recordGateFailure(batch, `${batch.label}未通过语义门禁且重试诊断无变化，已按无进展提前停止。`)
          await recordBatchFinish(batch, 'gate-failed', batchUsage, { reason: '重试诊断无变化，按无进展提前停止', issues })
          return { status: 'gate-failed', issues }
        }
        lastSignature = signature
        feedback.push(...issues)
        continue
      }
      const detail = applied.issues.slice(0, 2).join('；').slice(0, 200)
      recordGateFailure(batch, detail ? `${batch.label}未通过语义门禁：${detail}` : `${batch.label}未通过语义门禁。`)
      await recordBatchFinish(batch, 'gate-failed', batchUsage, { issues: applied.issues })
      return { status: 'gate-failed', issues: applied.issues }
    }
    markMissing(batch, '重试次数用尽，本批未通过门禁。')
    await recordBatchFinish(batch, 'gate-failed', batchUsage, { reason: '重试次数用尽' })
    return { status: 'gate-failed' }
  }

  const finish = async (): Promise<GenerationResult> => {
    if (signals.signal.aborted) stopReason = 'cancelled'
    for (const scope of artifact.moduleScopes.filter(item => fallbackModules.has(item.id))) {
      const card = structuralCard(options.analysis, scope)
      artifact.modules = artifact.modules.filter(item => item.id !== scope.id)
      if (card.keySymbols.length) artifact.modules.push(card)
      const steps = artifact.learningPath?.steps.filter(item => item.moduleId !== scope.id)
      artifact.learningPath = steps?.length ? { steps } : undefined
      artifact.demoScenes = artifact.demoScenes.flatMap(raw => {
        const scene = asDemoScene(raw)
        if (!scene) return [raw]
        const kept = scene.steps.filter(step => step.moduleId !== scope.id)
        return kept.length ? [{ ...scene, steps: kept, capabilities: [...new Set(kept.map(step => step.tier))] }] : []
      })
      for (const item of artifact.challenges.filter(item => item.moduleId === scope.id)) delete artifact.answerKey[item.id]
      artifact.challenges = artifact.challenges.filter(item => item.moduleId !== scope.id)
      cardIds.delete(scope.id)
      pathModuleIds.delete(scope.id)
      challengeModuleIds.delete(scope.id)
      demoModuleIds.delete(scope.id)
    }
    const generatedReady = new Map<SemanticFeature, boolean>()
    const expectedModules = requestedModules(artifact, options.scope)
    const boundaryIds = new Set([...boundaryModules.keys()].filter((id) => expectedModules.includes(id)))
    const allHave = (ids: Set<string>, exempt?: Set<string>) => expectedModules.length > 0 && expectedModules.every((id) => ids.has(id) || exempt?.has(id))
    const onlyBoundary = expectedModules.length > 0 && expectedModules.every(id => boundaryIds.has(id))
    const incompleteState = stopReason && stopReason !== 'completed' ? 'failed' : onlyBoundary ? 'pending' : 'gate-failed'
    const failureReason = (feature: SemanticFeature, summary: string) => {
      const detail = gateFailureText(feature)
      if (incompleteState === 'pending' && !detail) return '模块缺少预算内可完整引用的声明，本项未发起请求，保留文件结构。'
      return detail ? `${summary}（${detail}）`.slice(0, 420) : summary
    }
    if (options.features.includes('knowledge-card')) {
      const complete = artifact.moduleScopes.length > 0 && cardIds.size > 0 && allHave(cardIds, boundaryIds)
        && expectedModules.every((id) => pathModuleIds.has(id) || boundaryModules.has(id))
      generatedReady.set('knowledge-card', complete)
      const ready = complete || (fallbackModules.size > 0 && artifact.modules.length > 0) || previousStates.get('knowledge-card') === 'ready'
      const pathDegraded = complete && pathDegradations.length > 0
      const boundaryDegraded = complete && boundaryIds.size > 0
      const boundaryNote = boundaryDegraded
        ? `能力边界：${boundaryIds.size} 个模块缺少预算内可完整引用的声明，未生成知识卡与学习路径（${[...boundaryIds].map((id) => boundaryModules.get(id) ?? id).slice(0, 3).join('、')}${boundaryIds.size > 3 ? ' 等' : ''}）；这些模块仍按结构层展示。`
        : null
      const degradedNote = [pathDegraded ? `学习路径已降级：${pathDegradations.slice(0, 3).join('；')}` : null, boundaryNote]
        .filter((note): note is string => note !== null).join(' ') || undefined
      featureState(
        artifact,
        'knowledge-card',
        ready ? 'ready' : incompleteState,
        ready
          ? (fallbackModules.size ? `严格门禁降级：${fallbackModules.size} 个模块仅展示结构事实。` : degradedNote)
          : failureReason('knowledge-card', '模块卡或学习路径未完整通过门禁'),
      )
      artifact.gate.structure = ready ? (pathDegraded || boundaryDegraded || fallbackModules.size ? 'degraded' : 'passed') : incompleteState === 'pending' ? 'not-run' : 'failed'
    }
    if (options.features.includes('mechanism-demo')) {
      generatedReady.set('mechanism-demo', allHave(demoModuleIds))
      // Job completion concerns the requested scope. Feature availability concerns the saved scene.
      const covered = new Set(demoModuleIds)
      if (options.scope.kind !== 'repository' && ['ready', 'generated'].includes(previousStates.get('mechanism-demo') ?? '')) {
        for (const raw of artifact.demoScenes) {
          const scene = asDemoScene(raw)
          if (!scene || !Array.isArray(scene.steps)) continue
          for (const step of scene.steps) {
            if (step?.moduleId && !expectedModules.includes(step.moduleId)) covered.add(step.moduleId)
          }
        }
      }
      const scopes = generationModuleScopes(options.analysis, artifact)
      const count = scopes.filter(scope => covered.has(scope.id)).length
      const ready = count > 0 && count === scopes.length
      const state = ready ? 'ready' : count > 0 ? 'generated' : stopReason === 'cancelled' ? 'pending' : demoFailure ?? 'pending'
      const reason = state === 'generated' ? `部分完成：${count}/${scopes.length} 个模块已有通过门禁的演示。`
        : state === 'pending' && stopReason === 'cancelled' ? '用户已停止，本轮未生成可用的演示步骤。'
        : state === 'pending' && !onlyBoundary ? '尚无已完成的演示批次。'
        : state === 'ready' ? undefined : failureReason('mechanism-demo', '机制演示未完整通过动作与证据门禁')
      featureState(artifact, 'mechanism-demo', state, reason)
      artifact.gate.demo = ready && !demoDegraded ? 'passed' : count > 0 ? 'degraded' : state === 'pending' ? 'not-run' : 'failed'
    }
    if (options.features.includes('challenges')) {
      const complete = artifact.moduleScopes.length > 0 && allHave(challengeModuleIds)
      generatedReady.set('challenges', complete)
      const ready = complete || (fallbackModules.size > 0 && challengeModuleIds.size > 0) || previousStates.get('challenges') === 'ready'
      featureState(artifact, 'challenges', ready ? 'ready' : incompleteState, ready ? undefined : failureReason('challenges', '挑战未完整通过答案与引用门禁'))
      artifact.gate.challenges = ready ? 'passed' : incompleteState === 'pending' ? 'not-run' : 'failed'
    }
    const updatedProvenance = options.features
      .map((feature) => artifact.featureProvenance[feature])
      .filter((value): value is SemanticProvenance => value != null
        && value.generatedAt !== previousArtifact.featureProvenance[value.granularity]?.generatedAt)
      .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt))[0]
    if (updatedProvenance) artifact.provenance = updatedProvenance
    artifact.gate.citations = artifact.modules.length > 0 && artifact.challenges.every((challenge) => challenge.evidence.length > 0) ? 'passed' : 'not-run'
    artifact.gate.dependencies = artifact.moduleScopes.length > 0 ? 'passed' : 'not-run'
    const completedFeatures = options.features.filter((feature) => generatedReady.get(feature) === true)
    const failedFeatures = options.features.filter(feature => feature === 'mechanism-demo'
      ? ['gate-failed', 'failed'].includes(artifact.features[feature].state)
      : generatedReady.get(feature) !== true)
    const budgetPause = stopReason !== null && ['request-limit', 'input-token-limit', 'output-token-limit', 'total-token-limit', 'total-timeout'].includes(stopReason)
    const partialRun = completedFeatures.length < options.features.length || missingMaterials.length > 0 || demoDegraded || pathDegradations.length > 0
    const artifactStatus: SemanticLayerArtifact['generation']['status'] = stopReason === 'cancelled'
      ? 'cancelled'
      : budgetPause
        ? 'paused-budget'
        : stopReason === 'completed' || stopReason === 'no-progress'
          ? (partialRun ? 'partial' : 'completed')
          : 'failed'
    const jobStatus: GenerationJobStatus = artifactStatus === 'completed'
      ? 'completed'
      : artifactStatus === 'cancelled'
        ? 'cancelled'
        : artifactStatus === 'partial' || artifactStatus === 'paused-budget'
          ? 'partial'
          : 'failed'
    artifact.generation = {
      status: artifactStatus,
      completedFeatures,
      failedFeatures,
      requests: usage.requests,
      durationMs: Date.now() - startedAt,
      stopReason,
      usage: {
        estimatedInputTokens: usage.estimatedInputTokens,
        estimatedOutputTokens: usage.estimatedOutputTokens,
        providerInputTokens: usage.providerInputTokens,
        providerOutputTokens: usage.providerOutputTokens,
        providerTotalTokens: usage.providerTotalTokens,
      },
    }
    try { await putSemanticArtifact(artifact, auditSidecar) } catch { error ??= { code: 'unknown', message: '语义工件与门禁观察保存失败。' } }
    await checkpointJob()
    await persistJob({
      status: jobStatus,
      finishedAt: new Date().toISOString(),
      stopReason,
      error,
      missingMaterials: [...missingMaterials],
    })
    options.onProgress?.({
      status: artifactStatus,
      completedBatches: job.progress.completedBatches, totalBatches: job.progress.totalBatches,
      remainingBatches: job.progress.unresolvedBatches,
      inFlightBatches: 0,
      currentLabel: null, usage: { ...usage, stopReason }, error, message: stopReason ?? undefined,
    })
    options.signal?.removeEventListener('abort', callerAbort)
    const publishedCards = new Set(artifact.features['knowledge-card']?.state === 'ready'
      ? artifact.modules.map(card => card.id) : [])
    observation.structuralModules = artifact.moduleScopes
      .filter(scope => fallbackModules.has(scope.id) || (attemptedCards.has(scope.id) || boundaryModules.has(scope.id)) && !publishedCards.has(scope.id))
      .map(scope => `${scope.name} (${scope.id})`)
    observation.gateReasons = [...new Set([...observation.gateReasons, ...[...gateFailures.values()].flat()])]
    return { artifact, observation, usage: { ...usage, durationMs: Date.now() - startedAt, stopReason }, error, cachedBatches, job: { ...job, status: jobStatus, stopReason, error, missingMaterials: [...missingMaterials] } }
  }

  const scopeSymbolCount = (scope: { filePaths: string[] }): number =>
    options.analysis.symbols.filter((symbol) => scope.filePaths.includes(symbol.path)).length

  const applyBatch = (batch: GenerationBatchPlan, raw: unknown, allowDegraded = false, strict = false): {
    applied: boolean
    issues: string[]
    resolvedSteps?: unknown
    retainedSteps?: unknown[]
    demoIssues?: DemoGateIssue[]
    gateDetails?: string[]
    resolutionIssues?: { where: string; message: string }[]
  } => {
    const resolved = resolveGenerationCandidate(parseValue(raw), batch, batch.candidates, options.analysis, artifact.graph, strict)
    const batchIssues = resolved.issues.map((issue) => `${issue.code ? issue.code + ' · ' : ''}${issue.where}: ${issue.message}`)
    const report = (items: Array<{ where: string; message: string } | string>) => {
      batchIssues.push(...items.map((item) => typeof item === 'string' ? item : `${item.where}: ${item.message}`))
    }
    const blockingIssue = resolved.issues.some(issue => batch.kind !== 'demo' ||
      !(issue.code === 'relation_edge_filtered' || (!strict && issue.code === 'step_rejected')))
    if (blockingIssue) return { applied: false, issues: batchIssues, resolutionIssues: resolved.issues }
    const value = asObject(resolved.value)
    if (batch.kind === 'discover') {
      const result = validateModuleScopes(value.moduleScopes, options.analysis)
      report(result.issues)
      if (result.scopes.length === 0 || result.issues.length > 0) return { applied: false, issues: batchIssues }
      artifact.moduleScopes = mergeById(artifact.moduleScopes, result.scopes)
      artifact.graph = buildSemanticGraph(artifact.moduleScopes, options.analysis.depEdges)
      return { applied: true, issues: [] }
    }
    const scope = artifact.moduleScopes.find((module) => module.id === batch.moduleId)
    if (!scope) {
      report([`模块范围不存在：${batch.moduleId ?? '未知'}`])
      return { applied: false, issues: batchIssues }
    }
    if (batch.kind === 'cards') {
      const result = validateSemanticModules(value.modules, options.analysis, artifact.moduleScopes)
      report(result.issues)
      const module = result.modules.find((candidate) => candidate.id === scope.id)
      if (!module) report([`返回的知识卡缺少模块 ${scope.id}（本批提示词含 ${scopeSymbolCount(scope)} 个候选符号）`])
      if (!module || result.issues.length > 0) return { applied: false, issues: batchIssues }
      artifact.modules = mergeById(artifact.modules, [module])
      cardIds.add(module.id)
      return { applied: true, issues: [] }
    }
    if (batch.kind === 'path') {
      const result = validateLearningPath(value, options.analysis, artifact.modules, artifact.moduleScopes, artifact.graph)
      const steps = result.path?.steps.filter((step) => step.moduleId === scope.id) ?? []
      if (steps.length === 0) {
        report(result.issues.length > 0 ? result.issues : [`返回的步骤都不属于模块 ${scope.id}`])
        return { applied: false, issues: batchIssues }
      }
      if (result.issues.length > 0) {
        if (!allowDegraded) {
          report(result.issues)
          return { applied: false, issues: batchIssues }
        }
        const texts = result.issues.map((issue) => `${issue.where}: ${issue.message}`)
        pathDegradations.push(`${scope.name}：保留 ${steps.length} 步，剔除 ${result.issues.length} 步（${texts[0]!.slice(0, 120)}）`)
      }
      artifact.learningPath = { steps: mergeById(artifact.learningPath?.steps ?? [], steps) }
      steps.forEach((step) => pathModuleIds.add(step.moduleId))
      return { applied: true, issues: [], resolvedSteps: value.steps, retainedSteps: steps,
        gateDetails: result.issues.map(issue => `${issue.where}: ${issue.message}`) }
    }
    if (batch.kind === 'demo') {
      const candidate = {
        repoVersion: options.analysis.repo.version,
        analysisHash: options.analysis.analysisHash,
        provenance: { ...provenance, granularity: 'mechanism-demo' },
        scene: { repoCommit: options.analysis.repo.version, steps: value.steps },
      }
      const source = semanticDemoSource(options.analysis, artifact, cardIds)
      const result = validateDemoCandidate(source, candidate, {
        repoVersion: options.analysis.repo.version,
        analysisHash: options.analysis.analysisHash,
      })
      const demoFlags = strict ? auditShadow(options.analysis, artifact.moduleScopes, {
        ...batch, value: raw, demoIssues: result.issues,
      }).filter(row => row.checkType === 'c') : []
      if (demoFlags.length) return { applied: false, issues: demoFlags.map(row => row.citationLoc + ': ' + row.reason), demoIssues: result.issues }
      if (result.status === 'rejected') {
        report(result.issues.map(issue => `${issue.code} · ${issue.where}: ${issue.message}`))
        return { applied: false, issues: batchIssues, demoIssues: result.issues }
      }
      if (!result.scene.steps.some((step) => step.moduleId === scope.id)) {
        report([`返回的演示步骤都不属于模块 ${scope.id}`])
        return { applied: false, issues: batchIssues }
      }
      const steps = result.scene.steps.filter((step) => step.moduleId === scope.id)
      artifact.demoScenes = mergeDemoScene(artifact.demoScenes, result.scene, steps, source)
      steps.forEach((step) => demoModuleIds.add(step.moduleId))
      if (result.status === 'degraded' || resolved.issues.length) {
        demoDegraded = true
        report(['演示已按步骤保留通过校验的内容'])
      }
      return { applied: true, issues: [], resolvedSteps: value.steps, retainedSteps: steps, demoIssues: result.issues, resolutionIssues: resolved.issues,
        gateDetails: [...resolved.issues.map(issue => `${issue.code ?? 'candidate_item_filtered'} · ${issue.where}: ${issue.message}`),
          ...result.issues.map(issue => `${issue.code} · ${issue.where}: ${issue.message}`)] }
    }
    const result = validateChallenges(value.challenges, options.analysis, artifact.moduleScopes)
    report(result.issues)
    const challenges = result.challenges.filter((challenge) => challenge.moduleId === scope.id)
    if (challenges.length === 0 || result.issues.length > 0) return { applied: false, issues: batchIssues }
    for (const challenge of challenges) {
      artifact.challenges = mergeById(artifact.challenges, [challenge])
      challengeModuleIds.add(challenge.moduleId)
      artifact.answerKey[challenge.id] = { answer: challenge.answer, explanation: challenge.explanation }
    }
    return { applied: true, issues: [] }
  }

  async function runPlannedBatch(batch: GenerationBatchPlan) {
    const legacyKey = legacyEvents.get(JSON.stringify([batch.feature, batch.moduleId, batch.label]))
    if (legacyKey) {
      const scope = artifact.moduleScopes.find(module => module.id === batch.moduleId)
      return executeBatch({ ...batch, cacheKey: legacyKey,
        candidates: scope && legacyKey.startsWith('semantic-v3:') ? legacyReplayCandidates(options.analysis, scope) : batch.candidates }, await getGenerationBatch(legacyKey))
    }
    const cached = options.regenerate && !appliedCacheKeys.has(batch.cacheKey) ? undefined : await getGenerationBatch(batch.cacheKey)
    return executeBatch(batch, cached)
  }

  try {
    const diagnosticsBefore = missingMaterials.length
    let plan = await resolveGenerationPlan(createGenerationPlan(options.analysis, artifact, options.features, options.scope, generationConfig, model, false, planningKeys))
    totalBatches = plan.batches.length
    emit('running', plan.batches[0]?.label ?? null)
    const discover = plan.batches.find((batch) => batch.kind === 'discover')
    if (discover) {
      const outcome = await runPlannedBatch(discover)
      if (outcome.status === 'gate-failed' && !stopReason) {
        stopReason = 'failed'
        const detail = outcome.issues?.slice(0, 2).join('；').slice(0, 200)
        error = { code: 'bad_request', message: detail ? `模块范围未通过结构门禁：${detail}` : '模块范围未通过结构门禁。' }
        markMissing(discover, detail ? `模块范围未通过结构门禁：${detail}` : '模块范围未通过结构门禁。')
      }
      if (!stopReason) {
        emit('running', '重新规划剩余批次')
        plan = await resolveGenerationPlan(createGenerationPlan(options.analysis, artifact, options.features, options.scope, generationConfig, model, true, planningKeys))
        totalBatches = completedBatches + plan.batches.length
      }
    }
    if (!stopReason) {
      const cardOutcomes = new Map<string, BatchOutcome['status']>()
      const runModuleBatch = async (batch: GenerationBatchPlan): Promise<BatchOutcome> => {
        if (batch.moduleId && fallbackModules.has(batch.moduleId)) {
          const reason = '该模块严格门禁已降级，本批未发起请求。'
          markMissing(batch, reason)
          await recordBatchFinish(batch, 'gate-failed', { ...EMPTY_GENERATION_USAGE }, { reason })
          return { status: 'skipped' }
        }
        const eventKey = JSON.stringify([batch.feature, batch.moduleId, batch.label])
        if (!appliedCacheKeys.has(batch.cacheKey) && !legacyEvents.has(eventKey) && !batch.cached && batch.candidates && !batch.candidates.symbols.length && batch.moduleId) {
          const reason = '范围内没有可在 6000 字符预算内完整展示的 AST 声明；保留文件结构。'
          boundaryModules.set(batch.moduleId, batch.moduleId)
          recordBoundary(batch, reason)
          markMissing(batch, reason)
          await recordBatchFinish(batch, 'skipped-boundary', { ...EMPTY_GENERATION_USAGE }, { reason })
          return { status: 'skipped' }
        }
        if (batch.kind === 'path' && batch.moduleId) {
          const cardsStatus = cardOutcomes.get(batch.moduleId)
          if (stopReason) return { status: 'stopped' }
          if (cardsStatus !== 'applied') {
            if (cardsStatus === 'skipped' && boundaryModules.has(batch.moduleId)) {
              recordBoundary(batch, `${batch.label}按能力边界跳过：该模块的知识卡因能力边界跳过，学习路径步骤会因缺少卡片被全部剔除，本批未发起请求。`)
              markMissing(batch, '按能力边界跳过：同模块知识卡因能力边界跳过，本批未发起请求。')
              await recordBatchFinish(batch, 'skipped-boundary', { ...EMPTY_GENERATION_USAGE }, { reason: '能力边界跳过，未发起请求' })
              return { status: 'skipped' }
            }
            recordGateFailure(batch, `${batch.label}未发起请求：同模块知识卡未成功通过门禁。`)
            await recordBatchFinish(batch, 'gate-failed', { ...EMPTY_GENERATION_USAGE }, { reason: '同模块知识卡未成功通过门禁，未发起请求' })
            return { status: 'gate-failed' }
          }
        }
        return runPlannedBatch(batch)
      }
      // Three modules may run concurrently. Demo starts before path to avoid a heavy batch tail; path still waits for cards.
      const groups = new Map<string, GenerationBatchPlan[]>()
      for (const batch of plan.batches) {
        if (!batch.moduleId) continue
        const group = groups.get(batch.moduleId) ?? []
        group.push(batch)
        groups.set(batch.moduleId, group)
      }
      const pending = groups.values()
      const worker = async () => {
        for (const group of pending) {
          for (const batch of group) {
            if (stopReason) return
            const outcome = await runModuleBatch(batch)
            if (batch.kind === 'cards') cardOutcomes.set(batch.moduleId!, outcome.status)
          }
        }
      }
      const results = await Promise.allSettled(Array.from({ length: Math.min(3, groups.size) }, worker))
      const rejected = results.find((result) => result.status === 'rejected')
      if (rejected?.status === 'rejected') throw rejected.reason
    }
    const derived = await deriveState()
    for (const batch of plan.batches) {
      if (derived.outcomes.has(batch.cacheKey) || legacyEvents.has(JSON.stringify([batch.feature, batch.moduleId, batch.label]))) continue
      markMissing(batch, `本批未发起或未记录结果（停止原因：${stopReason ?? '未知'}），事件日志中没有完成记录，恢复时会重试这一批。`)
    }
    const appliedTotal = [...derived.outcomes.values()].filter((result) => result === 'applied' || result === 'skipped-cache').length
    if (!stopReason && appliedInRun === 0 && appliedTotal === derived.outcomes.size && derived.outcomes.size > 0) {
      // 事件日志显示所有批次此前都已应用：本轮只做幂等回放，按完成收尾，不再发起任何请求。
      emit('running', null, '所有批次已在事件日志中标记完成，本轮未发起新请求。')
    } else if (!stopReason && appliedInRun === 0 && missingMaterials.length === diagnosticsBefore) {
      stopReason = 'no-progress'
      error = { code: 'bad_request', message: '一整轮跑完既没有新通过门禁的批次，也没有出现新的可诊断变化，已按无进展硬停止以避免重复请求计费。请调整生成范围或更换模型后重试；已应用的批次仍保留在事件日志中。' }
      for (const batch of plan.batches) markMissing(batch, '无进展守卫触发：本轮未产生新批次结果，也未新增诊断信息。')
    }
    if (!stopReason) stopReason = 'completed'
  } catch (cause) {
    stopReason = 'failed'
    if (cause instanceof Error && cause.message === 'Failed to fetch') {
      error = { code: 'cors', message: '浏览器无法直连该服务。' }
    } else if (cause instanceof Error && cause.message.trim()) {
      error = { code: 'unknown', message: `生成流程失败：${cause.message.slice(0, 240)}` }
    } else {
      error = { code: 'unknown', message: '生成流程失败。' }
    }
  }
  return finish()
}
