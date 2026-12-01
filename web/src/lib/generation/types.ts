import type { DemoScene } from '../demo/scene'
import type { ShadowIssue } from './audit/shadow'
import type { AgentError } from '../agent/types'
import type { SemanticFeature, SemanticLayerArtifact, SemanticUsage } from '@repopilot/repository'
import type { DepEdge, GraphEdge, ModuleCard, RepoSymbol } from '@schema'

export type { SemanticFeature }

export interface DemoGateSource {
  repo: { commit: string }
  files: Array<{ path: string; lineCount: number }>
  source: Record<string, string>
  symbols: RepoSymbol[]
  depEdges: DepEdge[]
  modules: ModuleCard[]
  graph: { edges: GraphEdge[] }
  learningPath?: { steps: Array<{ moduleId: string }> }
}

export interface DemoCandidateProvenance {
  kind: 'byok'
  providerHost: string
  model: string
  generationConfigHash: string
  promptVersion: string
  artifactVersion: string
  granularity: string
}

export interface DemoCandidate {
  repoVersion: string
  analysisHash: string
  provenance: DemoCandidateProvenance
  scene: unknown
}

export interface DemoGateExpected {
  repoVersion: string
  analysisHash: string
}

export type DemoGateIssueCode =
  | 'candidate_shape_invalid'
  | 'provenance_kind_invalid'
  | 'provenance_field_missing'
  | 'repo_version_mismatch'
  | 'analysis_hash_mismatch'
  | 'scene_commit_mismatch'
  | 'scene_shape_invalid'
  | 'step_rejected'
  | 'relation_edge_filtered'
  | 'step_shape_invalid'
  | 'step_id_duplicate'
  | 'focus_module_missing'
  | 'focus_invalid'
  | 'action_kind_invalid'
  | 'action_closed_set_violation'
  | 'action_evidence_invalid'
  | 'action_limit_exceeded'
  | 'panel_kind_invalid'
  | 'panel_evidence_invalid'
  | 'panel_orphan_mechanism'
  | 'panel_orphan_structure'
  | 'metrics_recomputed'
  | 'tier_corrected'
  | 'camera_recomputed'
  | 'duration_recomputed'
  | 'capabilities_recomputed'

export interface DemoGateIssue {
  code: DemoGateIssueCode
  where: string
  message: string
}

export type DemoGateResult =
  | { status: 'ready'; scene: DemoScene; issues: DemoGateIssue[] }
  | { status: 'degraded'; scene: DemoScene; issues: DemoGateIssue[] }
  | { status: 'rejected'; issues: DemoGateIssue[] }

export type GenerationScopeKind = 'repository' | 'module' | 'current'

export interface GenerationScope {
  kind: GenerationScopeKind
  moduleId?: string
}

export interface GenerationBudget {
  maxInputTokens: number
  maxOutputTokens: number
  maxTotalTokens: number
  maxRequests: number
  requestTimeoutMs: number
  totalTimeoutMs: number
  maxRetries: number
}

export interface GenerationConfig {
  model?: string
  providerHost?: string
  budget: GenerationBudget
}

export const DEFAULT_GENERATION_BUDGET: GenerationBudget = {
  maxInputTokens: 0,
  maxOutputTokens: 0,
  maxTotalTokens: 0,
  maxRequests: 0,
  requestTimeoutMs: 0,
  totalTimeoutMs: 0,
  maxRetries: 3,
}

export type GenerationStopReason =
  | 'completed'
  | 'cancelled'
  | 'request-limit'
  | 'input-token-limit'
  | 'output-token-limit'
  | 'total-token-limit'
  | 'request-timeout'
  | 'total-timeout'
  | 'paused-budget'
  | 'no-progress'
  | 'resume-mismatch'
  | 'failed'

export interface GenerationUsage extends SemanticUsage {
  requests: number
  durationMs: number
  stopReason: GenerationStopReason | null
}

export interface GenerationSymbolCandidate {
  code?: string
  id: string
  name: string
  path: string
  line: number
  endLine: number
}

export interface GenerationFileCandidate {
  id: string
  path: string
  lineCount: number
}

export interface GenerationCandidates {
  sliced?: boolean
  symbols: GenerationSymbolCandidate[]
  files: GenerationFileCandidate[]
}

export interface GenerationBatchPlan {
  cacheKey: string
  feature: SemanticFeature
  moduleId?: string
  kind: 'discover' | 'cards' | 'path' | 'demo' | 'challenges'
  cached?: boolean
  candidates?: GenerationCandidates
  label: string
  prompt: string
  estimatedInputTokens: number
  estimatedOutputTokens: number
}

export interface GenerationPlan {
  batches: GenerationBatchPlan[]
  estimatedInputTokens: number
  estimatedOutputTokens: number
  cacheHits: number
}

export interface GenerationProgress {
  status: 'idle' | 'preparing' | 'running' | 'paused-budget' | 'completed' | 'partial' | 'failed' | 'cancelled'
  completedBatches: number
  totalBatches: number
  remainingBatches: number
  inFlightBatches: number
  currentLabel: string | null
  usage: GenerationUsage
  error?: AgentError
  message?: string
}

