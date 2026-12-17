import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { RepoLang } from './parse.ts'

export interface RepoSpec {
  id: string
  github: string
  /** 留空表示克隆默认分支，只用于 `--repo owner/name` 的临时登记；预置仓一律钉死 tag 以保证工件可复现。 */
  tag?: string
  lang: RepoLang
  srcDirs: string[]
  license: string
}

export const REPOS: RepoSpec[] = [
  { id: 'zustand', github: 'pmndrs/zustand', tag: 'v5.1.0', lang: 'ts', srcDirs: ['src'], license: 'MIT' },
  { id: 'httpie', github: 'httpie/cli', tag: '3.2.4', lang: 'py', srcDirs: ['httpie'], license: 'BSD-3-Clause' },
  { id: 'fastify', github: 'fastify/fastify', tag: 'v5.12.8', lang: 'js', srcDirs: ['lib'], license: 'MIT' },
  { id: 'preact', github: 'preactjs/preact', tag: '11.2.0', lang: 'js', srcDirs: ['src', 'hooks/src', 'compat/src', 'debug/src'], license: 'MIT' },
  { id: 'axios', github: 'axios/axios', tag: 'v1.21.1', lang: 'js', srcDirs: ['lib'], license: 'MIT' },
  { id: 'flask', github: 'pallets/flask', tag: '3.1.3', lang: 'py', srcDirs: ['src/flask'], license: 'BSD-3-Clause' },
  { id: 'tinycode', github: 'helsome/tinycode', tag: 'main', lang: 'ts', srcDirs: ['src'], license: 'MIT' },
]

export const MAX_SOURCE_LINES = 50_000

export function repoById(id: string): RepoSpec {
  const spec = REPOS.find((r) => r.id === id)
  if (!spec) throw new Error(`未知仓库: ${id}（可选: ${REPOS.map((r) => r.id).join(', ')}）`)
  return spec
}

export function findSpec(input: string): RepoSpec | undefined {
  return REPOS.find((r) => r.id === input)
}

/** `owner/name`、`github.com/owner/name`、`owner/name.git` 都归一成 `owner/name`；不像地址则返回 undefined。 */
export function parseGithubArg(input: string): string | undefined {
  const m = /^(?:https?:\/\/(?:www\.)?github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(input.trim())
  return m ? `${m[1]}/${m[2]}` : undefined
}

/** 与 import-semantic 的 `--repo-id` 规则保持一致：小写字母数字和连字符，否则工件目录名会到处不一致。 */
export function repoSlug(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/^[^a-z0-9]+/, '')
  if (!slug) throw new Error(`无法从 ${name} 得到合法的仓库 id，请用 --repo 直接指定预置仓 id`)
  return slug
}

export function repoCacheDir(id: string): string {
  return path.resolve(process.cwd(), '.cache', id)
}

export function ensureRepo(spec: RepoSpec): string {
  const dir = repoCacheDir(spec.id)
  if (!existsSync(path.join(dir, '.git'))) {
    console.log(`      拉取 ${spec.github} @ ${spec.tag ?? '默认分支'} …`)
    const clone = ['clone', '--depth', '1']
    if (spec.tag) clone.push('--branch', spec.tag)
    clone.push(`https://github.com/${spec.github}.git`, dir)
    execFileSync('git', clone, { stdio: ['ignore', 'ignore', 'pipe'] })
  }
  return dir
}

export function repoCommit(dir: string): string {
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim()
}

export interface RepoCheck {
  commit: string
  lineCount: number
  licenseOk: boolean
}

export function checkRepo(dir: string, spec: RepoSpec, lineCount: number): RepoCheck {
  const licensePath = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING']
    .map((f) => path.join(dir, f))
    .find((p) => existsSync(p))
  const head = licensePath ? readFileSync(licensePath, 'utf8').slice(0, 600) : ''
  const licenseOk =
    spec.license === 'MIT' ? /MIT License|Permission is hereby granted, free of charge/i.test(head) : /BSD|Redistribution and use/i.test(head)
  return { commit: repoCommit(dir), lineCount, licenseOk }
}

