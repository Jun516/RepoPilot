import type { RepoAnalysisArtifact } from '@repopilot/repository'

export const IMPORT_ARTIFACT_VERSION = 1

export const SUPPORTED_SOURCE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py'] as const
export const SOURCE_CONFIG_FILES = ['package.json', 'tsconfig.json', 'pyproject.toml', 'requirements.txt', 'Cargo.toml', 'go.mod'] as const
export const EXCLUDED_DIRECTORIES = ['.git', 'node_modules', 'dist', 'build', 'coverage', '.next', 'vendor'] as const

export interface ImportFilters {
  maxFileBytes: number
  maxTotalBytes: number
  maxFiles: number
  maxLines: number
  maxRepositoryKb: number
}

// Retained in cache and export hashes; these values no longer gate imports.
export const DEFAULT_IMPORT_FILTERS: ImportFilters = {
  maxFileBytes: 2 * 1024 * 1024,
  maxTotalBytes: 32 * 1024 * 1024,
  maxFiles: 2000,
  maxLines: 50_000,
  maxRepositoryKb: 200_000,
}

export interface GithubRepo {
  id: number
  owner: string
  name: string
  fullName: string
  url: string
  htmlUrl: string
  description: string | null
  language: string | null
  sizeKb: number
  stars: number
  defaultBranch: string
  license: string | null
  private: boolean
  archived: boolean
  updatedAt: string
}

export interface GithubTreeEntry {
  path: string
  mode: string
  type: 'blob' | 'tree' | 'commit'
  size?: number
}

export interface GithubSnapshot {
  repo: GithubRepo
  commit: string
  ref: string
  tree: GithubTreeEntry[]
  truncated: boolean
}

export interface GithubLink {
  owner: string
  repo: string
  ref?: string
  scopeRoot?: string
}

export interface SearchFilters {
  query: string
  language?: string
  minStars?: number
  minSizeKb?: number
  maxSizeKb?: number
  signal?: AbortSignal
}

export interface SearchResult {
  items: GithubRepo[]
  totalCount: number
  incomplete: boolean
}

export interface SourceFile {
  path: string
  source: string
  bytes: number
  contentHash?: string
  etag?: string
}

export type ImportProvider = 'github' | 'local'
export type ImportSeverity = 'blocking' | 'warning' | 'info'
export type PreflightStatus = 'ready' | 'blocked'

export interface PreflightIssue {
  code: string
  severity: ImportSeverity
  message: string
  path?: string
}

export interface FilteredEntry {
  path: string
  bytes: number
  included: boolean
  reason?: string
}

export interface ImportPreflight {
  artifactVersion: typeof IMPORT_ARTIFACT_VERSION
  provider: ImportProvider
  repoKey: string
  repoName: string
  repoUrl: string
  repoVersion: string
  displayVersion: string
  scopeRoot: string
  filterHash: string
  parserConfigHash: string
  scopeHash: string
  reuseKey: string
  status: PreflightStatus
  metadata: {
    description: string | null
    language: string | null
    license: string | null
    defaultBranch: string | null
    repositorySizeKb: number | null
    private: boolean | null
    archived: boolean | null
  }
  compatibility: 'supported' | 'unsupported' | 'unknown'
  candidatePaths: string[]
  entries: FilteredEntry[]
  skipped: FilteredEntry[]
  candidateBytes: number
  candidateLines: number | null
  issues: PreflightIssue[]
  filters: ImportFilters
  localFiles?: SourceFile[]
}

export interface ImportSourceSnapshot {
  artifactVersion: typeof IMPORT_ARTIFACT_VERSION
  provider: ImportProvider
  repoKey: string
  repoName: string
  repoUrl: string
  repoVersion: string
  scopeRoot: string
  scopeHash: string
  reuseKey: string
  files: SourceFile[]
  totalBytes: number
  totalLines: number
  skipped: FilteredEntry[]
  fetchedAt: string
}

export type ImportStage = 'preflight' | 'fetch' | 'filter' | 'parse' | 'structure' | 'semantic' | 'gate' | 'persist'
export type ImportJobStatus = 'queued' | 'running' | 'paused' | 'succeeded' | 'failed' | 'cancelled'
export type ImportUnit = 'files' | 'bytes' | 'unknown'

export interface ImportProgress {
  stage: ImportStage
  status: ImportJobStatus
  unit: ImportUnit
  completed: number
  total: number
  indeterminate: boolean
  elapsedMs: number
  currentPath: string | null
}

export interface ImportJobError {
  code: string
  stage: ImportStage
  message: string
  retryable: boolean
  suggestion: string
}

export interface ImportJobSnapshot {
  jobId: string
  reuseKey: string
  status: ImportJobStatus
  progress: ImportProgress
  completedStages: ImportStage[]
  pendingStages: ImportStage[]
  error: ImportJobError | null
  result: ImportSourceSnapshot | null
  analysis: RepoAnalysisArtifact | null
  checkpoint: {
    completedPaths: string[]
    totalPaths: number
    updatedAt: string
  }
  resumable: boolean
}

export interface ImportJobRequest {
  preflight: ImportPreflight
  sourceFiles?: SourceFile[]
  signal?: AbortSignal
  onUpdate?: (snapshot: ImportJobSnapshot) => void
}

export interface ImportCacheRecord {
  reuseKey: string
  repoVersion: string
  scopeHash: string
  parserConfigHash: string
  filterHash: string
  snapshot: ImportSourceSnapshot
  analysis?: RepoAnalysisArtifact
  savedAt: string
}

export interface ImportCheckpointRecord {
  jobKey: string
  reuseKey: string
  completedPaths: string[]
  updatedAt: string
}

export interface ImportFileCacheRecord {
  cacheKey: string
  reuseKey: string
  file: SourceFile
  savedAt: string
}
