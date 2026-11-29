import {
  SemanticLayerArtifactSchema,
  type RepoAnalysisArtifact,
  type SemanticFeature,
  type SemanticLayerArtifact,
  type SemanticProvenance,
} from '@repopilot/repository'
import type { AgentConfig, AgentError } from '../agent/types'
import { validateDemoCandidate } from './demoGate'
import {
  buildSemanticGraph,
  emptySemanticArtifact,
  resolveGenerationCandidate,
  semanticDemoSource,
  validateChallenges,
  validateLearningPath,
  validateModuleScopes,
  validateSemanticModules,
} from './gates'
import { createGenerationPlan, discoveredGenerationScopes, generationConfigHash, generationModuleScopes, generationProviderHost, parseJsonCandidate, resolveGenerationPlan } from './planner'
import { requestGenerationBatch } from './provider'
import { getGenerationBatch, putGenerationBatch, putSemanticArtifact } from './storage'
import {
  EMPTY_GENERATION_USAGE,
  type GenerationBatchPlan,
  type GenerationConfig,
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
}

function mergeById<T extends { id: string }>(previous: T[], next: T[]): T[] {
  const values = new Map(previous.map((item) => [item.id, item]))
  for (const item of next) values.set(item.id, item)
  return [...values.values()]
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

function featureState(artifact: SemanticLayerArtifact, feature: SemanticFeature, state: 'running' | 'generated' | 'gate-failed' | 'ready' | 'failed', reason?: string): void {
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
  const provenance: SemanticProvenance = {
    kind: 'byok', providerHost, model, generationConfigHash: configHash,
    promptVersion: 'v3', artifactVersion: '1', granularity: options.features[0] ?? 'knowledge-card',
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
  let usage = { ...EMPTY_GENERATION_USAGE }
  let completedBatches = 0
  let totalBatches = 0
  let cachedBatches = 0
  let stopReason: GenerationStopReason | null = null
  let error: AgentError | undefined
  const cardIds = new Set<string>()
  const pathModuleIds = new Set<string>()
  const challengeModuleIds = new Set<string>()
  const demoModuleIds = new Set<string>()
  let demoDegraded = false
  const pathDegradations: string[] = []
  const boundaryModules = new Map<string, string>()
  const gateFailures = new Map<SemanticFeature, string[]>()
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
  const recordGateFailure = (feature: SemanticFeature, message: string) => {
    gateFailures.set(feature, [...(gateFailures.get(feature) ?? []), message])
    const reason = gateFailureText(feature)
    error = { code: 'bad_request', message: reason }
    featureState(artifact, feature, 'gate-failed', reason)
  }
  const recordBoundary = (batch: GenerationBatchPlan, message: string) => {
    completedBatches += 1
    emit('running', batch.label, message)
  }
  const emit = (status: GenerationProgress['status'], label: string | null, message?: string) => {
    options.onProgress?.({
      status, completedBatches, totalBatches, currentLabel: label,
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
  const requestBatch = async (batch: GenerationBatchPlan) => {
    if (signals.signal.aborted) { stopReason ??= 'cancelled'; return undefined }
    if (options.budget.totalTimeoutMs > 0 && Date.now() - startedAt >= options.budget.totalTimeoutMs) { stopReason ??= 'total-timeout'; return undefined }
    const reservations = inFlight.reduce((sum, item) => aggregateUsage(sum, item), EMPTY_GENERATION_USAGE)
    const stop = budgetStop(aggregateUsage(usage, reservations), options.budget, batch)
    if (stop) { stopReason ??= stop; return undefined }
    const reservation = reservedUsage(batch)
    inFlight.push(reservation)
    try {
      const requestTimeoutMs = options.budget.requestTimeoutMs > 0
        ? options.budget.totalTimeoutMs > 0
          ? Math.max(1, Math.min(options.budget.requestTimeoutMs, options.budget.totalTimeoutMs - (Date.now() - startedAt)))
          : options.budget.requestTimeoutMs
        : 0
      const response = await requestGenerationBatch({ ...options.config, model }, batch, signals.signal, requestTimeoutMs)
      usage = aggregateUsage(usage, response.usage)
      return response
    } finally {
      const index = inFlight.indexOf(reservation)
      if (index >= 0) inFlight.splice(index, 1)
    }
  }
  type BatchOutcome = { status: 'applied' | 'skipped' | 'gate-failed' | 'stopped'; issues?: string[] }
  const publishBatch = (batch: GenerationBatchPlan) => {
    artifact.featureProvenance[batch.feature] = { ...provenance, granularity: batch.feature, generatedAt: new Date().toISOString() }
    featureState(artifact, batch.feature, 'generated')
    completedBatches += 1
    emit('running', batch.label)
  }
  const executeBatch = async (batch: GenerationBatchPlan, cachedRaw?: unknown): Promise<BatchOutcome> => {
    const feedback: string[] = []
    let raw = cachedRaw
    if (raw) {
      const cached = applyBatch(batch, raw, true)
      if (cached.applied) {
        cachedBatches += 1
        publishBatch(batch)
        return { status: 'applied' }
      }
      feedback.push(...cached.issues)
    }
    for (let attempt = 0; attempt <= options.budget.maxRetries; attempt += 1) {
      const request = feedback.length > 0
        ? { ...batch, prompt: `${batch.prompt}\nPREVIOUS BATCH ISSUES ${JSON.stringify(feedback.slice(0, 12))}\nCorrect every listed field and return the complete candidate again.` }
        : batch
      const response = await requestBatch(request)
      if (!response) return { status: 'stopped' }
      if (signals.signal.aborted) stopReason ??= 'cancelled'
      if (response.error) {
        const retryable = ['timeout', 'rate_limit', 'server', 'network', 'cors', 'bad_request'].includes(response.error.code)
        if (retryable && attempt < options.budget.maxRetries && !signals.signal.aborted) {
          feedback.push(...(response.issues?.map((issue) => `${issue.where}: ${issue.message}`) ?? [response.error.message]))
          continue
        }
        error = response.error
        stopReason ??= response.error.code === 'timeout' ? 'request-timeout' : 'failed'
        return { status: 'stopped', issues: response.issues?.map((issue) => `${issue.where}: ${issue.message}`) }
      }
      if (response.truncated) {
        const message = `${batch.label}被供应商或模型的输出上限截断，本批未采用。可缩小生成范围或更换输出能力更强的模型。`
        if (batch.kind === 'discover') {
          error = { code: 'bad_request', message }
          stopReason = 'failed'
        } else recordGateFailure(batch.feature, message)
        return { status: 'gate-failed', issues: [message] }
      }
      raw = response.value
      const applied = raw == null
        ? { applied: false, issues: ['模型没有返回候选内容'] }
        : applyBatch(batch, raw, attempt === options.budget.maxRetries)
      if (applied.applied) {
        await putGenerationBatch(batch.cacheKey, raw)
        publishBatch(batch)
        return { status: 'applied' }
      }
      if (attempt < options.budget.maxRetries && !signals.signal.aborted) {
        feedback.push(...(applied.issues.length > 0 ? applied.issues : ['候选未通过语义门禁']))
        continue
      }
      const detail = applied.issues.slice(0, 2).join('；').slice(0, 200)
      recordGateFailure(batch.feature, detail ? `${batch.label}未通过语义门禁：${detail}` : `${batch.label}未通过语义门禁。`)
      return { status: 'gate-failed', issues: applied.issues }
    }
    return { status: 'gate-failed' }
  }

  const finish = async (): Promise<GenerationResult> => {
    const generatedReady = new Map<SemanticFeature, boolean>()
    const expectedModules = requestedModules(artifact, options.scope)
    const boundaryIds = new Set([...boundaryModules.keys()].filter((id) => expectedModules.includes(id)))
    const allHave = (ids: Set<string>, exempt?: Set<string>) => expectedModules.length > 0 && expectedModules.every((id) => ids.has(id) || exempt?.has(id))
    const failureReason = (feature: SemanticFeature, summary: string) => {
      const detail = gateFailureText(feature)
      return detail ? `${summary}（${detail}）`.slice(0, 420) : summary
    }
    if (options.features.includes('knowledge-card')) {
      const complete = artifact.moduleScopes.length > 0 && allHave(cardIds, boundaryIds)
        && expectedModules.every((id) => pathModuleIds.has(id) || boundaryModules.has(id))
      generatedReady.set('knowledge-card', complete)
      const ready = complete || previousStates.get('knowledge-card') === 'ready'
      const pathDegraded = complete && pathDegradations.length > 0
      const boundaryDegraded = complete && boundaryIds.size > 0
      const boundaryNote = boundaryDegraded
        ? `能力边界：${boundaryIds.size} 个模块范围内没有可引用的真实符号，未生成知识卡与学习路径（${[...boundaryIds].map((id) => boundaryModules.get(id) ?? id).slice(0, 3).join('、')}${boundaryIds.size > 3 ? ' 等' : ''}）；这些模块仍按结构层展示。`
        : null
      const degradedNote = [pathDegraded ? `学习路径已降级：${pathDegradations.slice(0, 3).join('；')}` : null, boundaryNote]
        .filter((note): note is string => note !== null).join(' ') || undefined
      featureState(
        artifact,
        'knowledge-card',
        ready ? 'ready' : stopReason ? 'failed' : 'gate-failed',
        ready
          ? degradedNote
          : failureReason('knowledge-card', '模块卡或学习路径未完整通过门禁'),
      )
      artifact.gate.structure = ready ? (pathDegraded || boundaryDegraded ? 'degraded' : 'passed') : 'failed'
    }
    if (options.features.includes('mechanism-demo')) {
      const complete = artifact.moduleScopes.length > 0 && allHave(demoModuleIds)
      generatedReady.set('mechanism-demo', complete)
      const ready = complete || previousStates.get('mechanism-demo') === 'ready'
      featureState(artifact, 'mechanism-demo', ready ? 'ready' : stopReason ? 'failed' : 'gate-failed', ready ? undefined : failureReason('mechanism-demo', '机制演示未完整通过动作与证据门禁'))
      artifact.gate.demo = ready ? (complete && demoDegraded ? 'degraded' : 'passed') : 'failed'
    }
    if (options.features.includes('challenges')) {
      const complete = artifact.moduleScopes.length > 0 && allHave(challengeModuleIds)
      generatedReady.set('challenges', complete)
      const ready = complete || previousStates.get('challenges') === 'ready'
      featureState(artifact, 'challenges', ready ? 'ready' : stopReason ? 'failed' : 'gate-failed', ready ? undefined : failureReason('challenges', '挑战未完整通过答案与引用门禁'))
      artifact.gate.challenges = ready ? 'passed' : 'failed'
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
    const failedFeatures = options.features.filter((feature) => generatedReady.get(feature) !== true)
    const budgetPause = stopReason !== null && ['request-limit', 'input-token-limit', 'output-token-limit', 'total-token-limit', 'total-timeout'].includes(stopReason)
    artifact.generation = {
      status: stopReason === 'cancelled' ? 'cancelled' : budgetPause ? 'paused-budget' : stopReason === 'completed' ? (failedFeatures.length > 0 ? 'partial' : 'completed') : 'failed',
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
    try { await putSemanticArtifact(artifact) } catch { error ??= { code: 'unknown', message: '语义工件保存失败。' } }
    options.onProgress?.({
      status: stopReason === 'cancelled' ? 'cancelled' : budgetPause ? 'paused-budget' : failedFeatures.length > 0 ? 'failed' : 'completed',
      completedBatches, totalBatches, currentLabel: null, usage: { ...usage, stopReason }, error, message: stopReason ?? undefined,
    })
    options.signal?.removeEventListener('abort', callerAbort)
    return { artifact, usage: { ...usage, durationMs: Date.now() - startedAt, stopReason }, error, cachedBatches }
  }

  const scopeSymbolCount = (scope: { filePaths: string[] }): number =>
    options.analysis.symbols.filter((symbol) => scope.filePaths.includes(symbol.path)).length

  const applyBatch = (batch: GenerationBatchPlan, raw: unknown, allowDegraded = false): { applied: boolean; issues: string[] } => {
    const resolved = resolveGenerationCandidate(parseValue(raw), batch, batch.candidates, options.analysis, artifact.graph)
    const batchIssues = resolved.issues.map((issue) => `${issue.where}: ${issue.message}`)
    const report = (items: Array<{ where: string; message: string } | string>) => {
      batchIssues.push(...items.map((item) => typeof item === 'string' ? item : `${item.where}: ${item.message}`))
    }
    if (resolved.issues.length > 0) return { applied: false, issues: batchIssues }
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
      return { applied: true, issues: [] }
    }
    if (batch.kind === 'demo') {
      const candidate = {
        repoVersion: options.analysis.repo.version,
        analysisHash: options.analysis.analysisHash,
        provenance: { ...provenance, granularity: 'mechanism-demo' },
        scene: { repoCommit: options.analysis.repo.version, steps: value.steps },
      }
      const result = validateDemoCandidate(semanticDemoSource(options.analysis, artifact), candidate, {
        repoVersion: options.analysis.repo.version,
        analysisHash: options.analysis.analysisHash,
      })
      if (result.status === 'rejected') {
        report(result.issues)
        return { applied: false, issues: batchIssues }
      }
      if (!result.scene.steps.some((step) => step.moduleId === scope.id)) {
        report([`返回的演示步骤都不属于模块 ${scope.id}`])
        return { applied: false, issues: batchIssues }
      }
      const steps = result.scene.steps.filter((step) => step.moduleId === scope.id)
      artifact.demoScenes = mergeById(artifact.demoScenes, [{ ...result.scene, steps }])
      steps.forEach((step) => demoModuleIds.add(step.moduleId))
      if (result.status === 'degraded') {
        demoDegraded = true
        report(['机制演示已删除无证据动作并降级为结构/旁白'])
      }
      return { applied: true, issues: [] }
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

  try {
    let plan = await resolveGenerationPlan(createGenerationPlan(options.analysis, artifact, options.features, options.scope, generationConfig, model))
    totalBatches = plan.batches.length
    emit('running', plan.batches[0]?.label ?? null)
    const discover = plan.batches.find((batch) => batch.kind === 'discover')
    if (discover) {
      const outcome = await executeBatch(discover, await getGenerationBatch(discover.cacheKey))
      if (outcome.status === 'gate-failed' && !stopReason) {
        stopReason = 'failed'
        const detail = outcome.issues?.slice(0, 2).join('；').slice(0, 200)
        error = { code: 'bad_request', message: detail ? `模块范围未通过结构门禁：${detail}` : '模块范围未通过结构门禁。' }
      }
      if (!stopReason) {
        emit('running', '重新规划剩余批次')
        plan = await resolveGenerationPlan(createGenerationPlan(options.analysis, artifact, options.features, options.scope, generationConfig, model, true))
        totalBatches = completedBatches + plan.batches.length
      }
    }
    if (!stopReason) {
      const cardCompletions = new Map<string, { promise: Promise<BatchOutcome['status']>; resolve: (status: BatchOutcome['status']) => void }>()
      for (const batch of plan.batches) {
        if (batch.kind === 'cards' && batch.moduleId && !cardCompletions.has(batch.moduleId)) {
          let resolve!: (status: BatchOutcome['status']) => void
          const promise = new Promise<BatchOutcome['status']>((done) => { resolve = done })
          cardCompletions.set(batch.moduleId, { promise, resolve })
        }
      }
      const runModuleBatch = async (batch: GenerationBatchPlan): Promise<BatchOutcome> => {
        const cachedRaw = await getGenerationBatch(batch.cacheKey)
        if (batch.kind === 'path' && batch.moduleId) {
          const cardsStatus = await cardCompletions.get(batch.moduleId)?.promise
          if (stopReason) return { status: 'stopped' }
          if (cardsStatus !== 'applied') {
            if (cardsStatus === 'skipped' && boundaryModules.has(batch.moduleId)) {
              recordBoundary(batch, `${batch.label}按能力边界跳过：该模块的知识卡因范围内无符号未生成，学习路径步骤会因缺少卡片被全部剔除，本批未发起请求。`)
              return { status: 'skipped' }
            }
            recordGateFailure(batch.feature, `${batch.label}未发起请求：同模块知识卡未成功通过门禁。`)
            return { status: 'gate-failed' }
          }
        }
        if (!cachedRaw && batch.kind === 'cards' && batch.moduleId) {
          const cardsScope = artifact.moduleScopes.find((module) => module.id === batch.moduleId)
          if (cardsScope && scopeSymbolCount(cardsScope) === 0) {
            const scopeFiles = cardsScope.filePaths.slice(0, 6).join('、') + (cardsScope.filePaths.length > 6 ? ` 等 ${cardsScope.filePaths.length} 个文件` : '')
            boundaryModules.set(batch.moduleId, cardsScope.name)
            recordBoundary(batch, `${batch.label}按能力边界跳过：该模块范围内没有可引用的真实符号（SYMBOLS=0；范围文件：${scopeFiles}），结构层能提取的 Python 构造只有 def/class/模块级赋值，纯 import 加调用的入口文件本就无符号，知识卡的 keySymbols 门禁不可能通过，本批未发起请求。该模块的知识卡与学习路径按能力边界记降级；若这些文件里确实有函数或类，才属符号提取缺口，需回结构层排查。`)
            return { status: 'skipped' }
          }
        }
        return executeBatch(batch, cachedRaw)
      }
      let nextIndex = 0
      const worker = async () => {
        while (!stopReason && nextIndex < plan.batches.length) {
          const batch = plan.batches[nextIndex]!
          nextIndex += 1
          if (batch.kind === 'discover') continue
          let outcome: BatchOutcome
          try {
            outcome = await runModuleBatch(batch)
          } catch (cause) {
            if (batch.kind === 'cards' && batch.moduleId) cardCompletions.get(batch.moduleId)?.resolve('stopped')
            throw cause
          }
          if (batch.kind === 'cards' && batch.moduleId) cardCompletions.get(batch.moduleId)?.resolve(outcome.status)
        }
      }
      const results = await Promise.allSettled(Array.from({ length: Math.min(3, plan.batches.length) }, () => worker()))
      const rejected = results.find((result) => result.status === 'rejected')
      if (rejected?.status === 'rejected') throw rejected.reason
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
