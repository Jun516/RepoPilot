import { mkdir, readFile, writeFile, copyFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  SCHEMA_VERSION,
  toAnswerKey,
  toPublicPack,
  type RepoKnowledgePack,
} from '@repopilot/schema'
import { parseRepo } from './parse.ts'
import { REPOS, checkRepo, ensureRepo, repoById, repoCommit, MAX_SOURCE_LINES, type RepoSpec } from './repos.ts'
import { zustandChallenges, zustandGraph, zustandModules } from './fixtures/zustand.ts'
import { runSelfTest, validateMermaidSyntax, validatePack } from './validate.ts'
import { buildLearningPath } from './learningPath.ts'
import { dryRun, generateSemantic, type GenerationReport } from './generate.ts'
import { QcaError } from './qca.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')

const args = process.argv.slice(2)
const hasFlag = (name: string): boolean => args.includes(`--${name}`)
const flagValue = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : undefined
}

const dry = hasFlag('dry-run')
const useQca = hasFlag('qca')
const augment = hasFlag('augment')
const resumeRaw = flagValue('resume')
const resume = resumeRaw
  ? (() => {
      const [modules, graph, challenges] = resumeRaw.split(',').map((s) => s.trim())
      return {
        ...(modules ? { modules } : {}),
        ...(graph ? { graph } : {}),
        ...(challenges ? { challenges } : {}),
      }
    })()
  : undefined
const repoIds = hasFlag('all')
  ? REPOS.map((r) => r.id)
  : [flagValue('repo') ?? 'zustand']

async function writeArtifacts(pack: RepoKnowledgePack, id: string, report?: GenerationReport): Promise<void> {
  const short = pack.repo.commit.slice(0, 7)
  const artifactDir = path.join(root, 'artifacts', id, short)
  const repoDataDir = path.join(root, 'web/public/data', id)
  await mkdir(artifactDir, { recursive: true })
  await mkdir(repoDataDir, { recursive: true })

  await writeFile(path.join(artifactDir, 'pack.json'), JSON.stringify(pack, null, 2))
  await writeFile(path.join(artifactDir, 'public-pack.json'), JSON.stringify(toPublicPack(pack), null, 2))
  await writeFile(path.join(artifactDir, 'answer-key.json'), JSON.stringify(toAnswerKey(pack), null, 2))
  if (report) {
    await writeFile(path.join(artifactDir, 'generation-report.json'), JSON.stringify(report, null, 2))
  }
  await copyFile(path.join(artifactDir, 'public-pack.json'), path.join(repoDataDir, 'pack.json'))
  await copyFile(path.join(artifactDir, 'answer-key.json'), path.join(repoDataDir, 'answer-key.json'))

  const manifestPath = path.join(root, 'web/public/data/index.json')
  let manifest: { repos: { id: string; github: string; tag: string; semantic: string }[] } = { repos: [] }
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  } catch {
    // 首次写入
  }
  const entry = {
    id,
    github: `${pack.repo.owner}/${pack.repo.name}`,
    tag: pack.repo.tag ?? pack.repo.version,
    semantic: pack.generator.semantic,
  }
  manifest.repos = [...manifest.repos.filter((r) => r.id !== id), entry].sort((a, b) =>
    REPOS.findIndex((r) => r.id === a.id) - REPOS.findIndex((r) => r.id === b.id),
  )
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2))
  // V0.1 兼容：默认仓库同时写入根数据路径（前端切换后移除）
  if (pack.repo.name === 'zustand') {
    const webDataDir = path.join(root, 'web/public/data')
    await copyFile(path.join(artifactDir, 'public-pack.json'), path.join(webDataDir, 'pack.json'))
    await copyFile(path.join(artifactDir, 'answer-key.json'), path.join(webDataDir, 'answer-key.json'))
  }
  const totalLines = pack.files.reduce((n, f) => n + f.lineCount, 0)
  console.log(`完成：artifacts/${id}/${short}/`)
  console.log(`  ${pack.modules.length} 模块卡 / ${pack.graph.nodes.length} 图节点 / ${pack.challenges.length} 挑战题 / ${totalLines} 行源码`)
  console.log(`  前端数据已同步：web/public/data/`)
}

