// Run from the repository root: npm exec --offline -- tsx --tsconfig web/tsconfig.json web/src/lib/generation/audit/run.mjs
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { analysisArtifactToLearningRepositoryView, presetPackToLearningRepositoryView } from '@repopilot/repository'
import { buildFreeMap, freeMapInput } from '../../analysis/freeMap.ts'
import { buildScene } from '../../demo/derive/buildScene.ts'
import { RepoExportSchema } from '../../import/packageValidation.ts'
import { validateDemoScene } from '../demoGate.ts'
import { semanticDemoSource } from '../gates.ts'
import { assertGraphCases } from './graphCases.ts'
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
  const { analysis, semantic } = RepoExportSchema.parse(raw)
  const view = analysisArtifactToLearningRepositoryView(analysis)
  if (semantic) {
    assert.equal(semantic.analysisHash, analysis.analysisHash)
    assert.equal(semantic.scopeHash, view.scope.scopeHash)
    assert.equal(semantic.repoId, view.repo.id)
    assert.equal(semantic.repoVersion, view.repo.version)
  }
  return {
    view, scopes: semantic?.moduleScopes ?? [], modules: semantic?.modules ?? [],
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
  const issues = auditShadow(view, scopes, { kind: 'cards', value: { modules } })
  issues.push(...auditShadow(view, scopes, { kind: 'challenges', value: { challenges: data.challenges } }))
  if (path) issues.push(...auditShadow(view, scopes, { kind: 'path', value: path }))
  for (const [index, scene] of scenes.entries()) {
    const demoIssues = validateDemoScene(demoSource, scene).issues
    for (const issue of auditShadow(view, scopes, { kind: 'demo', value: scene, demoIssues })) {
      issues.push({ ...issue, citationLoc: `scenes[${index}].${issue.citationLoc}` })
    }
  }
  return { map, issues, sceneSource: data.sceneSource, scenes: scenes.length }
}

// Separate counterexamples from repository statistics. Exercise provider IDs before the
// normal candidate resolver strips anchors, including a real symbol owned by another module.
function checkShadowBoundaries() {
  const snapshot = {
    repo: { id: 'audit-fixture', version: 'snapshot' },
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
  assert.deepStrictEqual(check({}).filter(row => row.checkType === 'a').map(row => row.reason), ['missing_anchor'])
  assert.deepStrictEqual(check({ anchor: 'first' }).filter(row => row.checkType === 'a').map(row => row.reason), ['anchor_mismatch'])
  const rows = auditShadow(snapshot, scopes, { kind: 'cards', moduleId: 'module', candidates, value: { modules: [{
    entry: { fileId: 'F1', startLine: 1, endLine: 1, anchor: '  first' },
    keySymbols: [{ symbolId: 'S1', anchor: 'another' }],
    details: ['b.ts:1'],
  }] } })
  assert.ok(rows.some(row => row.checkType === 'b' && row.reason === 'symbol_outside_module'))
  assert.ok(rows.some(row => row.checkType === 'c' && row.reason === 'outside_module_evidence'))
}

const results = []
for (const repo of ['zustand', 'preact', 'httpie', 'fastify', 'axios', 'flask']) {
  const external = repo === 'axios' || repo === 'flask'
  const path = external ? `.cache/exports/${repo}.json` : `public/data/${repo}/pack.json`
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
  const { map, issues, sceneSource, scenes } = first
  const reasons = {}
  const counts = { a: 0, b: 0, c: 0 }
  for (const issue of issues) {
    counts[issue.checkType]++
    reasons[issue.reason] = (reasons[issue.reason] ?? 0) + 1
  }
  results.push({
    repo, files: map.fileCount, internalEdges: map.edgeCount, branch: map.branch,
    initialModules: map.initialCount, finalModules: map.modules.length, deepEqual: true,
    sceneSource, scenes, counts, reasons, issues,
  })
}
checkShadowBoundaries()
console.log(JSON.stringify({ graphCases: assertGraphCases(), shadowBoundariesPassed: true, results }, null, 2))
