import type {
  GithubLink,
  GithubRepo,
  GithubSnapshot,
  GithubTreeEntry,
  SearchFilters,
  SearchResult,
} from './types'

const API_ORIGIN = 'https://api.github.com'
const SEARCH_TTL_MS = 5 * 60 * 1000
const MAX_ATTEMPTS = 3
const DEFAULT_TIMEOUT_MS = 30_000
const TREE_TIMEOUT_MS = 120_000
const searchCache = new Map<string, { expiresAt: number; result: SearchResult }>()

export class GithubRequestError extends Error {
  readonly code: string
  readonly status: number | null
  readonly retryable: boolean

  constructor(code: string, message: string, status: number | null = null, retryable = false) {
    super(message)
    this.name = 'GithubRequestError'
    this.code = code
    this.status = status
    this.retryable = retryable
  }
}

function apiUrl(path: string): string {
  return `${API_ORIGIN}${path}`
}

function abortableDelay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new GithubRequestError('cancelled', '请求已取消。', null))
      return
    }
    const onAbort = () => {
      window.clearTimeout(timer)
      reject(new GithubRequestError('cancelled', '请求已取消。', null))
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

async function requestJson(path: string, signal?: AbortSignal, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<unknown> {
  let lastError: GithubRequestError | null = null
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    if (signal?.aborted) throw new GithubRequestError('cancelled', '请求已取消。', null)
    const controller = new AbortController()
    let timedOut = false
    const onAbort = () => controller.abort()
    if (signal?.aborted) controller.abort()
    else signal?.addEventListener('abort', onAbort, { once: true })
    const timer = window.setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)

    try {
      const response = await fetch(apiUrl(path), {
        headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
        signal: controller.signal,
      })
      if (!response.ok) {
        if (response.status === 403 || response.status === 429) {
          throw new GithubRequestError('rate_limited', 'GitHub 公共 API 已限流，请稍后重试。', response.status, true)
        }
        if (response.status === 404) {
          throw new GithubRequestError('not_found', '仓库或 ref 不存在，或仓库为私有仓库。', response.status)
        }
        if (response.status >= 500) {
          throw new GithubRequestError('github_unavailable', 'GitHub 暂时不可用，请稍后重试。', response.status, true)
        }
        throw new GithubRequestError('github_request_failed', `GitHub 请求失败（HTTP ${response.status}）。`, response.status)
      }
      return await response.json() as unknown
    } catch (error) {
      let requestError: GithubRequestError
      if (error instanceof GithubRequestError) requestError = error
      else if (signal?.aborted) requestError = new GithubRequestError('cancelled', '请求已取消。', null)
      else if (timedOut) requestError = new GithubRequestError('timeout', 'GitHub 请求超时，请重试。', null, true)
      else requestError = new GithubRequestError('network_error', '无法连接 GitHub，请检查网络或跨域访问状态。', null, true)
      lastError = requestError
      if (!requestError.retryable || attempt === MAX_ATTEMPTS - 1) throw requestError
    } finally {
      window.clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
    await abortableDelay(500 * 2 ** attempt, signal)
  }
  throw lastError ?? new GithubRequestError('network_error', '无法连接 GitHub，请检查网络或跨域访问状态。', null, true)
}

function objectValue(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new GithubRequestError('invalid_response', 'GitHub 返回了无法识别的响应。')
  }
  return value as Record<string, unknown>
}

function requiredString(value: Record<string, unknown>, key: string): string {
  const field = value[key]
  if (typeof field !== 'string' || field.length === 0) {
    throw new GithubRequestError('invalid_response', `GitHub 响应缺少 ${key}。`)
  }
  return field
}

function nullableString(value: Record<string, unknown>, key: string): string | null {
  const field = value[key]
  return typeof field === 'string' ? field : null
}

function requiredNumber(value: Record<string, unknown>, key: string): number {
  const field = value[key]
  if (typeof field !== 'number' || !Number.isFinite(field)) {
    throw new GithubRequestError('invalid_response', `GitHub 响应缺少 ${key}。`)
  }
  return field
}

function parseRepo(value: unknown): GithubRepo {
  const row = objectValue(value)
  const owner = objectValue(row.owner)
  const license = row.license === null ? null : objectValue(row.license)
  const fullName = requiredString(row, 'full_name')
  const [ownerName, repoName] = fullName.split('/')
  if (!ownerName || !repoName || fullName !== `${ownerName}/${repoName}`) {
    throw new GithubRequestError('invalid_response', 'GitHub 仓库标识无效。')
  }
  return {
    id: requiredNumber(row, 'id'),
    owner: requiredString(owner, 'login'),
    name: requiredString(row, 'name'),
    fullName,
    url: requiredString(row, 'url'),
    htmlUrl: requiredString(row, 'html_url'),
    description: nullableString(row, 'description'),
    language: nullableString(row, 'language'),
    sizeKb: requiredNumber(row, 'size'),
    stars: requiredNumber(row, 'stargazers_count'),
    defaultBranch: requiredString(row, 'default_branch'),
    license: license === null ? null : nullableString(license, 'spdx_id'),
    private: row.private === true,
    archived: row.archived === true,
    updatedAt: requiredString(row, 'updated_at'),
  }
}

