import type { Citation } from '@schema'
import { validateCitation } from '../askCitations'

// V1.0 QCA-LIVE-1（2026-12-16 用户批准「接通 qca」）：把 AskView 里 F4 的真实传输迁出并接上 UI 入口。
// 同源 Function 路由（functions/app.ts）：/api/repos 免登录；/api/chat/* 与 /api/conversations* 走 requireUser，未登录 401。
// 快照为替换语义（DB 终稿 + 草稿 overlay），重连不重复文本；引用在终态后经详情路由取回。
// 失败只给错误态与重试：绝不自动回退 BYOK，绝不自动重发消耗额度的请求。

const BASE = '/functions/v1/app/api'

export type PlatformMsgStatus = 'streaming' | 'done' | 'interrupted' | 'error'

export interface PlatformCitation {
  cite: Citation
  issues: string[]
}

export interface PlatformMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  status: PlatformMsgStatus
  citations?: PlatformCitation[]
  errorCode?: string
}

export interface PlatformSession {
  id: string
  title: string
  messages: PlatformMessage[]
}

export interface PlatformState {
  repoId: string
  sessions: PlatformSession[]
  activeId: string
  loading: boolean
  needsLogin: boolean
  /** 改名/删除这类会话管理操作的失败文案；null = 无。下一次操作或重载时清除。 */
  actionError: string | null
  /** /api/repos 返回的站点内置工件目录；null = 未取到（按未知处理，不做乐观放行以外的推断）。 */
  catalog: string[] | null
}

let state: PlatformState = { repoId: '', sessions: [], activeId: '', loading: false, needsLogin: false, actionError: null, catalog: null }
let seq = 0
const listeners = new Set<() => void>()
/** key = `<sessionId>:<requestId>`：删除会话时要按会话关掉它自己的 SSE。 */
const live = new Map<string, EventSource>()
const loaded = new Set<string>()

export function subscribePlatform(fn: () => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export function getPlatformSnapshot() {
  return state
}

function emit(patch: Partial<PlatformState>) {
  state = { ...state, ...patch }
  for (const fn of listeners) fn()
}

function patchSession(sessionId: string, patch: (s: PlatformSession) => PlatformSession) {
  emit({ sessions: state.sessions.map((s) => (s.id === sessionId ? patch(s) : s)) })
}

function patchMessage(sessionId: string, messageId: string, patch: (m: PlatformMessage) => PlatformMessage) {
  patchSession(sessionId, (s) => ({ ...s, messages: s.messages.map((m) => (m.id === messageId ? patch(m) : m)) }))
}

const ERROR_TEXT: Record<string, string> = {
  login_required: '请先登录 Qoder 账户，再使用平台问答。',
  chat_not_configured: '站点问答服务尚未就绪：Function 可能未部署或未配置云端 Agent。',
  conversation_busy: '上一条回复仍在进行，请稍候再发送。',
  request_conflict: '该请求与已有消息冲突，请新开会话重试。',
  connection: '无法连接站点问答服务，请确认 Function 已随站点发布。',
  not_found: '站点工件目录里没有这个仓库，平台问答只覆盖内置仓库。',
  invalid_request: '云端 Agent 拒绝了这次请求的内容，请换个问法或新开会话再试。',
  payload_too_large: '问题太长了（单条上限 4000 字），请精简后再发送。',
  forbidden: '站点云端 Agent 拒绝了请求：平台 PAT 权限或站点账户问题，重试无效，需要检查站点后端配置。',
  dispatch_unknown: '上一条回复的结果仍在对账中，请刷新会话确认，不要重复发送。',
  interrupted: '上一条回复被中断（服务端进程可能已重启），请点击重试。',
  service_unavailable: '服务暂时不可用，请点击重试。',
}

export function platformErrorText(code: string | undefined): string {
  const text = code ? ERROR_TEXT[code] : undefined
  return text ?? '服务暂时不可用，请点击重试。'
}

/** 当前仓库是否在平台侧工件目录里；目录未知（null）时不武断拦截，交给服务端错误态。 */
export function platformRepoUnsupported(s: PlatformState): boolean {
  return s.catalog !== null && s.catalog.length > 0 && !s.catalog.includes(s.repoId)
}

interface SnapshotMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  state: string
}

