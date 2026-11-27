import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { RepoKnowledgePackSchema } from '@repopilot/schema'
import { repoById } from './repos.ts'
import {
  CALLGRAPH_SCHEMA_VERSION,
  CallGraphArtifactSchema,
  functionNodeId,
  type CallGraphArtifact,
  type CallGraphNode,
} from '@repopilot/callgraph'

// V0.5A C1 · 独立调用图离线 CLI（not-run 骨架）。
// 只消费既有 artifacts/<repo>/<commit-short>/pack.json；不触发 QCA、不联网、不 clone、不读 .env、不 import QCA 模块。
// 本项不实现分析器、不生成任何调用边；nodes 仅从 pack.symbols 的 function/class 确定性派生。
// 用法：npm run callgraph --workspace=@repopilot/pipeline -- --repo zustand

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')

function getArg(name: string): string | undefined {
  const i = process.argv.indexOf(name)
  return i >= 0 ? process.argv[i + 1] : undefined
}

// 读取既有输出的 status；文件不存在返回 null，损坏/无 status 视为 unknown（按非 not-run 处理以保护原值）。
async function existingStatus(file: string): Promise<string | null> {
  try {
    const raw = JSON.parse(await readFile(file, 'utf8')) as { status?: unknown }
    return typeof raw.status === 'string' ? raw.status : 'unknown'
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
    return 'unknown'
  }
}

async function main(): Promise<void> {
  const repo = getArg('--repo')
  if (!repo) {
    console.error('用法: npm run callgraph --workspace=@repopilot/pipeline -- --repo <id>')
    process.exit(2)
  }

  const base = path.join(root, 'artifacts', repo)
  let dirs: string[]
  try {
    dirs = (await readdir(base, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort()
  } catch {
    console.error(`找不到工件目录：artifacts/${repo}`)
    process.exit(1)
  }
  const short = dirs.pop()
  if (!short) {
    console.error(`artifacts/${repo} 下没有 commit 目录`)
    process.exit(1)
  }

  const packPath = path.join(base, short, 'pack.json')
  const pack = RepoKnowledgePackSchema.parse(JSON.parse(await readFile(packPath, 'utf8')))
  const spec = repoById(repo)
  const packGithub = `${pack.repo.owner}/${pack.repo.name}`
  if (packGithub !== spec.github) {
    console.error(`pack.repo.owner/name（${packGithub}）与仓库注册表（${spec.id} → ${spec.github}）不一致`)
    process.exit(1)
  }
  const commit = pack.repo.commit
  if (commit.length < 7) {
    console.error(`pack.repo.commit 不完整：${commit}`)
    process.exit(1)
  }

  // 从 pack.symbols 确定性派生 function/class 节点；校验路径/行号存在于 pack.files 与 pack.source。
  const fileByPath = new Map(pack.files.map((f) => [f.path, f]))
  const nodes: CallGraphNode[] = []
  for (const symbol of pack.symbols) {
    if (symbol.kind !== 'function' && symbol.kind !== 'class') continue
    const file = fileByPath.get(symbol.path)
    if (!file) {
      console.error(`符号路径不在 pack.files：${symbol.path}`)
      process.exit(1)
    }
    if (symbol.endLine > file.lineCount) {
      console.error(`符号行号越界：${symbol.path}:${symbol.endLine} > ${file.lineCount}`)
      process.exit(1)
    }
    const source = pack.source[symbol.path]
    if (source === undefined) {
      console.error(`符号路径不在 pack.source：${symbol.path}`)
      process.exit(1)
    }
    const sourceLines = source.replace(/\n$/, '').split('\n').length
    if (symbol.endLine > sourceLines) {
      console.error(`符号行号超出源码：${symbol.path}:${symbol.endLine} > ${sourceLines}`)
      process.exit(1)
    }
    nodes.push({
      id: functionNodeId(symbol.path, symbol.kind, symbol.name, symbol.line),
      name: symbol.name,
      kind: symbol.kind,
      path: symbol.path,
      startLine: symbol.line,
      endLine: symbol.endLine,
    })
  }

  // configHash 只对确定性配置计算，不含 generatedAt。
  const config = {
    schemaVersion: CALLGRAPH_SCHEMA_VERSION,
    analyzers: [] as string[],
    nodeKinds: ['function', 'class'],
    derivation: 'pack.symbols',
  }
  const configHash = createHash('sha256').update(JSON.stringify(config)).digest('hex')

  const artifact: CallGraphArtifact = {
    schemaVersion: CALLGRAPH_SCHEMA_VERSION,
    repo: { id: spec.id, commit },
    generator: { analyzers: [], configHash, generatedAt: new Date().toISOString() },
    status: 'not-run',
    nodes,
    edges: [],
    unresolved: [],
    stats: { resolved: 0, possible: 0, unresolved: 0, durationMs: 0 },
    gate: { status: 'not-evaluated' },
  }
  CallGraphArtifactSchema.parse(artifact)

  const artifactOut = path.join(base, short, 'call-graph.json')
  const webOut = path.join(root, 'web', 'public', 'data', repo, 'call-graph.json')

  // 已存在且不是 not-run 骨架 → 停止，不覆盖真实分析结果。
  for (const out of [artifactOut, webOut]) {
    const status = await existingStatus(out)
    if (status !== null && status !== 'not-run') {
      console.error(`已存在非 not-run 调用图（status=${status}），停止以免覆盖真实分析结果：${out}`)
      process.exit(1)
    }
  }

  const json = JSON.stringify(artifact, null, 2)
  await writeFile(artifactOut, json)
  await mkdir(path.dirname(webOut), { recursive: true })
  await writeFile(webOut, json)

  console.log(`完成：not-run 调用图骨架（${nodes.length} 节点 / 0 边 / gate not-evaluated）`)
  console.log(`  artifacts/${repo}/${short}/call-graph.json`)
  console.log(`  web/public/data/${repo}/call-graph.json`)
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e))
  process.exit(1)
})