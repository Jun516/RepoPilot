// 服务端可信配置。origin 必须逐字来自 sites.get_context.runtime.cloudAgents.apiOrigin；
// 本轮禁平台调用，留空占位 —— P1 由 CN 会话读取后填入，未配置时 chat 稳定 503。
// 禁止用 Sites 管理 origin（openapi.*）或文档示例顶替。
export const CLOUD_AGENTS_ORIGIN = ''

// 稳定应用作用域：跨重部署不变，不从 Host/访客输入/冷启动随机值派生。
export const APPLICATION_SCOPE = 'repopilot-v03'

// 模型服务端固定（台账既有启用模型）；不随请求变化，保证配置 fingerprint 稳定。
export const MODEL_ID = 'qfmodel'

export const MAX_TOOL_ROUNDS = 8
export const MAX_DURATION_MS = 120_000
export const STREAM_TIMEOUT_MS = 15_000
export const MAX_RECONNECTS = 2

export function cloudAgentsConfigured(): boolean {
  return CLOUD_AGENTS_ORIGIN.startsWith('https://')
}