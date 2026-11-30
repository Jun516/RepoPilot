// Run from the repository root: npm exec --offline -- tsx --tsconfig web/tsconfig.json web/src/lib/generation/audit/run.mjs
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { analysisArtifactToLearningRepositoryView, presetPackToLearningRepositoryView } from '@repopilot/repository'
import { buildFreeMap, freeMapInput } from '../../analysis/freeMap.ts'
import { buildScene } from '../../demo/derive/buildScene.ts'
import { RepoExportSchema } from '../../import/packageValidation.ts'
import { validateDemoScene } from '../demoGate.ts'
import { resolveGenerationCandidate, semanticDemoSource, validateLearningPath } from '../gates.ts'
import { AuditSidecarSchema, summarizeCandidates } from './sidecar.ts'
import { assertGraphCases } from './graphCases.ts'
import { bindEvidence } from '../evidenceFirst.ts'
import { moduleSlices } from '../slices.ts'
import { auditShadow } from './shadow.ts'

const web = new URL('../../../../', import.meta.url)

function preset(pack) {
  const view = presetPackToLearningRepositoryView(pack, { semantic: pack.generator.semantic })
  // Legacy packs store the module boundary in entry/keySymbols, as used by buildScene.
  const scopes = pack.modules.map(card => ({
    id: card.id,
    filePaths: [...new Set([card.entry.path, ...card.keySymbols.map(symbol => symbol.path)])],
  }))
  const demoSource = {
    ...pack, source: view.sourceText, files: view.files, symbols: view.symbols,
    depEdges: view.depEdges.filter(edge => edge.resolution === 'in-scope'),
  }
  return {
    view, scopes, modules: pack.modules, path: view.learningPath, challenges: view.challenges, demoSource,
    scenes: pack.demoScenes ?? [buildScene(demoSource)],
    sceneSource: pack.demoScenes ? 'artifact' : 'buildScene',
  }
}

function imported(raw) {
  const { analysis, semantic, auditSidecar } = RepoExportSchema.parse(raw)
  const view = analysisArtifactToLearningRepositoryView(analysis)
  if (semantic) {
    assert.equal(semantic.analysisHash, analysis.analysisHash)
    assert.equal(semantic.scopeHash, view.scope.scopeHash)
    assert.equal(semantic.repoId, view.repo.id)
    assert.equal(semantic.repoVersion, view.repo.version)
  }
  return {
    analysis, auditSidecar, view, scopes: semantic?.moduleScopes ?? [], modules: semantic?.modules ?? [],
    path: semantic?.learningPath, challenges: semantic?.challenges, scenes: semantic?.demoScenes ?? [],
    demoSource: semantic && semanticDemoSource(analysis, semantic),
    sceneSource: semantic?.demoScenes.length ? 'artifact' : 'none',
  }
}

function inspect(raw, external) {
  const data = external ? imported(raw) : preset(raw)
  const { view, scopes, modules, path, scenes, demoSource } = data
  const map = buildFreeMap(freeMapInput(view))
  assert.equal(map.branch, map.fileCount >= 15 && map.edgeCount >= map.fileCount ? 'directory' : 'sparse')
  assert.ok(map.fileCount < 3 || (map.modules.length >= 3 && map.modules.length <= 8))
  const slices = scopes.map(scope => {
    const source = data.analysis ?? view
    const keys = modules.find(card => card.id === scope.id)?.keySymbols
    const plan = moduleSlices(source, scope, keys)
    assert.deepStrictEqual(moduleSlices(source, scope, keys), plan)
    const chars = plan.candidates.symbols.reduce((n, symbol) => n + symbol.code.length, 0) +
      plan.signatures.reduce((n, item) => n + item.signature.length, 0)
    assert.ok(plan.fragments.length <= 8 && chars <= 6000)
    assert.equal(plan.fragments.length, plan.candidates.symbols.length)
    return { moduleId: scope.id, chars, ranges: plan.candidates.symbols.map(({ code, ...range }) => range) }
  })
  const anchorSamples = []
  function inspectBatch(batch, prefix = '') {
    const rows = auditShadow(view, scopes, batch, sample => {
      anchorSamples.push({ ...sample, where: prefix + sample.where })
    })
    return rows.map(row => ({ ...row, citationLoc: prefix + row.citationLoc }))
  }
  const issues = inspectBatch({ kind: 'cards', value: { modules } })
  issues.push(...inspectBatch({ kind: 'challenges', value: { challenges: data.challenges } }))
  if (path) issues.push(...inspectBatch({ kind: 'path', value: path }))
  for (const [index, scene] of scenes.entries()) {
    const demoIssues = validateDemoScene(demoSource, scene).issues
    issues.push(...inspectBatch({ kind: 'demo', value: scene, demoIssues }, `scenes[${index}].`))
  }
  const candidates = data.auditSidecar && summarizeCandidates(data.auditSidecar)
  return { map, slices, issues: candidates?.issues ?? issues, anchorSamples,
    candidateDenominator: candidates?.denominator, publishedIssues: candidates ? issues : undefined,
    observedBatches: data.auditSidecar?.batches, sceneSource: data.sceneSource, scenes: scenes.length }
}

