import { createCloudAgentsClient, CloudAgentsError } from '../official/cloud-agents.mjs'
import { readSSE as readSSEOfficial } from '../official/sse.mjs'
import { QcaTransportTimeoutError, type QcaEvent, type QcaTransport } from './qca-session.ts'
import { AppError, fail } from './errors.ts'

// 官方 sse.mjs 零修改；其 JSDoc 未标 signal 参数，这里补结构面（运行时实现本就支持）。
const readSSE = readSSEOfficial as (
  body: ReadableStream<Uint8Array>,
  options?: { maxFrameChars?: number; signal?: AbortSignal },
) => AsyncGenerator<{ event: string; id: string; data: string }>

// 官方 client 的结构面（cloud-agents.mjs 零修改复制，JSDoc 之外的类型在此声明）。
export interface CloudClient {
  request(path: string, options?: { method?: string; body?: unknown; idempotencyKey?: string }): Promise<unknown>
  findResources(kind: string, metadata: Record<string, string>, maxPages?: number): Promise<Array<{ id: string; version?: number }>>
  openStream(sessionId: string, options?: { lastEventId?: string; signal?: AbortSignal }): Promise<{ body: ReadableStream<Uint8Array>; close(): void }>
}

export function createCloudClient(origin: string): CloudClient {
  // getToken 缺省 = 官方 client 内部 Deno.env.get('QODER_PAT')；本仓库不传递、不记录 PAT。
  return createCloudAgentsClient({ origin }) as CloudClient
}

export interface TransportHooks {
  // delta/event_start 不进 L9 环（环只消费 buffered 事件），tee 给浏览器投影。
  onDelta?: (event: Record<string, unknown>) => void
  // buffered 事件旁路：用于推进 session_intent 游标与收集 accepted_event_ids。
  onBuffered?: (event: QcaEvent) => void
}

const SESSION_ID_RE = /^sess_[A-Za-z0-9_-]+$/

function sessionPath(sessionId: string): string {
  if (!SESSION_ID_RE.test(sessionId)) fail('invalid_input', 400)
  return `/api/v1/cloud/sessions/${sessionId}/events`
}

// 认证/配置类失败不可恢复；网络/超时类交给环走历史对账 + 恢复流。
function toRecoverable(error: unknown): unknown {
  if (error instanceof CloudAgentsError) {
    if (['ai_not_configured', 'ai_access_denied', 'ai_request_invalid', 'ai_configuration_invalid'].includes(error.code)) {
      return new AppError(error.code, error.status)
    }
    return new QcaTransportTimeoutError(`QCA transport ${error.code}`)
  }
  if (error instanceof AppError) return error
  return new QcaTransportTimeoutError('QCA SSE 读取中断')
}

export function createRealTransport(cloud: CloudClient, hooks: TransportHooks = {}, interruptSignal?: AbortSignal): QcaTransport {
  return {
    async createSession() {
      // 云会话由 chat-service.ensureSession 在锁内预创建；环总是拿到 sessionId。
      fail('service_unavailable', 503)
    },

    async sendEvents(sessionId, events) {
      await cloud.request(sessionPath(sessionId), { method: 'POST', body: { events } })
    },

    async getHistory(sessionId) {
      const events: QcaEvent[] = []
      let page: string | undefined
      for (let index = 0; index < 20; index++) {
        const result = await cloud.request(
          `${sessionPath(sessionId)}?order=asc&limit=100${page ? `&page=${encodeURIComponent(page)}` : ''}`,
        ) as { data?: unknown; has_more?: unknown; next_page?: unknown }
        if (!Array.isArray(result?.data) || typeof result.has_more !== 'boolean') fail('service_unavailable', 503)
        for (const event of result.data) {
          const record = event as Record<string, unknown>
          if (record && typeof record.id === 'string' && typeof record.type === 'string') {
            events.push(record as QcaEvent)
          }
        }
        if (!result.has_more) return events
        if (typeof result.next_page !== 'string' || !result.next_page) fail('service_unavailable', 503)
        page = result.next_page
      }
      fail('service_unavailable', 503)
    },

    async *streamEvents({ sessionId, afterId, signal }) {
      sessionPath(sessionId)
      // 合并环的超时 signal 与调用方的 interrupt signal；任一 abort 都停上游读取。
      const combined = new AbortController()
      const abort = () => combined.abort()
      for (const source of [signal, interruptSignal]) {
        if (!source) continue
        if (source.aborted) abort()
        else source.addEventListener('abort', abort, { once: true })
      }
      let upstream: { body: ReadableStream<Uint8Array>; close(): void }
      try {
        upstream = await cloud.openStream(sessionId, { lastEventId: afterId, signal: combined.signal })
      } catch (error) {
        throw toRecoverable(error)
      }
      try {
        for await (const frame of readSSE(upstream.body, { signal: combined.signal })) {
          let data: Record<string, unknown>
          try {
            data = JSON.parse(frame.data) as Record<string, unknown>
          } catch {
            continue
          }
          if (data?.type === 'event_delta' || data?.type === 'event_start') {
            hooks.onDelta?.(data)
            continue
          }
          if (typeof data?.id === 'string' && typeof data?.type === 'string') {
            const event = data as QcaEvent
            hooks.onBuffered?.(event)
            // 重编码为 L9 parseSseStream 可消费的 block（id/type 齐备）。
            yield `id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`
          }
        }
      } catch (error) {
        throw toRecoverable(error)
      } finally {
        upstream.close()
        for (const source of [signal, interruptSignal]) source?.removeEventListener('abort', abort)
      }
    },
  }
}