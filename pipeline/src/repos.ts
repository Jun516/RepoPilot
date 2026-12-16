import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { RepoLang } from './parse.ts'

export interface RepoSpec {
  id: string
  github: string
  tag: string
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

export function repoCacheDir(id: string): string {
  return path.resolve(process.cwd(), '.cache', id)
}

export function ensureRepo(spec: RepoSpec): string {
  const dir = repoCacheDir(spec.id)
  if (!existsSync(path.join(dir, '.git'))) {
    console.log(`      拉取 ${spec.github} @ ${spec.tag} …`)
    execFileSync('git', ['clone', '--depth', '1', '--branch', spec.tag, `https://github.com/${spec.github}.git`, dir], {
      stdio: ['ignore', 'ignore', 'pipe'],
    })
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