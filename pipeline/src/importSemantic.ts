import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ByokKnowledgePackSchema,
  toByokAnswerKey,
  toPublicByokPack,
  type ByokKnowledgePack,
} from '@repopilot/repository'
import { RepoExportSchema, validateRepoExportPackage } from '../../web/src/lib/import/packageValidation.ts'
import { semanticDemoSource } from '../../web/src/lib/generation/gates.ts'
import { validateDemoCandidate } from '../../web/src/lib/generation/demoGate.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')

interface Options {
  input: string
  repoId: string
  tag?: string
  publish: boolean
}

function parseOptions(args: string[]): Options {
  const value = (name: string): string | undefined => {
    const index = args.indexOf(`--${name}`)
    return index >= 0 ? args[index + 1] : undefined
  }
  const input = value('input')
  const repoId = value('repo-id')
  if (!input || input.startsWith('--') || !repoId || repoId.startsWith('--')) {
    throw new Error('用法：npm run import-semantic --workspace=@repopilot/pipeline -- --input <导出包.json> --repo-id <小写短 id> [--tag <版本标签>] [--publish]')
  }
  if (!/^[a-z0-9][a-z0-9-]*$/.test(repoId)) throw new Error('--repo-id 只能包含小写字母、数字和连字符。')
  const tag = value('tag')
  if (tag !== undefined && (!tag || tag.startsWith('--'))) throw new Error('--tag 需要非空版本标签。')
  return { input: path.resolve(input), repoId, ...(tag ? { tag } : {}), publish: args.includes('--publish') }
}

function graphFor(modules: ByokKnowledgePack['modules'], edges: ByokKnowledgePack['graph']['edges']): ByokKnowledgePack['graph'] {
  const layerOrder = { core: 0, binding: 1, middleware: 2, utility: 3 }
  const ordered = [...modules].sort((a, b) => layerOrder[a.layer] - layerOrder[b.layer] || a.id.localeCompare(b.id))
  const rows = new Map<string, number>()
  const nodes = ordered.map((module) => {
    const row = rows.get(module.layer) ?? 0
    rows.set(module.layer, row + 1)
    return { id: module.id, moduleId: module.id, x: row * 300, y: layerOrder[module.layer] * 260 }
  })
  return { nodes, edges }
}

