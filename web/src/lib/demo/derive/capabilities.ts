import type { PublicKnowledgePack } from '@schema'
import type { DemoTier } from '../scene'

export function detectCapabilities(pack: PublicKnowledgePack): DemoTier[] {
  if (pack.symbols.length === 0) return ['narration']
  if (pack.depEdges.length > 0 && pack.graph.edges.length > 0) return ['structural', 'narration']
  return ['narration']
}
