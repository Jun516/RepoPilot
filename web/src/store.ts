import { create } from 'zustand'
import { CallGraphArtifactSchema } from '@repopilot/callgraph'
import {
  analysisArtifactToLearningRepositoryView,
  applySemanticLayerToLearningRepositoryView,
  presetPackToLearningRepositoryView,
  type LearningRepositoryView,
  type SemanticLayerArtifact,
  ByokPublicPackSchema,
  type ByokPublicPack,
} from '@repopilot/repository'
import { getImportAnalysis } from './lib/import/storage'
import { getSemanticArtifact } from './lib/generation/storage'
import {
  AnswerKeySchema,
  PublicKnowledgePackSchema,
  type AnswerKey,
  type Citation,
  type PublicKnowledgePack,
} from '@schema'
import { createProfile, recalcProfile, recordAttempt, type LearningProfile, type ModuleChallengeCounts } from '@repopilot/mastery'
import type { OpenAnswerRecord, OpenSelfAssessment } from './lib/openChallenges'
import {
  clearProfile,
  getOrCreateProfile,
  getStorageStatus,
  saveProfile,
  type StorageStatus,
} from './lib/learning/profileStore'

export type View = 'home' | 'map' | 'demo' | 'source' | 'challenges' | 'ask' | 'generate'
export type MapMode = 'free' | 'guided'
export type AskViewMode = 'example' | 'byok' | 'qca'

// 跨视图提问种子：模块卡/推荐提问点击后带入问答页。auto=true 表示点击即发起（仅 BYOK 已配置时）。
export interface AskSeed {
  question: string
  mode: AskViewMode
  auto: boolean
  nonce: number
}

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

export type DisplayKnowledgePack = PublicKnowledgePack | ByokPublicPack

// 掌握门槛按当前工件的每模块客观题数自适应；mastery 包保持纯函数，题量由调用方提供。
function challengeCounts(challenges: { moduleId: string }[]): ModuleChallengeCounts {
  const counts: ModuleChallengeCounts = {}
  for (const challenge of challenges) counts[challenge.moduleId] = (counts[challenge.moduleId] ?? 0) + 1
  return counts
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
  pack: DisplayKnowledgePack | null
  repository: LearningRepositoryView | null
  semanticLayer: SemanticLayerArtifact | null
  importReuseKey: string | null
  answerKey: AnswerKey | null
  repoId: string
  repos: RepoEntry[]
  view: View
  selectedModuleId: string | null
  hoveredModuleId: string | null
  mapMode: MapMode
  tourStep: number
  replayNonce: number
  sourceHistory: Omit<SourceTarget, "nonce">[]
  pinnedSource: string | null
  pinSource: (path: string | null) => void
  backSource: () => void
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
  openImport: (reuseKey: string) => Promise<boolean>
  applySemanticLayer: (artifact: SemanticLayerArtifact) => void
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
  askSeed: AskSeed | null
  askQuestion: (question: string, opts?: { mode?: AskViewMode; auto?: boolean }) => void
  clearAskSeed: () => void
  clearLearningProfile: () => void
}

let repositoryRequest = 0

