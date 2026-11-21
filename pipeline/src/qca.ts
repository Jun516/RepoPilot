import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import type { ZodType } from 'zod'

// 账户实测值（ARCHITECTURE §4.2），不使用文档示例兜底
const API_BASE = 'https://api.qoder.com.cn/api/v1/cloud'
const CACHE_DIR = path.resolve(process.cwd(), '.cache')
const RESOURCES_FILE = path.join(CACHE_DIR, 'qca-resources.json')
const USAGE_FILE = path.join(CACHE_DIR, 'qca-usage.json')

export class QcaError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message)
    this.name = 'QcaError'
  }
}

export function gateError(): QcaError {
  return new QcaError(
    'gate_not_confirmed',
    '离线生成需要开发期 QCA 凭证（门控项，尚未确认）。请在 Qoder 控制台「设置 → 个人访问令牌」创建 PAT，' +
      '写入 pipeline/.env 的 QODER_PAT=pt-…（该文件已被 gitignore）。配置完成前管线不会发起任何真实调用。',
  )
}

async function readEnvFile(): Promise<Record<string, string>> {
  try {
    const text = await readFile(path.resolve(process.cwd(), '.env'), 'utf8')
    const out: Record<string, string> = {}
    for (const line of text.split('\n')) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
      if (m && !line.trim().startsWith('#')) out[m[1]!] = m[2]!.replace(/^['"]|['"]$/g, '')
    }
    return out
  } catch {
    return {}
  }
}

export async function getPat(): Promise<string> {
  const env = await readEnvFile()
  const pat = process.env.QODER_PAT ?? env.QODER_PAT
  if (!pat || !pat.startsWith('pt-')) throw gateError()
  return pat
}

export async function hasPat(): Promise<boolean> {
  try {
    await getPat()
    return true
  } catch {
    return false
  }
}

interface ErrorEnvelope {
  type?: string
  request_id?: string
  error?: { type?: string; message?: string }
}

async function api<T>(method: string, pathname: string, body?: unknown): Promise<T> {
  const pat = await getPat()
  let res: Response
  try {
    const init: RequestInit = {
      method,
      headers: {
        Authorization: `Bearer ${pat}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
    }
    if (body !== undefined) init.body = JSON.stringify(body)
    res = await fetch(`${API_BASE}${pathname}`, init)
  } catch (e) {
    throw new QcaError('network', `QCA 网络错误: ${e instanceof Error ? e.message : String(e)}`)
  }
  const text = await res.text()
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new QcaError('bad_response', `QCA 返回非 JSON（HTTP ${res.status}）`)
  }
  if (!res.ok || (json as ErrorEnvelope)?.type === 'error') {
    const env = json as ErrorEnvelope
    throw new QcaError(
      env.error?.type ?? `http_${res.status}`,
      `QCA 错误（HTTP ${res.status}）: ${env.error?.message ?? text.slice(0, 200)}`,
    )
  }
  return json as T
}

export interface QcaModel {
  id: string
  is_enabled: boolean
  price_factor?: number
  max_input_tokens?: number
}

export async function listModels(): Promise<QcaModel[]> {
  const res = await api<{ data: QcaModel[] }>('GET', '/models')
  return res.data
}

export async function pickModel(): Promise<QcaModel> {
  const models = await listModels()
  const enabled = models.filter((m) => m.is_enabled)
  if (enabled.length === 0) throw new QcaError('no_model', 'QCA 目录中没有启用的模型')
  const env = await readEnvFile()
  const wanted = process.env.QCA_MODEL ?? env.QCA_MODEL
  if (wanted) {
    const found = enabled.find((m) => m.id === wanted)
    if (!found) throw new QcaError('model_not_found', `QCA_MODEL=${wanted} 不在启用列表中`)
    return found
  }
  return enabled.sort((a, b) => (a.price_factor ?? 1) - (b.price_factor ?? 1))[0]!
}

const SYSTEM_PROMPT =
  '你是 RepoPilot 离线知识工件生成器。只输出一个 JSON 对象（可用 ```json 围栏），不要输出任何解释性文字。' +
  '所有代码引用必须来自用户提供的源码上下文：路径必须存在，行号必须在文件范围内，anchor 必须逐字摘自对应行区间的源码。'

interface Resources {
  model: string
  systemFingerprint: string
  agentId: string
  agentVersion: number
  environmentId: string
}

async function ensureResources(model: string): Promise<Resources> {
  const fingerprint = createHash('sha256').update(`${model}|${SYSTEM_PROMPT}`).digest('hex').slice(0, 16)
  try {
    const cached = JSON.parse(await readFile(RESOURCES_FILE, 'utf8')) as Resources
    if (cached.model === model && cached.systemFingerprint === fingerprint) return cached
  } catch {
    // 无缓存或缓存损坏 → 重新创建
  }
  const agent = await api<{ id: string; version: number }>('POST', '/agents', {
    name: 'repopilot-artifact-generator',
    model,
    system: SYSTEM_PROMPT,
  })
  const environment = await api<{ id: string }>('POST', '/environments', {
    name: 'repopilot-offline-gen',
  })
  const resources: Resources = {
    model,
    systemFingerprint: fingerprint,
    agentId: agent.id,
    agentVersion: agent.version,
    environmentId: environment.id,
  }
  await mkdir(CACHE_DIR, { recursive: true })
  await writeFile(RESOURCES_FILE, JSON.stringify(resources, null, 2))
  return resources
}

interface ContentBlock {
  type: string
  text?: string
}

interface QcaEvent {
  id: string
  type: string
  content?: ContentBlock[]
  model_credits?: number
  sandbox_runtime_credits?: number
  total_credits?: number
  stop_reason?: { type?: string }
}

export interface SessionUsage {
  model_credits: number
  sandbox_runtime_credits: number
  total_credits: number
}

// 轮询一个已存在的会话直到 idle，返回累计文本与用量快照。
// 用量字段在 session.usage 事件顶层（实测），同时兼容会话详情 usage。
export async function collectSession(
  sessionId: string,
  timeoutMs = 600_000,
): Promise<{ text: string; usage: SessionUsage }> {
  const deadline = Date.now() + timeoutMs
  let afterId: string | undefined
  let text = ''
  let usage: SessionUsage = { model_credits: 0, sandbox_runtime_credits: 0, total_credits: 0 }
  let idle = false
  while (!idle) {
    if (Date.now() > deadline) {
      throw new QcaError('timeout', `QCA 会话超时，session=${sessionId}`)
    }
    const qs = new URLSearchParams({ limit: '100', order: 'asc' })
    if (afterId) qs.set('after_id', afterId)
    const page = await api<{ data: QcaEvent[] }>('GET', `/sessions/${sessionId}/events?${qs}`)
    for (const ev of page.data) {
      afterId = ev.id
      if (ev.type === 'agent.message') {
        for (const block of ev.content ?? []) if (block.type === 'text' && block.text) text += block.text
      } else if (ev.type === 'session.usage') {
        usage = {
          model_credits: ev.model_credits ?? usage.model_credits,
          sandbox_runtime_credits: ev.sandbox_runtime_credits ?? usage.sandbox_runtime_credits,
          total_credits: ev.total_credits ?? usage.total_credits,
        }
      } else if (ev.type === 'session.status_idle') {
        idle = true
      }
    }
    if (!idle) await new Promise((r) => setTimeout(r, 2000))
  }
  return { text, usage }
}

export interface UsageRecord {
  at: string
  purpose: string
  repo: string
  model: string
  sessionId: string
  modelCredits: number
  sandboxCredits: number
  totalCredits: number
}

async function appendUsage(record: UsageRecord): Promise<void> {
  let list: UsageRecord[] = []
  try {
    list = JSON.parse(await readFile(USAGE_FILE, 'utf8')) as UsageRecord[]
  } catch {
    // 首次记录
  }
  list.push(record)
  await mkdir(CACHE_DIR, { recursive: true })
  await writeFile(USAGE_FILE, JSON.stringify(list, null, 2))
}

export function extractJson(text: string): unknown {
  const fence = text.match(/```(?:json)?\s*\n([\s\S]*?)```/)
  const candidate = fence ? fence[1]! : text
  const trimmed = candidate.trim()
  try {
    return JSON.parse(trimmed)
  } catch {
    const start = trimmed.search(/[{[]/)
    const endBrace = trimmed.lastIndexOf('}')
    const endBracket = trimmed.lastIndexOf(']')
    const end = Math.max(endBrace, endBracket)
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1))
    }
    throw new QcaError('no_json', '模型回复中未找到 JSON')
  }
}

export interface GenerateResult<T> {
  data: T
  usage: Omit<UsageRecord, 'at' | 'purpose' | 'repo'>
  sessionId: string
}

export async function generateStructured<T>(
  schema: ZodType<T>,
  prompt: string,
  opts: { purpose: string; repo: string; model?: QcaModel; maxCredits?: string; timeoutMs?: number; resumeSessionId?: string },
): Promise<GenerateResult<T>> {
  const model = opts.model ?? (await pickModel())
  let sessionId: string
  if (opts.resumeSessionId) {
    sessionId = opts.resumeSessionId
  } else {
    const resources = await ensureResources(model.id)
    const session = await api<{ id: string }>('POST', '/sessions', {
      agent: { id: resources.agentId, type: 'agent', version: resources.agentVersion },
      environment_id: resources.environmentId,
      title: `repopilot ${opts.repo} ${opts.purpose}`,
      budget: { type: 'limit', max_credit_cost: opts.maxCredits ?? '5.00' },
    })
    sessionId = session.id
    await api('POST', `/sessions/${sessionId}/events`, {
      events: [{ type: 'user.message', content: [{ type: 'text', text: prompt }] }],
    })
  }

  const { text, usage } = await collectSession(sessionId, opts.timeoutMs ?? 600_000)

  const record: UsageRecord = {
    at: new Date().toISOString(),
    purpose: opts.purpose,
    repo: opts.repo,
    model: model.id,
    sessionId,
    modelCredits: usage.model_credits,
    sandboxCredits: usage.sandbox_runtime_credits,
    totalCredits: usage.total_credits,
  }
  await appendUsage(record)

  let raw: unknown
  try {
    raw = extractJson(text)
  } catch (e) {
    throw new QcaError('no_json', `${opts.purpose}: ${e instanceof Error ? e.message : String(e)}`)
  }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) {
    const detail = parsed.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ')
    throw new QcaError('schema_mismatch', `${opts.purpose} 输出不符合 schema: ${detail}`)
  }
  return {
    data: parsed.data,
    usage: {
      model: model.id,
      sessionId,
      modelCredits: record.modelCredits,
      sandboxCredits: record.sandboxCredits,
      totalCredits: record.totalCredits,
    },
    sessionId,
  }
}