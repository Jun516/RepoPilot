// V0.3A B5 · 浏览器 Agent 兼容性验证的本地 mock provider。
// OpenAI Chat Completions 兼容（POST /v1/chat/completions + OPTIONS 预检），按请求体 model 字段路由场景。
// 零外网、零真实 Key；仅供 agent-browser-check.mjs 与手动联调使用。
//
// 场景（model 名）：
//   chat         普通聊天流（多段 text delta）
//   single-tool  单工具：先 tool_call(get_architecture)，收到 tool 结果后回最终文本
//   multi-tool   多轮工具：search_symbols → read_source → 最终文本（按 tool 消息数判轮）
//   bad-tool     非法工具参数：read_source startLine>endLine，工具稳定失败后回文本
//   slow         慢速滴字（每 400ms 一段），用于停止/Abort 测试
//   late         2.5s 后才产出最终文本，用于切仓库迟到响应隔离测试
//   stall        首字节延迟 35s，用于单请求 30s 超时测试
//   401 / 429    认证失败 / 限流（带 CORS 头，浏览器可读状态码）
//   no-tools     400，响应体含 tools/function 关键词 → 映射 tools_unsupported
//   context      400，响应体含 maximum context length → 映射 context_overflow
//   （任何 model）请求 tools 含 connection_probe 时走无副作用探针路径，供两级连接测试第二级。
import http from 'node:http'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400',
}

function sseChunk(res, obj) {
  res.write(`data: ${JSON.stringify(obj)}\n\n`)
}
function delta(res, content) {
  sseChunk(res, { id: 'chatcmpl-mock', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content } }] })
}
function toolCall(res, id, name, args) {
  sseChunk(res, { id: 'chatcmpl-mock', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { role: 'assistant', content: null, tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: '' } }] } }] })
  sseChunk(res, { id: 'chatcmpl-mock', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: args } }] } }] })
}
function finish(res, reason) {
  sseChunk(res, { id: 'chatcmpl-mock', object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: reason }] })
  res.write('data: [DONE]\n\n')
  res.end()
}
function beginStream(res) {
  res.writeHead(200, { ...CORS, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
}
function jsonError(res, status, message) {
  res.writeHead(status, { ...CORS, 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ error: { message, type: 'invalid_request_error' } }))
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export function startAgentProvider(port = 8788) {
  const stats = { requests: 0, preflights: 0, byModel: {}, toolMessagesSeen: 0, authPresent: 0, paths: [] }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${port}`)
    if (req.method === 'OPTIONS') {
      stats.preflights += 1
      res.writeHead(204, CORS)
      res.end()
      return
    }
    if (url.pathname === '/stats') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(stats))
      return
    }
    if (url.pathname !== '/v1/chat/completions' || req.method !== 'POST') {
      jsonError(res, 404, 'not found')
      return
    }

    let body = ''
    for await (const chunk of req) body += chunk
    let parsed
    try { parsed = JSON.parse(body) } catch { jsonError(res, 400, 'bad json'); return }

    const model = String(parsed.model ?? '')
    const messages = Array.isArray(parsed.messages) ? parsed.messages : []
    const toolMsgs = messages.filter((m) => m.role === 'tool').length
    stats.requests += 1
    stats.byModel[model] = (stats.byModel[model] ?? 0) + 1
    stats.toolMessagesSeen += toolMsgs
    stats.paths.push(url.pathname)
    if (req.headers.authorization) stats.authPresent += 1

    if (model === '401') return jsonError(res, 401, 'invalid api key')
    if (model === '429') return jsonError(res, 429, 'rate limit exceeded')
    if (model === 'no-tools') return jsonError(res, 400, 'this model does not support tools / function calling')
    if (model === 'context') return jsonError(res, 400, 'maximum context length exceeded for this model')

    // 两级连接测试的第二级：请求携带无副作用探针工具 connection_probe（与 model 名无关）。
    const toolNames = (Array.isArray(parsed.tools) ? parsed.tools : []).map((t) => t?.function?.name)
    if (toolNames.includes('connection_probe')) {
      beginStream(res)
      if (toolMsgs === 0) {
        toolCall(res, 'call_probe', 'connection_probe', '{}')
        finish(res, 'tool_calls')
      } else {
        delta(res, 'OK')
        finish(res, 'stop')
      }
      return
    }

    if (model === 'stall') {
      await sleep(35000)
      beginStream(res)
      delta(res, 'too late')
      finish(res, 'stop')
      return
    }

    // 迟到完成：2.5s 后才产出最终文本；若客户端已 abort（切仓库）则 res.destroyed，不再写入。
    if (model === 'late') {
      await sleep(2500)
      if (res.destroyed) return
      beginStream(res)
      delta(res, '迟到完成')
      finish(res, 'stop')
      return
    }

    if (model === 'slow') {
      beginStream(res)
      for (const piece of ['慢速', '滴字', '输出', '用于', '停止', '测试']) {
        if (res.destroyed) return
        delta(res, piece)
        await sleep(400)
      }
      finish(res, 'stop')
      return
    }

    if (model === 'single-tool') {
      beginStream(res)
      if (toolMsgs === 0) {
        toolCall(res, 'call_arch', 'get_architecture', '{}')
        finish(res, 'tool_calls')
      } else {
        delta(res, '已读取架构。')
        finish(res, 'stop')
      }
      return
    }

    if (model === 'multi-tool') {
      beginStream(res)
      if (toolMsgs === 0) {
        toolCall(res, 'call_sym', 'search_symbols', JSON.stringify({ query: 'create', limit: 3 }))
        finish(res, 'tool_calls')
      } else if (toolMsgs === 1) {
        toolCall(res, 'call_read', 'read_source', JSON.stringify({ path: 'src/vanilla.ts', startLine: 99, endLine: 100 }))
        finish(res, 'tool_calls')
      } else {
        delta(res, '多轮工具完成。')
        finish(res, 'stop')
      }
      return
    }

    if (model === 'bad-tool') {
      beginStream(res)
      if (toolMsgs === 0) {
        toolCall(res, 'call_bad', 'read_source', JSON.stringify({ path: 'src/vanilla.ts', startLine: 99999, endLine: 1 }))
        finish(res, 'tool_calls')
      } else {
        delta(res, '工具参数非法已处理。')
        finish(res, 'stop')
      }
      return
    }

    // 默认 chat
    beginStream(res)
    delta(res, '你好，')
    await sleep(50)
    delta(res, '我是 mock 模型。')
    finish(res, 'stop')
  })

  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      resolve({
        url: `http://127.0.0.1:${port}`,
        stats,
        server,
        close: () => new Promise((r) => server.close(r)),
      })
    })
  })
}

// 独立运行：node scripts/verify/fixtures/agent-provider.mjs [port]
if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.argv[2] ?? 8788)
  startAgentProvider(port).then((p) => console.log(`agent mock provider listening at ${p.url}`))
}