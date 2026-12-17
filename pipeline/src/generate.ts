import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { TokenCounter, runSecurityCheck } from 'repomix'
import {
  SCHEMA_VERSION,
  type Challenge,
  type ModuleCard,
  type RepoKnowledgePack,
} from '@repopilot/schema'
import type { ParsedRepo } from './parse.ts'
import type { RepoSpec } from './repos.ts'
import { gateError, generateStructured, hasPat, pickModel, type QcaModel } from './qca.ts'
import { layoutGraph, parseMermaidSubset } from './mermaid.ts'
import { buildLearningPath } from './learningPath.ts'
import { validateMermaidSyntax, validatePack, type ValidationIssue } from './validate.ts'

const CiteGenSchema = z.object({
  path: z.string().min(1),
  startLine: z.number().int().positive(),
  endLine: z.number().int().positive(),
  anchor: z.string().min(1),
})

const ModuleGenSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  name: z.string().min(1),
  tagline: z.string().min(1),
  layer: z.enum(['core', 'binding', 'middleware', 'utility']),
  summary: z.string().min(1),
  details: z.array(z.string().min(1)).min(1).max(6),
  entry: CiteGenSchema,
  keySymbols: z.array(z.object({ name: z.string(), path: z.string(), line: z.number().int().positive() })).min(1).max(8),
})
const ModulesGenSchema = z.object({ modules: z.array(ModuleGenSchema).min(4).max(14) })
const PartialModulesGenSchema = z.object({ modules: z.array(ModuleGenSchema).min(1).max(14) })

const GraphGenSchema = z.object({ mermaid: z.string().min(1) })

const ChallengeGenSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  moduleId: z.string().min(1),
  type: z.enum(['choice', 'judge']),
  prompt: z.string().min(1),
  options: z.array(z.object({ id: z.string().min(1), text: z.string().min(1) })).min(2).max(4).optional(),
  answer: z.string().min(1),
  explanation: z.string().min(1),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  evidence: z.array(CiteGenSchema).min(1).max(3),
})
const ChallengesGenSchema = z.object({ challenges: z.array(ChallengeGenSchema).min(8).max(16) })

export interface PackedContext {
  text: string
  tokens: number
  included: string[]
  skipped: string[]
  suspicious: { path: string; messages: string[] }[]
}

export async function buildContext(
  parsed: ParsedRepo,
  budgetTokens = 60_000,
  onlyFiles?: ReadonlySet<string>,
): Promise<PackedContext> {
  const files = onlyFiles ? parsed.files.filter((f) => onlyFiles.has(f.path)) : parsed.files
  const rawFiles = files.map((f) => ({ path: f.path, content: parsed.source[f.path]! }))
  const suspicious = (await runSecurityCheck(rawFiles)).map((s) => ({ path: s.filePath, messages: s.messages }))
  const excluded = new Set(suspicious.map((s) => s.path))

  const counter = new TokenCounter('o200k_base')
  await counter.init()
  const included: string[] = []
  const skipped: string[] = []
  let text = '# 仓库源码上下文（文件路径相对仓库根目录，行号从 1 开始）\n'
  let used = counter.countTokens(text)
  for (const file of files) {
    if (excluded.has(file.path)) {
      skipped.push(file.path)
      continue
    }
    const block = `\n## ${file.path}（共 ${file.lineCount} 行）\n\`\`\`\n${parsed.source[file.path]}\n\`\`\`\n`
    const tokens = counter.countTokens(block)
    if (used + tokens > budgetTokens) {
      skipped.push(file.path)
      continue
    }
    text += block
    used += tokens
    included.push(file.path)
  }
  counter.free()
  return { text, tokens: used, included, skipped, suspicious }
}

function symbolIndex(parsed: ParsedRepo, cap = 400, onlyFiles?: ReadonlySet<string>): string {
  const exported = parsed.symbols.filter((s) => s.exported && (!onlyFiles || onlyFiles.has(s.path)))
  const lines = exported.slice(0, cap).map((s) => `${s.name} (${s.kind}) ${s.path}:${s.line}`)
  const note = exported.length > cap ? `\n（仅列出前 ${cap} 个，共 ${exported.length} 个导出符号）` : ''
  return `# 导出符号索引（keySymbols 必须从这里选取，name/path/line 完全一致）\n${lines.join('\n')}${note}`
}

