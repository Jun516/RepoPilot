import { create } from 'zustand'
import {
  AnswerKeySchema,
  PublicKnowledgePackSchema,
  type AnswerKey,
  type Citation,
  type PublicKnowledgePack,
} from '@schema'
import { createProfile, recordAttempt, type LearningProfile } from '@repopilot/mastery'
import type { OpenAnswerRecord, OpenSelfAssessment } from './lib/openChallenges'
import {
  clearProfile,
  getOrCreateProfile,
  getStorageStatus,
  saveProfile,
  type StorageStatus,
} from './lib/learning/profileStore'

export type View = 'home' | 'map' | 'demo' | 'source' | 'challenges' | 'ask'
export type MapMode = 'free' | 'guided'

export interface SourceTarget {
  path: string
  startLine?: number
  endLine?: number
  label?: string
  nonce: number
}

export interface AnswerRecord {
  selected: string
  graded: boolean
}

export interface RepoEntry {
  id: string
  github: string
  tag: string
  semantic: string
}

interface AppState {
  loadState: 'loading' | 'ready' | 'error'
  error: string | null
  pack: PublicKnowledgePack | null
  answerKey: AnswerKey | null
  repoId: string
  repos: RepoEntry[]
  view: View
  selectedModuleId: string | null
  hoveredModuleId: string | null
  mapMode: MapMode
  tourStep: number
  replayNonce: number
  sourceTarget: SourceTarget | null
  challengeFilter: string
  answers: Record<string, AnswerRecord>
  // V0.4 A3：错题复习开关（开启后挑战页只显示 pending mistake 题卡）
  reviewOnly: boolean
  // L3 开放题（本地 fixture）：与真实 choice/judge 的 answers 完全隔离，不计入得分与进度环
  openFixtureEnabled: boolean
  openAnswers: Record<string, OpenAnswerRecord>
  mobileFilesOpen: boolean
  // V0.4 本机学习档案：按 repoId@commit 隔离；learningStorage 表示持久化状态（persistent/memory/disabled）
  learningProfile: LearningProfile | null
  learningStorage: StorageStatus
  load: (repoId?: string) => Promise<void>
  switchRepo: (id: string) => void
  setView: (v: View) => void
  selectModule: (id: string | null) => void
  setHovered: (id: string | null) => void
  startTour: () => void
  exitTour: () => void
  gotoStep: (i: number) => void
  nextStep: () => void
  prevStep: () => void
  replay: () => void
  openSource: (t: { path: string; startLine?: number; endLine?: number; label?: string }) => void
  openChallenges: (moduleId?: string) => void
  answer: (challengeId: string, selected: string) => void
  retry: (challengeId: string) => void
  toggleReviewOnly: () => void
  toggleOpenFixture: () => void
  submitOpen: (challengeId: string, text: string) => void
  assessOpen: (challengeId: string, assessment: OpenSelfAssessment) => void
  retryOpen: (challengeId: string) => void
  setMobileFiles: (open: boolean) => void
  clearLearningProfile: () => void
}

