import type { MasteryState } from '@repopilot/schema'

// @repopilot/mastery（V0.4 A1）：本机学习掌握度纯函数包。
// 确定性、无副作用：禁止 DOM/localStorage/fetch/AI/仓库名特判；不在包内调用 Date.now/Math.random。
// state 对齐冻结 schema 的 MasteryState（type-only import，不修改 schema）。
// 掌握度：无作答 unseen；有作答未达门槛 learning；≥ min(2, 该模块客观题数) 个不同 challengeId 且
// correct/attempts ≥ 2/3 mastered（题量由调用方传入，缺省按 2 的严格口径）；
// 一旦 mastered 后续答错不降级（按 attempts 追加顺序回放，sticky）。错题：每题最近一次结果，错误 pending、正确 resolved，历史不删除。

const MASTERY_RATIO = 2 / 3
const MIN_DISTINCT = 2

export interface ChallengeAttempt {
  challengeId: string
  moduleId: string
  correct: boolean
  answeredAt: number
}

// 调用方按当前 pack 的客观题数量传入（moduleId → 题目数）。
// 题目不足 MIN_DISTINCT 道时不要求 2 个不同 challengeId，否则「每模块 1 题」的工件永远到不了 mastered；
// 正确率门槛与 sticky 语义不变。缺省（未知题量）按严格口径处理。
export type ModuleChallengeCounts = Record<string, number>

function requiredDistinct(available: number | undefined): number {
  if (available === undefined) return MIN_DISTINCT
  return Math.max(1, Math.min(MIN_DISTINCT, available))
}

export interface ModuleProgress {
  moduleId: string
  state: MasteryState
  attempts: number
  correct: number
  distinctChallenges: number
  lastAttemptAt?: number
}

export interface LearningProfile {
  repoId: string
  repoVersion: string
  modules: ModuleProgress[]
  attempts: ChallengeAttempt[]
}

export interface MasterySummary {
  unseen: number
  learning: number
  mastered: number
  total: number
  pendingMistakes: number
}

export interface ModuleRecommendation {
  moduleId: string
  reason: string
}

export function createProfile(repoId: string, repoVersion: string): LearningProfile {
  return { repoId, repoVersion, modules: [], attempts: [] }
}

// 按追加顺序回放某模块的作答，sticky mastered：一旦达到门槛即锁定，后续答错不降级。
function deriveModule(moduleId: string, moduleAttempts: ChallengeAttempt[], availableChallenges?: number): ModuleProgress {
  const need = requiredDistinct(availableChallenges)
  const distinct = new Set<string>()
  let correct = 0
  let mastered = false
  let lastAttemptAt: number | undefined
  for (let i = 0; i < moduleAttempts.length; i += 1) {
    const attempt = moduleAttempts[i]!
    distinct.add(attempt.challengeId)
    if (attempt.correct) correct += 1
    if (lastAttemptAt === undefined || attempt.answeredAt > lastAttemptAt) lastAttemptAt = attempt.answeredAt
    if (!mastered && distinct.size >= need && correct / (i + 1) >= MASTERY_RATIO) mastered = true
  }
  const attempts = moduleAttempts.length
  const state: MasteryState = attempts === 0 ? 'unseen' : mastered ? 'mastered' : 'learning'
  return {
    moduleId,
    state,
    attempts,
    correct,
    distinctChallenges: distinct.size,
    ...(lastAttemptAt !== undefined ? { lastAttemptAt } : {}),
  }
}

function recomputeModules(previous: ModuleProgress[], attempts: ChallengeAttempt[], counts?: ModuleChallengeCounts): ModuleProgress[] {
  const ids = new Set<string>()
  for (const module of previous) ids.add(module.moduleId)
  for (const attempt of attempts) ids.add(attempt.moduleId)
  const result: ModuleProgress[] = []
  for (const id of ids) {
    result.push(deriveModule(id, attempts.filter((a) => a.moduleId === id), counts?.[id]))
  }
  return result
}

// 按当前 pack 的题量重算既有档案：门槛自适应前写入的档案不会停在 learning。
export function recalcProfile(profile: LearningProfile, counts: ModuleChallengeCounts): LearningProfile {
  return { ...profile, modules: recomputeModules(profile.modules, profile.attempts, counts) }
}

// 追加一次客观题作答，返回新档案（不可变）。时间戳与题量由调用方传入。
export function recordAttempt(profile: LearningProfile, attempt: ChallengeAttempt, counts?: ModuleChallengeCounts): LearningProfile {
  const attempts = [...profile.attempts, attempt]
  return { ...profile, attempts, modules: recomputeModules(profile.modules, attempts, counts) }
}

export function getModuleProgress(profile: LearningProfile, moduleId: string): ModuleProgress {
  return profile.modules.find((m) => m.moduleId === moduleId)
    ?? { moduleId, state: 'unseen', attempts: 0, correct: 0, distinctChallenges: 0 }
}

// 每题取最近一次作答（按追加顺序），最近一次错误 = pending。返回 challengeId 列表（首次出现顺序）。
export function getPendingMistakeIds(profile: LearningProfile): string[] {
  const last = new Map<string, boolean>()
  for (const attempt of profile.attempts) last.set(attempt.challengeId, attempt.correct)
  return [...last.entries()].filter(([, correct]) => !correct).map(([id]) => id)
}

export function summarizeMastery(profile: LearningProfile): MasterySummary {
  let unseen = 0
  let learning = 0
  let mastered = 0
  for (const module of profile.modules) {
    if (module.state === 'unseen') unseen += 1
    else if (module.state === 'learning') learning += 1
    else mastered += 1
  }
  return { unseen, learning, mastered, total: profile.modules.length, pendingMistakes: getPendingMistakeIds(profile).length }
}

// 推荐：按调用方传入的 learningPath 模块顺序——优先有 pending 错题的模块，其次第一个 learning，再第一个 unseen；
// 全部 mastered（或路径为空）返回 null。理由只由状态与数量派生。
export function recommendNextModule(profile: LearningProfile, learningPathModuleIds: string[]): ModuleRecommendation | null {
  const progressById = new Map(profile.modules.map((m) => [m.moduleId, m]))
  const lastByChallenge = new Map<string, ChallengeAttempt>()
  for (const attempt of profile.attempts) lastByChallenge.set(attempt.challengeId, attempt)
  const pendingByModule = new Map<string, number>()
  for (const attempt of lastByChallenge.values()) {
    if (!attempt.correct) pendingByModule.set(attempt.moduleId, (pendingByModule.get(attempt.moduleId) ?? 0) + 1)
  }
  const stateOf = (id: string): MasteryState => progressById.get(id)?.state ?? 'unseen'

  for (const id of learningPathModuleIds) {
    const pending = pendingByModule.get(id) ?? 0
    if (pending > 0) return { moduleId: id, reason: `有 ${pending} 道待复习错题` }
  }
  for (const id of learningPathModuleIds) {
    if (stateOf(id) === 'learning') return { moduleId: id, reason: '已学习但未达到掌握门槛' }
  }
  for (const id of learningPathModuleIds) {
    if (stateOf(id) === 'unseen') return { moduleId: id, reason: '学习路径下一步' }
  }
  return null
}