function depEdgeList(parsed: ParsedRepo, cap = 300): string {
  const lines = parsed.depEdges.slice(0, cap).map((e) => `${e.from} -> ${e.to}${e.typeOnly ? '（类型依赖）' : ''}`)
  const note = parsed.depEdges.length > cap ? `\n（仅列出前 ${cap} 条，共 ${parsed.depEdges.length} 条）` : ''
  return `# 文件级 import 依赖边（tree-sitter 解析，事实数据）\n${lines.join('\n')}${note}`
}

function repoHeader(spec: RepoSpec, commit: string): string {
  return `目标仓库：${spec.github} @ ${commit.slice(0, 7)}（tag ${spec.tag ?? commit.slice(0, 7)}，${spec.lang}，许可证 ${spec.license}）`
}

export function modulesPrompt(spec: RepoSpec, commit: string, parsed: ParsedRepo, ctx: PackedContext): string {
  return `${repoHeader(spec, commit)}

任务：把该仓库划分为 6–12 个学习模块，输出 JSON：{"modules":[…]}。每个模块字段：
- id：小写 slug（如 "http-client"），全局唯一，之后架构图与挑战题都引用它
- name：中文模块名；tagline：一句话定位（≤30 字）
- layer：core / binding / middleware / utility 之一（核心逻辑 / 对外绑定适配 / 中间件扩展 / 工具支撑）
- summary：80–150 字中文摘要，面向初学者讲清「它做什么、为什么存在」
- details：2–4 条要点，每条 ≤60 字
- entry：{path,startLine,endLine,anchor} 入口引用。anchor 必须逐字摘自该文件该行区间的源码（≤80 字符）
- keySymbols：必须是 1–5 个对象的数组，元素形状固定 {name,path,line}，禁止只写名称字符串；三个字段必须与下方符号索引完全一致，例如 [{"name":"符号名","path":"文件路径","line":行号}]

要求：模块覆盖仓库主要子系统；引用只能来自下方源码上下文中出现的文件；行号不得越界。

${symbolIndex(parsed)}

${ctx.text}`
}

export function graphPrompt(
  spec: RepoSpec,
  commit: string,
  parsed: ParsedRepo,
  modules: { id: string; name: string; tagline: string }[],
): string {
  const list = modules.map((m) => `- ${m.id}：${m.name}（${m.tagline}）`).join('\n')
  return `${repoHeader(spec, commit)}

任务：为下列模块画架构关系图，输出 JSON：{"mermaid":"…"}。

模块清单（节点 id 必须与这份清单完全一致，不多不少）：
${list}

Mermaid 严格子集（只允许这些形式）：
- 首行：flowchart TD
- 节点行：id[中文标签]
- 实线边：a -->|关系标签| b
- 虚线边（弱依赖/可选依赖）：a -.->|关系标签| b
- 注释行以 %% 开头；不要使用 subgraph、样式、classDef 等其他语法

要求：边表达真实的依赖/调用方向（参考下方文件级依赖边，把文件归属到模块）；每个模块至少出现一次；标签 ≤12 字。

${depEdgeList(parsed)}`
}

export function challengesPrompt(
  spec: RepoSpec,
  commit: string,
  parsed: ParsedRepo,
  ctx: PackedContext,
  modules: { id: string; name: string }[],
): string {
  const list = modules.map((m) => `- ${m.id}：${m.name}`).join('\n')
  return `${repoHeader(spec, commit)}

任务：从真实源码出 10–12 道学习挑战题，输出 JSON：{"challenges":[…]}。每题字段：
- id：小写 slug（如 "c01"），全局唯一
- moduleId：必须来自下方模块清单
- type："choice"（单选，options 为 3–4 个 {id:"A"…,text}，answer 为正确选项 id）或 "judge"（判断，无 options，answer 为 "true"/"false"）
- prompt：中文题干，考察对源码机制的真实理解，不要考背诵
- explanation：60–120 字中文解析，说明为什么
- difficulty：1/2/3
- evidence：1–2 条 {path,startLine,endLine,anchor}，anchor 逐字摘自源码（≤80 字符），是答案的直接依据

要求：至少 8 道；覆盖至少 60% 的模块；选择题干扰项要似是而非；判断题的错误陈述必须与源码事实相反；引用只能来自下方源码上下文。

模块清单：
${list}

${ctx.text}`
}

