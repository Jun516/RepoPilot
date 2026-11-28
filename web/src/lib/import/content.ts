import { GithubRequestError } from './github'
import { sha256Hex } from './preflight'
import type { FilteredEntry, SourceFile } from './types'

const RAW_ORIGIN = 'https://raw.githubusercontent.com'
const MAX_ATTEMPTS = 3
const REQUEST_TIMEOUT_MS = 20_000

export class ContentRequestError extends Error {
  readonly code: string
  readonly status: number | null
  readonly retryable: boolean

  constructor(code: string, message: string, status: number | null = null, retryable = false) {
    super(message)
    this.name = 'ContentRequestError'
    this.code = code
    this.status = status
    this.retryable = retryable
  }
}

function rawUrl(owner: string, repo: string, commit: string, path: string): string {
  const encodedPath = path.split('/').map(encodeURIComponent).join('/')
  return `${RAW_ORIGIN}/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(commit)}/${encodedPath}`
}

function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new ContentRequestError('cancelled', '获取已取消。'))
      return
    }
    const onAbort = () => {
      window.clearTimeout(timer)
      reject(new ContentRequestError('cancelled', '获取已取消。'))
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

async function fetchRawFile(input: {
  owner: string
  repo: string
  commit: string
  entry: FilteredEntry
  cached?: SourceFile
  signal: AbortSignal
}): Promise<{ file: SourceFile; reused: boolean }> {
  const controller = new AbortController()
  let timedOut = false
  const onAbort = () => controller.abort()
  if (input.signal.aborted) controller.abort()
  else input.signal.addEventListener('abort', onAbort, { once: true })
  const timer = window.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, REQUEST_TIMEOUT_MS)

  try {
    const headers: HeadersInit = { Accept: 'text/plain' }
    if (input.cached?.etag) headers['If-None-Match'] = input.cached.etag
    const response = await fetch(rawUrl(input.owner, input.repo, input.commit, input.entry.path), {
      headers,
      signal: controller.signal,
      cache: 'no-store',
    })
    if (response.status === 304 && input.cached) {
      return { file: input.cached, reused: true }
    }
    if (!response.ok) {
      if (response.status === 404) throw new ContentRequestError('file_not_found', `源码文件不存在：${input.entry.path}`, 404)
      if (response.status === 403 || response.status === 429) throw new ContentRequestError('rate_limited', '源码获取被限流，请稍后重试。', response.status, true)
      if (response.status >= 500) throw new ContentRequestError('raw_unavailable', 'GitHub raw 暂时不可用。', response.status, true)
      throw new ContentRequestError('raw_request_failed', `源码获取失败（HTTP ${response.status}）：${input.entry.path}`, response.status)
    }
    const source = await response.text()
    if (input.signal.aborted) throw new ContentRequestError('cancelled', '获取已取消，迟到响应不会写入。')
    const bytes = new TextEncoder().encode(source).byteLength
    if (bytes !== input.entry.bytes) {
      throw new ContentRequestError('size_changed', `文件 ${input.entry.path} 的实际体积与树清单不一致，已停止导入。`)
    }
    const etag = response.headers.get('etag')
    return {
      file: {
        path: input.entry.path,
        source,
        bytes,
        contentHash: await sha256Hex(source),
        ...(etag ? { etag } : {}),
      },
      reused: false,
    }
  } catch (error) {
    if (error instanceof ContentRequestError) throw error
    if (input.signal.aborted) throw new ContentRequestError('cancelled', '获取已取消。')
    if (timedOut) throw new ContentRequestError('timeout', `文件获取超时：${input.entry.path}`, null, true)
    throw new ContentRequestError('network_error', `无法获取 ${input.entry.path}，请检查网络。`, null, true)
  } finally {
    window.clearTimeout(timer)
    input.signal.removeEventListener('abort', onAbort)
  }
}

async function fetchWithRetry(input: Parameters<typeof fetchRawFile>[0]): Promise<{ file: SourceFile; reused: boolean }> {
  let lastError: ContentRequestError | null = null
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    if (input.signal.aborted) throw new ContentRequestError('cancelled', '获取已取消。')
    try {
      return await fetchRawFile(input)
    } catch (error) {
      if (!(error instanceof ContentRequestError)) throw error
      lastError = error
      if (!error.retryable || attempt === MAX_ATTEMPTS - 1) throw error
      await abortableDelay(250 * 2 ** attempt, input.signal)
    }
  }
  throw lastError ?? new ContentRequestError('network_error', '源码获取失败。')
}

export async function fetchGithubSources(input: {
  owner: string
  repo: string
  commit: string
  entries: FilteredEntry[]
  cached: Map<string, SourceFile>
  signal: AbortSignal
  concurrency?: number
  onProgress?: (completed: number, total: number, currentPath: string | null) => void
  onFile?: (file: SourceFile) => Promise<void>
}): Promise<SourceFile[]> {
  const entries = [...input.entries].sort((a, b) => a.path.localeCompare(b.path))
  const expected = new Set(entries.map((entry) => entry.path))
  const files = new Map<string, SourceFile>()
  for (const [path, file] of input.cached) {
    if (expected.has(path)) files.set(path, file)
  }
  let nextIndex = 0
  let completed = files.size
  input.onProgress?.(completed, entries.length, null)
  const concurrency = Math.max(1, Math.min(8, Math.floor(input.concurrency ?? 8)))

  const worker = async () => {
    while (true) {
      if (input.signal.aborted) throw new ContentRequestError('cancelled', '获取已取消，排队请求不再发出。')
      const entry = entries[nextIndex]
      if (!entry) return
      nextIndex += 1
      if (files.has(entry.path)) continue
      const cached = files.get(entry.path)
      input.onProgress?.(completed, entries.length, entry.path)
      const result = await fetchWithRetry({
        owner: input.owner,
        repo: input.repo,
        commit: input.commit,
        entry,
        signal: input.signal,
        ...(cached ? { cached } : {}),
      })
      if (input.signal.aborted) throw new ContentRequestError('cancelled', '获取已取消，迟到响应不会写入。')
      files.set(entry.path, result.file)
      if (!result.reused) await input.onFile?.(result.file)
      completed += 1
      input.onProgress?.(completed, entries.length, null)
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, entries.length) }, () => worker()))
  return entries.map((entry) => {
    const file = files.get(entry.path)
    if (!file) throw new ContentRequestError('incomplete_result', `文件清单不完整：${entry.path}`)
    return file
  })
}

export function importNetworkHint(error: unknown): string {
  if (error instanceof GithubRequestError || error instanceof ContentRequestError) return error.message
  return error instanceof Error ? error.message : '导入失败。'
}