export interface GenerationResult {
  artifact: SemanticLayerArtifact
  usage: GenerationUsage
  error?: AgentError
  cachedBatches: number
  observation?: GenerationObservation
  job?: GenerationJob
}

// Current invocation only. This report is never written to jobs, artifact or batch storage.
export interface GenerationObservation {
  analysisHash: string
  checked: number
  unavailable: string[]
  issues: ShadowIssue[]
  removed: number
  gateReasons: string[]
  structuralModules: string[]
  repairs: Array<{ moduleId: string; status: string; requests: number; reasons: string[] }>
  blockedItems: number
}

export type GenerationBatchResult = 'applied' | 'gate-failed' | 'truncated' | 'provider-error' | 'cancelled' | 'skipped-boundary' | 'skipped-cache'

export interface GenerationEnvironmentFingerprint {
  repoVersion: string
  scopeHash: string
  analysisHash: string
  generationConfigHash: string
}

export interface GenerationMissingMaterial {
  feature: SemanticFeature
  moduleId?: string
  label: string
  reason: string
}

export interface GenerationJobProgress {
  totalBatches: number
  completedBatches: number
  appliedBatches: number
  recoveredBatches: number
  skippedCacheBatches: number
  gateFailedBatches?: number
  providerFailedBatches?: number
  boundaryBatches?: number
  cancelledBatches?: number
  failedBatches: number
  unresolvedBatches: number
}

export type GenerationJobStatus = 'running' | 'completed' | 'partial' | 'failed' | 'cancelled'

export interface GenerationJob {
  jobId: string
  fingerprint: GenerationEnvironmentFingerprint
  model: string
  providerHost: string
  features: SemanticFeature[]
  scope: GenerationScope
  status: GenerationJobStatus
  startedAt: string
  updatedAt: string
  finishedAt?: string
  lastSequence: number
  lastLabel?: string
  regenerate?: boolean
  repairBatches?: Record<string, string>
  structuralFallbacks?: string[]
  planningKeys?: Record<string, Array<{ name: string; path: string; line: number }>>
  openRequests: number
  progress: GenerationJobProgress
  usage: GenerationUsage
  stopReason: GenerationStopReason | null
  error?: AgentError
  missingMaterials: GenerationMissingMaterial[]
}

export interface GenerationBatchEvent {
  eventKey: string
  jobId: string
  sequence: number
  kind: 'batch_started' | 'batch_finished' | 'request_usage'
  at: string
  cacheKey: string
  feature: SemanticFeature
  moduleId?: string
  label: string
  result?: GenerationBatchResult
  usageDelta?: GenerationUsage
  reason?: string
  issues?: string[]
  fingerprint: GenerationEnvironmentFingerprint
}

export type NewGenerationBatchEvent = Omit<GenerationBatchEvent, 'eventKey' | 'sequence'>

// Read older checkpoints using their recorded reasons. Never rewrite events or infer a request from a UI count.
export function finishedBatchOutcomes(events: readonly GenerationBatchEvent[]) {
  const batches = new Map<string, GenerationBatchEvent>()
  for (const event of events) {
    if (event.kind === 'batch_finished' && event.result) {
      batches.set(JSON.stringify([event.feature, event.moduleId, event.label]), event)
    }
  }
  const outcomes = new Map<string, GenerationBatchResult>()
  for (const event of batches.values()) {
    let result = event.result!
    if (result === 'gate-failed' && (event.reason === '能力边界跳过，未发起请求'
      || event.reason?.startsWith('范围内没有可在 6000 字符预算内完整展示的 AST 声明'))) result = 'skipped-boundary'
    if (result === 'provider-error' && event.reason === '用户已停止') result = 'cancelled'
    outcomes.set(event.cacheKey, result)
  }
  return outcomes
}

export function batchFailureCounts(outcomes: Map<string, GenerationBatchResult>) {
  const results = [...outcomes.values()]
  const gateFailedBatches = results.filter(result => result === 'gate-failed').length
  const providerFailedBatches = results.filter(result => result === 'provider-error' || result === 'truncated').length
  const boundaryBatches = results.filter(result => result === 'skipped-boundary').length
  const cancelledBatches = results.filter(result => result === 'cancelled').length
  return { gateFailedBatches, providerFailedBatches, boundaryBatches, cancelledBatches, failedBatches: gateFailedBatches + providerFailedBatches }
}

export function batchProgressCounts(outcomes: Map<string, GenerationBatchResult>, planned: number) {
  const results = [...outcomes.values()]
  const totalBatches = Math.max(planned, outcomes.size)
  return {
    totalBatches,
    completedBatches: outcomes.size,
    appliedBatches: results.filter(result => result === 'applied').length,
    skippedCacheBatches: results.filter(result => result === 'skipped-cache').length,
    ...batchFailureCounts(outcomes),
    unresolvedBatches: totalBatches - outcomes.size,
  }
}

export const EMPTY_GENERATION_USAGE: GenerationUsage = {
  estimatedInputTokens: 0,
  estimatedOutputTokens: 0,
  providerInputTokens: null,
  providerOutputTokens: null,
  providerTotalTokens: null,
  requests: 0,
  durationMs: 0,
  stopReason: null,
}