export interface GenerationReport {
  repo: string
  commit: string
  model: string
  attempts: number
  contextTokens: number
  contextSkipped: string[]
  suspiciousFiles: { path: string; messages: string[] }[]
  calls: { purpose: string; sessionId: string; totalCredits: number; at: string; moduleIds?: string[] }[]
  finalIssues: ValidationIssue[]
}

function assemble(
  spec: RepoSpec,
  commit: string,
  parsed: ParsedRepo,
  modulesGen: z.infer<typeof ModulesGenSchema>,
  mermaidText: string,
  challengesGen: z.infer<typeof ChallengesGenSchema>,
): RepoKnowledgePack {
  const sub = parseMermaidSubset(mermaidText)
  const graph = layoutGraph(sub)
  const modules: ModuleCard[] = modulesGen.modules.map((m) => ({
    ...m,
    entry: { ...m.entry, repoVersion: commit },
    fixture: false,
  }))
  const challenges: Challenge[] = challengesGen.challenges.map((c) => ({
    ...c,
    evidence: c.evidence.map((e) => ({ ...e, repoVersion: commit })),
    fixture: false,
  }))
  return {
    schemaVersion: SCHEMA_VERSION,
    repo: {
      owner: spec.github.split('/')[0]!,
      name: spec.github.split('/')[1]!,
      url: `https://github.com/${spec.github}`,
      commit,
      version: spec.tag ?? commit.slice(0, 7),
      tag: spec.tag,
    },
    generator: {
      deterministic: 'web-tree-sitter@0.25 + repomix TokenCounter/secretlint',
      semantic: 'qca',
      indexedAt: new Date().toISOString(),
    },
    files: parsed.files,
    symbols: parsed.symbols,
    depEdges: parsed.depEdges,
    modules,
    graph,
    graphMermaid: mermaidText,
    learningPath: buildLearningPath(modules, graph.edges),
    challenges,
    source: parsed.source,
  }
}

function sectionOf(where: string): 'modules' | 'graph' | 'challenges' | 'other' {
  if (where.startsWith('module:') || where.startsWith('modules')) return 'modules'
  if (where.startsWith('graph') || where === 'graphMermaid') return 'graph'
  if (where.startsWith('challenge:')) return 'challenges'
  return 'other'
}

export async function dryRun(spec: RepoSpec, commit: string, parsed: ParsedRepo): Promise<string> {
  const ctx = await buildContext(parsed)
  const dir = path.resolve(process.cwd(), '.cache', spec.id, 'dry-run')
  await mkdir(dir, { recursive: true })
  await writeFile(path.join(dir, 'context.txt'), ctx.text)
  await writeFile(path.join(dir, 'prompt-modules.txt'), modulesPrompt(spec, commit, parsed, ctx))
  await writeFile(
    path.join(dir, 'prompt-graph.txt'),
    graphPrompt(spec, commit, parsed, [{ id: '<模块id>', name: '<模块名>', tagline: '<定位>' }]),
  )
  await writeFile(
    path.join(dir, 'prompt-challenges.txt'),
    challengesPrompt(spec, commit, parsed, ctx, [{ id: '<模块id>', name: '<模块名>' }]),
  )
  await writeFile(
    path.join(dir, 'meta.json'),
    JSON.stringify(
      { repo: spec.id, commit, contextTokens: ctx.tokens, included: ctx.included.length, skipped: ctx.skipped, suspicious: ctx.suspicious },
      null,
      2,
    ),
  )
  return dir
}

