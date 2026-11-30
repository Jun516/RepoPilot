import { Language, Parser } from 'web-tree-sitter'
import {
  analyzeParsedRepository,
  type ParsedStructuralFile,
  type StructuralAnalysisInput,
} from '@repopilot/repository/browser'

type Grammar = 'typescript' | 'tsx' | 'javascript' | 'python'

interface AnalyzeRequest {
  type: 'analyze'
  requestId: string
  input: Omit<StructuralAnalysisInput, 'files' | 'durationMs' | 'memory'>
  files: Array<{
    path: string
    source: string
    bytes: number
    contentHash?: string
    language: ParsedStructuralFile['language']
  }>
  wasm: Record<Grammar, ArrayBuffer>
  limits: { wallClockMs: number; memoryBytes: number | null }
}

interface CancelRequest {
  type: 'cancel'
  requestId: string
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<AnalyzeRequest | CancelRequest>) => void) | null
  postMessage: (message: unknown) => void
}

let parserReady: Promise<void> | null = null
let languages: Record<Grammar, Language> | null = null
const parsers = new Map<Grammar, Parser>()
const cancelled = new Set<string>()
let activeRequestId: string | null = null

async function initialize(wasm: Record<Grammar, ArrayBuffer>): Promise<void> {
  if (!parserReady) {
    parserReady = (async () => {
      await Parser.init({ locateFile: () => new URL('/wasm/tree-sitter.wasm', self.location.origin).href })
      languages = {
        typescript: await Language.load(new Uint8Array(wasm.typescript)),
        tsx: await Language.load(new Uint8Array(wasm.tsx)),
        javascript: await Language.load(new Uint8Array(wasm.javascript)),
        python: await Language.load(new Uint8Array(wasm.python)),
      }
    })().catch((error: unknown) => {
      parserReady = null
      throw error
    })
  }
  await parserReady
}

function parserFor(grammar: Grammar): Parser {
  let parser = parsers.get(grammar)
  if (!parser) {
    parser = new Parser()
    parser.setLanguage(languages![grammar])
    parsers.set(grammar, parser)
  }
  return parser
}

async function memoryObservation(): Promise<RepoAnalysisMemory> {
  const measured = performance as Performance & {
    measureUserAgentSpecificMemory?: () => Promise<{ breakdown: Array<{ attribution: string; bytes: number }> }>
  }
  if (typeof measured.measureUserAgentSpecificMemory !== 'function') {
    return { metric: 'unavailable', bytes: null, limitBytes: null, exceeded: false }
  }
  try {
    const result = await measured.measureUserAgentSpecificMemory()
    const bytes = result.breakdown.find((entry) => entry.attribution === 'BrowserJS')?.bytes
      ?? result.breakdown.reduce((sum, entry) => sum + entry.bytes, 0)
    return { metric: 'user-agent-specific-memory', bytes, limitBytes: null, exceeded: false }
  } catch {
    return { metric: 'unavailable', bytes: null, limitBytes: null, exceeded: false }
  }
}

interface RepoAnalysisMemory {
  metric: 'user-agent-specific-memory' | 'unavailable'
  bytes: number | null
  limitBytes: number | null
  exceeded: boolean
}

async function analyze(request: AnalyzeRequest): Promise<void> {
  const startedAt = performance.now()
  const trees: Array<{ tree: ReturnType<Parser['parse']> }> = []
  try {
    await initialize(request.wasm)
    const parsed: ParsedStructuralFile[] = []
    for (let index = 0; index < request.files.length; index += 1) {
      if (cancelled.has(request.requestId)) throw new DOMException('解析已取消。', 'AbortError')
      if (request.limits.wallClockMs > 0 && performance.now() - startedAt > request.limits.wallClockMs) {
        throw new Error(`结构解析超过墙钟上限 ${request.limits.wallClockMs}ms，请缩小分析范围。`)
      }
      const file = request.files[index]!
      let root: ParsedStructuralFile['root'] = null
      if (file.language !== 'config') {
        const tree = parserFor(file.language).parse(file.source)
        if (!tree) throw new Error(`tree-sitter 未返回语法树：${file.path}`)
        trees.push({ tree })
        root = tree.rootNode
      }
      parsed.push({ ...file, root })
      workerScope.postMessage({
        type: 'progress',
        requestId: request.requestId,
        completed: index + 1,
        total: request.files.length,
        currentPath: file.path,
        elapsedMs: Math.round(performance.now() - startedAt),
      })
    }
    const memory = await memoryObservation()
    if (request.limits.memoryBytes !== null && memory.bytes !== null && memory.bytes > request.limits.memoryBytes) {
      throw new Error(`结构解析超过内存上限 ${request.limits.memoryBytes} bytes，请缩小分析范围。`)
    }
    const artifact = await analyzeParsedRepository({
      ...request.input,
      files: parsed,
      durationMs: Math.round(performance.now() - startedAt),
      memory: { ...memory, limitBytes: request.limits.memoryBytes, exceeded: false },
    })
    workerScope.postMessage({ type: 'result', requestId: request.requestId, artifact })
  } catch (error) {
    if (cancelled.has(request.requestId) || (error instanceof DOMException && error.name === 'AbortError')) {
      workerScope.postMessage({ type: 'cancelled', requestId: request.requestId })
    } else {
      workerScope.postMessage({
        type: 'error',
        requestId: request.requestId,
        message: error instanceof Error ? error.message : String(error),
      })
    }
  } finally {
    for (const entry of trees) entry.tree?.delete()
    cancelled.delete(request.requestId)
    if (activeRequestId === request.requestId) activeRequestId = null
  }
}

workerScope.onmessage = (event) => {
  const request = event.data
  if (request.type === 'cancel') {
    cancelled.add(request.requestId)
    return
  }
  if (request.type !== 'analyze') return
  activeRequestId = request.requestId
  void analyze(request)
}
