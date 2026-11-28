import { z } from 'zod'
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

const EvidenceSchema = z.object({
  cite: z.object({
    path: z.string().min(1),
    startLine: z.number().int().positive(),
    endLine: z.number().int().positive(),
    repoVersion: z.string().min(1),
    anchor: z.string().optional(),
  }),
  where: z.string().min(1),
})
const SymbolSchema = z.object({
  name: z.string().min(1),
  path: z.string().min(1),
  line: z.number().int().positive(),
  endLine: z.number().int().positive(),
})
export const DemoSceneSchema: z.ZodType<DemoScene> = z.object({
  repoCommit: z.string().min(1),
  capabilities: z.array(z.enum(['mechanism', 'structural', 'narration'])),
  steps: z.array(z.object({
    id: z.string().min(1),
    moduleId: z.string().min(1),
    title: z.string().min(1),
    tier: z.enum(['mechanism', 'structural', 'narration']),
    actions: z.array(z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('focus'), moduleId: z.string().min(1), neighbors: z.array(z.string()), relationEdgeIds: z.array(z.string()) }),
      z.object({ kind: z.literal('flow'), edgeId: z.string().optional(), direction: z.enum(['in', 'out']), fromModuleId: z.string().min(1), toModuleId: z.string().min(1), payloadLabel: z.string().optional() }),
      z.object({ kind: z.literal('invoke'), caller: SymbolSchema, callee: SymbolSchema, at: EvidenceSchema }),
      z.object({ kind: z.literal('stateDelta'), symbol: z.string().min(1), from: z.string(), to: z.string(), init: EvidenceSchema, update: EvidenceSchema }),
      z.object({ kind: z.literal('branch'), at: EvidenceSchema, arms: z.array(z.string()) }),
      z.object({ kind: z.literal('expand'), moduleId: z.string().min(1), symbols: z.array(SymbolSchema) }),
    ])),
    panel: z.array(z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('metrics'), label: z.string(), value: z.number(), cumulative: z.boolean().optional() }),
      z.object({ kind: z.literal('stateDelta'), text: z.string(), init: EvidenceSchema, update: EvidenceSchema }),
      z.object({ kind: z.literal('ops'), text: z.string(), evidence: EvidenceSchema }),
      z.object({ kind: z.literal('calls'), text: z.string(), evidence: EvidenceSchema }),
      z.object({ kind: z.literal('events'), text: z.string(), evidence: EvidenceSchema }),
      z.object({ kind: z.literal('structure'), text: z.string(), evidence: EvidenceSchema }),
      z.object({ kind: z.literal('evidenceOnly'), text: z.string(), evidence: EvidenceSchema }),
    ])),
    camera: z.object({ focusModuleIds: z.array(z.string()), zoom: z.number() }),
    durationMs: z.number().nonnegative(),
  })).min(1),
})