function selectTargetModules(pack: RepoKnowledgePack, moduleIds: string[]): ModuleCard[] {
  if (moduleIds.length === 0) throw new Error('--modules 至少需要一个模块 id')
  if (new Set(moduleIds).size !== moduleIds.length) throw new Error('--modules 不允许重复的模块 id')
  const byId = new Map(pack.modules.map((m) => [m.id, m]))
  const unknown = moduleIds.filter((id) => !byId.has(id))
  if (unknown.length > 0) {
    throw new Error(`不存在的模块 id: ${unknown.join(', ')}（可用: ${pack.modules.map((m) => m.id).join(', ')}）`)
  }
  return moduleIds.map((id) => byId.get(id)!)
}

function partialModulesPrompt(
  spec: RepoSpec,
  commit: string,
  parsed: ParsedRepo,
  ctx: PackedContext,
  targets: ModuleCard[],
): string {
  const list = targets.map((m) => `- ${m.id}：${m.name}（${m.layer}，${m.tagline}）`).join('\n')
  return `${repoHeader(spec, commit)}

任务：只重新生成下列既有模块卡，输出 JSON：{"modules":[…]}。每张模块卡字段：
- id：必须原样使用下方目标 id，不得改名、增加或遗漏
- name：中文模块名；tagline：一句话定位（≤30 字）
- layer：core / binding / middleware / utility 之一（核心逻辑 / 对外绑定适配 / 中间件扩展 / 工具支撑）
- summary：80–150 字中文摘要，面向初学者讲清「它做什么、为什么存在」
- details：2–4 条要点，每条 ≤60 字
- entry：{path,startLine,endLine,anchor} 入口引用。anchor 必须逐字摘自该文件该行区间的源码（≤80 字符）
- keySymbols：必须是 1–5 个对象的数组，元素形状固定 {name,path,line}，禁止只写名称字符串；三个字段必须与下方符号索引完全一致，例如 [{"name":"符号名","path":"文件路径","line":行号}]

目标模块（本次只允许返回这些 id，各一次）：
${list}

要求：引用只能来自下方源码上下文；每个技术论断都必须能由 entry/keySymbols 的具体源码行支撑，不确定就少写；不要生成或修改任何非目标模块。

${symbolIndex(parsed, 400, new Set(ctx.included))}

${ctx.text}`
}

async function countTextTokens(text: string): Promise<number> {
  const counter = new TokenCounter('o200k_base')
  await counter.init()
  try {
    return counter.countTokens(text)
  } finally {
    counter.free()
  }
}

async function prepareModuleRegeneration(
  spec: RepoSpec,
  commit: string,
  parsed: ParsedRepo,
  existingPack: RepoKnowledgePack,
  moduleIds: string[],
) {
  if (existingPack.repo.commit !== commit) throw new Error('既有工件 commit 与当前源码不一致，拒绝局部重生成')
  if (existingPack.generator.semantic !== 'qca') {
    throw new Error(`局部 QCA 重生成只支持 generator.semantic=qca 的既有工件，当前为 ${existingPack.generator.semantic}`)
  }
  const targets = selectTargetModules(existingPack, moduleIds)
  const requiredPaths = new Set<string>()
  for (const m of targets) {
    requiredPaths.add(m.entry.path)
    for (const s of m.keySymbols) requiredPaths.add(s.path)
  }
  // 目标卡片的直接引用必须入包；直接 import 邻居用于补齐调用关系，但不扩张为全仓库上下文。
  const selectedPaths = new Set(requiredPaths)
  for (const e of parsed.depEdges) {
    if (requiredPaths.has(e.from) || requiredPaths.has(e.to)) {
      selectedPaths.add(e.from)
      selectedPaths.add(e.to)
    }
  }
  const ctx = await buildContext(parsed, 60_000, selectedPaths)
  const missingRequired = [...requiredPaths].filter((p) => !ctx.included.includes(p))
  if (missingRequired.length > 0) {
    throw new Error(`目标模块引用文件未能进入上下文：${missingRequired.join(', ')}`)
  }
  const prompt = partialModulesPrompt(spec, commit, parsed, ctx, targets)
  const promptTokens = await countTextTokens(prompt)
  return { targets, ctx, prompt, promptTokens }
}

