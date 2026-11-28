import type { Citation } from '@schema'
import { useApp } from '../store'

// 问答引用共享校验/跳转（V0.3A B3）。示例/BYOK/QCA/mock 四路径共用，展示前逐条 checkCitation。

export interface AskCitation {
  cite: Citation
  issues: string[]
}

/** 用当前规范仓库视图校验引用；预置与导入仓库共用版本、文件和源码边界。 */
export function validateCitation(cite: Citation, _where: string): string[] {
  const repository = useApp.getState().repository
  if (!repository) return ['当前仓库工件未加载，无法校验引用']
  const file = repository.files.find((candidate) => candidate.path === cite.path)
  if (!file) return [`引用路径不存在: ${cite.path}`]
  const issues: string[] = []
  if (cite.repoVersion !== repository.repo.version) {
    issues.push(`repoVersion 不匹配: ${cite.repoVersion} != ${repository.repo.version}`)
  }
  if (!Number.isInteger(cite.startLine) || !Number.isInteger(cite.endLine) || cite.startLine < 1 || cite.endLine < 1) {
    issues.push(`引用行号无效: ${cite.startLine}-${cite.endLine}`)
    return issues
  }
  if (cite.startLine > cite.endLine) {
    issues.push(`行区间倒置: ${cite.startLine}-${cite.endLine}`)
    return issues
  }
  if (cite.endLine > file.lineCount) {
    issues.push(`行号越界: ${cite.path}:${cite.endLine} > ${file.lineCount}`)
  }
  if (cite.anchor) {
    const lines = repository.sourceText[cite.path]?.split('\n') ?? []
    const span = lines.slice(cite.startLine - 1, cite.endLine).join('\n')
    if (!span.includes(cite.anchor)) {
      issues.push(`锚点文本与源码不一致: "${cite.anchor}" @ ${cite.path}:${cite.startLine}-${cite.endLine}`)
    }
  }
  return issues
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