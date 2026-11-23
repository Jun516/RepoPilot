import type { PanelRow } from '../scene'

export function deriveStateEvents(): Extract<PanelRow, { kind: 'stateDelta' }>[] {
  return []
}