interface SnapshotConversation {
  id: string
  title: string
  state: string
  messages: SnapshotMessage[]
}

function messageStatus(serverState: string): PlatformMsgStatus {
  if (serverState === 'running' || serverState === 'pending') return 'streaming'
  if (serverState === 'failed' || serverState === 'interrupted') return 'error'
  return 'done'
}

/** 快照整体替换消息列表；按 id 保留已取回的 citations，避免闪烁。 */
function applySnapshot(sessionId: string, conv: SnapshotConversation) {
  patchSession(sessionId, (s) => {
    const prev = new Map(s.messages.map((m) => [m.id, m.citations]))
    const messages: PlatformMessage[] = conv.messages.map((m) => ({
      id: m.id,
      role: m.role,
      text: m.text,
      status: messageStatus(m.state),
      ...(prev.get(m.id) ? { citations: prev.get(m.id) } : {}),
      // 官方 snapshot 投影不含错误码，只有 state 可依据：中断与未知失败分开表述，别把「重试无效」写成「请重试」。
      ...(m.state === 'interrupted' ? { errorCode: 'interrupted' }
        : m.state === 'failed' ? { errorCode: 'service_unavailable' }
          : {}),
    }))
    return { ...s, title: conv.title || s.title, messages }
  })
}

function toCitations(raw: unknown, messageId: string): PlatformCitation[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((entry, i) => {
    const c = entry as Partial<Citation>
    if (typeof c.path !== 'string' || typeof c.startLine !== 'number' || typeof c.endLine !== 'number' || typeof c.repoVersion !== 'string') return []
    const cite: Citation = {
      path: c.path,
      startLine: c.startLine,
      endLine: c.endLine,
      repoVersion: c.repoVersion,
      ...(typeof c.anchor === 'string' ? { anchor: c.anchor } : {}),
    }
    return [{ cite, issues: validateCitation(cite, `platform:${messageId}#${i}`) }]
  })
}

async function fetchDetail(sessionId: string): Promise<void> {
  const res = await fetch(`${BASE}/conversations/${sessionId}`, { credentials: 'same-origin' })
  if (res.status === 401) emit({ needsLogin: true })
  if (!res.ok) return
  const data = await res.json() as {
    conversation: { title: string }
    messages: Array<{ id: string; role: 'user' | 'assistant'; content: string; citations: unknown }>
  }
  patchSession(sessionId, (s) => ({
    ...s,
    title: data.conversation.title || s.title,
    messages: data.messages.map((m) => ({
      id: m.id,
      role: m.role,
      text: m.content,
      status: 'done' as PlatformMsgStatus,
      citations: m.role === 'assistant' ? toCitations(m.citations, m.id) : [],
    })),
  }))
}

