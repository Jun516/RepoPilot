#!/usr/bin/env node
/**
 * L5 · 生成成本台账（只读，不触发任何 QCA / 网络调用）
 *
 * 读 artifacts/<repo>/<commit>/generation-report.json，输出每仓库每段（modules/graph/challenges）
 * credits、上下文 tokens、跳过文件数、attempts 与合计。
 *
 * 口径说明（HANDOFF 坑清单第 1 条）：
 *   credits 源头是 session.usage 事件的【顶层】字段 total_credits，
 *   pipeline 已在 qca.ts 聚合为 report.calls[].totalCredits，本脚本直接消费该聚合值，
 *   不再解析原始事件流。同一 purpose 多次调用（重试 / resume）按段累加。
 *   金额用整数分累加，避免浮点误差。
 *
 * 用法：
 *   node scripts/cost-report.mjs [artifacts目录]
 *   缺省目录 = 仓库根/artifacts（相对脚本位置解析，无写死绝对路径）
 *
 * 退出码：0 正常；1 未找到报告或报告解析失败。
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const artifactsDir = process.argv[2] ? resolve(process.cwd(), process.argv[2]) : join(repoRoot, 'artifacts')

/** 已知段顺序；出现未知 purpose 时追加在后，不静默丢弃 */
const KNOWN_PURPOSES = ['modules', 'graph', 'challenges']

const toCents = (n) => {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) throw new Error(`非法 credits 值: ${JSON.stringify(n)}`)
  return Math.round(n * 100)
}
const fmt = (cents) => (cents / 100).toFixed(2)

function listReports(dir) {
  if (!existsSync(dir)) return []
  const out = []
  for (const repo of readdirSync(dir, { withFileTypes: true })) {
    if (!repo.isDirectory()) continue
    for (const commit of readdirSync(join(dir, repo.name), { withFileTypes: true })) {
      if (!commit.isDirectory()) continue
      const p = join(dir, repo.name, commit.name, 'generation-report.json')
      if (existsSync(p)) out.push(p)
    }
  }
  return out.sort()
}

const files = listReports(artifactsDir)
if (files.length === 0) {
  console.error(`未在 ${artifactsDir} 找到任何 */*/generation-report.json`)
  process.exit(1)
}

const rows = []
const errors = []
for (const file of files) {
  const rel = relative(repoRoot, file)
  try {
    const r = JSON.parse(readFileSync(file, 'utf8'))
    if (!Array.isArray(r.calls)) throw new Error('缺少 calls 数组')
    const byPurpose = new Map()
    for (const c of r.calls) {
      if (typeof c.purpose !== 'string' || !c.purpose) throw new Error('call 缺少 purpose')
      byPurpose.set(c.purpose, (byPurpose.get(c.purpose) ?? 0) + toCents(c.totalCredits))
    }
    rows.push({
      rel,
      repo: r.repo ?? '(未知仓库)',
      commit: typeof r.commit === 'string' ? r.commit.slice(0, 7) : '(未知)',
      model: r.model ?? '(未知)',
      attempts: r.attempts ?? 0,
      contextTokens: r.contextTokens ?? 0,
      skipped: Array.isArray(r.contextSkipped) ? r.contextSkipped : [],
      calls: r.calls.length,
      byPurpose,
      total: [...byPurpose.values()].reduce((a, b) => a + b, 0),
    })
  } catch (e) {
    errors.push(`${rel}: ${e.message}`)
  }
}
if (errors.length > 0) {
  for (const e of errors) console.error(`解析失败 ${e}`)
  process.exit(1)
}

const purposes = [...KNOWN_PURPOSES]
for (const row of rows) for (const p of row.byPurpose.keys()) if (!purposes.includes(p)) purposes.push(p)

// ---- 汇总表 ----
const header = ['repo@commit', 'model', 'attempts', 'ctxTokens', 'skipped', ...purposes, 'total']
const table = rows.map((r) => [
  `${r.repo}@${r.commit}`,
  r.model,
  String(r.attempts),
  String(r.contextTokens),
  String(r.skipped.length),
  ...purposes.map((p) => fmt(r.byPurpose.get(p) ?? 0)),
  fmt(r.total),
])
const totals = [
  `合计（${rows.length} 仓库）`,
  '',
  String(rows.reduce((a, r) => a + r.attempts, 0)),
  String(rows.reduce((a, r) => a + r.contextTokens, 0)),
  String(rows.reduce((a, r) => a + r.skipped.length, 0)),
  ...purposes.map((p) => fmt(rows.reduce((a, r) => a + (r.byPurpose.get(p) ?? 0), 0))),
  fmt(rows.reduce((a, r) => a + r.total, 0)),
]
const widths = header.map((h, i) => Math.max(h.length, ...table.map((row) => row[i].length), totals[i].length))
const line = (cells) => cells.map((c, i) => (i <= 1 ? c.padEnd(widths[i]) : c.padStart(widths[i]))).join('  ')

console.log(`成本台账 · 来源 ${relative(repoRoot, artifactsDir)}/*/*/generation-report.json（${rows.length} 份，credits 单位：credit）`)
console.log('')
console.log(line(header))
console.log(widths.map((w) => '-'.repeat(w)).join('  '))
for (const row of table) console.log(line(row))
console.log(widths.map((w) => '-'.repeat(w)).join('  '))
console.log(line(totals))

// ---- 跳过文件明细（上下文预算砍掉的文件 = 模块卡质量风险点，见 HANDOFF 坑清单） ----
const withSkipped = rows.filter((r) => r.skipped.length > 0)
if (withSkipped.length > 0) {
  console.log('')
  console.log('跳过文件明细（contextSkipped，路径以报告原文为准，不假定其存在）:')
  for (const r of withSkipped) {
    console.log(`  ${r.repo}@${r.commit}（${r.skipped.length} 个）:`)
    for (const p of r.skipped) console.log(`    - ${p}`)
  }
}