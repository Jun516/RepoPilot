import type { RepoAnalysisArtifact, RepositoryLanguage } from '@repopilot/repository'
import type { StructuralAnalysisInput } from '@repopilot/repository/browser'

type Grammar = 'typescript' | 'tsx' | 'javascript' | 'python'

interface AnalyzeRequest {
  type: 'analyze'
  requestId: string
  input: Omit<StructuralAnalysisInput, 'files' | 'durationMs' | 'memory'>
  files: Array<{ path: string; source: string; bytes: number; contentHash?: string; language: RepositoryLanguage }>
  wasm: Record<Grammar, ArrayBuffer>
  limits: { wallClockMs: number; memoryBytes: number | null }
}

interface PendingRequest {
  resolve: (artifact: RepoAnalysisArtifact) => void
  reject: (error: Error) => void
  timer: number | null
  signal: AbortSignal | undefined
  onProgress: ((completed: number, total: number, currentPath: string | null, elapsedMs: number) => void) | undefined
  signalListener: (() => void) | null
}

export interface RepositoryParserFile {
  path: string
  source: string
  bytes?: number
  contentHash?: string
}

export interface AnalyzeRepositoryOptions {
  input: Omit<StructuralAnalysisInput, 'files' | 'durationMs' | 'memory'>
  files: RepositoryParserFile[]
  signal?: AbortSignal
  onProgress?: (completed: number, total: number, currentPath: string | null, elapsedMs: number) => void
  limits?: { wallClockMs?: number; memoryBytes?: number | null }
}

let worker: Worker | null = null
let workerFailure: Error | null = null
let wasmPromise: Promise<Record<Grammar, ArrayBuffer>> | null = null
let queue: Promise<void> = Promise.resolve()
const pending = new Map<string, PendingRequest>()

function getWorker(): Worker {
  if (worker) return worker
  workerFailure = null
  const instance = new Worker(new URL('../../workers/parser.worker.ts', import.meta.url), { type: 'module' })
  instance.onmessage = (event: MessageEvent) => {
    const message = event.data as {
      type: 'progress' | 'result' | 'error' | 'cancelled'
      requestId: string
      completed?: number
      total?: number
      currentPath?: string | null
      elapsedMs?: number
      artifact?: RepoAnalysisArtifact
      message?: string
    }
    const request = pending.get(message.requestId)
    if (message.type === 'progress') {
      request?.onProgress?.(message.completed ?? 0, message.total ?? 0, message.currentPath ?? null, message.elapsedMs ?? 0)
      return
    }
    if (!request) return
    pending.delete(message.requestId)
    if (request.timer !== null) window.clearTimeout(request.timer)
    request.signal?.removeEventListener('abort', request.signalListener)
    if (message.type === 'result' && message.artifact) request.resolve(message.artifact)
    else if (message.type === 'cancelled') request.reject(new DOMException('结构解析已取消。', 'AbortError'))
    else request.reject(new Error(message.message ?? '结构解析失败。'))
  }
  instance.onerror = (event) => {
    workerFailure = new Error(event.message || '结构解析 Worker 异常。')
    failAll(workerFailure)
    instance.terminate()
    if (worker === instance) worker = null
  }
  worker = instance
  return instance
}

function failAll(error: Error): void {
  for (const [requestId, request] of pending) {
    pending.delete(requestId)
    if (request.timer !== null) window.clearTimeout(request.timer)
    if (request.signalListener) request.signal?.removeEventListener('abort', request.signalListener)
    request.reject(error)
  }
}

async function loadWasm(): Promise<Record<Grammar, ArrayBuffer>> {
  if (!wasmPromise) {
    wasmPromise = (async () => {
      const names: Record<Grammar, string> = {
        typescript: 'tree-sitter-typescript.wasm',
        tsx: 'tree-sitter-tsx.wasm',
        javascript: 'tree-sitter-javascript.wasm',
        python: 'tree-sitter-python.wasm',
      }
      const entries = await Promise.all((Object.entries(names) as Array<[Grammar, string]>).map(async ([grammar, name]) => {
        const response = await fetch(new URL(`/wasm/${name}`, self.location.origin).href)
        if (!response.ok) throw new Error(`WASM 加载失败：${name} (HTTP ${response.status})`)
        return [grammar, await response.arrayBuffer()] as const
      }))
      return Object.fromEntries(entries) as Record<Grammar, ArrayBuffer>
    })().catch((error: unknown) => {
      wasmPromise = null
      throw error
    })
  }
  return wasmPromise
}

