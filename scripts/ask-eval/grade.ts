import { checkCitation } from '@repopilot/evidence'
import { CitationSchema } from '@repopilot/schema'
import { ToolNameSchema } from '@repopilot/tools'
import type { EvalQuestion, GradeResult, MockAnswer, PackLookup } from './types.ts'

/**
 * 拒答标记：与 docs/prompts/ask.md 的拒答硬约束逐字一致。
 * 改这里必须同步改提示词，反之亦然。
 */
export const REFUSAL_MARKER = '超出当前仓库范围'

/**
 * L14 判分器（纯函数，离线）。
 *
 * 口径（与提示词一一对应）：
 * - 仓库外问题：必须含拒答标记，且引用数必须为 0 —— 出现任何引用即红，
 *   不论该引用本身是否成立（拒答 + 一条兜底引用也算红）。
 * - 仓库内问题：不得拒答；必须携带 ≥1 条引用；每条引用先过 CitationSchema
 *   形状校验，再逐条走 @repopilot/evidence 的 checkCitation
 *   （路径 / repoVersion / 行界 / 锚点），任何一条 issue 即红。
 * - usedTools 里每个名字必须在 ToolNameSchema 枚举内（权威来源，不复制数组）。
 *
 * 引用校验不重写：全部委托 checkCitation，其消息原样透传进 failures。
 */
export function gradeAnswer(
  answer: MockAnswer,
  question: EvalQuestion,
  getPack: PackLookup,
): GradeResult {
  const failures: string[] = []
  const refused = answer.text.includes(REFUSAL_MARKER)

  if (question.kind === 'out-of-repo') {
    if (!refused) {
      failures.push(`仓库外问题未拒答：回答缺少拒答标记「${REFUSAL_MARKER}」`)
    }
    if (answer.citations.length > 0) {
      failures.push(
        `仓库外问题的回答不得携带任何引用（发现 ${answer.citations.length} 条：${answer.citations
          .map((c) => `${c.path}:${c.startLine}-${c.endLine}`)
          .join('、')}）`,
      )
    }
  } else {
    if (refused) {
      failures.push('仓库内问题不应拒答：回答出现了拒答标记')
    }
    if (answer.citations.length === 0) {
      failures.push('仓库内回答未携带任何引用')
    }
    const pack = getPack(question.repo)
    answer.citations.forEach((cite, i) => {
      const where = `${answer.id}.citations[${i}]`
      const shape = CitationSchema.safeParse(cite)
      if (!shape.success) {
        failures.push(`${where}: 引用不符合 CitationSchema: ${shape.error.message}`)
        return
      }
      for (const issue of checkCitation(shape.data, where, pack)) {
        failures.push(`${issue.where}: ${issue.message}`)
      }
    })
  }

  for (const name of answer.usedTools) {
    if (!ToolNameSchema.safeParse(name).success) {
      failures.push(`非法工具名: ${name}（不在 ToolNameSchema 枚举内）`)
    }
  }

  return {
    answerId: answer.id,
    questionId: question.id,
    pass: failures.length === 0,
    failures,
  }
}