import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  SCHEMA_VERSION,
  toAnswerKey,
  toPublicPack,
  type RepoKnowledgePack,
} from '@repopilot/schema'
import { parseRepo } from './parse.ts'
import { zustandChallenges, zustandGraph, zustandModules } from './fixtures/zustand.ts'
import { runSelfTest, validatePack } from './validate.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const repoDir = path.join(root, 'pipeline/.cache/zustand')

const commit = execFileSync('git', ['-C', repoDir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const pkg = JSON.parse(await readFile(path.join(repoDir, 'package.json'), 'utf8')) as { version: string }

console.log(`[1/4] 解析 pmndrs/zustand @ ${commit.slice(0, 7)} (v${pkg.version}) …`)
const parsed = await parseRepo(repoDir)
console.log(`      ${parsed.files.length} 文件 / ${parsed.symbols.length} 符号 / ${parsed.depEdges.length} 依赖边`)

console.log('[2/4] 合并 fixture 语义层（模块卡 / 架构图 / 挑战题）…')
const pack: RepoKnowledgePack = {
  schemaVersion: SCHEMA_VERSION,
  repo: {
    owner: 'pmndrs',
    name: 'zustand',
    url: 'https://github.com/pmndrs/zustand',
    commit,
    version: pkg.version,
    tag: `v${pkg.version}`,
  },
  generator: {
    deterministic: 'web-tree-sitter@0.25 (typescript wasm)',
    semantic: 'fixture-handwritten',
    indexedAt: new Date().toISOString(),
  },
  files: parsed.files,
  symbols: parsed.symbols,
  depEdges: parsed.depEdges,
  modules: zustandModules(commit),
  graph: zustandGraph(),
  challenges: zustandChallenges(commit),
  source: parsed.source,
}

console.log('[3/4] 证据校验硬门禁…')
const issues = validatePack(pack)
if (issues.length > 0) {
  console.error(`校验失败，工件拒绝发布：${issues.length} 个问题`)
  for (const i of issues) console.error(`  [${i.where}] ${i.message}`)
  process.exit(1)
}
const selfTest = runSelfTest(pack)
for (const c of selfTest.cases) console.log(`      ${c}`)
if (!selfTest.passed) {
  console.error('防线自测失败：校验器未能拒绝注入的错误。')
  process.exit(1)
}

console.log('[4/4] 写入版本化工件…')
const short = commit.slice(0, 7)
const artifactDir = path.join(root, 'artifacts/zustand', short)
const webDataDir = path.join(root, 'web/public/data')
await mkdir(artifactDir, { recursive: true })
await mkdir(webDataDir, { recursive: true })

const fullJson = JSON.stringify(pack, null, 2)
const publicJson = JSON.stringify(toPublicPack(pack), null, 2)
const keyJson = JSON.stringify(toAnswerKey(pack), null, 2)

await writeFile(path.join(artifactDir, 'pack.json'), fullJson)
await writeFile(path.join(artifactDir, 'public-pack.json'), publicJson)
await writeFile(path.join(artifactDir, 'answer-key.json'), keyJson)
await copyFile(path.join(artifactDir, 'public-pack.json'), path.join(webDataDir, 'pack.json'))
await copyFile(path.join(artifactDir, 'answer-key.json'), path.join(webDataDir, 'answer-key.json'))

const totalLines = parsed.files.reduce((n, f) => n + f.lineCount, 0)
console.log(`完成：artifacts/zustand/${short}/`)
console.log(`  ${pack.modules.length} 模块卡 / ${pack.graph.nodes.length} 图节点 / ${pack.challenges.length} 挑战题 / ${totalLines} 行源码`)
console.log(`  前端数据已同步：web/public/data/{pack,answer-key}.json`)