export function repositoryLanguage(path: string): RepositoryLanguage {
  const lower = path.toLowerCase()
  if (lower.endsWith('.d.ts')) return 'typescript'
  if (lower.endsWith('.ts')) return 'typescript'
  if (lower.endsWith('.tsx')) return 'tsx'
  if (lower.endsWith('.py')) return 'python'
  if (/\.(js|mjs|cjs|jsx)$/.test(lower)) return 'javascript'
  return 'config'
}

export function analyzeRepositoryStructure(options: AnalyzeRepositoryOptions): Promise<RepoAnalysisArtifact> {
  const requestId = crypto.randomUUID()
  let rejectResult: (error: Error) => void = () => undefined
  const result = new Promise<RepoAnalysisArtifact>((resolve, reject) => {
    rejectResult = reject
    const request: PendingRequest = {
      resolve,
      reject,
      timer: null,
      signal: options.signal,
      onProgress: options.onProgress,
      signalListener: null,
    }
    pending.set(requestId, request)
    if (options.signal) {
      request.signalListener = () => {
        if (!pending.has(requestId)) return
        pending.delete(requestId)
        if (request.timer !== null) window.clearTimeout(request.timer)
        worker?.postMessage({ type: 'cancel', requestId })
        reject(new DOMException('结构解析已取消。', 'AbortError'))
      }
      if (options.signal.aborted) request.signalListener()
      else options.signal.addEventListener('abort', request.signalListener, { once: true })
    }
  })
  const completion = result.then(() => undefined, () => undefined)
  queue = queue.then(async () => {
    if (options.signal?.aborted || !pending.has(requestId)) return
    try {
      if (workerFailure) throw workerFailure
      const instance = getWorker()
      const wasm = await loadWasm()
      if (options.signal?.aborted || !pending.has(requestId)) return
      const wallClockMs = options.limits?.wallClockMs ?? 120_000
      const request = pending.get(requestId)!
      request.timer = window.setTimeout(() => {
        if (!pending.has(requestId)) return
        pending.delete(requestId)
        if (request.signalListener) options.signal?.removeEventListener('abort', request.signalListener)
        instance.postMessage({ type: 'cancel', requestId })
        rejectResult(new Error(`结构解析超过墙钟上限 ${wallClockMs}ms，请缩小分析范围。`))
      }, wallClockMs)
      const totalLines = options.files.reduce((sum, file) => {
        if (!file.source) return sum
        return sum + file.source.split(/\r\n|\n|\r/).length
          - (file.source.endsWith('\n') || file.source.endsWith('\r') ? 1 : 0)
      }, 0)
      if (totalLines > 50_000) throw new Error(`源码行数硬上限为 50,000 行（当前 ${totalLines.toLocaleString()}），未做静默截断。`)
      const payload: AnalyzeRequest = {
        type: 'analyze',
        requestId,
        input: options.input,
        files: options.files.map((file) => ({
          path: file.path,
          source: file.source,
          bytes: file.bytes ?? new TextEncoder().encode(file.source).byteLength,
          ...(file.contentHash ? { contentHash: file.contentHash } : {}),
          language: repositoryLanguage(file.path),
        })),
        wasm,
        limits: { wallClockMs, memoryBytes: options.limits?.memoryBytes ?? 512 * 1024 * 1024 },
      }
      instance.postMessage(payload)
    } catch (error) {
      const request = pending.get(requestId)
      if (!request) return
      pending.delete(requestId)
      if (request.timer !== null) window.clearTimeout(request.timer)
      if (request.signalListener) options.signal?.removeEventListener('abort', request.signalListener)
      request.reject(error instanceof Error ? error : new Error(String(error)))
    }
  }).catch(() => undefined).then(() => completion)
  return result
}

export function terminateRepositoryParser(): void {
  worker?.terminate()
  worker = null
  failAll(new Error('结构解析 Worker 已停止。'))
}
