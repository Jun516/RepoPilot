import { ToolNameSchema, type ToolName } from '@repopilot/tools'
import { sha256Hex } from './db.ts'
import { fail } from './errors.ts'
import { APPLICATION_SCOPE, MODEL_ID } from './server-config.ts'

// __ASK_PROMPT__ 由 scripts/build-functions.mjs 从 docs/prompts/ask.md 注入（唯一权威源，
// 构建期 define 替换；本文件不复制提示词正文，避免漂移）。
declare const __ASK_PROMPT__: string

const OUTPUT_CONTRACT = `

## 输出格式（硬约束）

最终回答必须是单个 JSON 对象，不要输出 JSON 以外的任何文字（可用 \`\`\`json 围栏）：
{"answer": "回答正文", "citations": [{"path": "文件路径", "startLine": 1, "endLine": 10, "repoVersion": "当前工件 commit", "anchor": "可选"}]}

- answer 是给用户看的完整回答；citations 只放工具实际返回且你核实过的引用。
- 拒答时 answer 必须包含固定标记「超出当前仓库范围」，且 citations 为空数组 []。
- 正常回答 citations 至少一条；找不到证据就如实说明，不要编造。`

export const SYSTEM_PROMPT = __ASK_PROMPT__ + OUTPUT_CONTRACT

// input_schema 与冻结 zod 输入契约同形（packages/schema 的六个 *Input）；
// 运行时仍由 L7 工具的 zod safeParse 做权威校验，这里只是给模型的 JSON Schema。
const INPUT_SCHEMAS: Record<ToolName, Record<string, unknown>> = {
  get_module_card: {
    type: 'object',
    properties: { moduleId: { type: 'string', minLength: 1 } },
    required: ['moduleId'],
    additionalProperties: false,
  },
  search_symbols: {
    type: 'object',
    properties: {
      query: { type: 'string', minLength: 1 },
      limit: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
    },
    required: ['query'],
    additionalProperties: false,
  },
  search_code: {
    type: 'object',
    properties: {
      query: { type: 'string', minLength: 1 },
      limit: { type: 'integer', minimum: 1, maximum: 30, default: 10 },
    },
    required: ['query'],
    additionalProperties: false,
  },
  read_source: {
    type: 'object',
    properties: {
      path: { type: 'string', minLength: 1 },
      startLine: { type: 'integer', minimum: 1 },
      endLine: { type: 'integer', minimum: 1 },
    },
    required: ['path', 'startLine', 'endLine'],
    additionalProperties: false,
  },
  get_dependencies: {
    type: 'object',
    properties: {
      path: { type: 'string', minLength: 1 },
      direction: { type: 'string', enum: ['dependents', 'dependencies', 'both'], default: 'both' },
    },
    required: ['path'],
    additionalProperties: false,
  },
  get_architecture: {
    type: 'object',
    properties: {},
    additionalProperties: false,
  },
}

const DESCRIPTIONS: Record<ToolName, string> = {
  get_module_card: '按模块 id 读取既有模块知识卡，并返回入口与关键符号的源码证据。',
  search_symbols: '在 tree-sitter 符号索引中做大小写不敏感的精确/前缀匹配。',
  search_code: '在源码快照中做大小写不敏感的子串检索，返回命中行与上下文。',
  read_source: '按路径与行区间读取源码快照，返回逐行文本。',
  get_dependencies: '按文件路径查询依赖/被依赖边，并尽量给出导入语句证据。',
  get_architecture: '返回模块架构节点与模块级依赖边。',
}

// 工具名权威来源 = ToolNameSchema（全仓库唯一清单），不复制第二份数组。
export const CUSTOM_TOOLS = ToolNameSchema.options.map((name) => ({
  type: 'custom',
  name,
  description: DESCRIPTIONS[name],
  input_schema: INPUT_SCHEMAS[name],
}))

export interface AskDefinitions {
  agent: Record<string, unknown>
  environment: Record<string, unknown>
  fingerprints: Record<string, string>
}

function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  const record = value as Record<string, unknown>
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`).join(',')}}`
}

export async function buildAskDefinitions(): Promise<AskDefinitions> {
  const agent = {
    name: 'repopilot-ask',
    model: MODEL_ID,
    system: SYSTEM_PROMPT,
    tools: CUSTOM_TOOLS,
    metadata: { app: 'repopilot', purpose: 'ask' },
  }
  const environment = {
    name: 'repopilot-ask-env',
    config: { type: 'cloud' },
    metadata: { app: 'repopilot', purpose: 'ask' },
  }
  const fingerprints = {
    'site:agent': await sha256Hex(canonical(agent)),
    'site:environment': await sha256Hex(canonical(environment)),
  }
  return { agent, environment, fingerprints }
}

// 与官方 ensureCloudResources 的 qsites_* 匹配方案一致，probe 才能命中既有资源。
export function resourceMetadata(kind: 'agent' | 'environment', fingerprint: string): Record<string, string> {
  return {
    qsites_scope: APPLICATION_SCOPE,
    qsites_kind: kind === 'agent' ? 'agents' : 'environments',
    qsites_config: fingerprint,
  }
}

export function assertResourceId(kind: 'agent' | 'environment', id: unknown): string {
  const prefix = kind === 'agent' ? 'agent_' : 'env_'
  if (typeof id !== 'string' || !id.startsWith(prefix)) fail('service_unavailable', 503)
  return id
}