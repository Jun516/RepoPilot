import { fetchGithubSources } from './content'
import { sha256Hex } from './preflight'
import { getCachedFiles, getImportSource } from './storage'
import type { ImportPreflight, SourceFile } from './types'

async function verifiedFiles(preflight: ImportPreflight, files: SourceFile[]): Promise<Map<string, SourceFile>> {
  const expectedBytes = new Map(preflight.entries.map((entry) => [entry.path, entry.bytes]))
  const verified = new Map<string, SourceFile>()
  for (const file of files) {
    const expected = expectedBytes.get(file.path)
    if (expected === undefined) continue
    const bytes = new TextEncoder().encode(file.source).byteLength
    if (bytes !== file.bytes || bytes !== expected) continue
    const contentHash = await sha256Hex(file.source)
    if (file.contentHash === contentHash) verified.set(file.path, file)
  }
  return verified
}

export async function inspectGithubImport(input: {
  preflight: ImportPreflight
  signal: AbortSignal
  onProgress?: (completed: number, total: number, currentPath: string | null) => void
}): Promise<SourceFile[]> {
  const [record, cachedFiles] = await Promise.all([
    getImportSource(input.preflight.reuseKey),
    getCachedFiles(input.preflight.reuseKey),
  ])
  const candidates = new Map<string, SourceFile>()
  for (const file of [...(record?.snapshot.files ?? []), ...cachedFiles]) candidates.set(file.path, file)
  const cached = await verifiedFiles(input.preflight, [...candidates.values()])
  const [owner, repo] = input.preflight.repoKey.split('/')
  if (!owner || !repo) throw new Error('GitHub 仓库标识无效。')
  return fetchGithubSources({
    owner,
    repo,
    commit: input.preflight.repoVersion,
    entries: input.preflight.entries,
    cached,
    signal: input.signal,
    concurrency: 8,
    onProgress: input.onProgress,
  })
}