export const useApp = create<AppState>((set, get) => ({
  loadState: 'loading',
  error: null,
  pack: null,
  repository: null,
  semanticLayer: null,
  importReuseKey: null,
  answerKey: null,
  repoId: 'zustand',
  repos: [],
  view: 'home',
  selectedModuleId: null,
  hoveredModuleId: null,
  mapMode: 'free',
  tourStep: 0,
  replayNonce: 0,
  sourceHistory: [],
  pinnedSource: null,
  sourceTarget: null,
  challengeFilter: 'all',
  answers: {},
  reviewOnly: false,
  openFixtureEnabled: false,
  openAnswers: {},
  mobileFilesOpen: false,
  askSeed: null,
  learningProfile: null,
  learningStorage: 'persistent',

  load: async (repoId) => {
    const request = ++repositoryRequest
    const id = repoId ?? get().repoId
    const switching = id !== get().repoId || Boolean(get().repository && !get().pack)
    set({ loadState: 'loading', error: null, repoId: id })
    try {
      const manifestRes = await fetch('/data/index.json')
      const repos: RepoEntry[] = manifestRes.ok ? ((await manifestRes.json()).repos ?? []) : []
      const byok = repos.find((repo) => repo.id === id)?.semantic === 'byok'
      const [packRes, keyRes, callgraphRes] = await Promise.all([
        fetch(`/data/${id}/${byok ? 'byok-pack.json' : 'pack.json'}`),
        fetch(`/data/${id}/answer-key.json`),
        fetch(`/data/${id}/call-graph.json`),
      ])
      if (!packRes.ok || !keyRes.ok) throw new Error(`工件请求失败 (${packRes.status}/${keyRes.status})`)
      const pack: DisplayKnowledgePack = byok
        ? ByokPublicPackSchema.parse(await packRes.json())
        : PublicKnowledgePackSchema.parse(await packRes.json())
      const answerKey = AnswerKeySchema.parse(await keyRes.json())
      let callgraph: unknown
      if (callgraphRes.ok) {
        try {
          const parsed = CallGraphArtifactSchema.safeParse(await callgraphRes.json())
          if (parsed.success && parsed.data.repo.id === pack.repo.name && parsed.data.repo.commit === pack.repo.commit) {
            callgraph = parsed.data
          }
        } catch {
          callgraph = undefined
        }
      }
      if (request !== repositoryRequest || get().repoId !== id) return
      const repository = presetPackToLearningRepositoryView(pack, {
        semantic: pack.generator.semantic,
        callgraph,
      })
      const learningProfile = recalcProfile(getOrCreateProfile(id, repository.repo.version), challengeCounts(pack.challenges))
      set({
        pack,
        repository,
        semanticLayer: null,
        importReuseKey: null,
        answerKey,
        repos,
        loadState: 'ready',
        learningProfile,
        learningStorage: getStorageStatus(),
        ...((switching || get().repository?.repo.version !== repository.repo.version) ? { sourceHistory: [], pinnedSource: null, sourceTarget: null, askSeed: null } : {}),
        ...(switching
          ? { answers: {}, openAnswers: {}, selectedModuleId: null, hoveredModuleId: null, mapMode: 'free' as MapMode, tourStep: 0, sourceTarget: null, challengeFilter: 'all', reviewOnly: false, askSeed: null, view: 'map' as View }
          : {}),
      })
    } catch (e) {
      if (request === repositoryRequest) {
        set({ loadState: 'error', error: e instanceof Error ? e.message : String(e) })
      }
    }
  },

  openImport: async (reuseKey) => {
    const request = ++repositoryRequest
    set({ loadState: 'loading', error: null })
    try {
      const analysis = await getImportAnalysis(reuseKey)
      if (!analysis) throw new Error('未找到该版本与范围的结构工件，请重新导入。')
      if (request !== repositoryRequest) return false
      let semanticLayer: SemanticLayerArtifact | null = null
      try {
        semanticLayer = await getSemanticArtifact(analysis.artifact.analysisHash)
      } catch {
        semanticLayer = null
      }
      if (request !== repositoryRequest) return false
      const repository = analysisArtifactToLearningRepositoryView(analysis.artifact, {
        semantic: null,
        semanticLayer,
      })
      const learningProfile = recalcProfile(getOrCreateProfile(repository.repo.id, repository.repo.version), challengeCounts(repository.challenges ?? []))
      set({
        repoId: repository.repo.id,
        pack: null,
        repository,
        semanticLayer,
        importReuseKey: reuseKey,
        sourceHistory: [],
        pinnedSource: null,
        answerKey: repository.answerKey ?? null,
        loadState: 'ready',
        error: null,
        learningProfile,
        learningStorage: getStorageStatus(),
        answers: {},
        openAnswers: {},
        selectedModuleId: null,
        hoveredModuleId: null,
        mapMode: 'free',
        tourStep: 0,
        sourceTarget: null,
        challengeFilter: 'all',
        reviewOnly: false,
        askSeed: null,
        view: 'map',
      })
      return true
    } catch (e) {
      if (request === repositoryRequest) {
        const message = e instanceof Error ? e.message : String(e)
        const hasCurrentRepository = Boolean(get().repository)
        set({ loadState: hasCurrentRepository ? 'ready' : 'error', error: hasCurrentRepository ? null : message })
        if (hasCurrentRepository) throw e
      }
      return false
    }
  },

  applySemanticLayer: (artifact) => set((state) => {
    if (!state.repository
      || artifact.repoId !== state.repository.repo.id
      || artifact.repoVersion !== state.repository.repo.version
      || artifact.analysisHash !== state.repository.provenance.analysis) return state
    const repository = applySemanticLayerToLearningRepositoryView(state.repository, artifact)
    const challengesChanged = JSON.stringify(repository.challenges ?? []) !== JSON.stringify(state.repository.challenges ?? [])
      || JSON.stringify(repository.answerKey ?? null) !== JSON.stringify(state.answerKey ?? null)
    return {
      repository,
      answerKey: repository.answerKey ?? null,
      semanticLayer: artifact,
      ...(challengesChanged ? { answers: {}, challengeFilter: 'all', reviewOnly: false } : {}),
      selectedModuleId: state.selectedModuleId && (artifact.modules.some((module) => module.id === state.selectedModuleId)
        || artifact.moduleScopes.some((module) => module.id === state.selectedModuleId))
        ? state.selectedModuleId
        : null,
    }
  }),

  switchRepo: (id) => {
    if (id !== get().repoId) void get().load(id)
  },

  setView: (view) => set({ view, mobileFilesOpen: false }),
  selectModule: (selectedModuleId) => set({ selectedModuleId }),
  setHovered: (hoveredModuleId) => set({ hoveredModuleId }),

  startTour: () => set({ mapMode: 'guided', tourStep: 0, selectedModuleId: null, replayNonce: get().replayNonce + 1 }),
  exitTour: () => set({ mapMode: 'free', selectedModuleId: null }),
  gotoStep: (i) => {
    const n = get().pack?.modules.length
      ?? get().repository?.learningPath?.steps.length
      ?? get().repository?.modules?.length
      ?? 0
    if (n === 0) return
    set({ mapMode: 'guided', tourStep: Math.max(0, Math.min(n - 1, i)), selectedModuleId: null, replayNonce: get().replayNonce + 1 })
  },
  nextStep: () => get().gotoStep(get().tourStep + 1),
  prevStep: () => get().gotoStep(get().tourStep - 1),
  replay: () => set({ replayNonce: get().replayNonce + 1 }),

  pinSource: (pinnedSource) => set({ pinnedSource }),
  backSource: () => set(state => {
    const previous = state.sourceHistory.at(-1)
    if (!previous) return state
    return { sourceHistory: state.sourceHistory.slice(0,-1), sourceTarget: { ...previous, nonce: Date.now() }, view: 'source', mobileFilesOpen: false }
  }),
  openSource: (target) => set(state => {
    const defaultPath = state.pack?.source['src/vanilla.ts'] !== undefined ? 'src/vanilla.ts' : state.repository?.files[0]?.path
    const previous: Omit<SourceTarget, "nonce"> | null = state.sourceTarget ?? (state.view === 'source' && defaultPath ? { path:defaultPath } : null)
    const changed = previous && (previous.path !== target.path || previous.startLine !== target.startLine || previous.endLine !== target.endLine)
    return { view:'source', sourceTarget:{ ...target, nonce:Date.now() }, mobileFilesOpen:false,
      sourceHistory: previous && changed ? [...state.sourceHistory,previous] : state.sourceHistory }
  }),

  openChallenges: (moduleId) =>
    set({ view: 'challenges', challengeFilter: moduleId ?? 'all' }),

  answer: (challengeId, selected) => {
    const { answers, answerKey, pack, repository, learningProfile, repoId } = get()
    if (!answerKey || answers[challengeId]?.graded) return
    set({ answers: { ...answers, [challengeId]: { selected, graded: true } } })
    // V0.4 A2：客观题首次判分追加一次 attempt（时间戳由调用方传入）；retry 不删历史，开放题不计入。
    const challenge = pack?.challenges.find((c) => c.id === challengeId)
      ?? repository?.challenges?.find((c) => c.id === challengeId)
    const key = answerKey[challengeId]
    if (challenge && key && learningProfile) {
      const next = recordAttempt(learningProfile, {
        challengeId,
        moduleId: challenge.moduleId,
        correct: key.answer === selected,
        answeredAt: Date.now(),
      }, challengeCounts(pack?.challenges ?? repository?.challenges ?? []))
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

  askQuestion: (question, opts) => {
    const trimmed = question.trim()
    if (!trimmed) return
    set({
      askSeed: { question: trimmed, mode: opts?.mode ?? 'byok', auto: Boolean(opts?.auto), nonce: (get().askSeed?.nonce ?? 0) + 1 },
      view: 'ask',
    })
  },

  clearAskSeed: () => set({ askSeed: null }),

  clearLearningProfile: () => {
    const { repoId, repository } = get()
    if (!repository) return
    clearProfile(repoId, repository.repo.version)
    // 档案归零时一并清掉本次会话的答题卡，否则挑战页仍显示上一轮的已判分勾，与 0% 的环互相矛盾。
    set({
      learningProfile: createProfile(repoId, repository.repo.version),
      learningStorage: getStorageStatus(),
      answers: {},
      openAnswers: {},
      reviewOnly: false,
    })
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