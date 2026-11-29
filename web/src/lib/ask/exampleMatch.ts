import type { Citation } from '@schema'
import type { ExampleConversation } from '../../data/exampleConversations'

// 示例模式推荐提问的本地匹配（V1.0 UI-3）。把推荐问题的文案与当前仓库 curated 示例的
// 每一轮问答做信号比对，命中就复用那一轮的真实答案与引用，模拟连续对话；未命中不编造答案。
// 权重只来自文本信号本身：文件路径 > 标识符 > 中文二元组，避免用同义词表猜语义。

export interface ExampleTurnMatch {
  exampleId: string
  exampleTitle: string
  turnIndex: number
  question: string
  answer: string
  citations: Citation[]
  score: number
}

const GENERIC = new Set([
  'src', 'ts', 'js', 'py', 'the', 'and', 'for', 'with', 'from', 'this', 'that',
  '请', '给出', '附', '引用', '文件', '模块', '什么', '如何', '为什么', '哪个', '哪些',
  '它是', '分别', '各自', '可以', '需要', '一行', '行号', '源码', '证据', '问题',
])

function signals(text: string): Map<string, number> {
  const out = new Map<string, number>()
  const add = (key: string, weight: number) => {
    if (key && !GENERIC.has(key)) out.set(key, Math.max(out.get(key) ?? 0, weight))
  }
  for (const raw of text.match(/[\w./-]+\.[A-Za-z]{1,6}/g) ?? []) {
    const lower = raw.toLowerCase()
    add(lower, 6)
    add(lower.split('/').pop() ?? lower, 5)
  }
  for (const raw of text.match(/[A-Za-z_$][A-Za-z0-9_$]{1,}/g) ?? []) add(raw.toLowerCase(), 4)
  for (const run of text.match(/[一-龥]{2,}/g) ?? []) {
    for (let i = 0; i + 2 <= run.length; i++) add(run.slice(i, i + 2), 1)
  }
  return out
}

// 命中门槛：至少一个路径/标识符级信号（6/5/4 分）再加中文词组重叠，纯话题词相近不算命中。
const MIN_SCORE = 7

export function matchExampleTurn(text: string, examples: ExampleConversation[]): ExampleTurnMatch | null {
  const wanted = signals(text)
  if (wanted.size === 0) return null
  let best: ExampleTurnMatch | undefined
  for (const example of examples) {
    for (let turnIndex = 0; turnIndex < example.turns.length; turnIndex++) {
      const turn = example.turns[turnIndex]
      if (!turn) continue
      const hay = signals([turn.question, turn.answer, ...turn.citations.map((c) => c.path)].join(' '))
      let score = 0
      for (const [key, weight] of wanted) if (hay.has(key)) score += weight
      if (!best || score > best.score) {
        best = {
          exampleId: example.id,
          exampleTitle: example.title,
          turnIndex,
          question: turn.question,
          answer: turn.answer,
          citations: turn.citations,
          score,
        }
      }
    }
  }
  return best && best.score >= MIN_SCORE ? best : null
}
