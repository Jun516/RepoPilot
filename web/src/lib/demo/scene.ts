import type { Citation } from '@schema'

export type DemoTier = 'mechanism' | 'structural' | 'narration'
export type DemoEvidence = { cite: Citation; where: string }
export type SymbolRef = { name: string; path: string; line: number; endLine: number }
export type DemoAction =
  | { kind: 'focus'; moduleId: string; neighbors: string[]; relationEdgeIds: string[] }
  | { kind: 'flow'; edgeId?: string; direction: 'in' | 'out'; fromModuleId: string; toModuleId: string; payloadLabel?: string }
  | { kind: 'invoke'; caller: SymbolRef; callee: SymbolRef; at: DemoEvidence }
  | { kind: 'stateDelta'; symbol: string; from: string; to: string; init: DemoEvidence; update: DemoEvidence }
  | { kind: 'branch'; at: DemoEvidence; arms: string[] }
  | { kind: 'expand'; moduleId: string; symbols: SymbolRef[] }
export type PanelRow =
  | { kind: 'metrics'; label: string; value: number; cumulative?: boolean }
  | { kind: 'stateDelta'; text: string; init: DemoEvidence; update: DemoEvidence }
  | { kind: 'ops' | 'calls' | 'events' | 'structure'; text: string; evidence: DemoEvidence }
  | { kind: 'evidenceOnly'; text: string; evidence: DemoEvidence }
export type DemoStep = {
  id: string; moduleId: string; title: string
  tier: DemoTier
  actions: DemoAction[]; panel: PanelRow[]
  camera: { focusModuleIds: string[]; zoom: number }
  durationMs: number
}
export type DemoScene = { repoCommit: string; steps: DemoStep[]; capabilities: DemoTier[] }