function fixturePack(spec: RepoSpec, commit: string, parsed: Awaited<ReturnType<typeof parseRepo>>): RepoKnowledgePack {
  return {
    schemaVersion: SCHEMA_VERSION,
    repo: {
      owner: spec.github.split('/')[0]!,
      name: spec.github.split('/')[1]!,
      url: `https://github.com/${spec.github}`,
      commit,
      version: spec.tag.replace(/^v/, ''),
      tag: spec.tag,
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
}

for (const id of repoIds) {
  const spec = repoById(id)

  if (augment) {
    // 确定性补全：向既有真实工件派生 learningPath，不发起任何 QCA 调用
    const base = path.join(root, 'artifacts', id)
    const commits = (await readdir(base, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name)
    const dirName = commits.sort().pop()
    if (!dirName) {
      console.error(`[augment] 未找到 ${id} 的既有工件`)
      process.exit(1)
    }
    const packPath = path.join(base, dirName, 'pack.json')
    const pack = JSON.parse(await readFile(packPath, 'utf8')) as RepoKnowledgePack
    if (pack.learningPath !== undefined) {
      console.log(`=== ${spec.github} ===\n[augment] 已包含 learningPath（${pack.learningPath.steps.length} 步），跳过`)
      continue
    }
    console.log(`=== ${spec.github} @ ${dirName} ===`)
    pack.learningPath = buildLearningPath(pack.modules, pack.graph.edges)
    console.log(`[augment] 派生学习路径：${pack.learningPath.steps.length} 步（复用模块卡 / 依赖边 / 入口引用）`)
    const issues = [...validatePack(pack), ...(await validateMermaidSyntax(pack))]
    if (issues.length > 0) {
      console.error(`校验失败，工件拒绝写回：${issues.length} 个问题`)
      for (const i of issues) console.error(`  [${i.where}] ${i.message}`)
      process.exit(1)
    }
    const selfTest = await runSelfTest(pack)
    for (const c of selfTest.cases) console.log(`      ${c}`)
    if (!selfTest.passed) {
      console.error('防线自测失败：校验器未能拒绝注入的错误。')
      process.exit(1)
    }
    await writeArtifacts(pack, id)
    continue
  }

  console.log(`\n=== ${spec.github} @ ${spec.tag} ===`)
  const dir = ensureRepo(spec)
  const commit = repoCommit(dir)
  console.log(`[1/4] 解析 ${spec.github} @ ${commit.slice(0, 7)} …`)
  const parsed = await parseRepo(dir, spec.srcDirs)
  const totalLines = parsed.files.reduce((n, f) => n + f.lineCount, 0)
  console.log(`      ${parsed.files.length} 文件 / ${parsed.symbols.length} 符号 / ${parsed.depEdges.length} 依赖边 / ${totalLines} 行`)

  const check = checkRepo(dir, spec, totalLines)
  if (!check.licenseOk) {
    console.error(`许可证核验失败：期望 ${spec.license}，工件拒绝发布`)
    process.exit(1)
  }
  if (totalLines > MAX_SOURCE_LINES) {
    console.error(`源码规模超限：${totalLines} > ${MAX_SOURCE_LINES}`)
    process.exit(1)
  }

  if (dry) {
    console.log('[2/4] dry-run：打包上下文与提示词（不发起任何 QCA 调用）…')
    const outDir = await dryRun(spec, commit, parsed)
    console.log(`完成：${outDir}`)
    continue
  }

  if (id === 'zustand' && !useQca) {
    console.log('[2/4] 合并 fixture 语义层（模块卡 / 架构图 / 挑战题）…')
    const pack = fixturePack(spec, commit, parsed)
    console.log('[3/4] 证据校验硬门禁…')
    const issues = [...validatePack(pack), ...(await validateMermaidSyntax(pack))]
    if (issues.length > 0) {
      console.error(`校验失败，工件拒绝发布：${issues.length} 个问题`)
      for (const i of issues) console.error(`  [${i.where}] ${i.message}`)
      process.exit(1)
    }
    const selfTest = await runSelfTest(pack)
    for (const c of selfTest.cases) console.log(`      ${c}`)
    if (!selfTest.passed) {
      console.error('防线自测失败：校验器未能拒绝注入的错误。')
      process.exit(1)
    }
    console.log('[4/4] 写入版本化工件…')
    await writeArtifacts(pack, id)
    continue
  }

  console.log('[2/4] QCA 结构化生成（模块卡 / 架构图 / 挑战题）…')
  try {
    const { pack, report } = await generateSemantic(spec, commit, parsed, resume)
    console.log(`      模型 ${report.model} / ${report.attempts} 次尝试 / ${report.calls.length} 次调用 / 合计 ${report.calls.reduce((n, c) => n + c.totalCredits, 0).toFixed(2)} credits`)
    console.log('[3/4] 证据校验硬门禁…（生成器内置，已通过）')
    const selfTest = await runSelfTest(pack)
    for (const c of selfTest.cases) console.log(`      ${c}`)
    if (!selfTest.passed) {
      console.error('防线自测失败。')
      process.exit(1)
    }
    console.log('[4/4] 写入版本化工件…')
    await writeArtifacts(pack, id, report)
  } catch (e) {
    if (e instanceof QcaError && e.code === 'gate_not_confirmed') {
      console.error(`[门控] ${e.message}`)
      process.exit(2)
    }
    const report = (e as Error & { report?: GenerationReport }).report
    if (report) {
      const artifactDir = path.join(root, 'artifacts', id, commit.slice(0, 7))
      await mkdir(artifactDir, { recursive: true })
      await writeFile(path.join(artifactDir, 'generation-report.json'), JSON.stringify(report, null, 2))
      console.error(`生成失败，报告已写入 ${artifactDir}/generation-report.json`)
      for (const i of report.finalIssues) console.error(`  [${i.where}] ${i.message}`)
    }
    throw e
  }
}