// Separate counterexamples from repository statistics. Exercise provider IDs before the
// normal candidate resolver strips anchors, including a real symbol owned by another module.
function checkShadowBoundaries() {
  const snapshot = {
    repo: { id: 'audit-fixture', version: 'snapshot' },
    files: [{ path: 'a.ts', lineCount: 2 }, { path: 'b.ts', lineCount: 1 }],
    sourceText: { 'a.ts': '  first\r\nsecond\r\n', 'b.ts': 'another' },
    symbols: [{ name: 'other', path: 'b.ts', line: 1 }],
  }
  const scopes = [{ id: 'module', filePaths: ['a.ts'] }]
  const candidates = {
    files: [{ id: 'F1', path: 'a.ts', lineCount: 2 }],
    symbols: [{ id: 'S1', name: 'other', path: 'b.ts', line: 1, endLine: 1 }],
  }
  function check(entry) {
    return auditShadow(snapshot, scopes, { kind: 'path', moduleId: 'module', candidates,
      value: { steps: [{ evidence: [{ fileId: 'F1', startLine: 1, endLine: 2, ...entry }] }] } })
  }
  assert.deepStrictEqual(check({ anchor: '  first\r\nsecond' }), [])
  assert.deepStrictEqual(check({}).map(row => row.reason), ['missing_anchor'])
  assert.deepStrictEqual(check({ anchor: 'first' }), [])
  assert.deepStrictEqual(check({ startLine: 2, anchor: 'first' }).map(row => row.reason),
    ['anchor_mismatch', 'unbound_snapshot:anchor_mismatch'])
  assert.deepStrictEqual(check({ anchor: 'first\nsecond' }).map(row => row.reason),
    ['anchor_mismatch', 'unbound_snapshot:anchor_mismatch'])
  assert.ok(check({ anchor: 'first', repoVersion: 'stale' }).some(row => row.reason === 'version_mismatch'))
  const rows = auditShadow(snapshot, scopes, { kind: 'cards', moduleId: 'module', candidates, value: { modules: [{
    entry: { fileId: 'F1', startLine: 1, endLine: 1, anchor: '  first' },
    keySymbols: [{ symbolId: 'S1' }],
    details: ['b.ts:1'],
  }] } })
  assert.ok(rows.some(row => row.checkType === 'b' && row.reason === 'symbol_outside_module'))
  assert.ok(rows.some(row => row.checkType === 'c' && row.reason === 'outside_module_evidence'))
  assert.ok(!rows.some(row => row.reason === 'missing_anchor' && row.citationLoc.includes('keySymbols')))
  const demo = auditShadow(snapshot, scopes, { kind: 'demo', value: { steps: [{ moduleId: 'module',
    actions: [
      { caller: { path: 'a.ts', line: 1 }, callee: { path: 'b.ts', line: 1 } },
      { symbols: [{ path: 'a.ts', line: 3 }, { path: 'absent.ts', line: 1 }] },
    ], panel: [{ evidence: { cite: { path: 'a.ts', startLine: 1, endLine: 1 } } }],
  }] } })
  assert.deepStrictEqual(demo.map(row => [row.checkType, row.reason]), [
    ['b', 'symbol_outside_module'], ['b', 'invalid_source_range'], ['b', 'invalid_source_range'], ['a', 'missing_anchor'],
  ])
}

// A valid file line outside the supplied AST slice is still unavailable to the provider.
const fixture = {
  repo: { id: 'slice', version: '1' }, files: [{ path: 'a.ts', lineCount: 3 }],
  sourceText: { 'a.ts': 'first\nconst x = 1, y = 2\nlast' }, symbols: [],
}
const candidate = { files: [{ id: 'F1', path: 'a.ts', lineCount: 3 }], sliced: true,
  symbols: [{ id: 'S1', path: 'a.ts', name: 'x', line: 2, endLine: 2, code: 'x = 1' }] }
