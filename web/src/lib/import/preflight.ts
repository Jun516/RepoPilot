import { assessGithubCompatibility } from './github'
import {
  DEFAULT_IMPORT_FILTERS,
  EXCLUDED_DIRECTORIES,
  IMPORT_ARTIFACT_VERSION,
  SOURCE_CONFIG_FILES,
  SUPPORTED_SOURCE_EXTENSIONS,
  type FilteredEntry,
  type GithubSnapshot,
  type ImportFilters,
  type ImportPreflight,
  type PreflightIssue,
  type SourceFile,
} from './types'

const PARSER_CONFIG = 'repopilot-browser-tree-sitter-v2:ts,d.ts,tsx,js,jsx,mjs,cjs,py'

export function normalizeScopeRoot(value: string): string {
  const normalized = value.trim().replaceAll('\\', '/').replace(/^\.\//, '')
  if (normalized.startsWith('/') || /^[a-z]:\//i.test(normalized)) {
    throw new Error('分析范围必须是仓库内的相对目录，不能使用绝对路径。')
  }
  const scopeRoot = normalized.replace(/\/+$/g, '')
  if (!scopeRoot) return ''
  const parts = scopeRoot.split('/')
  if (parts.some((part) => !part || part === '.' || part === '..') || scopeRoot.includes('\0')) {
    throw new Error('分析范围必须是仓库内的相对目录，不能包含 ..、绝对路径或空路径段。')
  }
  return parts.join('/')
}

function isSafeRelativePath(path: string): boolean {
  if (!path || path.startsWith('/') || /^[a-z]:\//i.test(path) || path.includes('\0') || path.includes('\\')) return false
  return path.split('/').every((part) => part && part !== '.' && part !== '..')
}

function pathWithinScope(path: string, scopeRoot: string): boolean {
  return !scopeRoot || path === scopeRoot || path.startsWith(`${scopeRoot}/`)
}

function isExcluded(path: string): boolean {
  return path.split('/').some((part) => EXCLUDED_DIRECTORIES.includes(part as typeof EXCLUDED_DIRECTORIES[number]))
}

export function isSourcePath(path: string, scopeRoot: string): boolean {
  if (!isSafeRelativePath(path) || !pathWithinScope(path, scopeRoot) || isExcluded(path)) return false
  const lower = path.toLowerCase()
  if (SUPPORTED_SOURCE_EXTENSIONS.some((extension) => lower.endsWith(extension))) return true
  const parts = path.split('/')
  const name = parts.at(-1) ?? ''
  const directory = parts.slice(0, -1).join('/')
  return directory === scopeRoot && SOURCE_CONFIG_FILES.some((config) => config.toLowerCase() === name.toLowerCase())
}

export function countSourceLines(source: string): number {
  if (!source) return 0
  return source.split(/\r\n|\n|\r/).length - (source.endsWith('\n') || source.endsWith('\r') ? 1 : 0)
}

export function normalizeFilters(value: ImportFilters): ImportFilters {
  const fields: (keyof ImportFilters)[] = ['maxFileBytes', 'maxTotalBytes', 'maxFiles', 'maxLines', 'maxRepositoryKb']
  const normalized = { ...value }
  for (const field of fields) {
    const number = value[field]
    if (!Number.isFinite(number) || number <= 0) throw new Error(`${field} 必须是大于 0 的有限数值。`)
    normalized[field] = Math.floor(number)
  }
  if (normalized.maxLines > DEFAULT_IMPORT_FILTERS.maxLines) {
    throw new Error(`源码行数硬上限为 ${DEFAULT_IMPORT_FILTERS.maxLines.toLocaleString()} 行。`)
  }
  if (normalized.maxFileBytes > normalized.maxTotalBytes) {
    throw new Error('单文件上限不能大于总源码体积上限。')
  }
  return normalized
}

export async function sha256Hex(value: string | Uint8Array): Promise<string> {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function hashImportFilters(filters: ImportFilters): Promise<string> {
  const normalized = normalizeFilters(filters)
  return sha256Hex(JSON.stringify([
    'source-filter-v1',
    [...SUPPORTED_SOURCE_EXTENSIONS],
    [...SOURCE_CONFIG_FILES],
    [...EXCLUDED_DIRECTORIES],
    normalized,
  ]))
}

export async function hashParserConfig(): Promise<string> {
  return sha256Hex(PARSER_CONFIG)
}

export function filterGithubTree(
  snapshot: GithubSnapshot,
  scopeRootValue: string,
  filtersValue: ImportFilters = DEFAULT_IMPORT_FILTERS,
): { entries: FilteredEntry[]; skipped: FilteredEntry[]; issues: PreflightIssue[] } {
  const scopeRoot = normalizeScopeRoot(scopeRootValue)
  const filters = normalizeFilters(filtersValue)
  const included: FilteredEntry[] = []
  const skipped: FilteredEntry[] = []
  const issues: PreflightIssue[] = []

  const skip = (path: string, bytes: number, reason: string, severity: PreflightIssue['severity'] = 'info') => {
    skipped.push({ path, bytes, included: false, reason })
    if (severity !== 'info') issues.push({ code: reason, severity, path, message: `已跳过 ${path}：${reason}` })
  }

  for (const entry of snapshot.tree) {
    const bytes = typeof entry.size === 'number' && Number.isFinite(entry.size) ? entry.size : 0
    if (entry.type !== 'blob') {
      if (entry.type === 'commit' || entry.mode === '160000') skip(entry.path, bytes, 'gitlink', 'warning')
      continue
    }
    if (entry.mode === '120000') {
      skip(entry.path, bytes, 'symlink', 'warning')
      continue
    }
    if (!pathWithinScope(entry.path, scopeRoot)) continue
    if (!isSourcePath(entry.path, scopeRoot)) {
      skip(entry.path, bytes, 'unsupported_or_excluded')
      continue
    }
    if (bytes > filters.maxFileBytes) {
      skip(entry.path, bytes, 'file_too_large', 'warning')
      continue
    }
    included.push({ path: entry.path, bytes, included: true })
  }

  included.sort((a, b) => a.path.localeCompare(b.path))
  skipped.sort((a, b) => a.path.localeCompare(b.path))
  const totalBytes = included.reduce((sum, entry) => sum + entry.bytes, 0)
  if (included.length === 0) issues.push({ code: 'no_sources', severity: 'blocking', message: '选定范围内没有可解析的 TS/JS/Python 源码或必要配置。' })
  if (included.length > filters.maxFiles) issues.push({ code: 'file_limit', severity: 'blocking', message: `候选文件 ${included.length} 超过上限 ${filters.maxFiles}，请缩小范围。` })
  if (totalBytes > filters.maxTotalBytes) issues.push({ code: 'source_size_limit', severity: 'blocking', message: `候选源码 ${totalBytes} 字节超过上限 ${filters.maxTotalBytes}，请缩小范围。` })
  return { entries: included, skipped, issues }
}

export async function computeImportScopeHash(input: {
  scopeRoot: string
  filterHash: string
  parserConfigHash: string
  entries: Array<{ path: string; bytes: number }>
}): Promise<string> {
  return sha256Hex(JSON.stringify([
    input.scopeRoot,
    input.filterHash,
    input.parserConfigHash,
    input.entries.map((entry) => [entry.path, entry.bytes]),
  ]))
}

export async function computeImportReuseKey(input: {
  repoKey: string
  repoVersion: string
  scopeHash: string
  parserConfigHash: string
}): Promise<string> {
  return sha256Hex(JSON.stringify([
    input.repoKey,
    input.repoVersion,
    input.scopeHash,
    input.parserConfigHash,
  ]))
}

async function buildPreflight(input: {
  provider: 'github' | 'local'
  repoKey: string
  repoName: string
  repoUrl: string
  repoVersion: string
  displayVersion: string
  scopeRoot: string
  metadata: ImportPreflight['metadata']
  compatibility: ImportPreflight['compatibility']
  entries: FilteredEntry[]
  skipped: FilteredEntry[]
  issues: PreflightIssue[]
  filters: ImportFilters
  candidateLines: number | null
  localFiles?: SourceFile[]
}): Promise<ImportPreflight> {
  const filters = normalizeFilters(input.filters)
  const filterHash = await hashImportFilters(filters)
  const parserConfigHash = await hashParserConfig()
  const scopeHash = await computeImportScopeHash({
    scopeRoot: input.scopeRoot,
    filterHash,
    parserConfigHash,
    entries: input.entries,
  })
  const reuseKey = await computeImportReuseKey({
    repoKey: input.repoKey,
    repoVersion: input.repoVersion,
    scopeHash,
    parserConfigHash,
  })
  const status = input.issues.some((issue) => issue.severity === 'blocking') ? 'blocked' : 'ready'
  return {
    artifactVersion: IMPORT_ARTIFACT_VERSION,
    provider: input.provider,
    repoKey: input.repoKey,
    repoName: input.repoName,
    repoUrl: input.repoUrl,
    repoVersion: input.repoVersion,
    displayVersion: input.displayVersion,
    scopeRoot: input.scopeRoot,
    filterHash,
    parserConfigHash,
    scopeHash,
    reuseKey,
    status,
    metadata: input.metadata,
    compatibility: input.compatibility,
    candidatePaths: input.entries.map((entry) => entry.path),
    entries: input.entries,
    skipped: input.skipped,
    candidateBytes: input.entries.reduce((sum, entry) => sum + entry.bytes, 0),
    candidateLines: input.candidateLines,
    issues: input.issues,
    filters,
    ...(input.localFiles ? { localFiles: input.localFiles } : {}),
  }
}

export async function preflightGithub(
  snapshot: GithubSnapshot,
  scopeRootValue = '',
  filtersValue: ImportFilters = DEFAULT_IMPORT_FILTERS,
): Promise<ImportPreflight> {
  const filters = normalizeFilters(filtersValue)
  const scopeRoot = normalizeScopeRoot(scopeRootValue)
  const filtered = filterGithubTree(snapshot, scopeRoot, filters)
  const issues = [...filtered.issues]
  if (snapshot.repo.sizeKb > filters.maxRepositoryKb) {
    issues.push({ code: 'repository_size_limit', severity: 'blocking', message: `GitHub 仓库体积 ${snapshot.repo.sizeKb} KB 超过上限 ${filters.maxRepositoryKb} KB。` })
  }
  if (!snapshot.repo.license) {
    issues.push({ code: 'license_unknown', severity: 'blocking', message: 'GitHub 未返回可识别的许可证，暂不导入。' })
  }
  if (snapshot.repo.private) {
    issues.push({ code: 'private_repository', severity: 'blocking', message: '第一版不支持私有仓库。' })
  }
  if (snapshot.repo.archived) {
    issues.push({ code: 'archived_repository', severity: 'warning', message: '该仓库已归档，源码仍可静态读取，但不会继续更新。' })
  }
  if (filtered.entries.length > 0) {
    issues.push({ code: 'line_count_pending', severity: 'info', message: 'GitHub 树不提供可靠行数；50,000 行上限将在逐文件获取后校验。' })
  }
  const languageCompatibility = assessGithubCompatibility(snapshot.repo)
  const compatibility = filtered.entries.length > 0 ? 'supported' : languageCompatibility
  return buildPreflight({
    provider: 'github',
    repoKey: snapshot.repo.fullName.toLowerCase(),
    repoName: snapshot.repo.fullName,
    repoUrl: snapshot.repo.htmlUrl,
    repoVersion: snapshot.commit,
    displayVersion: snapshot.ref === snapshot.commit ? snapshot.commit : `${snapshot.ref} → ${snapshot.commit}`,
    scopeRoot,
    metadata: {
      description: snapshot.repo.description,
      language: snapshot.repo.language,
      license: snapshot.repo.license,
      defaultBranch: snapshot.repo.defaultBranch,
      repositorySizeKb: snapshot.repo.sizeKb,
      private: snapshot.repo.private,
      archived: snapshot.repo.archived,
    },
    compatibility,
    entries: filtered.entries,
    skipped: filtered.skipped,
    issues,
    filters,
    candidateLines: null,
  })
}

export async function sourceFileHash(file: SourceFile): Promise<SourceFile> {
  return { ...file, contentHash: await sha256Hex(file.source) }
}

export async function preflightLocal(input: {
  name: string
  files: SourceFile[]
  scopeRoot?: string
  filters?: ImportFilters
}): Promise<ImportPreflight> {
  const filters = normalizeFilters(input.filters ?? DEFAULT_IMPORT_FILTERS)
  const scopeRoot = normalizeScopeRoot(input.scopeRoot ?? '')
  const included: FilteredEntry[] = []
  const skipped: FilteredEntry[] = []
  const issues: PreflightIssue[] = []
  const selectedFiles: SourceFile[] = []
  const sortedFiles = [...input.files].sort((a, b) => a.path.localeCompare(b.path))

  for (const file of sortedFiles) {
    if (!pathWithinScope(file.path, scopeRoot)) continue
    if (!isSourcePath(file.path, scopeRoot)) {
      skipped.push({ path: file.path, bytes: file.bytes, included: false, reason: 'unsupported_or_excluded' })
      continue
    }
    if (file.bytes > filters.maxFileBytes) {
      skipped.push({ path: file.path, bytes: file.bytes, included: false, reason: 'file_too_large' })
      issues.push({ code: 'file_too_large', severity: 'warning', path: file.path, message: `已跳过 ${file.path}：超过单文件上限。` })
      continue
    }
    const hashed = await sourceFileHash(file)
    included.push({ path: file.path, bytes: file.bytes, included: true })
    selectedFiles.push(hashed)
  }

  included.sort((a, b) => a.path.localeCompare(b.path))
  skipped.sort((a, b) => a.path.localeCompare(b.path))
  const totalBytes = selectedFiles.reduce((sum, file) => sum + file.bytes, 0)
  const totalLines = selectedFiles.reduce((sum, file) => sum + countSourceLines(file.source), 0)
  const contentHash = await sha256Hex(JSON.stringify(selectedFiles.map((file) => [file.path, file.contentHash, file.bytes])))
  if (included.length === 0) issues.push({ code: 'no_sources', severity: 'blocking', message: '选定范围内没有可解析源码或必要配置。' })
  if (included.length > filters.maxFiles) issues.push({ code: 'file_limit', severity: 'blocking', message: `候选文件 ${included.length} 超过上限 ${filters.maxFiles}，请缩小范围。` })
  if (totalBytes > filters.maxTotalBytes) issues.push({ code: 'source_size_limit', severity: 'blocking', message: `候选源码 ${totalBytes} 字节超过上限 ${filters.maxTotalBytes}，请缩小范围。` })
  if (totalLines > filters.maxLines) issues.push({ code: 'line_limit', severity: 'blocking', message: `候选源码 ${totalLines} 行超过上限 ${filters.maxLines}，请缩小范围。` })
  issues.push({ code: 'license_unknown', severity: 'warning', message: '本地文件夹不自动推断许可证；导入前请确认你有权阅读与分析这些文件。' })

  return buildPreflight({
    provider: 'local',
    repoKey: `local:${contentHash}`,
    repoName: input.name.trim() || '本地文件夹',
    repoUrl: '',
    repoVersion: contentHash,
    displayVersion: contentHash,
    scopeRoot,
    metadata: {
      description: '用户选择的本地文件夹',
      language: null,
      license: null,
      defaultBranch: null,
      repositorySizeKb: Math.ceil(totalBytes / 1024),
      private: null,
      archived: null,
    },
    compatibility: included.length > 0 ? 'supported' : 'unsupported',
    entries: included,
    skipped,
    issues,
    filters,
    candidateLines: totalLines,
    localFiles: selectedFiles,
  })
}

export function scopeOptions(preflight: ImportPreflight): string[] {
  const roots = new Set<string>()
  for (const path of preflight.candidatePaths) {
    const parts = path.split('/')
    for (let length = 1; length < parts.length; length += 1) roots.add(parts.slice(0, length).join('/'))
  }
  return [...roots].sort((a, b) => a.localeCompare(b))
}

export function assertSourceWithinLimits(files: SourceFile[], filters: ImportFilters): void {
  const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0)
  const totalLines = files.reduce((sum, file) => sum + countSourceLines(file.source), 0)
  if (files.length > filters.maxFiles || totalBytes > filters.maxTotalBytes || totalLines > filters.maxLines) {
    throw new Error(`获取结果超过导入上限（${files.length} 文件 / ${totalBytes} 字节 / ${totalLines} 行）；请缩小分析范围，未做静默截断。`)
  }
  for (const file of files) {
    if (file.bytes > filters.maxFileBytes) throw new Error(`文件 ${file.path} 超过单文件上限，已停止导入。`)
  }
}
