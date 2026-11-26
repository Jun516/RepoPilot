// L10 · 本地 mock SSE 服务（零依赖、零联网、零 credits）。
// 契约（TASKS.md L10 / L11，接口归 Qoder，勿自创）：
//   GET /ask?requestId=<id>&prompt=<text>&repo=<repoId> → text/event-stream；
//     12 帧固定脚本切片，帧格式 id: N（从 1 递增）/ event: token / data: {"text":"..."}，间隔 120ms；
//     最后 event: done 携带 {"citations":[...]}（L11 固定引用表，按 repo 参数回放；缺省/未知 repo → 空表）后关闭连接。
//   重连带 Last-Event-ID: N → 不递增 promptsReceived，从 N+1 回放剩余帧，不重新生成。
//   GET /stats → { promptsReceived, connections, reconnects }；reconnects 只统计带 Last-Event-ID 的连接。
//   CORS 白名单只含三个本地前端源；监听固定 127.0.0.1，不监听 0.0.0.0。
// 只回固定脚本：不解析 prompt 内容、不连任何模型、不发起任何出网请求。
// FRAMES / CITATIONS 导出仅供 scripts/verify/ask-check.mjs 作为唯一事实来源做全等断言，不构成 HTTP 接口。
import http from 'node:http'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const FRAMES = [
  '这是本地 mock ',
  '服务的固定脚本回复。',
  '它用于验证流式输出、',
  '断线重连与多会话隔离。',
  '内容不来自任何真实模型，',
  '也不检索仓库源码，',
  '仅用于本地联调。',
  '重连时按 Last-Event-ID ',
  '从断点回放剩余帧，',
  '不会重复发送 prompt。',
  '真实问答由平台侧',
  '在后续版本接入。以下引用为固定示例，点击可跳转对应源码。',
]
export const FULL_TEXT = FRAMES.join('')

// L11 固定引用表（TASKS.md 2026-11-26 逐条对照 artifacts 核实，写死勿改；J7 用服务端 pack 再校一遍）。
// 不带 repoVersion：由前端用当前 pack 的 repo.commit 盖章。mock 只从这张表回放，不读 artifacts。
export const CITATIONS = {
  zustand: [
    { path: 'src/middleware/persist.ts', startLine: 31, endLine: 34, anchor: 'export function createJSONStorage<S, R = unknown>(' },
    { path: 'src/middleware/immer.ts', startLine: 73, endLine: 73, anchor: 'const immerImpl: ImmerImpl = (initializer) => (set, get, store) => {' },
  ],
  httpie: [
    { path: 'httpie/cli/argparser.py', startLine: 138, endLine: 145, anchor: 'class HTTPieArgumentParser(BaseHTTPieArgumentParser):' },
    { path: 'httpie/cli/argtypes.py', startLine: 202, endLine: 210, anchor: 'def parse_format_options(s: str, defaults: Optional[dict]) -> dict:' },
  ],
  fastify: [
    { path: 'lib/decorate.js', startLine: 19, endLine: 34, anchor: 'function decorate (instance, name, fn, dependencies) {' },
    { path: 'lib/error-handler.js', startLine: 30, endLine: 33, anchor: 'function handleError (reply, error, cb) {' },
  ],
}

const HOST = '127.0.0.1'
const PORT = 8787
const INTERVAL_MS = 120
const ALLOWED_ORIGINS = new Set([
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'http://127.0.0.1:4173',
])

const stats = { promptsReceived: 0, connections: 0, reconnects: 0 }
// 只读观测字段（2026-11-26 裁定①授权扩展 /stats）：供 ask-check 的 J2 防空真断言使用。
// 不改帧序/帧数/120ms 间隔/事件名，不新增请求参数或测试钩子。
//   firstConnLastSentId：最近一条「首连」（不带 Last-Event-ID）实际写出的最后一帧 id（仅观测，内核缓冲可能偏大）。
//   firstReconnectLastEventId：本实例首个带 Last-Event-ID 的重连请求携带的 header 原值（只记首次）。
const obs = { firstConnLastSentId: 0, firstReconnectLastEventId: null }

function applyCors(req, res) {
  const origin = req.headers.origin
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://${HOST}:${PORT}`)
  applyCors(req, res)

  // 浏览器重连携带 Last-Event-ID 时可能触发预检，按白名单放行。
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Last-Event-ID, Content-Type')
    res.writeHead(204)
    res.end()
    return
  }

  if (req.method === 'GET' && url.pathname === '/stats') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' })
    res.end(JSON.stringify({ ...stats, firstConnLastSentId: obs.firstConnLastSentId, firstReconnectLastEventId: obs.firstReconnectLastEventId }))
    return
  }

  if (req.method === 'GET' && url.pathname === '/ask') {
    stats.connections++
    const citations = CITATIONS[url.searchParams.get('repo') ?? ''] ?? []
    // 只对「不带 Last-Event-ID」的连接计 prompt 并从头生成帧（2026-11-26 裁定口径）。
    const rawLast = req.headers['last-event-id']
    const last = typeof rawLast === 'string' ? Number.parseInt(rawLast, 10) : NaN
    let next
    let isFirst
    if (Number.isInteger(last) && last >= 0) {
      stats.reconnects++
      if (obs.firstReconnectLastEventId === null) obs.firstReconnectLastEventId = last
      next = last + 1
      isFirst = false
    } else {
      stats.promptsReceived++
      obs.firstConnLastSentId = 0
      next = 1
      isFirst = true
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    })
    let timer = null
    const tick = () => {
      if (next <= FRAMES.length) {
        res.write(`id: ${next}\nevent: token\ndata: ${JSON.stringify({ text: FRAMES[next - 1] })}\n\n`)
        if (isFirst) obs.firstConnLastSentId = next
        next++
        timer = setTimeout(tick, INTERVAL_MS)
      } else {
        res.write(`event: done\ndata: ${JSON.stringify({ citations })}\n\n`)
        res.end()
      }
    }
    timer = setTimeout(tick, INTERVAL_MS)
    req.on('close', () => {
      if (timer) clearTimeout(timer)
    })
    return
  }

  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify({ error: 'not found' }))
})

// 仅作为主模块运行时监听（被 ask-check import FRAMES 时不起服务）。
const invoked = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : ''
if (import.meta.url === invoked) {
  server.listen(PORT, HOST, () => {
    console.log(`[mock-sse] listening http://${HOST}:${PORT} (fixed script, 12 frames, not a real model)`)
  })
}