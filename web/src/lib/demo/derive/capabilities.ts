import type { PublicKnowledgePack } from '@schema'
import type { DemoStep, DemoTier } from '../scene'

export function detectCapabilities(pack: PublicKnowledgePack, steps: DemoStep[]): DemoTier[] {
  if (pack.symbols.length === 0) return ['narration']
  const capabilities: DemoTier[] = []
  if (steps.some((step) => step.tier === 'mechanism')) capabilities.push('mechanism')
  if (steps.some((step) => step.actions.some((action) => action.kind === 'flow'))) capabilities.push('structural')
  return [...capabilities, 'narration']
}
