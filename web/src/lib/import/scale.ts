import { countSourceLines } from './preflight'
import type { ImportPreflight, SourceFile } from './types'

export type ImportScaleLevel = 'normal' | 'large' | 'very-large'

export interface ImportScaleEstimate {
  level: ImportScaleLevel
  files: number
  bytes: number
  lines: number | null
  sourceTokens: number
  generationInputTokens: number
  estimatedBatches: number
  estimatedMinutes: number
  reasons: string[]
}

const LARGE = { files: 500, bytes: 8 * 1024 * 1024, lines: 50_000, tokens: 500_000 }
const VERY_LARGE = { files: 2_000, bytes: 32 * 1024 * 1024, lines: 200_000, tokens: 2_000_000 }
const FEATURE_PASSES_PER_MODULE = 4

export function estimateImportScale(preflight: ImportPreflight, files?: SourceFile[]): ImportScaleEstimate {
  const sourceFiles = files ?? preflight.localFiles
  const bytes = sourceFiles
    ? sourceFiles.reduce((sum, file) => sum + file.bytes, 0)
    : preflight.candidateBytes
  const lines = sourceFiles
    ? sourceFiles.reduce((sum, file) => sum + countSourceLines(file.source), 0)
    : preflight.candidateLines
  const sourceCharacters = sourceFiles
    ? sourceFiles.reduce((sum, file) => sum + file.source.length, 0)
    : bytes
  const sourceTokens = Math.ceil(sourceCharacters / 4)
  const generationInputTokens = sourceTokens * FEATURE_PASSES_PER_MODULE
  const moduleCount = new Set(preflight.candidatePaths.map((path) => path.split('/').slice(0, -1).join('/') || '.')).size
  const estimatedBatches = 1 + moduleCount * FEATURE_PASSES_PER_MODULE
  const estimatedMinutes = Math.max(1, Math.ceil(estimatedBatches * 8 / 3 / 60))
  const reasons: string[] = []
  if (preflight.candidatePaths.length > LARGE.files) reasons.push(`文件较多（${preflight.candidatePaths.length.toLocaleString()} 个）`)
  if (bytes > LARGE.bytes) reasons.push(`源码体积较大（${(bytes / (1024 * 1024)).toFixed(1)} MB）`)
  if (lines !== null && lines > LARGE.lines) reasons.push(`源码行数较多（${lines.toLocaleString()} 行）`)
  if (generationInputTokens > LARGE.tokens) reasons.push(`BYOK 粗略输入量较大（约 ${generationInputTokens.toLocaleString()} tokens）`)
  const veryLarge = preflight.candidatePaths.length > VERY_LARGE.files
    || bytes > VERY_LARGE.bytes
    || (lines !== null && lines > VERY_LARGE.lines)
    || generationInputTokens > VERY_LARGE.tokens
  return {
    level: veryLarge ? 'very-large' : reasons.length > 0 ? 'large' : 'normal',
    files: preflight.candidatePaths.length,
    bytes,
    lines,
    sourceTokens,
    generationInputTokens,
    estimatedBatches,
    estimatedMinutes,
    reasons,
  }
}

export function withImportScale(preflight: ImportPreflight, files?: SourceFile[]): ImportPreflight {
  const scale = estimateImportScale(preflight, files)
  const issues = preflight.issues.filter((issue) => issue.code !== 'scale_warning' && (files === undefined || issue.code !== 'line_count_pending'))
  if (scale.level !== 'normal') {
    issues.push({
      code: 'scale_warning',
      severity: 'warning',
      message: `本次规模较大：${scale.reasons.join('；')}。导入本身不收费，但后续 BYOK 生成通常需要更多请求与 token，费用和耗时取决于服务商与模型。`,
    })
  }
  return {
    ...preflight,
    candidateBytes: scale.bytes,
    candidateLines: scale.lines,
    issues,
    status: issues.some((issue) => issue.severity === 'blocking') ? 'blocked' : 'ready',
  }
}
