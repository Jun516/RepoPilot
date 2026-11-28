;(async () => {
  const trace = []
  window.__V05C_B1_TRACE__ = trace
  const step = (name) => { trace.push(name); console.debug('V0.5C-C-B1 step', name) }
  step('import preflight')
  const { preflightLocal } = await import('/src/lib/import/preflight.ts')
  step('import job')
  const { startImportJob } = await import('/src/lib/import/job.ts')
  step('import analyzeImport')
  const { getOrAnalyzeImport, RepoAnalysisArtifactSchema, parseAnalysisCacheRecord } = await import('/src/lib/repository/analyzeImport.ts')
  step('import parserClient')
  const { analyzeRepositoryStructure } = await import('/src/lib/repository/parserClient.ts')
  step('import storage')
  const { saveImportAnalysis, getImportAnalysis, deleteImportAnalysis } = await import('/src/lib/import/storage.ts')
  step('imports complete')

  const results = []
  const failures = []
  const assert = (condition, message) => { if (!condition) throw new Error(message) }
  const run = async (name, fn) => {
    try {
      const details = await fn()
      results.push({ name, ok: true, details: details ?? null })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      failures.push({ name, error: message })
      results.push({ name, ok: false, error: message })
    }
  }
  const rejects = async (promise, predicate, message) => {
    try { await promise } catch (error) {
      if (predicate(error)) return error
      throw new Error(`${message}: ${error instanceof Error ? error.message : String(error)}`)
    }
    throw new Error(message)
  }
  const bytes = (source) => new TextEncoder().encode(source).byteLength
  const fixtureId = crypto.randomUUID().slice(0, 8)
  const files = [
    { path: 'src/main.ts', source: `import { util } from './util'\nimport type { Shape } from './types'\nimport { missing } from './missing'\nimport React from 'react'\nexport function main(value: string) { return util(value) }\n// ${fixtureId}\n` },
    { path: 'src/util.ts', source: `export const util = (value: string) => value.length\n` },
    { path: 'src/types.ts', source: `export interface Shape { value: string }\n` },
    { path: 'src/reexport.ts', source: `export { util } from './util'\n` },
    { path: 'src/view.tsx', source: `export function View() { return <main>${fixtureId}</main> }\n` },
    { path: 'src/legacy.jsx', source: `export const Legacy = () => <span>${fixtureId}</span>\n` },
    { path: 'src/types.d.ts', source: `export declare function typed(value: string): number\n` },
    { path: 'src/script.py', source: `class Greeter:\n    def hello(self, name):\n        return name\n` },
    { path: 'src/broken.ts', source: `export const broken = ;\n` },
    { path: 'outside.ts', source: `export const outside = '${fixtureId}'\n` },
  ].map((file) => ({ ...file, bytes: bytes(file.source) }))

  step('preflightLocal')
  const preflight = await preflightLocal({ name: `b1-${fixtureId}`, files, scopeRoot: 'src' })
  step('preflight complete')
  assert(preflight.status === 'ready', `fixture preflight blocked: ${JSON.stringify(preflight.issues)}`)
  assert(preflight.candidatePaths.length === 9, `expected 9 scoped files, got ${preflight.candidatePaths.length}`)
  let firstJob = null
  let secondJob = null

  await run('artifact: import job produces a schema-valid independent structural artifact', async () => {
    const updates = []
    firstJob = await startImportJob({ preflight, onUpdate: (update) => updates.push(update) }).promise
    assert(firstJob.status === 'succeeded', `import failed: ${JSON.stringify(firstJob.error)}`)
    assert(firstJob.analysis, 'import result has no analysis artifact')
    const parsed = RepoAnalysisArtifactSchema.safeParse(firstJob.analysis)
    assert(parsed.success, `artifact schema invalid: ${parsed.success ? '' : parsed.error.message}`)
    assert(firstJob.analysis.schemaVersion === 1, 'unexpected artifact version')
    assert(firstJob.analysis.files.length === 9 && firstJob.analysis.stats.files === 9, 'file coverage mismatch')
    assert(firstJob.analysis.scope.partialAnalysis === true, 'scoped analysis not marked partial')
    assert(firstJob.analysis.scope.excludedPaths.includes('outside.ts'), 'scope exclusion not recorded')
    assert(firstJob.analysis.stats.coverage.fileDenominator === 9, 'coverage denominator must be scoped candidates')
    assert(firstJob.analysis.memory.metric === 'unavailable' || firstJob.analysis.memory.metric === 'user-agent-specific-memory', 'memory metric missing')
    assert(updates.some((update) => update.progress.stage === 'parse'), 'parse stage progress missing')
    assert(updates.some((update) => update.progress.stage === 'structure'), 'structure stage progress missing')
    return { files: firstJob.analysis.files.length, symbols: firstJob.analysis.symbols.length, dependencies: firstJob.analysis.depEdges.length }
  })

  await run('grammar: TS, TSX, JSX, Python and declaration files are dispatched and marked', async () => {
    const artifact = firstJob.analysis
    const byPath = new Map(artifact.files.map((file) => [file.path, file]))
    assert(byPath.get('src/view.tsx')?.language === 'tsx', 'TSX grammar not selected')
    assert(byPath.get('src/legacy.jsx')?.language === 'javascript', 'JSX grammar not selected')
    assert(byPath.get('src/script.py')?.language === 'python', 'Python grammar not selected')
    assert(byPath.get('src/types.d.ts')?.declarationFile === true, 'declaration file not marked')
    assert(byPath.get('src/types.d.ts')?.errorCount === 0, 'declaration file produced false syntax errors')
    assert(artifact.symbols.some((symbol) => symbol.path === 'src/view.tsx' && symbol.name === 'View'), 'TSX symbol missing')
    assert(artifact.symbols.some((symbol) => symbol.path === 'src/legacy.jsx' && symbol.name === 'Legacy'), 'JSX symbol missing')
    assert(artifact.symbols.some((symbol) => symbol.path === 'src/script.py' && symbol.name === 'Greeter'), 'Python symbol missing')
    assert(artifact.symbols.some((symbol) => symbol.path === 'src/types.d.ts' && symbol.name === 'typed' && symbol.declarationFile), 'declaration symbol missing')
    assert(byPath.get('src/broken.ts')?.errorCount > 0, 'syntax error count was not preserved')
    assert(artifact.stats.syntaxErrors > 0, 'artifact did not retain syntax errors')
    return { syntaxErrors: artifact.stats.syntaxErrors, missingNodes: artifact.stats.missingNodes }
  })

  await run('dependencies: import, type-only, reexport, external and out-of-scope stay distinct', async () => {
    const edges = firstJob.analysis.depEdges
    const has = (from, specifier, kind, resolution, typeOnly) => edges.some((edge) => edge.from === from
      && edge.specifier === specifier && edge.kind === kind && edge.resolution === resolution && edge.typeOnly === typeOnly)
    assert(has('src/main.ts', './util', 'import', 'in-scope', false), 'relative import not resolved in scope')
    assert(has('src/main.ts', './types', 'import', 'in-scope', true), 'type-only import not preserved')
    assert(has('src/main.ts', './missing', 'import', 'out-of-scope', false), 'missing scoped target not marked out-of-scope')
    assert(has('src/main.ts', 'react', 'import', 'external', false), 'package import not marked external')
    assert(has('src/reexport.ts', './util', 'reexport', 'in-scope', false), 'reexport edge missing')
    assert(edges.every((edge) => edge.resolution !== 'in-scope' || Boolean(edge.to)), 'in-scope edge has no target')
    return { edges: edges.length }
  })

  await run('determinism: same snapshot/scope/config yields identical structure and analysisHash', async () => {
    const snapshot = firstJob.result
    const [a, b] = await Promise.all([
      getOrAnalyzeImport(preflight, snapshot),
      getOrAnalyzeImport(preflight, snapshot),
    ])
    assert(a.analysisHash === b.analysisHash, 'analysisHash changed for identical input')
    assert(JSON.stringify(a.files) === JSON.stringify(b.files), 'files changed for identical input')
    assert(JSON.stringify(a.symbols) === JSON.stringify(b.symbols), 'symbols changed for identical input')
    assert(JSON.stringify(a.depEdges) === JSON.stringify(b.depEdges), 'dependencies changed for identical input')
    assert(JSON.stringify(a.sourceText) === JSON.stringify(b.sourceText), 'source text changed for identical input')
    return { analysisHash: a.analysisHash }
  })

  await run('cache: second identical import reuses source and analysis without a parse stage', async () => {
    const updates = []
    secondJob = await startImportJob({ preflight, onUpdate: (update) => updates.push(update) }).promise
    assert(secondJob.status === 'succeeded', `cached import failed: ${JSON.stringify(secondJob.error)}`)
    assert(secondJob.analysis?.analysisHash === firstJob.analysis.analysisHash, 'cached analysis hash mismatch')
    assert(secondJob.completedStages.includes('parse') && secondJob.completedStages.includes('structure'), 'cached stages incomplete')
    assert(!updates.some((update) => update.progress.stage === 'parse'), 'cache hit reran the parse stage')
    return { analysisHash: secondJob.analysis.analysisHash }
  })

  await run('cancel: abort during per-file progress rejects and leaves the worker reusable', async () => {
    const controller = new AbortController()
    const promise = getOrAnalyzeImport(preflight, firstJob.result, {
      signal: controller.signal,
      onProgress: () => controller.abort(),
    })
    const error = await rejects(promise, (value) => value instanceof DOMException && value.name === 'AbortError', 'cancellation did not reject with AbortError')
    const recovered = await getOrAnalyzeImport(preflight, firstJob.result)
    assert(recovered.analysisHash === firstJob.analysis.analysisHash, 'worker was not reusable after cancellation')
    return { name: error.name }
  })

  await run('limits: wall-clock timeout fails explicitly', async () => {
    const error = await rejects(
      getOrAnalyzeImport(preflight, firstJob.result, { limits: { wallClockMs: 1 } }),
      (value) => value instanceof Error && value.message.includes('墙钟'),
      'wall-clock limit did not fail explicitly',
    )
    return { message: error.message }
  })

  await run('limits: more than 50,000 lines is rejected without truncation', async () => {
    const source = 'x\n'.repeat(50_001)
    const error = await rejects(
      analyzeRepositoryStructure({
        input: {
          repo: { id: 'fixture:lines', url: '', ref: 'fixture', commit: null, contentHash: 'fixture', version: 'fixture' },
          sourceProvenance: { provider: 'local', url: '', license: null, language: 'TypeScript' },
          scope: {
            scopeRoot: '', includedPaths: ['big.ts'], excludedPaths: [], filterHash: 'f', scopeHash: 's',
            candidateFiles: 1, candidateLines: 50_001, includedFiles: 1, skippedFiles: 0, skipReasons: {}, partialAnalysis: false,
          },
          parserVersion: 'fixture', configHash: 'c', generatedAt: new Date().toISOString(),
        },
        files: [{ path: 'big.ts', source }],
      }),
      (value) => value instanceof Error && value.message.includes('50,000'),
      'line ceiling did not reject',
    )
    return { message: error.message }
  })

  await run('cache record: schema round-trip succeeds and hash tampering is rejected', async () => {
    const record = {
      cacheKey: preflight.reuseKey,
      repoKey: preflight.repoKey,
      repoVersion: preflight.repoVersion,
      scopeHash: preflight.scopeHash,
      parserConfigHash: preflight.parserConfigHash,
      analysisHash: firstJob.analysis.analysisHash,
      artifact: firstJob.analysis,
      savedAt: new Date().toISOString(),
    }
    await saveImportAnalysis(record)
    const loaded = await getImportAnalysis(preflight.reuseKey)
    assert(loaded?.analysisHash === record.analysisHash, 'analysis cache round-trip failed')
    assert(parseAnalysisCacheRecord({ ...record, analysisHash: 'tampered' }) === null, 'tampered cache record accepted')
    await deleteImportAnalysis(preflight.reuseKey)
    return { analysisHash: loaded.analysisHash }
  })

  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open('repopilot-imports')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const transaction = database.transaction(['sources', 'checkpoints', 'files', 'analyses'], 'readwrite')
  const completed = new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
  transaction.objectStore('sources').delete(preflight.reuseKey)
  transaction.objectStore('checkpoints').delete(preflight.reuseKey)
  transaction.objectStore('analyses').delete(preflight.reuseKey)
  const fileStore = transaction.objectStore('files')
  const keysRequest = fileStore.index('reuseKey').getAllKeys(preflight.reuseKey)
  keysRequest.onsuccess = () => { for (const key of keysRequest.result) fileStore.delete(key) }
  await completed
  database.close()

  const summary = {
    passed: failures.length === 0,
    total: results.length,
    passedCount: results.length - failures.length,
    failures,
    results,
  }
  window.__V05C_B1__ = summary
  console.log('V0.5C-C-B1', summary.passed ? 'PASS' : 'FAIL', JSON.stringify(summary, null, 2))
  return summary
})().catch((error) => {
  let raw = null
  try {
    raw = JSON.stringify(error, Object.getOwnPropertyNames(error ?? {}))
  } catch {
    raw = Object.getOwnPropertyNames(error ?? {}).map((key) => [key, String(error[key])])
  }
  const detail = {
    name: error?.name ?? null,
    message: error?.message ?? null,
    stack: error?.stack ?? null,
    string: String(error),
    type: typeof error,
    prototype: error == null ? null : Object.getPrototypeOf(error)?.constructor?.name ?? null,
    keys: error == null ? [] : Object.getOwnPropertyNames(error),
    raw,
    trace,
  }
  const summary = {
    passed: false,
    total: 0,
    passedCount: 0,
    failures: [{ name: 'fatal', error: detail.message || detail.string || 'unknown error' }],
    results: [],
    fatal: detail,
  }
  window.__V05C_B1__ = summary
  console.error('V0.5C-C-B1 FATAL', detail)
  return summary
})