async function createSession(repoId: string): Promise<PlatformSession | undefined> {
  const res = await fetch(`${BASE}/chat/conversations?repo=${encodeURIComponent(repoId)}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
    body: '{}',
  })
  if (res.status === 401) {
    emit({ needsLogin: true })
    return undefined
  }
  if (!res.ok) return undefined
  const data = await res.json() as { conversation: SnapshotConversation }
  loaded.add(data.conversation.id)
  return { id: data.conversation.id, title: data.conversation.title, messages: [] }
}

export async function loadPlatform(repoId: string): Promise<void> {
  if (state.repoId !== repoId) {
    for (const es of live.values()) es.close()
    live.clear()
  }
  emit({ repoId, loading: true, needsLogin: false, actionError: null })
  let catalog = state.catalog
  try {
    const res = await fetch(`${BASE}/repos`, { credentials: 'same-origin' })
    if (res.ok) {
      const data = await res.json() as { repos?: Array<{ id: string }> }
      catalog = Array.isArray(data.repos) ? data.repos.map((r) => r.id) : null
    }
  } catch {
    // 目录取不到只影响“是否内置仓库”的提示，不猜测结论。
  }
  try {
    const res = await fetch(`${BASE}/conversations?repo=${encodeURIComponent(repoId)}`, { credentials: 'same-origin' })
    if (res.status === 401) {
      emit({ catalog, loading: false, needsLogin: true, sessions: [], activeId: '' })
      return
    }
    if (!res.ok) {
      emit({ catalog, loading: false, sessions: [], activeId: '' })
      return
    }
    const data = await res.json() as { conversations: Array<{ id: string; title: string }> }
    let sessions: PlatformSession[] = data.conversations.map((c) => ({ id: c.id, title: c.title, messages: [] }))
    if (sessions.length === 0) {
      const created = await createSession(repoId)
      if (created) sessions = [created]
    }
    loaded.clear()
    const activeId = sessions[0]?.id ?? ''
    emit({ catalog, loading: false, sessions, activeId })
    if (activeId) {
      loaded.add(activeId)
      await fetchDetail(activeId)
    }
  } catch {
    // 列表加载失败保持空态；发送时给错误态与重试。
    emit({ catalog, loading: false })
  }
}

export function platformNewSession() {
  const repoId = state.repoId
  if (!repoId) return
  void createSession(repoId).then((created) => {
    if (created) emit({ sessions: [...state.sessions, created], activeId: created.id })
  })
}

export function platformSelectSession(id: string) {
  if (state.activeId !== id) emit({ ...state, activeId: id })
  if (!loaded.has(id)) {
    loaded.add(id)
    const session = state.sessions.find((s) => s.id === id)
    if (!session?.messages.some((m) => m.status === 'streaming')) {
      void fetchDetail(id).catch(() => {})
    }
  }
}

// ── PLAT-SESS-1：会话管理（改名 / 硬删除）。
// 失败只给文案并保留原列表，绝不本地假删当成功；服务端 404 例外（记录已不在，列表同步掉）。
const ACTION_TEXT: Record<string, string> = {
  login_required: '登录状态已失效，请重新用 Qoder 账户登录后再操作。',
  not_found: '这条会话已不在站点数据库里（可能刚在别处删过），列表已同步。',
  invalid_input: '标题不能为空，且不超过 200 字。',
  payload_too_large: '标题太长了（上限 200 字）。',
  write_conflict: '这条会话刚被其他操作改动，请刷新页面后重试。',
  lock_busy: '这条会话还有一条回复在进行，等回复结束后再删除。',
  connection: '无法连接站点服务，请稍后重试。',
  service_unavailable: '服务暂时不可用，请稍后重试。',
}

async function mutateSession(id: string, init: RequestInit): Promise<string | undefined> {
  try {
    const res = await fetch(`${BASE}/conversations/${id}`, { ...init, credentials: 'same-origin' })
    if (res.status === 401) {
      emit({ needsLogin: true })
      return 'login_required'
    }
    if (!res.ok) {
      const data = await res.json().catch(() => undefined) as { error?: { code?: string } } | undefined
      return data?.error?.code ?? 'service_unavailable'
    }
    return undefined
  } catch {
    return 'connection'
  }
}

export async function platformRenameSession(id: string, title: string): Promise<boolean> {
  const clean = title.trim().slice(0, 200)
  if (!clean) return false
  emit({ actionError: null })
  const code = await mutateSession(id, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title: clean }),
  })
  if (code) {
    emit({ actionError: ACTION_TEXT[code] ?? '重命名失败，请稍后重试。' })
    return false
  }
  patchSession(id, (s) => ({ ...s, title: clean }))
  return true
}

export async function platformDeleteSession(id: string): Promise<boolean> {
  emit({ actionError: null })
  const wasActive = state.activeId === id
  const rest = state.sessions.filter((s) => s.id !== id)
  const code = await mutateSession(id, { method: 'DELETE' })
  // code=not_found 也按“已不存在”处理：本地列表同样同步掉，不给假失败。
  if (code && code !== 'not_found') {
    emit({ actionError: ACTION_TEXT[code] ?? '删除失败，请稍后重试。' })
    return false
  }
  for (const [key, es] of [...live]) {
    if (key.startsWith(`${id}:`)) {
      es.close()
      live.delete(key)
    }
  }
  loaded.delete(id)
  emit({ sessions: rest, activeId: wasActive ? '' : state.activeId })
  if (rest.length === 0) {
    void createSession(state.repoId).then((created) => {
      if (created) emit({ sessions: [created], activeId: created.id })
    })
  } else if (wasActive) {
    platformSelectSession(rest[0]!.id)
  }
  return true
}

function watch(sessionId: string, requestId: string) {
  const es = new EventSource(`${BASE}/chat/conversations/${sessionId}/events`)
  const key = `${sessionId}:${requestId}`
  live.set(key, es)
  let opened = false

  const onSnapshot = (ev: Event) => {
    opened = true
    try {
      const data = JSON.parse((ev as MessageEvent).data) as { conversation?: SnapshotConversation }
      if (!data.conversation) return
      applySnapshot(sessionId, data.conversation)
      if (['completed', 'failed', 'interrupted'].includes(data.conversation.state)) {
        es.close()
        live.delete(key)
        // 终态后取回引用（官方 snapshot 投影不含 citations）。
        void fetchDetail(sessionId).catch(() => {})
      }
    } catch {
      // 非法帧忽略，不臆造内容
    }
  }
  es.addEventListener('ready', onSnapshot)
  es.addEventListener('snapshot', onSnapshot)
  es.addEventListener('stream-error', () => {
    es.close()
    live.delete(key)
    markLastAssistantError(sessionId, 'service_unavailable')
  })
  es.onerror = () => {
    // 未派发过任何帧 → 错误态 + 重试；已派发 → 交给浏览器原生重连（快照替换不重复）。
    if (!opened) {
      es.close()
      live.delete(key)
      markLastAssistantError(sessionId, 'connection')
    }
  }
}

function markLastAssistantError(sessionId: string, code: string) {
  patchSession(sessionId, (s) => {
    const messages = [...s.messages]
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i]!.role === 'assistant') {
        messages[i] = { ...messages[i]!, status: 'error', errorCode: code }
        return { ...s, messages }
      }
    }
    return { ...s, messages: [...messages, { id: `perr-${++seq}`, role: 'assistant', text: '', status: 'error', errorCode: code }] }
  })
}

async function startRequest(sessionId: string, prompt: string, reuseAssistantId?: string): Promise<void> {
  const requestId = crypto.randomUUID()
  if (reuseAssistantId) {
    patchMessage(sessionId, reuseAssistantId, (m) => ({ ...m, text: '', status: 'streaming', citations: [], errorCode: undefined }))
  } else {
    patchSession(sessionId, (s) => ({
      ...s,
      title: s.messages.length === 0 ? prompt.slice(0, 12) : s.title,
      messages: [...s.messages, { id: `tmp-${requestId}`, role: 'user', text: prompt, status: 'done' }],
    }))
  }
  try {
    const res = await fetch(`${BASE}/chat/conversations/${sessionId}/messages`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'idempotency-key': requestId },
      body: JSON.stringify({ text: prompt }),
    })
    if (res.status === 401) {
      emit({ needsLogin: true })
      markLastAssistantError(sessionId, 'login_required')
      return
    }
    if (!res.ok) {
      const data = await res.json().catch(() => undefined) as { error?: { code?: string } } | undefined
      const code = data?.error?.code ?? 'service_unavailable'
      if (reuseAssistantId) patchMessage(sessionId, reuseAssistantId, (m) => ({ ...m, status: 'error', errorCode: code }))
      else markLastAssistantError(sessionId, code)
      return
    }
    watch(sessionId, requestId)
  } catch {
    if (reuseAssistantId) patchMessage(sessionId, reuseAssistantId, (m) => ({ ...m, status: 'error', errorCode: 'connection' }))
    else markLastAssistantError(sessionId, 'connection')
  }
}

export function platformSend(prompt: string) {
  const sessionId = state.activeId
  if (!sessionId) return
  void startRequest(sessionId, prompt)
}

/** 用户显式重试：以新 requestId 重新 POST，服务端幂等不重复消耗。 */
export function platformRetry(sessionId: string, messageId: string) {
  const session = state.sessions.find((s) => s.id === sessionId)
  if (!session) return
  const idx = session.messages.findIndex((m) => m.id === messageId)
  if (idx < 1) return
  const prompt = session.messages[idx - 1]?.text
  if (!prompt) return
  void startRequest(sessionId, prompt, messageId)
}
