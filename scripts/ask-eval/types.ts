import type { Citation, RepoKnowledgePack } from '@repopilot/schema'

/** 评测集覆盖的三个真实工件仓库。 */
export type RepoId = 'zustand' | 'httpie' | 'fastify'

/** 工件目录名（短 commit），与 artifacts/<repo>/<dir>/pack.json 对应。 */
export const REPO_ARTIFACT_DIR: Record<RepoId, string> = {
  zustand: '9fed2eb',
  httpie: '2105caa',
  fastify: '0c7413a',
}

/**
 * 人工编写的标准评测问题（L14）。
 * 这是评测集，不是 QCA 产物：每条都显式 fixture:true。
 */
export interface EvalQuestion {
  id: string
  /** 提问时加载的仓库上下文；仓库外问题也挂在某个仓库上下文下提出。 */
  repo: RepoId
  kind: 'in-repo' | 'out-of-repo'
  text: string
  fixture: true
}

/**
 * mock 回答（L14 离线评测专用 fixture，不是 QCA 产物）。
 * 形状只描述「一段回答文本 + 它携带的引用 + 它声称用过的工具」，
 * 与 L9 的 SSE 事件 fixture 无关，不复用 functions/ 下任何文件。
 * expectFailure 仅负例使用：自测要求判分失败原因命中该子串。
 */
export interface MockAnswer {
  id: string
  questionId: string
  text: string
  citations: Citation[]
  usedTools: string[]
  fixture: true
  expectFailure?: string
}

export interface GradeResult {
  answerId: string
  questionId: string
  pass: boolean
  /** 每条失败原因；引用类失败原样透传 checkCitation 的消息。 */
  failures: string[]
}

export type PackLookup = (repo: RepoId) => RepoKnowledgePack