export interface ModuleDryRunResult {
  dir: string
  moduleIds: string[]
  contextFiles: string[]
  skipped: string[]
  contextTokens: number
  promptTokens: number
}

export async function dryRunModules(
  spec: RepoSpec,
  commit: string,
  parsed: ParsedRepo,
  existingPack: RepoKnowledgePack,
  moduleIds: string[],
): Promise<ModuleDryRunResult> {
  const { ctx, prompt, promptTokens } = await prepareModuleRegeneration(spec, commit, parsed, existingPack, moduleIds)
  const dir = path.resolve(process.cwd(), '.cache', spec.id, 'dry-run-modules')
  await mkdir(dir, { recursive: true })
  await writeFile(path.join(dir, 'context.txt'), ctx.text)
  await writeFile(path.join(dir, 'prompt-modules.txt'), prompt)
  await writeFile(
    path.join(dir, 'meta.json'),
    JSON.stringify(
      {
        repo: spec.id,
        commit,
        moduleIds,
        contextFiles: ctx.included,
        contextTokens: ctx.tokens,
        promptTokens,
        skipped: ctx.skipped,
        suspicious: ctx.suspicious,
        qcaRequests: 0,
      },
      null,
      2,
    ),
  )
  return { dir, moduleIds: [...moduleIds], contextFiles: ctx.included, skipped: ctx.skipped, contextTokens: ctx.tokens, promptTokens }
}

export function mergeModuleCards(
  existingPack: RepoKnowledgePack,
  regenerated: ModuleCard[],
  moduleIds: string[],
  indexedAt: string,
): RepoKnowledgePack {
  if (existingPack.generator.semantic !== 'qca') throw new Error('拒绝把 QCA 模块卡合并进非 QCA 工件')
  selectTargetModules(existingPack, moduleIds)
  const byId = new Map<string, ModuleCard>()
  for (const m of regenerated) {
    if (byId.has(m.id)) throw new Error(`生成结果包含重复模块 id: ${m.id}`)
    byId.set(m.id, m)
  }
  const missing = moduleIds.filter((id) => !byId.has(id))
  const unexpected = [...byId.keys()].filter((id) => !moduleIds.includes(id))
  if (missing.length > 0 || unexpected.length > 0) {
    throw new Error(`生成结果的模块 id 集合不匹配（缺少: ${missing.join(', ') || '无'}；额外: ${unexpected.join(', ') || '无'}）`)
  }

  const merged = structuredClone(existingPack)
  merged.modules = merged.modules.map((m) => {
    const replacement = byId.get(m.id)
    return replacement ? structuredClone(replacement) : m
  })
  // semantic 仍为 qca；只有成功合并发生时才由调用方传入新的 indexedAt，其余元数据原样保留。
  merged.generator.indexedAt = indexedAt
  return merged
}

export function mergeGenerationReport(base: GenerationReport, partial: GenerationReport): GenerationReport {
  if (base.repo !== partial.repo || base.commit !== partial.commit) throw new Error('局部生成报告与既有工件不匹配')
  const suspicious = new Map<string, GenerationReport['suspiciousFiles'][number]>()
  for (const f of [...base.suspiciousFiles, ...partial.suspiciousFiles]) suspicious.set(JSON.stringify(f), f)
  return {
    ...base,
    model: partial.model,
    attempts: base.attempts + partial.attempts,
    contextTokens: base.contextTokens + partial.contextTokens,
    contextSkipped: [...new Set([...base.contextSkipped, ...partial.contextSkipped])],
    suspiciousFiles: [...suspicious.values()],
    calls: [...base.calls, ...partial.calls],
    finalIssues: partial.finalIssues,
  }
}