function parseTreeEntry(value: unknown): GithubTreeEntry {
  const row = objectValue(value)
  const type = row.type
  if (type !== 'blob' && type !== 'tree' && type !== 'commit') {
    throw new GithubRequestError('invalid_response', 'GitHub 树包含未知条目类型。')
  }
  return {
    path: requiredString(row, 'path'),
    mode: requiredString(row, 'mode'),
    type,
    ...(typeof row.size === 'number' && Number.isFinite(row.size) ? { size: row.size } : {}),
  }
}

export function parseGithubLink(input: string): GithubLink {
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    throw new GithubRequestError('invalid_link', '请输入完整的 github.com 仓库链接。')
  }
  if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== 'github.com') {
    throw new GithubRequestError('invalid_link', '第一版仅支持 https://github.com/owner/repo 链接。')
  }
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts.length < 2) {
    throw new GithubRequestError('invalid_link', '链接缺少 owner/repo。')
  }
  const [owner, repo, kind, ref, ...pathParts] = parts
  if (!owner || !repo || !/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo)) {
    throw new GithubRequestError('invalid_link', 'owner/repo 名称无效。')
  }
  if (owner === 'features' || owner === 'topics' || owner === 'settings') {
    throw new GithubRequestError('invalid_link', '这不是仓库链接。')
  }
  if (parts.length === 2) return { owner, repo }
  if (kind !== 'tree' && kind !== 'commit' && kind !== 'tag' || !ref) {
    throw new GithubRequestError('invalid_link', '仅支持仓库根目录、tree、tag 或 commit 链接。')
  }
  return {
    owner,
    repo,
    ref: decodeURIComponent(ref),
    ...(pathParts.length > 0 ? { scopeRoot: decodeURIComponent(pathParts.join('/')) } : {}),
  }
}

export async function fetchGithubRepo(owner: string, repo: string, signal?: AbortSignal): Promise<GithubRepo> {
  return parseRepo(await requestJson(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, signal))
}

export async function searchGithubRepositories(filters: SearchFilters): Promise<SearchResult> {
  const query = filters.query.trim()
  if (!query) return { items: [], totalCount: 0, incomplete: false }
  const terms = [query, 'is:public']
  if (filters.language?.trim()) terms.push(`language:${filters.language.trim()}`)
  if (filters.minStars !== undefined) terms.push(`stars:>=${Math.max(0, Math.floor(filters.minStars))}`)
  if (filters.minSizeKb !== undefined) terms.push(`size:>=${Math.max(0, Math.floor(filters.minSizeKb))}`)
  if (filters.maxSizeKb !== undefined) terms.push(`size:<=${Math.max(0, Math.floor(filters.maxSizeKb))}`)
  const cacheKey = JSON.stringify(terms)
  const cached = searchCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return cached.result

  const params = new URLSearchParams({
    q: terms.join(' '),
    sort: 'stars',
    order: 'desc',
    per_page: '20',
    page: '1',
  })
  const payload = objectValue(await requestJson(`/search/repositories?${params.toString()}`, filters.signal))
  if (!Array.isArray(payload.items)) {
    throw new GithubRequestError('invalid_response', 'GitHub 搜索响应缺少结果列表。')
  }
  const result: SearchResult = {
    items: payload.items.map(parseRepo),
    totalCount: typeof payload.total_count === 'number' ? payload.total_count : payload.items.length,
    incomplete: payload.incomplete_results === true,
  }
  searchCache.set(cacheKey, { expiresAt: Date.now() + SEARCH_TTL_MS, result })
  return result
}

export async function resolveGithubCommit(owner: string, repo: string, ref: string, signal?: AbortSignal): Promise<string> {
  const payload = objectValue(await requestJson(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(ref)}`,
    signal,
  ))
  const sha = requiredString(payload, 'sha')
  if (!/^[0-9a-f]{40}$/i.test(sha)) {
    throw new GithubRequestError('invalid_response', 'GitHub 返回的 commit SHA 无效。')
  }
  return sha.toLowerCase()
}

export async function fetchGithubTree(
  owner: string,
  repo: string,
  commit: string,
  signal?: AbortSignal,
): Promise<{ tree: GithubTreeEntry[]; truncated: boolean }> {
  const payload = objectValue(await requestJson(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(commit)}?recursive=1`,
    signal,
    TREE_TIMEOUT_MS,
  ))
  if (!Array.isArray(payload.tree)) {
    throw new GithubRequestError('invalid_response', 'GitHub 树响应缺少条目列表。')
  }
  const truncated = payload.truncated === true
  if (truncated) {
    throw new GithubRequestError('tree_truncated', '仓库文件树被 GitHub 截断，无法保证完整导入；请缩小范围后重试。')
  }
  return { tree: payload.tree.map(parseTreeEntry), truncated }
}

export async function prepareGithubSnapshot(link: GithubLink, signal?: AbortSignal): Promise<GithubSnapshot> {
  const repo = await fetchGithubRepo(link.owner, link.repo, signal)
  const ref = link.ref ?? repo.defaultBranch
  const commit = await resolveGithubCommit(link.owner, link.repo, ref, signal)
  if (repo.private) {
    throw new GithubRequestError('private_repository', '第一版不支持私有 GitHub 仓库。')
  }
  const treeResult = await fetchGithubTree(link.owner, link.repo, commit, signal)
  return { repo, commit, ref, ...treeResult }
}

export function assessGithubCompatibility(repo: GithubRepo): 'supported' | 'unsupported' | 'unknown' {
  if (repo.private) return 'unsupported'
  const language = repo.language?.toLowerCase()
  if (!language) return 'unknown'
  if (['typescript', 'javascript', 'python'].includes(language)) return 'supported'
  return 'unsupported'
}