export const useApp = create<AppState>((set, get) => ({
  loadState: 'loading',
  error: null,
  pack: null,
  answerKey: null,
  repoId: 'zustand',
  repos: [],
  view: 'home',
  selectedModuleId: null,
  hoveredModuleId: null,
  mapMode: 'free',
  tourStep: 0,
  replayNonce: 0,
  sourceTarget: null,
  challengeFilter: 'all',
  answers: {},
  reviewOnly: false,
  openFixtureEnabled: false,
  openAnswers: {},
  mobileFilesOpen: false,
  learningProfile: null,
  learningStorage: 'persistent',

  load: async (repoId) => {
    const id = repoId ?? get().repoId
    const switching = id !== get().repoId
    set({ loadState: 'loading', error: null, repoId: id })
    try {
      const manifestRes = await fetch('/data/index.json')
      const repos: RepoEntry[] = manifestRes.ok ? ((await manifestRes.json()).repos ?? []) : []
      const [packRes, keyRes] = await Promise.all([
        fetch(`/data/${id}/pack.json`),
        fetch(`/data/${id}/answer-key.json`),
      ])
      if (!packRes.ok || !keyRes.ok) throw new Error(`工件请求失败 (${packRes.status}/${keyRes.status})`)
      const pack = PublicKnowledgePackSchema.parse(await packRes.json())
      const answerKey = AnswerKeySchema.parse(await keyRes.json())
      // 迟到响应守卫：异步期间若已切仓库，放弃本次结果，不污染新仓库。
      if (get().repoId !== id) return
      const learningProfile = getOrCreateProfile(id, pack.repo.commit)
      set({
        pack,
        answerKey,
        repos,
        loadState: 'ready',
        learningProfile,
        learningStorage: getStorageStatus(),
        ...(switching
          ? { answers: {}, openAnswers: {}, selectedModuleId: null, hoveredModuleId: null, mapMode: 'free' as MapMode, tourStep: 0, sourceTarget: null, challengeFilter: 'all', reviewOnly: false, view: 'map' as View }
          : {}),
      })
    } catch (e) {
      set({ loadState: 'error', error: e instanceof Error ? e.message : String(e) })
    }
  },

  switchRepo: (id) => {
    if (id !== get().repoId) void get().load(id)
  },

  setView: (view) => set({ view, mobileFilesOpen: false }),
  selectModule: (selectedModuleId) => set({ selectedModuleId }),
  setHovered: (hoveredModuleId) => set({ hoveredModuleId }),

  startTour: () => set({ mapMode: 'guided', tourStep: 0, selectedModuleId: null, replayNonce: get().replayNonce + 1 }),
  exitTour: () => set({ mapMode: 'free', selectedModuleId: null }),
  gotoStep: (i) => {
    const n = get().pack?.modules.length ?? 0
    if (n === 0) return
    set({ mapMode: 'guided', tourStep: Math.max(0, Math.min(n - 1, i)), selectedModuleId: null, replayNonce: get().replayNonce + 1 })
  },
  nextStep: () => get().gotoStep(get().tourStep + 1),
  prevStep: () => get().gotoStep(get().tourStep - 1),
  replay: () => set({ replayNonce: get().replayNonce + 1 }),

  openSource: (t) =>
    set({
      view: 'source',
      sourceTarget: { ...t, nonce: Date.now() },
      mobileFilesOpen: false,
    }),

  openChallenges: (moduleId) =>
    set({ view: 'challenges', challengeFilter: moduleId ?? 'all' }),

  answer: (challengeId, selected) => {
    const { answers, answerKey, pack, learningProfile, repoId } = get()
    if (!answerKey || answers[challengeId]?.graded) return
    set({ answers: { ...answers, [challengeId]: { selected, graded: true } } })
    // V0.4 A2：客观题首次判分追加一次 attempt（时间戳由调用方传入）；retry 不删历史，开放题不计入。
    const challenge = pack?.challenges.find((c) => c.id === challengeId)
    const key = answerKey[challengeId]
    if (challenge && key && learningProfile) {
      const next = recordAttempt(learningProfile, {
        challengeId,
        moduleId: challenge.moduleId,
        correct: key.answer === selected,
        answeredAt: Date.now(),
      })
      // 写回前再次核对当前仓库，迟到响应不得污染新仓库。
      if (get().repoId === repoId) {
        saveProfile(next)
        set({ learningProfile: next, learningStorage: getStorageStatus() })
      }
    }
  },

  retry: (challengeId) => {
    const { answers } = get()
    const next = { ...answers }
    delete next[challengeId]
    set({ answers: next })
  },

  toggleReviewOnly: () => set({ reviewOnly: !get().reviewOnly }),

  toggleOpenFixture: () => set({ openFixtureEnabled: !get().openFixtureEnabled }),

  submitOpen: (challengeId, text) => {
    const { openAnswers } = get()
    const trimmed = text.trim()
    if (!trimmed || openAnswers[challengeId]?.submitted) return
    set({ openAnswers: { ...openAnswers, [challengeId]: { text: trimmed, submitted: true, selfAssessment: null } } })
  },

  assessOpen: (challengeId, assessment) => {
    const { openAnswers } = get()
    const rec = openAnswers[challengeId]
    if (!rec?.submitted) return
    set({ openAnswers: { ...openAnswers, [challengeId]: { ...rec, selfAssessment: assessment } } })
  },

  retryOpen: (challengeId) => {
    const { openAnswers } = get()
    const next = { ...openAnswers }
    delete next[challengeId]
    set({ openAnswers: next })
  },

  setMobileFiles: (mobileFilesOpen) => set({ mobileFilesOpen }),

  clearLearningProfile: () => {
    const { repoId, pack } = get()
    if (!pack) return
    clearProfile(repoId, pack.repo.commit)
    set({ learningProfile: createProfile(repoId, pack.repo.commit), learningStorage: getStorageStatus() })
  },
}))

export function isCorrect(
  answerKey: AnswerKey | null,
  challengeId: string,
  rec: AnswerRecord | undefined,
): boolean | null {
  if (!answerKey || !rec?.graded) return null
  const key = answerKey[challengeId]
  return key ? key.answer === rec.selected : null
}

export function citationLabel(c: Citation): string {
  const range = c.startLine === c.endLine ? `${c.startLine}` : `${c.startLine}–${c.endLine}`
  return `${c.path}:${range}`
}

export const LAYER_META: Record<string, { label: string; color: string; soft: string }> = {
  core: { label: '核心', color: 'var(--honey-deep)', soft: 'var(--honey-soft)' },
  binding: { label: '绑定适配', color: 'var(--blue)', soft: 'var(--blue-soft)' },
  middleware: { label: '中间件', color: 'var(--violet)', soft: 'var(--violet-soft)' },
  utility: { label: '工具', color: 'var(--teal)', soft: 'var(--teal-soft)' },
}