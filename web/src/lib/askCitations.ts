import { checkCitation } from '@repopilot/evidence'
import type { Citation } from '@schema'
import { useApp } from '../store'

// 问答引用共享校验/跳转（V0.3A B3）。示例/BYOK/QCA/mock 四路径共用，展示前逐条 checkCitation。

export interface AskCitation {
  cite: Citation
  issues: string[]
}

/** 用当前 pack 校验引用；public pack 缺 answer/explanation，按 source.ts 先例以空 challenges 适配。 */
export function validateCitation(cite: Citation, where: string): string[] {
  const pack = useApp.getState().pack
  if (!pack) return ['当前仓库工件未加载，无法校验引用']
  return checkCitation(cite, where, { ...pack, challenges: [] }).map((i) => i.message)
}

/** 把未知来源（工具证据/示例库）的引用逐条解析并校验；非法形状丢弃，不补造。 */
export function toAskCitations(raw: unknown, where: string): AskCitation[] {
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
    return [{ cite, issues: validateCitation(cite, `${where}#${i}`) }]
  })
}

/** 点击 chip：再校验一次，通过才 openSource；返回是否跳转，失败由调用方就地降级。 */
export function openCitation(cite: Citation, where: string): boolean {
  const issues = validateCitation(cite, where)
  if (issues.length > 0) return false
  useApp.getState().openSource({
    path: cite.path,
    startLine: cite.startLine,
    endLine: cite.endLine,
    label: '引用定位',
  })
  return true
}