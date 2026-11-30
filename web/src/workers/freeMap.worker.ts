import { buildFreeMap, type FreeMapInput } from '../lib/analysis/freeMap'
import { repoHealth, type HealthInput } from '../lib/analysis/repoHealth'

export interface FreeMapRequest {
  input: FreeMapInput
  topology: HealthInput
}

function analyze({ input, topology }: FreeMapRequest) {
  const { cycles, edges, islands, hubs } = repoHealth(topology)
  return { map: buildFreeMap(input), health: { cycles, edges, islandCount: islands.length, hubs } }
}

export type FreeMapResult = ReturnType<typeof analyze>

self.onmessage = (event: MessageEvent<FreeMapRequest>) => {
  self.postMessage(analyze(event.data))
}
