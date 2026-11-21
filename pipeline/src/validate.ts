import type { Citation, RepoKnowledgePack } from '@repopilot/schema'
import { RepoKnowledgePackSchema } from '@repopilot/schema'
import { checkMermaidSyntax, graphToMermaid, parseMermaidSubset } from './mermaid.ts'

export interface ValidationIssue {
  where: string
  message: string
}

export function validatePack(pack: RepoKnowledgePack): ValidationIssue[] {
  const issues: ValidationIssue[] = []

  const parsed = RepoKnowledgePackSchema.safeParse(pack)
  if (!parsed.success) {
    for (const i of parsed.error.issues) {
      issues.push({ where: `schema:${i.path.join('.')}`, message: i.message })
    }
    return issues
  }

  const fileByPath = new Map(pack.files.map((f) => [f.path, f]))
  const symbolKey = new Set(pack.symbols.map((s) => `${s.name}|${s.path}|${s.line}`))
  const moduleIds = new Set(pack.modules.map((m) => m.id))

  const checkCitation = (cite: Citation, where: string): void => {
    const file = fileByPath.get(cite.path)
    if (!file) {
      issues.push({ where, message: `引用路径不存在: ${cite.path}` })
      return
    }
    if (cite.repoVersion !== pack.repo.commit) {
      issues.push({ where, message: `repoVersion 不匹配: ${cite.repoVersion} != ${pack.repo.commit}` })
    }
    if (cite.startLine > cite.endLine) {
      issues.push({ where, message: `行区间倒置: ${cite.startLine}-${cite.endLine}` })
      return
    }
    if (cite.endLine > file.lineCount) {
      issues.push({ where, message: `行号越界: ${cite.path}:${cite.endLine} > ${file.lineCount}` })
      return
    }
    if (cite.anchor) {
      const lines = pack.source[cite.path]?.split('\n') ?? []
      const span = lines.slice(cite.startLine - 1, cite.endLine).join('\n')
      if (!span.includes(cite.anchor)) {
        issues.push({ where, message: `锚点文本与源码不一致: "${cite.anchor}" @ ${cite.path}:${cite.startLine}-${cite.endLine}` })
      }
    }
  }

  for (const m of pack.modules) {
    checkCitation(m.entry, `module:${m.id}.entry`)
    for (const ks of m.keySymbols) {
      if (!symbolKey.has(`${ks.name}|${ks.path}|${ks.line}`)) {
        issues.push({ where: `module:${m.id}.keySymbols`, message: `符号不存在于解析结果: ${ks.name} @ ${ks.path}:${ks.line}` })
      }
    }
  }

  const nodeIds = new Set(pack.graph.nodes.map((n) => n.id))
  for (const n of pack.graph.nodes) {
    if (!moduleIds.has(n.moduleId)) {
      issues.push({ where: `graph.node:${n.id}`, message: `节点指向未知模块: ${n.moduleId}` })
    }
  }
  for (const e of pack.graph.edges) {
    if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) {
      issues.push({ where: `graph.edge:${e.id}`, message: `边端点不存在: ${e.from} -> ${e.to}` })
    }
  }

  if (pack.graphMermaid !== undefined) {
    try {
      const sub = parseMermaidSubset(pack.graphMermaid)
      const mermaidIds = new Set(sub.nodes.map((n) => n.id))
      for (const id of mermaidIds) {
        if (!nodeIds.has(id)) issues.push({ where: 'graphMermaid', message: `Mermaid 节点不在架构图中: ${id}` })
        if (!moduleIds.has(id)) issues.push({ where: 'graphMermaid', message: `Mermaid 节点没有对应模块卡: ${id}` })
      }
      for (const id of nodeIds) {
        if (!mermaidIds.has(id)) issues.push({ where: 'graphMermaid', message: `架构图节点未出现在 Mermaid 中: ${id}` })
      }
      const edgeKey = (from: string, to: string): string => `${from}->${to}`
      const graphEdgeKeys = new Set(pack.graph.edges.map((e) => edgeKey(e.from, e.to)))
      const mermaidEdgeKeys = new Set(sub.edges.map((e) => edgeKey(e.from, e.to)))
      for (const k of mermaidEdgeKeys) {
        if (!graphEdgeKeys.has(k)) issues.push({ where: 'graphMermaid', message: `Mermaid 边不在架构图中: ${k}` })
      }
      for (const k of graphEdgeKeys) {
        if (!mermaidEdgeKeys.has(k)) issues.push({ where: 'graphMermaid', message: `架构图边未出现在 Mermaid 中: ${k}` })
      }
      for (const me of sub.edges) {
        const ge = pack.graph.edges.find((e) => e.from === me.from && e.to === me.to)
        if (ge && ge.typeOnly !== me.dashed) {
          issues.push({ where: 'graphMermaid', message: `虚线/typeOnly 不一致: ${edgeKey(me.from, me.to)}` })
        }
      }
    } catch (e) {
      issues.push({ where: 'graphMermaid', message: e instanceof Error ? e.message : String(e) })
    }
  }

  if (pack.learningPath !== undefined) {
    const edgeById = new Map(pack.graph.edges.map((e) => [e.id, e]))
    const seenModules = new Set<string>()
    for (const st of pack.learningPath.steps) {
      const where = `learningPath:${st.id}`
      if (!moduleIds.has(st.moduleId)) {
        issues.push({ where, message: `步骤指向未知模块: ${st.moduleId}` })
      }
      if (seenModules.has(st.moduleId)) {
        issues.push({ where, message: `模块被重复编排进步骤: ${st.moduleId}` })
      }
      seenModules.add(st.moduleId)
      for (const eid of st.relationEdgeIds) {
        const e = edgeById.get(eid)
        if (!e) {
          issues.push({ where, message: `关系边不存在: ${eid}` })
        } else if (e.from !== st.moduleId && e.to !== st.moduleId) {
          issues.push({ where, message: `关系边与该步骤模块无关: ${eid}` })
        }
      }
      st.evidence.forEach((cite, i) => checkCitation(cite, `${where}.evidence[${i}]`))
    }
    for (const id of moduleIds) {
      if (!seenModules.has(id)) issues.push({ where: 'learningPath', message: `模块未被学习路径覆盖: ${id}` })
    }
  }

  for (const ch of pack.challenges) {
    if (!moduleIds.has(ch.moduleId)) {
      issues.push({ where: `challenge:${ch.id}`, message: `题目指向未知模块: ${ch.moduleId}` })
    }
    if (ch.type === 'choice') {
      if (!ch.options || ch.options.length < 2) {
        issues.push({ where: `challenge:${ch.id}`, message: '选择题至少需要 2 个选项' })
      } else if (!ch.options.some((o) => o.id === ch.answer)) {
        issues.push({ where: `challenge:${ch.id}`, message: `答案不在选项中: ${ch.answer}` })
      }
    }
    if (ch.type === 'judge' && ch.answer !== 'true' && ch.answer !== 'false') {
      issues.push({ where: `challenge:${ch.id}`, message: `判断题答案非法: ${ch.answer}` })
    }
    ch.evidence.forEach((cite, i) => checkCitation(cite, `challenge:${ch.id}.evidence[${i}]`))
  }

  const sourcePaths = new Set(Object.keys(pack.source))
  for (const f of pack.files) {
    if (!sourcePaths.has(f.path)) {
      issues.push({ where: `files:${f.path}`, message: '文件清单缺少对应打包源码' })
    }
  }

  return issues
}

