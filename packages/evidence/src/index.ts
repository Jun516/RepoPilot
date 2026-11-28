import type { Citation } from '@repopilot/schema'

export interface CitationSource {
  repo: { commit: string }
  files: Array<{ path: string; lineCount: number }>
  source: Record<string, string>
}

export interface EvidenceIssue {
  where: string
  message: string
}

export function checkCitation(cite: Citation, where: string, pack: CitationSource): EvidenceIssue[] {
  const issues: EvidenceIssue[] = []
  const file = pack.files.find((candidate) => candidate.path === cite.path)
  if (!file) {
    issues.push({ where, message: `引用路径不存在: ${cite.path}` })
    return issues
  }
  if (cite.repoVersion !== pack.repo.commit) {
    issues.push({ where, message: `repoVersion 不匹配: ${cite.repoVersion} != ${pack.repo.commit}` })
  }
  if (cite.startLine > cite.endLine) {
    issues.push({ where, message: `行区间倒置: ${cite.startLine}-${cite.endLine}` })
    return issues
  }
  if (cite.endLine > file.lineCount) {
    issues.push({ where, message: `行号越界: ${cite.path}:${cite.endLine} > ${file.lineCount}` })
    return issues
  }
  if (cite.anchor) {
    const lines = pack.source[cite.path]?.split('\n') ?? []
    const span = lines.slice(cite.startLine - 1, cite.endLine).join('\n')
    if (!span.includes(cite.anchor)) {
      issues.push({ where, message: `锚点文本与源码不一致: "${cite.anchor}" @ ${cite.path}:${cite.startLine}-${cite.endLine}` })
    }
  }
  return issues
}
