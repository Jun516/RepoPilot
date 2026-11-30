import { z } from 'zod'

const issue = z.object({
  repo: z.string(), moduleOrBatch: z.string(), checkType: z.enum(['a', 'b', 'c']),
  citationLoc: z.string(), reason: z.string(), sourceSnippet: z.string(),
  anchor: z.string().optional(), symbolId: z.string().optional(),
})
export const AuditSidecarSchema = z.object({
  version: z.literal(1), analysisHash: z.string(), repoVersion: z.string(),
  batches: z.array(z.object({
    responseId: z.string(), batchKey: z.string(), moduleId: z.string(),
    slices: z.array(z.object({
      fileId: z.string(), symbolId: z.string(), path: z.string(), start: z.number().int(), end: z.number().int(),
    })),
    issues: z.array(issue),
  })),
})
export type AuditSidecar = z.infer<typeof AuditSidecarSchema>

export function summarizeCandidates(sidecar: AuditSidecar) {
  const issues = sidecar.batches.flatMap(batch => batch.issues.map(row => ({
    ...row, responseId: batch.responseId, batchKey: batch.batchKey,
  })))
  const samples = new Set<string>()
  for (const row of issues) {
    if (row.anchor === '' || (row.reason !== 'anchor_mismatch' && row.checkType !== 'c')) continue
    samples.add(JSON.stringify([row.responseId, row.moduleOrBatch, row.citationLoc]))
  }
  return { issues, denominator: samples.size }
}