export async function convertRepoExport(inputPath: string, repoId: string, options: { tag?: string; publish?: boolean } = {}): Promise<{ outputDir: string; pack: ByokKnowledgePack }> {
  const info = await stat(inputPath)
  if (info.size > 128 * 1024 * 1024) throw new Error('导出包超过 128 MB，未读取。')
  let raw: unknown
  try {
    raw = JSON.parse(await readFile(inputPath, 'utf8'))
  } catch {
    throw new Error('导出包不是有效的 JSON 文件。')
  }
  const parsed = RepoExportSchema.safeParse(raw)
  if (!parsed.success) throw new Error(`导出包结构无效：${parsed.error.issues[0]?.message ?? '未知字段'}`)
  const validated = await validateRepoExportPackage(parsed.data)
  const { analysis, semantic } = validated
  if (!semantic) throw new Error('导出包没有语义层，不能发布为 BYOK 预置仓库。')
  if (validated.sourceRecord.snapshot.provider !== 'github' || !analysis.repo.commit) {
    throw new Error('BYOK 预置仓库只接受带真实 commit 的 GitHub 导出包。')
  }
  if (semantic.features['knowledge-card'].state !== 'ready' || semantic.features.challenges.state !== 'ready') {
    throw new Error('知识卡与挑战必须全部通过门禁并处于 ready 状态。')
  }
  if (semantic.modules.length === 0 || semantic.modules.length !== semantic.moduleScopes.length) {
    throw new Error('预置仓库要求每个模块范围都有通过门禁的知识卡。')
  }
  const moduleIds = new Set(semantic.modules.map((module) => module.id))
  if (semantic.graph.some((edge) => !moduleIds.has(edge.from) || !moduleIds.has(edge.to))) {
    throw new Error('语义关系包含未知模块端点。')
  }
  if (!semantic.learningPath) throw new Error('预置仓库要求完整学习路径。')
  const covered = new Set(semantic.learningPath.steps.map((step) => step.moduleId))
  if (covered.size !== moduleIds.size || [...moduleIds].some((id) => !covered.has(id))) {
    throw new Error('学习路径未完整覆盖所有知识卡模块。')
  }
  if (Object.keys(semantic.answerKey).length !== semantic.challenges.length
    || semantic.challenges.some((challenge) => !semantic.answerKey[challenge.id]
      || semantic.answerKey[challenge.id]!.answer !== challenge.answer
      || semantic.answerKey[challenge.id]!.explanation !== challenge.explanation)) {
    throw new Error('答案键与挑战答案或解释不一致。')
  }
  const demoReady = semantic.features['mechanism-demo'].state === 'ready'
  if ((demoReady && semantic.demoScenes.length === 0) || (!demoReady && semantic.demoScenes.length > 0)) {
    throw new Error('机制演示功能状态与已保存场景不一致。')
  }
  const demoScenes = demoReady ? semantic.demoScenes.map((scene, index) => {
    const provenance = semantic.featureProvenance['mechanism-demo']
    if (!provenance || provenance.granularity !== 'mechanism-demo') throw new Error('机制演示缺少 BYOK 功能来源。')
    const result = validateDemoCandidate(semanticDemoSource(analysis, semantic), {
      repoVersion: analysis.repo.version,
      analysisHash: analysis.analysisHash,
      provenance,
      scene,
    }, { repoVersion: analysis.repo.version, analysisHash: analysis.analysisHash })
    if (result.status !== 'ready') throw new Error(`机制演示 ${index + 1} 未通过门禁：${result.issues[0]?.message ?? '未知原因'}`)
    return result.scene
  }) : []

  const [owner, name] = analysis.repo.id.split('/')
  if (!owner || !name) throw new Error('GitHub 仓库 id 必须是 owner/name。')
  const knownPaths = new Set(analysis.files.map((file) => file.path))
  const depEdges = analysis.depEdges.flatMap((edge) => edge.resolution === 'in-scope' && edge.to && knownPaths.has(edge.to)
    ? [{ from: edge.from, to: edge.to, kind: edge.kind, typeOnly: edge.typeOnly }]
    : [])
  const pack = ByokKnowledgePackSchema.parse({
    schemaVersion: 1,
    repo: {
      owner,
      name,
      url: analysis.repo.url,
      commit: analysis.repo.commit,
      version: options.tag ?? analysis.repo.ref,
      ...(options.tag ? { tag: options.tag } : {}),
    },
    generator: {
      deterministic: analysis.generator.parserVersion,
      semantic: 'byok',
      indexedAt: new Date().toISOString(),
    },
    analysisHash: analysis.analysisHash,
    scopeHash: analysis.scope.scopeHash,
    provenance: semantic.provenance,
    featureProvenance: semantic.featureProvenance,
    files: analysis.files.map((file) => ({ path: file.path, size: file.bytes, lineCount: file.lineCount, contentHash: file.contentHash })),
    symbols: analysis.symbols,
    depEdges,
    modules: semantic.modules,
    graph: graphFor(semantic.modules, semantic.graph),
    learningPath: semantic.learningPath,
    challenges: semantic.challenges,
    demoScenes,
    source: analysis.sourceText,
  })

  const short = pack.repo.commit.slice(0, 7)
  const outputDir = options.publish
    ? path.join(root, 'artifacts', repoId, short)
    : path.join(root, '.cache', 'byok-presets', `${repoId}-${short}`)
  const dataDir = path.join(root, 'web', 'public', 'data', repoId)
  const manifestPath = path.join(root, 'web', 'public', 'data', 'index.json')
  let manifest: { repos: Array<{ id: string; github: string; tag: string; semantic: string }> } | undefined
  if (options.publish) {
    try {
      await stat(dataDir)
      throw new Error(`前端数据目录已存在，未覆盖：${dataDir}`)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as { repos: Array<{ id: string; github: string; tag: string; semantic: string }> }
    if (manifest.repos.some((repo) => repo.id === repoId)) throw new Error(`manifest 已存在仓库 id：${repoId}`)
  }
  try {
    await stat(outputDir)
    throw new Error(`输出目录已存在，未覆盖：${outputDir}`)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  await mkdir(outputDir, { recursive: true })
  await writeFile(path.join(outputDir, 'byok-pack.json'), `${JSON.stringify(pack, null, 2)}\n`)
  await writeFile(path.join(outputDir, 'public-pack.json'), `${JSON.stringify(toPublicByokPack(pack), null, 2)}\n`)
  await writeFile(path.join(outputDir, 'answer-key.json'), `${JSON.stringify(toByokAnswerKey(pack), null, 2)}\n`)
  await writeFile(path.join(outputDir, 'conversion-report.json'), `${JSON.stringify({
    format: 'repopilot-byok-preset-conversion',
    version: 1,
    repoId,
    repoCommit: pack.repo.commit,
    analysisHash: pack.analysisHash,
    semantic: 'byok',
    modules: pack.modules.length,
    challenges: pack.challenges.length,
    demoScenes: pack.demoScenes.length,
    published: Boolean(options.publish),
  }, null, 2)}\n`)

  if (options.publish && manifest) {
    await mkdir(dataDir, { recursive: true })
    await writeFile(path.join(dataDir, 'byok-pack.json'), `${JSON.stringify(toPublicByokPack(pack), null, 2)}\n`)
    await writeFile(path.join(dataDir, 'answer-key.json'), `${JSON.stringify(toByokAnswerKey(pack), null, 2)}\n`)
    manifest.repos.push({ id: repoId, github: analysis.repo.id, tag: pack.repo.tag ?? pack.repo.version, semantic: 'byok' })
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  }
  return { outputDir, pack }
}

if (process.argv[1] && process.argv[1].endsWith('importSemantic.ts')) {
  try {
    const options = parseOptions(process.argv.slice(2))
    const result = await convertRepoExport(options.input, options.repoId, { ...(options.tag ? { tag: options.tag } : {}), publish: options.publish })
    console.log(`BYOK 适配完成：${result.outputDir}`)
    console.log(`  ${result.pack.modules.length} 模块卡 / ${result.pack.challenges.length} 挑战 / ${result.pack.demoScenes.length} 演示场景`)
    console.log(options.publish ? '  已发布到前端数据目录与 manifest。' : '  仅写入 .cache；加 --publish 才发布预置仓库。')
  } catch (error) {
    console.error(`BYOK 适配失败：${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }
}