// 以下三个函数只服务 `--repo owner/name` 的临时登记：预置仓的 lang/srcDirs/license 是人工钉死的，
// 陌生仓没有这份人工确认，只能从克隆下来的目录里推断，并且必须让用户能覆盖。

const SKIP_DIRS = new Set([
  'test', 'tests', 'spec', 'specs', '__tests__', 'docs', 'website', 'example', 'examples', 'samples',
  'benchmark', 'benchmarks', 'build', 'dist', 'coverage', 'node_modules', 'scripts', 'tools',
  'playground', 'demo', 'demos', 'vendor', 'media', 'assets', 'img', 'images', 'fixtures', 'mocks',
])

const LANG_EXT: Record<RepoLang, string[]> = {
  ts: ['ts', 'tsx', 'mts', 'cts'],
  js: ['js', 'jsx', 'mjs', 'cjs'],
  py: ['py'],
}

const SCAN_DEPTH = 4

function countExtensions(dir: string, depth: number, acc: Record<string, number>): void {
  if (depth > SCAN_DEPTH) return
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue
      countExtensions(path.join(dir, entry.name), depth + 1, acc)
    } else if (entry.isFile()) {
      const dot = entry.name.lastIndexOf('.')
      if (dot <= 0) continue
      const ext = entry.name.slice(dot + 1).toLowerCase()
      acc[ext] = (acc[ext] ?? 0) + 1
    }
  }
}

function score(dir: string, exts: string[]): number {
  const acc: Record<string, number> = {}
  countExtensions(dir, 0, acc)
  return exts.reduce((n, ext) => n + (acc[ext] ?? 0), 0)
}

export function detectLang(dir: string): RepoLang {
  const acc: Record<string, number> = {}
  countExtensions(dir, 0, acc)
  let best: RepoLang = 'js'
  let bestCount = -1
  for (const lang of Object.keys(LANG_EXT) as RepoLang[]) {
    const total = LANG_EXT[lang].reduce((n, ext) => n + (acc[ext] ?? 0), 0)
    if (total > bestCount) {
      best = lang
      bestCount = total
    }
  }
  return best
}

/** 取源码文件最多的主目录，并带上体量接近它的附属目录（monorepo 的 hooks/compat 之类）。 */
export function inferSrcDirs(dir: string, lang: RepoLang): string[] {
  const exts = LANG_EXT[lang]
  const tops = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && !SKIP_DIRS.has(entry.name))
    .map((entry) => entry.name)
  const scored = tops
    .map((name) => ({ name, count: score(path.join(dir, name), exts) }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1))
  if (!scored.length) {
    throw new Error(`没有在仓库根目录里找到 ${lang} 源码目录，请用 --src-dirs 指定（逗号分隔，如 --src-dirs src,packages/core）`)
  }
  const floor = Math.max(1, Math.floor(scored[0]!.count * 0.15))
  return scored.filter((item) => item.count >= floor).slice(0, 4).map((item) => item.name)
}

/** 只接受现有许可证门禁认得的 MIT / BSD；识别不了就拒绝出工件，而不是猜一个填进去。 */
export function detectLicense(dir: string): string {
  const file = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING']
    .map((name) => path.join(dir, name))
    .find((p) => existsSync(p))
  if (!file) throw new Error('仓库根目录没有 LICENSE/COPYING：离线生成要求许可证可核验，该仓库不出工件')
  const head = readFileSync(file, 'utf8').slice(0, 600)
  if (/MIT License|Permission is hereby granted, free of charge/i.test(head)) return 'MIT'
  if (/BSD|Redistribution and use/i.test(head)) return 'BSD-3-Clause'
  throw new Error('许可证不是 MIT/BSD（离线生成目前只接受这两类），该仓库不出工件')
}