export async function validateMermaidSyntax(pack: RepoKnowledgePack): Promise<ValidationIssue[]> {
  if (pack.graphMermaid === undefined) return []
  const res = await checkMermaidSyntax(pack.graphMermaid)
  return res.ok ? [] : [{ where: 'graphMermaid', message: res.message }]
}

export async function runSelfTest(pack: RepoKnowledgePack): Promise<{ passed: boolean; cases: string[] }> {
  const cases: string[] = []
  const expectReject = async (name: string, mutate: (p: RepoKnowledgePack) => void): Promise<void> => {
    const bad = structuredClone(pack)
    mutate(bad)
    const issues = [...validatePack(bad), ...(await validateMermaidSyntax(bad))]
    if (issues.length > 0) {
      cases.push(`PASS ${name} → 拒绝（${issues[0]!.message}）`)
    } else {
      cases.push(`FAIL ${name} → 校验器未拒绝注入的错误`)
    }
  }

  await expectReject('注入越界行号', (p) => {
    const ev = p.challenges[0]!.evidence[0]!
    ev.startLine = 99999
    ev.endLine = 99999
  })
  await expectReject('注入不存在的路径', (p) => {
    p.modules[0]!.entry.path = 'src/does-not-exist.ts'
  })
  await expectReject('注入错误锚点文本', (p) => {
    p.challenges[0]!.evidence[0]!.anchor = '这段文本不可能出现在源码里'
  })
  await expectReject('注入错误答案', (p) => {
    const choice = p.challenges.find((c) => c.type === 'choice')!
    choice.answer = 'Z'
  })
  await expectReject('注入非法 Mermaid 语法', (p) => {
    p.graphMermaid = 'flowchart TD\n  a -->'
  })
  await expectReject('注入未知 Mermaid 节点', (p) => {
    p.graphMermaid = `${graphToMermaid(p.graph)}\n  ghost[幽灵节点] --> ${p.graph.nodes[0]!.id}`
  })
  if (pack.learningPath !== undefined) {
    await expectReject('注入不存在的学习步骤关系边', (p) => {
      p.learningPath!.steps[0]!.relationEdgeIds.push('edge-ghost')
    })
    await expectReject('注入学习路径漏覆盖模块', (p) => {
      p.learningPath!.steps.pop()
    })
  }

  const clean = [...validatePack(pack), ...(await validateMermaidSyntax(pack))]
  cases.push(clean.length === 0 ? 'PASS 原始工件 → 通过' : `FAIL 原始工件 → ${clean.length} 个问题`)
  return { passed: cases.every((c) => c.startsWith('PASS')), cases }
}

if (process.argv[1] && process.argv[1].endsWith('validate.ts')) {
  const { readFile } = await import('node:fs/promises')
  const packPath = process.argv[2]
  if (!packPath) {
    console.error('用法: tsx src/validate.ts <pack.json> [--self-test]')
    process.exit(2)
  }
  const pack = JSON.parse(await readFile(packPath, 'utf8')) as RepoKnowledgePack
  const issues = [...validatePack(pack), ...(await validateMermaidSyntax(pack))]
  if (issues.length > 0) {
    console.error(`校验失败：${issues.length} 个问题`)
    for (const i of issues) console.error(`  [${i.where}] ${i.message}`)
    process.exit(1)
  }
  console.log(`校验通过：${pack.modules.length} 模块 / ${pack.challenges.length} 挑战 / ${pack.files.length} 文件`)
  if (process.argv.includes('--self-test')) {
    const { passed, cases } = await runSelfTest(pack)
    for (const c of cases) console.log(`  ${c}`)
    if (!passed) process.exit(1)
    console.log('防线自测全部通过：注入的错误引用均被拒绝。')
  }
}