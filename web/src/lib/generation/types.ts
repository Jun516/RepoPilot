import type { DemoScene } from '../demo/scene'

// V0.5C C-G1/G2-1 · 候选演示门禁类型（纯函数，不接 provider/UI/存储/IndexedDB/平台）。
// 当前只支持 PublicKnowledgePack 候选；不声称支持 RepoAnalysisArtifact 或陌生导入仓库。

// 候选来源：仅接受 byok，记录完整 provenance；不得为 qca/mock。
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