export async function generateModulesSemantic(
  spec: RepoSpec,
  commit: string,
  parsed: ParsedRepo,
  existingPack: RepoKnowledgePack,
  moduleIds: string[],
  resumeSessionId?: string,
): Promise<{ pack: RepoKnowledgePack; report: GenerationReport }> {
  const prepared = await prepareModuleRegeneration(spec, commit, parsed, existingPack, moduleIds)
  const baseIssues = [...validatePack(existingPack), ...(await validateMermaidSyntax(existingPack))]
  if (baseIssues.length > 0) {
    throw new Error(`既有工件未通过全量校验，拒绝局部重生成：${baseIssues.map((i) => `[${i.where}] ${i.message}`).join('; ')}`)
  }
  if (!(await hasPat())) throw gateError()
  const model: QcaModel = await pickModel()
  const scaleOpts = prepared.ctx.tokens > 30_000 ? { maxCredits: '25.00', timeoutMs: 1_500_000 } : {}
  const calls: GenerationReport['calls'] = []
  const track = (r: { sessionId: string; usage: { totalCredits: number } }): void => {
    calls.push({ purpose: 'modules', sessionId: r.sessionId, totalCredits: r.usage.totalCredits, at: new Date().toISOString(), moduleIds: [...moduleIds] })
  }

  let pack: RepoKnowledgePack | null = null
  let issues: ValidationIssue[] = []
  let attempts = 0
  let feedback = ''
  for (attempts = 1; attempts <= 3; attempts++) {
    const prompt = prepared.prompt + (feedback ? `\n\n上次输出被校验器拒绝，问题如下，请只修正目标模块并重新输出完整 JSON：\n${feedback}` : '')
    const r = await generateStructured(PartialModulesGenSchema, prompt, {
      purpose: 'modules',
      repo: spec.id,
      model,
      ...scaleOpts,
      ...(attempts === 1 && resumeSessionId ? { resumeSessionId } : {}),
    })
    track(r)
    const regenerated: ModuleCard[] = r.data.modules.map((m) => ({
      ...m,
      entry: { ...m.entry, repoVersion: commit },
      fixture: false,
    }))
    pack = null
    try {
      pack = mergeModuleCards(existingPack, regenerated, moduleIds, new Date().toISOString())
    } catch (e) {
      issues = [{ where: 'modules', message: e instanceof Error ? e.message : String(e) }]
    }
    if (pack) issues = [...validatePack(pack), ...(await validateMermaidSyntax(pack))]
    if (issues.length === 0) break
    const retryable = issues.every((i) =>
      i.where === 'modules' || i.where.startsWith('schema:modules') || moduleIds.some((id) => i.where.startsWith(`module:${id}`)),
    )
    if (!retryable || attempts === 3) break
    feedback = issues.map((i) => `[${i.where}] ${i.message}`).join('\n')
  }

  const report: GenerationReport = {
    repo: spec.id,
    commit,
    model: model.id,
    attempts,
    contextTokens: prepared.ctx.tokens,
    contextSkipped: prepared.ctx.skipped,
    suspiciousFiles: prepared.ctx.suspicious,
    calls,
    finalIssues: issues,
  }
  if (!pack || issues.length > 0) {
    const err = new Error(`模块卡局部生成失败（${attempts} 次尝试后仍有 ${issues.length} 个校验问题）`)
    ;(err as Error & { report?: GenerationReport }).report = report
    throw err
  }
  return { pack, report }
}

