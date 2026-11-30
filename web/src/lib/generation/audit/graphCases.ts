import { buildFreeMap, type FreeMapInput } from '../../analysis/freeMap.ts'

// Executed by the offline audit only. All edges are directed file dependencies.
export function assertGraphCases() {
  const input = (paths: string[], pairs: [string, string][]): FreeMapInput => ({
    paths, dependencies: pairs.map(([from, to]) => ({ from, to })), symbols: [],
  })
  const single = buildFreeMap(input(['entry.ts'], []))
  const disconnected = buildFreeMap(input(['b/y.ts', 'a/x.ts', 'a/sub/z.ts', 'c/t.ts'], []))
  const chain = buildFreeMap({
    ...input(['a.ts', 'b.ts', 'c.ts'], [['a.ts', 'b.ts'], ['b.ts', 'c.ts'], ['a.ts', 'external.ts']]),
    symbols: [{ path: 'c.ts', id: 'c.ts#const:value@1' }],
  })
  function ring(count: number) {
    const paths = Array.from({ length: count }, (_, i) => 'r/' + i + '.ts')
    return buildFreeMap(input(paths, paths.map((p, i) => [p, paths[(i + 1) % count]!])))
  }
  const smallRing = ring(14)
  const largeRing = ring(15)
  const sparsePaths = Array.from({ length: 15 }, (_, i) => i + '.ts')
  const sparse = buildFreeMap(input(sparsePaths, sparsePaths.slice(1).map((p, i) => [sparsePaths[i]!, p])))
  const cases = {
    singleFile: single.modules.length === 1 && single.modules[0]?.hub === 'entry.ts',
    zeroDependencies: disconnected.initialCount === 3 && disconnected.edgeCount === 0
      && disconnected.modules.some(m => m.files.join(',') === 'a/sub/z.ts,a/x.ts'),
    sparseLayers: chain.branch === 'sparse' && chain.edgeCount === 2 && chain.files.map(f => f.layer).join() === '0,1,2'
      && chain.symbols[0]!.rank > 0,
    smallCycle: smallRing.branch === 'sparse' && smallRing.initialCount === 1 && smallRing.modules.length === 3
      && smallRing.modules.every(m => m.layer === 0) && smallRing.files.every(f => f.layer === 0),
    thresholdCycle: largeRing.branch === 'directory' && largeRing.files.every(f => f.layer === 0),
    sparseAtThreshold: sparse.branch === 'sparse' && sparse.edgeCount === 14 && sparse.modules.length === 8,
  }
  for (const [name, ok] of Object.entries(cases)) if (!ok) throw new Error('Free map audit failed: ' + name)
  return cases
}
