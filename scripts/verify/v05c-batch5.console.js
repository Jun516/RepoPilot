;(async () => {
  const { adaptBrowserCallGraph, callGraphFingerprint, callGraphWasmUrls, evaluateCallGraphGate, functionNodeId } = await import('/src/lib/callgraph/browser.ts')

  const results = []
  const failures = []
  const clone = (value) => structuredClone(value)
  const assert = (condition, message) => { if (!condition) throw new Error(message) }
  const run = async (name, fn) => {
    try {
      await fn()
      results.push({ name, ok: true })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      failures.push({ name, error: message })
      results.push({ name, ok: false, error: message })
    }
  }
  const hasCode = (adaptation, code) => adaptation.issues.some((issue) => issue.code === code)
  const expectFile = (adaptation, code) => {
    assert(adaptation.capability === 'file', `expected file capability: ${JSON.stringify(adaptation)}`)
    assert(adaptation.status !== 'ready', 'file fallback must not be ready')
    assert(hasCode(adaptation, code), `missing ${code}: ${JSON.stringify(adaptation.issues)}`)
  }

  const loadWasm = async (url) => {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`wasm fetch failed: ${response.status} ${url}`)
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.length < 4 || bytes[0] !== 0x00 || bytes[1] !== 0x61 || bytes[2] !== 0x73 || bytes[3] !== 0x6d) {
      throw new Error(`invalid wasm response: ${response.headers.get('content-type') ?? 'unknown'} ${url}`)
    }
    return bytes
  }
  const wasm = {
    typescript: await loadWasm(callGraphWasmUrls.typescript),
    javascript: await loadWasm(callGraphWasmUrls.javascript),
    python: await loadWasm(callGraphWasmUrls.python),
  }
  const loadZustandFiles = async (pack) => {
    const treeUrl = `https://api.github.com/repos/${pack.repo.owner}/${pack.repo.name}/git/trees/${pack.repo.commit}?recursive=1`
    const treeResponse = await fetch(treeUrl)
    if (!treeResponse.ok) throw new Error(`zustand tree fetch failed: ${treeResponse.status} ${treeUrl}`)
    const tree = await treeResponse.json()
    assert(tree.truncated === false, 'zustand recursive tree is truncated')
    const paths = tree.tree.filter((entry) => entry.type === 'blob' && entry.mode !== '120000'
      && /\.(ts|tsx|js|jsx|mjs|cjs|py)$/.test(entry.path)).map((entry) => entry.path)
    assert(paths.length === 51, `expected 51 zustand source files, got ${paths.length}`)
    const files = new Array(paths.length)
    let nextIndex = 0
    const fetchBatch = async () => {
      while (nextIndex < paths.length) {
        const index = nextIndex++
        const path = paths[index]
        const rawUrl = `https://raw.githubusercontent.com/${pack.repo.owner}/${pack.repo.name}/${pack.repo.commit}/${path.split('/').map(encodeURIComponent).join('/')}`
        const response = await fetch(rawUrl)
        if (!response.ok) throw new Error(`zustand source fetch failed: ${response.status} ${rawUrl}`)
        files[index] = { path, source: await response.text() }
      }
    }
    await Promise.all(Array.from({ length: 8 }, fetchBatch))
    return files
  }
  const runWorker = (repo, files) => new Promise((resolve, reject) => {
    const worker = new Worker('/src/lib/callgraph/callgraph.worker.ts', { type: 'module' })
    const requestId = `batch5-${Math.random().toString(36).slice(2)}`
    const timer = setTimeout(() => { worker.terminate(); reject(new Error('worker timeout')) }, 60_000)
    worker.onmessage = (event) => {
      const message = event.data
      if (message.requestId !== requestId) return
      clearTimeout(timer)
      worker.terminate()
      if (message.type === 'error') reject(new Error(message.message))
      else resolve(message)
    }
    worker.onerror = (event) => { clearTimeout(timer); worker.terminate(); reject(new Error(event.message)) }
    worker.postMessage({ type: 'analyze', requestId, repo, files, wasm })
  })

  const fixtures = [
    { path: 'a.ts', source: 'export function helper(x: number) { return x + 1 }\nexport function main() { return helper(1) }\nfunction shadow(helper: () => number) { return helper() }\n' },
    { path: 'b.ts', source: "import { helper as renamed } from './a'\nexport function run() { return renamed(2) }\nexport function indirect() { return dynamic() }\nimport * as a from './a'\nexport function namespaceCall() { return a.helper(1) }\n" },
    { path: 'c.ts', source: "export { helper } from './a'\nimport { helper } from './c'\nexport function viaReexport() { return helper(1) }\n" },
    { path: 'dup.ts', source: 'function outer() {\n  function duplicated() { return 1 }\n  return duplicated()\n}\nfunction duplicated() { return 2 }\nfunction choose() { return duplicated() }\n' },
    { path: 'pya.py', source: 'def helper(value):\n    return value + 1\n\ndef main():\n    return helper(1)\n' },
    { path: 'pyb.py', source: 'from pya import helper as renamed\n\ndef run():\n    return renamed(2)\n\ndef dynamic(obj):\n    return obj.helper()\n\ndef callback(helper):\n    return helper()\n\nimport pya\n\ndef namespaceCall():\n    return pya.helper(1)\n' },
    { path: 'broken.js', source: 'export function broken( {\n' },
  ]
  const sources = Object.fromEntries(fixtures.map((file) => [file.path, file.source]))
  const repo = { id: 'batch5-fixture', commit: '1234567890abcdef' }
  const site = (path, line, token) => {
    const text = sources[path].split('\n')[line - 1]
    const column = text.indexOf(token)
    assert(column >= 0, `gold token ${token} missing at ${path}:${line}`)
    return { path, startLine: line, endLine: line, anchor: `column:${column}` }
  }
  const gold = [
    { callerId: functionNodeId('a.ts', 'function', 'main', 2), calleeId: functionNodeId('a.ts', 'function', 'helper', 1), callSite: site('a.ts', 2, 'helper(1)') },
    { callerId: functionNodeId('b.ts', 'function', 'run', 2), calleeId: functionNodeId('a.ts', 'function', 'helper', 1), callSite: site('b.ts', 2, 'renamed(2)') },
    { callerId: functionNodeId('b.ts', 'function', 'namespaceCall', 5), calleeId: functionNodeId('a.ts', 'function', 'helper', 1), callSite: site('b.ts', 5, 'a.helper(1)') },
    { callerId: functionNodeId('pya.py', 'function', 'main', 4), calleeId: functionNodeId('pya.py', 'function', 'helper', 1), callSite: site('pya.py', 5, 'helper(1)') },
    { callerId: functionNodeId('pyb.py', 'function', 'run', 3), calleeId: functionNodeId('pya.py', 'function', 'helper', 1), callSite: site('pyb.py', 4, 'renamed(2)') },
    { callerId: functionNodeId('pyb.py', 'function', 'namespaceCall', 14), calleeId: functionNodeId('pya.py', 'function', 'helper', 1), callSite: site('pyb.py', 15, 'pya.helper(1)') },
  ]
  let fixtureResult
  let fixtureGate

  await run('worker: TS/JS/Python fixture analysis completes', async () => {
    fixtureResult = await runWorker(repo, fixtures)
    assert(fixtureResult.artifact.status === 'complete', 'fixture artifact not complete')
    assert(fixtureResult.diagnostics.some((item) => item.path === 'broken.js'), 'parse-error file not diagnosed')
    assert(!fixtureResult.artifact.nodes.some((node) => node.path === 'broken.js'), 'parse-error file leaked into graph')
  })
  await run('semantic: direct, alias and Python calls resolve', () => {
    assert(fixtureResult, 'fixture worker did not run')
    for (const expected of gold) {
      const found = fixtureResult.artifact.edges.some((edge) => edge.resolution === 'resolved'
        && edge.callerId === expected.callerId && edge.calleeId === expected.calleeId
        && edge.callSite.path === expected.callSite.path && edge.callSite.startLine === expected.callSite.startLine
        && edge.callSite.anchor === expected.callSite.anchor)
      assert(found, `missing resolved edge: ${JSON.stringify(expected)}`)
    }
  })
  await run('semantic: shadowing, reexport and dynamic calls stay unresolved', () => {
    assert(fixtureResult, 'fixture worker did not run')
    const unresolvedCallers = new Set(fixtureResult.artifact.unresolved.map((item) => item.callerId))
    for (const [path, name, line] of [['a.ts', 'shadow', 3], ['b.ts', 'indirect', 3], ['c.ts', 'viaReexport', 3], ['pyb.py', 'dynamic', 6], ['pyb.py', 'callback', 9]]) {
      assert(unresolvedCallers.has(functionNodeId(path, 'function', name, line)), `expected unresolved caller: ${path}:${name}`)
    }
    assert(fixtureResult.artifact.edges.every((edge) => edge.basis === 'tree-sitter'), 'unexpected analyzer basis')
  })
  await run('semantic: ambiguous target remains possible', () => {
    assert(fixtureResult, 'fixture worker did not run')
    const edge = fixtureResult.artifact.edges.find((item) => item.callerId === functionNodeId('dup.ts', 'function', 'choose', 6))
    assert(edge?.resolution === 'possible' && edge.calleeCandidates.length === 2 && !edge.calleeId, JSON.stringify(edge))
  })
  await run('gate: labelled fixture meets precision/recall/location thresholds', () => {
    assert(fixtureResult, 'fixture worker did not run')
    fixtureGate = evaluateCallGraphGate(fixtureResult.artifact, gold, sources)
    assert(fixtureGate.status === 'passed', JSON.stringify(fixtureGate))
    assert(fixtureGate.precision === 1 && fixtureGate.recall === 1 && fixtureGate.locatableRate === 1, JSON.stringify(fixtureGate))
  })
  await run('gate: unpredicted gold edge fails recall', () => {
    assert(fixtureResult, 'fixture worker did not run')
    const expected = [...gold,
      { callerId: gold[0].callerId, calleeId: gold[0].calleeId, callSite: site('a.ts', 2, 'main') },
      { callerId: gold[0].callerId, calleeId: gold[0].calleeId, callSite: site('a.ts', 2, 'return') },
    ]
    const result = evaluateCallGraphGate(fixtureResult.artifact, expected, sources)
    assert(result.status === 'failed' && result.precision === 1 && result.recall === 0.75, JSON.stringify(result))
  })
  await run('gate: out-of-range call site fails locatability', () => {
    assert(fixtureResult, 'fixture worker did not run')
    const changed = clone(fixtureResult.artifact)
    changed.edges[0].callSite.startLine = 999
    changed.edges[0].callSite.endLine = 999
    const result = evaluateCallGraphGate(changed, gold, sources)
    assert(result.status === 'failed' && result.locatableRate < 1, JSON.stringify(result))
  })
  await run('adapter: passed gate unlocks function capability', () => {
    assert(fixtureResult && fixtureGate?.status === 'passed', 'fixture gate did not pass')
    const changed = clone(fixtureResult.artifact)
    changed.gate = { status: 'passed', precision: fixtureGate.precision, recall: fixtureGate.recall, locatableRate: fixtureGate.locatableRate }
    const adaptation = adaptBrowserCallGraph(changed, { repoId: repo.id, repoVersion: repo.commit }, sources)
    assert(adaptation.status === 'ready' && adaptation.capability === 'function', JSON.stringify(adaptation))
  })
  await run('adapter: identity mismatch is rejected', () => {
    assert(fixtureResult, 'fixture worker did not run')
    const adaptation = adaptBrowserCallGraph(fixtureResult.artifact, { repoId: 'other', repoVersion: repo.commit }, sources)
    expectFile(adaptation, 'callgraph_identity_mismatch')
  })
  await run('adapter: not-evaluated gate falls back to files', () => {
    assert(fixtureResult, 'fixture worker did not run')
    expectFile(adaptBrowserCallGraph(fixtureResult.artifact, { repoId: repo.id, repoVersion: repo.commit }, sources), 'callgraph_gate_not_passed')
  })
  await run('adapter: unstable node id is rejected', () => {
    assert(fixtureResult, 'fixture worker did not run')
    const changed = clone(fixtureResult.artifact)
    changed.nodes[0].id = 'unstable'
    expectFile(adaptBrowserCallGraph(changed, { repoId: repo.id, repoVersion: repo.commit }, sources), 'callgraph_unstable_node_id')
  })
  await run('adapter: missing caller is rejected', () => {
    assert(fixtureResult, 'fixture worker did not run')
    const changed = clone(fixtureResult.artifact)
    changed.edges[0].callerId = 'missing'
    expectFile(adaptBrowserCallGraph(changed, { repoId: repo.id, repoVersion: repo.commit }, sources), 'callgraph_caller_missing')
  })
  await run('adapter: stats mismatch is rejected', () => {
    assert(fixtureResult, 'fixture worker did not run')
    const changed = clone(fixtureResult.artifact)
    changed.stats.resolved += 1
    expectFile(adaptBrowserCallGraph(changed, { repoId: repo.id, repoVersion: repo.commit }, sources), 'callgraph_stats_mismatch')
  })
  await run('adapter: malformed artifact is rejected', () => {
    expectFile(adaptBrowserCallGraph({ status: 'complete' }, { repoId: repo.id, repoVersion: repo.commit }, sources), 'callgraph_schema_invalid')
  })
  await run('determinism: generatedAt and duration do not change fingerprint', async () => {
    const first = await runWorker(repo, fixtures)
    const second = await runWorker(repo, fixtures)
    assert(callGraphFingerprint(first.artifact) === callGraphFingerprint(second.artifact), 'non-deterministic graph output')
  })

  const repos = ['zustand', 'httpie', 'fastify', 'preact']
  const notRun = {}
  for (const id of repos) {
    await run(`${id}: not-run skeleton explicitly falls back to files`, async () => {
      const [pack, artifact] = await Promise.all([
        (await fetch(`/data/${id}/pack.json`)).json(),
        (await fetch(`/data/${id}/call-graph.json`)).json(),
      ])
      notRun[id] = { pack, artifact, repoId: id }
      const adaptation = adaptBrowserCallGraph(artifact, { repoId: id, repoVersion: pack.repo.commit }, pack.source)
      expectFile(adaptation, 'callgraph_not_run')
      assert(adaptation.issues.some((issue) => issue.code === 'callgraph_gate_not_passed'), 'missing gate fallback issue')
    })
  }

  let zustandMetrics
  await run('zustand: real 51-file Worker analysis stays off function capability', async () => {
    const { pack, repoId } = notRun.zustand
    const repo = { id: repoId, commit: pack.repo.commit }
    const files = await loadZustandFiles(pack)
    const sources = Object.fromEntries(files.map((file) => [file.path, file.source]))
    let maxFrameGap = 0
    let lastFrame = performance.now()
    let watching = true
    const watch = (now) => {
      maxFrameGap = Math.max(maxFrameGap, now - lastFrame)
      lastFrame = now
      if (watching) requestAnimationFrame(watch)
    }
    requestAnimationFrame(watch)
    const started = performance.now()
    let result
    try {
      result = await runWorker(repo, files)
    } finally {
      watching = false
    }
    const durationMs = performance.now() - started
    const adaptation = adaptBrowserCallGraph(result.artifact, { repoId: repo.id, repoVersion: repo.commit }, sources)
    expectFile(adaptation, 'callgraph_gate_not_passed')
    assert(result.artifact.edges.every((edge) => edge.basis === 'tree-sitter'), 'real graph contains non-browser basis')
    zustandMetrics = { files: files.length, nodes: result.artifact.nodes.length, edges: result.artifact.edges.length, unresolved: result.artifact.unresolved.length, durationMs: Math.round(durationMs), maxFrameGap: Math.round(maxFrameGap * 10) / 10 }
  })

  const summary = {
    check: 'V0.5C-batch5',
    passed: failures.length === 0 && results.length === 20,
    total: results.length,
    passedCount: results.length - failures.length,
    failures,
    metrics: zustandMetrics ?? null,
    fixture: fixtureResult ? { nodes: fixtureResult.artifact.nodes.length, edges: fixtureResult.artifact.edges.length, unresolved: fixtureResult.artifact.unresolved.length, gate: fixtureGate } : null,
    results,
  }
  window.__V05C_BATCH5__ = summary
  console.log('__V05C_BATCH5__', JSON.stringify(summary))
  console.log(summary.passed ? 'V0.5C-batch5 PASS' : 'V0.5C-batch5 FAIL')
})().catch((error) => {
  const summary = { check: 'V0.5C-batch5', passed: false, fatal: error instanceof Error ? error.message : String(error) }
  window.__V05C_BATCH5__ = summary
  console.error('__V05C_BATCH5__', JSON.stringify(summary))
})
