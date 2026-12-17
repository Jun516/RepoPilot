import { mkdir, readFile, writeFile, copyFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  SCHEMA_VERSION,
  toAnswerKey,
  toPublicPack,
  type RepoKnowledgePack,
} from '@repopilot/schema'
import { parseRepo, type RepoLang } from './parse.ts'
import {
  MAX_SOURCE_LINES,
  REPOS,
  checkRepo,
  detectLang,
  detectLicense,
  ensureRepo,
  findSpec,
  inferSrcDirs,
  parseGithubArg,
  repoCommit,
  repoSlug,
  type RepoSpec,
} from './repos.ts'
import { zustandChallenges, zustandGraph, zustandModules } from './fixtures/zustand.ts'
import { runSelfTest, validateMermaidSyntax, validatePack } from './validate.ts'
import { buildLearningPath } from './learningPath.ts'
import {
  dryRun,
  dryRunModules,
  generateModulesSemantic,
  generateSemantic,
  mergeGenerationReport,
  type GenerationReport,
} from './generate.ts'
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
const moduleSelection = ((): string[] | undefined => {
  if (!hasFlag('modules')) return undefined
  const raw = flagValue('modules')
  if (!raw || raw.startsWith('--')) {
    console.error('用法错误：--modules 需要逗号分隔的模块 id，例如 --modules immer-middleware')
    process.exit(2)
  }
  const ids = raw.split(',').map((s) => s.trim())
  if (ids.some((id) => !id)) {
    console.error('用法错误：--modules 包含空模块 id')
    process.exit(2)
  }
  if (new Set(ids).size !== ids.length) {
    console.error('用法错误：--modules 不允许重复的模块 id')
    process.exit(2)
  }
  return ids
})()
if (moduleSelection && hasFlag('all')) {
  console.error('用法错误：--modules 一次只能配合一个 --repo，不能与 --all 同用')
  process.exit(2)
}
if (moduleSelection && augment) {
  console.error('用法错误：--modules 不能与 --augment 同用')
  process.exit(2)
}
if (moduleSelection && (resume?.graph || resume?.challenges)) {
  console.error('用法错误：--modules 只允许复用 modules 会话，--resume 不得包含 graph/challenges 会话')
  process.exit(2)
}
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
  // 预置仓保持登记表顺序，临时登记的仓排在后面（findIndex 为 -1 会让它们抢到最前）。
  const order = (repoId: string): number => {
    const i = REPOS.findIndex((r) => r.id === repoId)
    return i === -1 ? REPOS.length : i
  }
  manifest.repos = [...manifest.repos.filter((r) => r.id !== id), entry].sort((a, b) =>
    order(a.id) - order(b.id),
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

async function readExistingPack(id: string, commit: string): Promise<RepoKnowledgePack> {
  const packPath = path.join(root, 'artifacts', id, commit.slice(0, 7), 'pack.json')
  try {
    return JSON.parse(await readFile(packPath, 'utf8')) as RepoKnowledgePack
  } catch (e) {
    throw new Error(`无法读取局部重生成所需的既有工件 ${packPath}：${e instanceof Error ? e.message : String(e)}`)
  }
}

async function readExistingReport(id: string, commit: string): Promise<GenerationReport> {
  const reportPath = path.join(root, 'artifacts', id, commit.slice(0, 7), 'generation-report.json')
  try {
    return JSON.parse(await readFile(reportPath, 'utf8')) as GenerationReport
  } catch (e) {
    throw new Error(`无法读取局部重生成所需的既有生成报告 ${reportPath}：${e instanceof Error ? e.message : String(e)}`)
  }
}

function fixturePack(spec: RepoSpec, commit: string, parsed: Awaited<ReturnType<typeof parseRepo>>): RepoKnowledgePack {
  return {
    schemaVersion: SCHEMA_VERSION,
    repo: {
      owner: spec.github.split('/')[0]!,
      name: spec.github.split('/')[1]!,
      url: `https://github.com/${spec.github}`,
      commit,
      version: (spec.tag ?? commit.slice(0, 7)).replace(/^v/, ''),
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

for (const raw of repoIds) {
  // --repo 既接受预置仓 id，也接受 GitHub 地址；后者不在登记表里，语言/目录/许可证克隆后再推断。
  const overrides = ['tag', 'lang', 'src-dirs'].filter((name) => hasFlag(name))
  let spec = findSpec(raw)
  const github = spec ? undefined : parseGithubArg(raw)
  if (!spec && !github) {
    console.error(`未知仓库: ${raw}（预置可选: ${REPOS.map((r) => r.id).join(', ')}；或直接填 GitHub 地址，如 --repo vuejs/vue-router）`)
    process.exit(2)
  }
  if (spec && overrides.length) {
    console.error(`用法错误：预置仓库 ${spec.id} 的 tag/lang/srcDirs/license 是人工钉死的，不接受 ${overrides.map((f) => `--${f}`).join('、')} 覆盖`)
    process.exit(2)
  }
  const inferred = !spec
  const id = (() => {
    try {
      return spec ? spec.id : repoSlug(github!.split('/')[1]!)
    } catch (e) {
      console.error(`用法错误：${e instanceof Error ? e.message : String(e)}`)
      process.exit(2)
    }
  })()
  const tagArg = flagValue('tag')
  spec = spec ?? { id, github: github!, ...(tagArg ? { tag: tagArg } : {}), lang: 'ts', srcDirs: [], license: 'MIT' }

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

  console.log(`\n=== ${spec.github} @ ${spec.tag ?? '默认分支'} ===`)
  const dir = ensureRepo(spec)
  if (inferred) {
    const langArg = flagValue('lang')
    if (langArg && langArg !== 'ts' && langArg !== 'js' && langArg !== 'py') {
      console.error(`用法错误：--lang 只能是 ts / js / py，收到 ${langArg}`)
      process.exit(2)
    }
    const lang = (langArg ?? detectLang(dir)) as RepoLang
    const srcDirsArg = flagValue('src-dirs')
    try {
      spec = {
        ...spec,
        lang,
        srcDirs: srcDirsArg ? srcDirsArg.split(',').map((s) => s.trim()).filter(Boolean) : inferSrcDirs(dir, lang),
        license: detectLicense(dir),
      }
    } catch (e) {
      console.error(`推断失败：${e instanceof Error ? e.message : String(e)}`)
      process.exit(2)
    }
    if (!spec.srcDirs.length) {
      console.error('用法错误：--src-dirs 解析后为空')
      process.exit(2)
    }
    console.log(`      推断：语言 ${spec.lang} / 源码目录 ${spec.srcDirs.join(', ')} / 许可证 ${spec.license}`)
    console.log('      不准时用 --lang ts|js|py 与 --src-dirs a,b 覆盖；--tag <ref> 可钉版本')
  }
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

  const existingPack = moduleSelection ? await readExistingPack(id, commit) : undefined
  const existingReport = moduleSelection && !dry ? await readExistingReport(id, commit) : undefined

  if (dry) {
    if (moduleSelection && existingPack) {
      try {
        console.log('[2/4] 模块卡局部 dry-run：只打包目标模块上下文与提示词…')
        const out = await dryRunModules(spec, commit, parsed, existingPack, moduleSelection)
        console.log(`  目标模块（${out.moduleIds.length}）：${out.moduleIds.join(', ')}`)
        console.log(`  上下文文件（${out.contextFiles.length}）：`)
        for (const file of out.contextFiles) console.log(`    - ${file}`)
        console.log(`  预估 token：${out.promptTokens}（提示词全文；其中源码上下文 ${out.contextTokens}）`)
        console.log(`  上下文跳过文件：${out.skipped.length > 0 ? out.skipped.join(', ') : '无'}`)
        console.log('  QCA 请求：0（dry-run 不读取 PAT、不发起请求）')
        console.log(`完成：${out.dir}`)
      } catch (e) {
        console.error(`[modules] ${e instanceof Error ? e.message : String(e)}`)
        process.exit(1)
      }
      continue
    }
    console.log('[2/4] dry-run：打包上下文与提示词（不发起任何 QCA 调用）…')
    const outDir = await dryRun(spec, commit, parsed)
    console.log(`完成：${outDir}`)
    continue
  }

  if (id === 'zustand' && !useQca && !moduleSelection) {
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

  console.log(moduleSelection
    ? `[2/4] QCA 局部生成模块卡（${moduleSelection.join(', ')}），其余段不重跑…`
    : '[2/4] QCA 结构化生成（模块卡 / 架构图 / 挑战题）…')
  try {
    const { pack, report } = moduleSelection
      ? await generateModulesSemantic(spec, commit, parsed, existingPack!, moduleSelection, resume?.modules)
      : await generateSemantic(spec, commit, parsed, resume)
    console.log(`      模型 ${report.model} / ${report.attempts} 次尝试 / ${report.calls.length} 次调用 / 本次合计 ${report.calls.reduce((n, c) => n + c.totalCredits, 0).toFixed(2)} credits`)
    console.log('[3/4] 合并后全量证据校验硬门禁…（生成器内置，已通过）')
    const selfTest = await runSelfTest(pack)
    for (const c of selfTest.cases) console.log(`      ${c}`)
    if (!selfTest.passed) {
      console.error('防线自测失败。')
      process.exit(1)
    }
    console.log('[4/4] 写入版本化工件…')
    await writeArtifacts(pack, id, existingReport ? mergeGenerationReport(existingReport, report) : report)
  } catch (e) {
    if (e instanceof QcaError && e.code === 'gate_not_confirmed') {
      console.error(`[门控] ${e.message}`)
      process.exit(2)
    }
    const report = (e as Error & { report?: GenerationReport }).report
    if (report) {
      const artifactDir = path.join(root, 'artifacts', id, commit.slice(0, 7))
      const failureReport = existingReport ? mergeGenerationReport(existingReport, report) : report
      await mkdir(artifactDir, { recursive: true })
      await writeFile(path.join(artifactDir, 'generation-report.json'), JSON.stringify(failureReport, null, 2))
      console.error(`生成失败，报告已写入 ${artifactDir}/generation-report.json`)
      for (const i of report.finalIssues) console.error(`  [${i.where}] ${i.message}`)
    }
    if (moduleSelection && !(e instanceof QcaError)) {
      console.error(`[modules] ${e instanceof Error ? e.message : String(e)}`)
      process.exit(1)
    }
    throw e
  }
}