function slicedEvidence(line, anchor, strict = false) {
  const bound = bindEvidence({ evidenceRefs: [{ id: 'E1', fileId: 'F1', symbolId: 'S1',
    startLine: line, endLine: line, anchor }], steps: [{ id: 'step', title: '示例', relationEdgeIds: [], evidence: [{ evidenceId: 'E1' }] }] }, 'path')
  assert.deepStrictEqual(bound.issues, [])
  const scopes = [{ id: 'm', filePaths: ['a.ts'] }]
  const batch = { kind: 'path', moduleId: 'm', candidates: candidate, value: bound.value }
  const issues = auditShadow(fixture, scopes, batch)
  const resolved = resolveGenerationCandidate(bound.value, batch, candidate, fixture, [], strict)
  const published = !resolved.issues.length && validateLearningPath(resolved.value, fixture,
    [{ id: 'm', entry: { path: 'a.ts' }, keySymbols: [] }], scopes, []).path
  return { issues, published }
}
assert.deepStrictEqual(slicedEvidence(2, 'x = 1').issues, [])
for (const [line, anchor] of [[1, 'first'], [2, 'y = 2']]) {
  const shadow = slicedEvidence(line, anchor)
  assert.equal(shadow.published.steps[0].evidence[0].anchor, anchor)
  assert.ok(shadow.issues.some(row => row.reason === 'slice_boundary'))
  assert.ok(!slicedEvidence(line, anchor, true).published)
}
const wrong = slicedEvidence(2, 'absent text')
assert.ok(!Object.hasOwn(wrong.published.steps[0].evidence[0], 'anchor'))
const saved = AuditSidecarSchema.parse(JSON.parse(JSON.stringify({ version: 1, analysisHash: 'fixture', repoVersion: '1',
  batches: [{ batchKey: 'batch', moduleId: 'm', responseId: 'response',
    slices: [{ fileId: 'F1', symbolId: 'S1', path: 'a.ts', start: 2, end: 2 }], issues: wrong.issues }] })))
const reviewed = summarizeCandidates(saved)
assert.equal(reviewed.denominator, 1)
assert.ok(reviewed.issues.some(row => row.reason === 'anchor_mismatch' && row.anchor === 'absent text' &&
  row.symbolId === saved.batches[0].slices[0].symbolId && row.batchKey === 'batch'))
assert.ok(!reviewed.issues.some(row => row.reason === 'missing_anchor'))
const results = []
const externalRepos = new Set(['axios', 'flask'])
try {
  for (const entry of await readdir(new URL('.cache/exports/', web), { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.json')) externalRepos.add(entry.name.slice(0, -5))
  }
} catch (error) {
  if (error.code !== 'ENOENT') throw error
}
const inputs = [
  ...['zustand', 'preact', 'httpie', 'fastify'].map(repo => ({ repo, external: false })),
  ...[...externalRepos].sort().map(repo => ({ repo, external: true })),
]
for (const { repo, external } of inputs) {
  const path = external ? `.cache/exports/${encodeURIComponent(repo)}.json` : `public/data/${repo}/pack.json`
  let raw
  try {
    raw = JSON.parse(await readFile(new URL(path, web), 'utf8'))
  } catch (error) {
    if (!external || error.code !== 'ENOENT') throw error
    results.push({ repo, status: '待导入完成后补跑' })
    continue
  }
  const first = inspect(raw, external)
  assert.deepStrictEqual(inspect(raw, external), first, repo)
  const { map, slices, issues, anchorSamples, sceneSource, scenes } = first
  const reasons = {}
  const counts = { a: 0, b: 0, c: 0 }
  for (const issue of issues) {
    counts[issue.checkType]++
    reasons[issue.reason] = (reasons[issue.reason] ?? 0) + 1
  }
  results.push({
    repo, files: map.fileCount, internalEdges: map.edgeCount, branch: map.branch,
    initialModules: map.initialCount, finalModules: map.modules.length, deepEqual: true,
    input: path, slices, sceneSource, scenes, counts, reasons, issues, anchorSamples,
    countsSource: first.observedBatches ? 'provider-candidates' : 'published-artifact',
    candidateDenominator: first.candidateDenominator, observedBatches: first.observedBatches, publishedIssues: first.publishedIssues,
  })
}
checkShadowBoundaries()
console.log(JSON.stringify({ graphCases: assertGraphCases(), shadowBoundariesPassed: true, results }, null, 2))