export async function generateSemantic(
  spec: RepoSpec,
  commit: string,
  parsed: ParsedRepo,
  resume?: { modules?: string; graph?: string; challenges?: string },
): Promise<{ pack: RepoKnowledgePack; report: GenerationReport }> {
  if (!(await hasPat())) throw gateError()
  const model: QcaModel = await pickModel()
  const ctx = await buildContext(parsed)
  // 大上下文仓库（httpie/fastify ≈60k tokens）：提高会话预算与轮询超时
  const scaleOpts = ctx.tokens > 30_000 ? { maxCredits: '25.00', timeoutMs: 1_500_000 } : {}
  const calls: GenerationReport['calls'] = []
  const track = (purpose: string, r: { sessionId: string; usage: { totalCredits: number } }): void => {
    calls.push({ purpose, sessionId: r.sessionId, totalCredits: r.usage.totalCredits, at: new Date().toISOString() })
  }

  const modulesRes = await generateStructured(ModulesGenSchema, modulesPrompt(spec, commit, parsed, ctx), {
    purpose: 'modules', repo: spec.id, model, ...scaleOpts,
    ...(resume?.modules ? { resumeSessionId: resume.modules } : {}),
  })
  let modulesGen = modulesRes.data
  track('modules', modulesRes)
  let mermaidText = ''
  let challengesGen: z.infer<typeof ChallengesGenSchema> = { challenges: [] }

  const genGraph = async (feedback?: string): Promise<void> => {
    const prompt = graphPrompt(spec, commit, parsed, modulesGen.modules) + (feedback ? `\n\n上次输出被校验器拒绝，问题如下，请修正后重新输出完整 JSON：\n${feedback}` : '')
    const r = await generateStructured(GraphGenSchema, prompt, {
      purpose: 'graph', repo: spec.id, model, ...scaleOpts,
      ...(!feedback && resume?.graph ? { resumeSessionId: resume.graph } : {}),
    })
    mermaidText = r.data.mermaid
    track('graph', r)
  }
  const genChallenges = async (feedback?: string): Promise<void> => {
    const prompt = challengesPrompt(spec, commit, parsed, ctx, modulesGen.modules) + (feedback ? `\n\n上次输出被校验器拒绝，问题如下，请修正后重新输出完整 JSON：\n${feedback}` : '')
    const r = await generateStructured(ChallengesGenSchema, prompt, {
      purpose: 'challenges', repo: spec.id, model, ...scaleOpts,
      ...(!feedback && resume?.challenges ? { resumeSessionId: resume.challenges } : {}),
    })
    challengesGen = r.data
    track('challenges', r)
  }
  const genModules = async (feedback?: string): Promise<void> => {
    const prompt = modulesPrompt(spec, commit, parsed, ctx) + (feedback ? `\n\n上次输出被校验器拒绝，问题如下，请修正后重新输出完整 JSON：\n${feedback}` : '')
    const r = await generateStructured(ModulesGenSchema, prompt, { purpose: 'modules', repo: spec.id, model, ...scaleOpts })
    modulesGen = r.data
    track('modules', r)
  }

  await genGraph()
  await genChallenges()

  let pack: RepoKnowledgePack | null = null
  let issues: ValidationIssue[] = []
  let attempts = 0
  for (attempts = 1; attempts <= 3; attempts++) {
    try {
      pack = assemble(spec, commit, parsed, modulesGen, mermaidText, challengesGen)
    } catch (e) {
      pack = null
      issues = [{ where: 'graphMermaid', message: e instanceof Error ? e.message : String(e) }]
    }
    if (pack) issues = [...validatePack(pack), ...(await validateMermaidSyntax(pack))]
    if (issues.length === 0) break
    if (attempts === 3) break
    const feedback = issues.map((i) => `[${i.where}] ${i.message}`).join('\n')
    const sections = new Set(issues.map((i) => sectionOf(i.where)))
    if (sections.has('modules') || sections.has('other')) {
      await genModules(feedback)
      await genGraph()
      await genChallenges()
    } else {
      if (sections.has('graph')) await genGraph(feedback)
      if (sections.has('challenges')) await genChallenges(feedback)
    }
  }

  const report: GenerationReport = {
    repo: spec.id,
    commit,
    model: model.id,
    attempts,
    contextTokens: ctx.tokens,
    contextSkipped: ctx.skipped,
    suspiciousFiles: ctx.suspicious,
    calls,
    finalIssues: issues,
  }
  if (!pack || issues.length > 0) {
    const err = new Error(`生成失败（${attempts} 次尝试后仍有 ${issues.length} 个校验问题）`)
    ;(err as Error & { report?: GenerationReport }).report = report
    throw err
  }
  return { pack, report }
}