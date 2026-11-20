import { create } from 'zustand'
import {
  AnswerKeySchema,
  PublicKnowledgePackSchema,
  type AnswerKey,
  type Citation,
  type PublicKnowledgePack,
} from '@schema'

export type View = 'map' | 'source' | 'challenges'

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

interface AppState {
  loadState: 'loading' | 'ready' | 'error'
  error: string | null
  pack: PublicKnowledgePack | null
  answerKey: AnswerKey | null
  view: View
  selectedModuleId: string | null
  sourceTarget: SourceTarget | null
  challengeFilter: string
  answers: Record<string, AnswerRecord>
  mobileFilesOpen: boolean
  load: () => Promise<void>
  setView: (v: View) => void
  selectModule: (id: string | null) => void
  openSource: (t: { path: string; startLine?: number; endLine?: number; label?: string }) => void
  openChallenges: (moduleId?: string) => void
  answer: (challengeId: string, selected: string) => void
  retry: (challengeId: string) => void
  setMobileFiles: (open: boolean) => void
}

export const useApp = create<AppState>((set, get) => ({
  loadState: 'loading',
  error: null,
  pack: null,
  answerKey: null,
  view: 'map',
  selectedModuleId: null,
  sourceTarget: null,
  challengeFilter: 'all',
  answers: {},
  mobileFilesOpen: false,

  load: async () => {
    set({ loadState: 'loading', error: null })
    try {
      const [packRes, keyRes] = await Promise.all([
        fetch('/data/pack.json'),
        fetch('/data/answer-key.json'),
      ])
      if (!packRes.ok || !keyRes.ok) throw new Error(`工件请求失败 (${packRes.status}/${keyRes.status})`)
      const pack = PublicKnowledgePackSchema.parse(await packRes.json())
      const answerKey = AnswerKeySchema.parse(await keyRes.json())
      set({ pack, answerKey, loadState: 'ready' })
    } catch (e) {
      set({ loadState: 'error', error: e instanceof Error ? e.message : String(e) })
    }
  },

  setView: (view) => set({ view, mobileFilesOpen: false }),
  selectModule: (selectedModuleId) => set({ selectedModuleId }),

  openSource: (t) =>
    set({
      view: 'source',
      sourceTarget: { ...t, nonce: Date.now() },
      mobileFilesOpen: false,
    }),

  openChallenges: (moduleId) =>
    set({ view: 'challenges', challengeFilter: moduleId ?? 'all' }),

  answer: (challengeId, selected) => {
    const { answers, answerKey } = get()
    if (!answerKey || answers[challengeId]?.graded) return
    set({ answers: { ...answers, [challengeId]: { selected, graded: true } } })
  },

  retry: (challengeId) => {
    const { answers } = get()
    const next = { ...answers }
    delete next[challengeId]
    set({ answers: next })
  },

  setMobileFiles: (mobileFilesOpen) => set({ mobileFilesOpen }),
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
  binding: { label: 'React 绑定', color: 'var(--blue)', soft: 'var(--blue-soft)' },
  middleware: { label: '中间件', color: 'var(--violet)', soft: 'var(--violet-soft)' },
  utility: { label: '工具', color: 'var(--teal)', soft: 'var(--teal-soft)' },
}