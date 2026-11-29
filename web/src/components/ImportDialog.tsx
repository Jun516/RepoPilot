import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { assessGithubCompatibility, GithubRequestError, parseGithubLink, prepareGithubSnapshot, searchGithubRepositories } from '../lib/import/github'
import { hasActiveImport, startImportJob, type ImportJobController } from '../lib/import/job'
import { localFolderName, pickLocalDirectory, readLocalFileList } from '../lib/import/local'
import { preflightGithub, preflightLocal, scopeOptions } from '../lib/import/preflight'
import { listImportSources } from '../lib/import/storage'
import { restoreRepoPackage, type RepoRestoreResult } from '../lib/import/exportRestore'
import {
  DEFAULT_IMPORT_FILTERS,
  type GithubLink,
  type GithubRepo,
  type GithubSnapshot,
  type ImportFilters,
  type ImportJobSnapshot,
  type ImportPreflight,
  type ImportStage,
  type SearchResult,
  type SourceFile,
} from '../lib/import/types'
import './ImportDialog.css'

type ImportTab = 'search' | 'link' | 'local' | 'restore'

const STAGE_LABEL: Record<ImportStage, string> = {
  preflight: '预检',
  fetch: '获取源码',
  filter: '过滤与校验',
  parse: '语法解析',
  structure: '结构工件',
  semantic: '语义生成',
  gate: '门禁校验',
  persist: '保存到本机',
}

const STATUS_LABEL: Record<ImportJobSnapshot['status'], string> = {
  queued: '排队中',
  running: '进行中',
  paused: '已暂停',
  succeeded: '结构工件已生成',
  failed: '失败',
  cancelled: '已取消',
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败。'
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export interface ImportDialogInitialValues {
  initialTab?: ImportTab
  initialQuery?: string
  initialLink?: string
}

interface ImportDialogProps extends ImportDialogInitialValues {
  onClose: () => void
  onOpen: (reuseKey: string) => Promise<boolean>
  onRestored?: (reuseKey: string) => void
}

export function ImportDialog({ onClose, onOpen, onRestored, initialTab = 'search', initialQuery = '', initialLink = '' }: ImportDialogProps) {
  const [tab, setTab] = useState<ImportTab>(initialTab)
  const [query, setQuery] = useState(initialQuery)
  const [language, setLanguage] = useState('')
  const [minStars, setMinStars] = useState(0)
  const [maxSizeKb, setMaxSizeKb] = useState(100_000)
  const [searchResult, setSearchResult] = useState<SearchResult | null>(null)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [link, setLink] = useState(initialLink)
  const [preflighting, setPreflighting] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<GithubSnapshot | null>(null)
  const [localInput, setLocalInput] = useState<{ name: string; files: SourceFile[] } | null>(null)
  const [availableScopes, setAvailableScopes] = useState<string[]>([])
  const [preflight, setPreflight] = useState<ImportPreflight | null>(null)
  const [maxFileMb, setMaxFileMb] = useState(DEFAULT_IMPORT_FILTERS.maxFileBytes / (1024 * 1024))
  const [maxTotalMb, setMaxTotalMb] = useState(DEFAULT_IMPORT_FILTERS.maxTotalBytes / (1024 * 1024))
  const [maxLines, setMaxLines] = useState(DEFAULT_IMPORT_FILTERS.maxLines)
  const [maxRepositoryMb, setMaxRepositoryMb] = useState(DEFAULT_IMPORT_FILTERS.maxRepositoryKb / 1024)
  const [existing, setExisting] = useState<Awaited<ReturnType<typeof listImportSources>>>([])
  const [job, setJob] = useState<ImportJobSnapshot | null>(null)
  const [opening, setOpening] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [restoreResult, setRestoreResult] = useState<RepoRestoreResult | null>(null)
  const searchAbort = useRef<AbortController | null>(null)
  const preflightAbort = useRef<AbortController | null>(null)
  const preflightToken = useRef(0)
  const jobRef = useRef<ImportJobController | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const restoreInputRef = useRef<HTMLInputElement | null>(null)

  const filters = useMemo<ImportFilters>(() => ({
    maxFileBytes: Math.floor(maxFileMb * 1024 * 1024),
    maxTotalBytes: Math.floor(maxTotalMb * 1024 * 1024),
    maxFiles: DEFAULT_IMPORT_FILTERS.maxFiles,
    maxLines: Math.floor(maxLines),
    maxRepositoryKb: Math.floor(maxRepositoryMb * 1024),
  }), [maxFileMb, maxTotalMb, maxLines, maxRepositoryMb])

  const busy = Boolean(job && (job.status === 'queued' || job.status === 'running')) || restoring
  const sameRepoExisting = existing.filter((record) => record.snapshot.repoKey === preflight?.repoKey)
  const candidateDirectories = useMemo(() => {
    const directories = new Set<string>()
    for (const path of preflight?.candidatePaths ?? []) directories.add(path.split('/').slice(0, -1).join('/') || '.')
    return [...directories].sort((a, b) => a.localeCompare(b))
  }, [preflight])

  const refreshExisting = async () => {
    try {
      setExisting(await listImportSources())
    } catch (error) {
      setActionError(`无法读取本机导入记录：${messageOf(error)}`)
    }
  }

  useEffect(() => {
    void refreshExisting()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        jobRef.current?.cancel()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      searchAbort.current?.abort()
      preflightAbort.current?.abort()
      jobRef.current?.cancel()
    }
  }, [onClose])

  useEffect(() => {
    if (tab !== 'search') return
    if (!query.trim()) {
      setSearchResult(null)
      setSearching(false)
      setSearchError(null)
      return
    }
    const controller = new AbortController()
    searchAbort.current?.abort()
    searchAbort.current = controller
    setSearching(true)
    setSearchError(null)
    const timer = window.setTimeout(() => {
      void searchGithubRepositories({
        query,
        language: language || undefined,
        minStars,
        minSizeKb: 0,
        maxSizeKb,
        signal: controller.signal,
      }).then((result) => {
        if (!controller.signal.aborted) setSearchResult(result)
      }).catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setSearchError(error instanceof GithubRequestError && error.code === 'rate_limited'
            ? 'GitHub 搜索已限流。请等待后重试；已有 5 分钟结果缓存仍可使用。'
            : messageOf(error))
        }
      }).finally(() => {
        if (!controller.signal.aborted) setSearching(false)
      })
    }, 350)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [tab, query, language, minStars, maxSizeKb])

  const resetPreparation = () => {
    preflightToken.current += 1
    searchAbort.current?.abort()
    preflightAbort.current?.abort()
    setSnapshot(null)
    setLocalInput(null)
    setAvailableScopes([])
    setPreflight(null)
    setRestoreResult(null)
    setActionError(null)
  }

  const changeTab = (next: ImportTab) => {
    if (busy) return
    resetPreparation()
    setTab(next)
    setJob(null)
  }

  const prepareGithub = async (target: GithubLink) => {
    const token = ++preflightToken.current
    preflightAbort.current?.abort()
    const controller = new AbortController()
    preflightAbort.current = controller
    setPreflighting(true)
    setActionError(null)
    setJob(null)
    try {
      const nextSnapshot = await prepareGithubSnapshot(target, controller.signal)
      if (token !== preflightToken.current) return
      const rootPreflight = await preflightGithub(nextSnapshot, '', filters)
      const scopes = scopeOptions(rootPreflight)
      const initialScope = target.scopeRoot ?? ''
      const nextPreflight = initialScope ? await preflightGithub(nextSnapshot, initialScope, filters) : rootPreflight
      if (token !== preflightToken.current) return
      setSnapshot(nextSnapshot)
      setAvailableScopes(scopes)
      setPreflight(nextPreflight)
      void refreshExisting()
    } catch (error) {
      if (token === preflightToken.current) setActionError(messageOf(error))
    } finally {
      if (token === preflightToken.current) setPreflighting(false)
    }
  }

  const prepareLocal = async (name: string, files: SourceFile[], scopeRoot = '') => {
    const token = ++preflightToken.current
    setPreflighting(true)
    setActionError(null)
    setJob(null)
    try {
      const rootPreflight = await preflightLocal({ name, files, filters })
      const scopes = scopeOptions(rootPreflight)
      const initialScope = scopeRoot ?? ''
      const nextPreflight = initialScope ? await preflightLocal({ name, files, scopeRoot: initialScope, filters }) : rootPreflight
      if (token !== preflightToken.current) return
      setLocalInput({ name, files })
      setAvailableScopes(scopes)
      setPreflight(nextPreflight)
      void refreshExisting()
    } catch (error) {
      if (token === preflightToken.current) setActionError(messageOf(error))
    } finally {
      if (token === preflightToken.current) setPreflighting(false)
    }
  }

  const changeScope = async (scopeRoot: string) => {
    if (!snapshot && !localInput) return
    const token = ++preflightToken.current
    setPreflighting(true)
    setActionError(null)
    setJob(null)
    try {
      const next = snapshot
        ? await preflightGithub(snapshot, scopeRoot, filters)
        : await preflightLocal({ name: localInput!.name, files: localInput!.files, scopeRoot, filters })
      if (token === preflightToken.current) setPreflight(next)
    } catch (error) {
      if (token === preflightToken.current) setActionError(messageOf(error))
    } finally {
      if (token === preflightToken.current) setPreflighting(false)
    }
  }

  const reprepare = async () => {
    const token = ++preflightToken.current
    setPreflighting(true)
    setActionError(null)
    setJob(null)
    try {
      const next = snapshot
        ? await preflightGithub(snapshot, preflight?.scopeRoot ?? '', filters)
        : localInput
          ? await preflightLocal({ name: localInput.name, files: localInput.files, scopeRoot: preflight?.scopeRoot ?? '', filters })
          : null
      if (token === preflightToken.current && next) setPreflight(next)
    } catch (error) {
      if (token === preflightToken.current) setActionError(messageOf(error))
    } finally {
      if (token === preflightToken.current) setPreflighting(false)
    }
  }

  const submitLink = (event: FormEvent) => {
    event.preventDefault()
    try {
      void prepareGithub(parseGithubLink(link))
    } catch (error) {
      setActionError(messageOf(error))
    }
  }

  const chooseDirectory = async () => {
    setActionError(null)
    try {
      const selected = await pickLocalDirectory(filters.maxTotalBytes)
      await prepareLocal(selected.name, selected.files)
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) setActionError(messageOf(error))
    }
  }

  const chooseFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setActionError(null)
    try {
      const selected = await readLocalFileList(files, filters.maxTotalBytes)
      await prepareLocal(localFolderName(selected), selected)
    } catch (error) {
      setActionError(messageOf(error))
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const chooseRestoreFile = async (files: FileList | null) => {
    const file = files?.[0]
    if (!file) return
    setRestoring(true)
    setActionError(null)
    setRestoreResult(null)
    try {
      const result = await restoreRepoPackage(file)
      setRestoreResult(result)
      await refreshExisting()
      onRestored?.(result.reuseKey)
    } catch (error) {
      setActionError(messageOf(error))
    } finally {
      setRestoring(false)
      if (restoreInputRef.current) restoreInputRef.current.value = ''
    }
  }

  const start = async () => {
    if (!preflight || preflight.status !== 'ready' || busy) return
    setActionError(null)
    try {
      if (hasActiveImport(preflight.reuseKey)) throw new Error('同一仓库版本与范围已有导入任务。')
      const controller = startImportJob({ preflight, onUpdate: setJob })
      jobRef.current = controller
      setJob(controller.getSnapshot())
      const result = await controller.promise
      setJob(result)
      await refreshExisting()
    } catch (error) {
      setActionError(messageOf(error))
    }
  }

  const openRepository = async (reuseKey: string) => {
    setOpening(true)
    setActionError(null)
    try {
      if (await onOpen(reuseKey)) onClose()
      else setActionError('无法打开该导入仓库，请确认本机分析工件仍存在。')
    } catch (error) {
      setActionError(messageOf(error))
    } finally {
      setOpening(false)
    }
  }

  const close = () => {
    jobRef.current?.cancel()
    onClose()
  }

  return createPortal(
    <div className="import-overlay" role="presentation">
      <section className="import-dialog" role="dialog" aria-modal="true" aria-labelledby="import-title">
        <header className="import-header">
          <div>
            <h2 id="import-title">导入开源仓库</h2>
            <p>先预检，再按完整 commit 获取真实源码；不会安装、构建或执行仓库代码。</p>
          </div>
          <button className="import-close" type="button" onClick={close} aria-label="关闭导入窗口">×</button>
        </header>

        <div className="import-mode-note">
          <b>免费结构模式</b> 提供真实源码、符号索引、文件级依赖与结构演示，不伪造语义卡或挑战。
          <b>BYOK 完整模式</b> 由你的 API Key 生成语义内容，质量取决于模型；Key 仅存页面内存。
        </div>

        <div className="import-tabs" role="tablist" aria-label="导入方式">
          <button type="button" role="tab" aria-selected={tab === 'search'} disabled={busy} onClick={() => changeTab('search')}>搜索 GitHub</button>
          <button type="button" role="tab" aria-selected={tab === 'link'} disabled={busy} onClick={() => changeTab('link')}>仓库链接</button>
          <button type="button" role="tab" aria-selected={tab === 'local'} disabled={busy} onClick={() => changeTab('local')}>本地文件夹</button>
          <button type="button" role="tab" aria-selected={tab === 'restore'} disabled={busy} onClick={() => changeTab('restore')}>恢复本机包</button>
        </div>

        <div className="import-body">
          {tab === 'search' && (
            <section className="import-search" role="tabpanel">
              <div className="import-filter-grid">
                <label className="import-field import-query-field">关键词
                  <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="例如：state management" autoFocus />
                </label>
                <label className="import-field">语言
                  <select value={language} onChange={(event) => setLanguage(event.target.value)}>
                    <option value="">全部</option><option value="TypeScript">TypeScript</option><option value="JavaScript">JavaScript</option><option value="Python">Python</option>
                  </select>
                </label>
                <label className="import-field">最低 Stars
                  <input type="number" min={0} value={minStars} onChange={(event) => setMinStars(Number(event.target.value))} />
                </label>
                <label className="import-field">最大仓库体积（GitHub KB）
                  <input type="number" min={1} value={maxSizeKb} onChange={(event) => setMaxSizeKb(Number(event.target.value))} />
                </label>
              </div>
              {searching && <p className="import-hint">正在搜索公共仓库元数据…</p>}
              {searchError && <p className="import-error" role="alert">{searchError}</p>}
              {searchResult && (
                <>
                  <p className="import-hint">找到约 {searchResult.totalCount} 个仓库；仅搜索仓库元数据，不做代码搜索。{searchResult.incomplete && ' GitHub 标记结果不完整。'}</p>
                  <div className="import-results">
                    {searchResult.items.map((repo) => (
                      <SearchResultCard key={repo.id} repo={repo} disabled={preflighting || busy} onSelect={() => void prepareGithub({ owner: repo.owner, repo: repo.name })} />
                    ))}
                    {searchResult.items.length === 0 && <div className="import-empty">没有符合筛选条件的公共仓库。</div>}
                  </div>
                </>
              )}
            </section>
          )}

          {tab === 'link' && (
            <section className="import-link" role="tabpanel">
              <form onSubmit={submitLink} className="import-link-form">
                <label className="import-field">GitHub 仓库链接
                  <input value={link} onChange={(event) => setLink(event.target.value)} placeholder="https://github.com/owner/repo 或 /tree/tag/subdirectory" required />
                </label>
                <button className="btn btn-primary" type="submit" disabled={preflighting || busy}>解析并预检</button>
              </form>
              <p className="import-hint">支持仓库根目录、tree、tag、commit 路径。分支/tag 会先锁定完整 commit；私有仓库不支持。含斜杠的分支名请使用仓库根目录后手动选择范围。</p>
            </section>
          )}

          {tab === 'local' && (
            <section className="import-local" role="tabpanel">
              <div className="import-local-actions">
                <button className="btn btn-primary" type="button" disabled={preflighting || busy} onClick={() => void chooseDirectory()}>使用目录选择器</button>
                <button className="btn" type="button" disabled={preflighting || busy} onClick={() => fileInputRef.current?.click()}>选择本地文件夹</button>
                <input
                  ref={fileInputRef}
                  className="import-file-input"
                  type="file"
                  multiple
                  onChange={(event) => void chooseFiles(event.target.files)}
                  {...{ webkitdirectory: '', directory: '' }}
                />
              </div>
              <p className="import-hint">本地文件夹与 GitHub 使用同一扩展名、目录排除、单文件/总体积和 50,000 行规则。无 Git commit 时按确定性内容哈希判重；不会上传文件。</p>
            </section>
          )}

          {tab === 'restore' && (
            <section className="import-restore" role="tabpanel">
              <div className="import-local-actions">
                <button className="btn btn-primary" type="button" disabled={restoring} onClick={() => restoreInputRef.current?.click()}>选择本机仓库包 JSON</button>
                <input
                  ref={restoreInputRef}
                  className="import-file-input"
                  type="file"
                  accept="application/json,.json"
                  onChange={(event) => void chooseRestoreFile(event.target.files)}
                />
              </div>
              <p className="import-hint">仅恢复 RepoPilot 导出的仓库包。写入前会校验工件结构、repoVersion、scopeHash、reuseKey、analysisHash 与语义引用；未来版本、损坏包或哈希不一致会被拒绝。已有健康记录不会被覆盖。</p>
              <p className="import-hint">仓库包只包含源码快照、结构分析和可选语义层，不包含 API Key、供应商配置或问答历史；恢复过程不访问网络。</p>
              {restoreResult && (
                <div className="import-success">
                  <b>本机仓库包已恢复</b>
                  <span>{restoreResult.repoName} · {restoreResult.repoVersion.slice(0, 12)} · {restoreResult.scopeRoot || '整个仓库'}</span>
                  <span>{restoreResult.semanticRestored ? '结构分析与语义层均已恢复。' : '结构分析已恢复；语义层未包含在包中。'}</span>
                  <button className="btn btn-primary" type="button" disabled={opening} onClick={() => void openRepository(restoreResult.reuseKey)}>打开学习</button>
                </div>
              )}
            </section>
          )}

          {preflighting && <p className="import-hint" role="status">正在读取元数据、文件树与兼容性信息…</p>}
          {restoring && <p className="import-hint" role="status">正在校验并恢复本机仓库包…</p>}
          {actionError && <p className="import-error" role="alert">{actionError}</p>}

          {preflight && (
            <section className="import-preflight" aria-label="导入预检结果">
              <div className="import-preflight-head">
                <div>
                  <h3>{preflight.repoName}</h3>
                  <p className="mono">{preflight.provider === 'github' ? preflight.displayVersion : `contentHash ${preflight.repoVersion.slice(0, 16)}…`}{preflight.scopeRoot && ` · 局部范围 ${preflight.scopeRoot}`}</p>
                </div>
                <span className={`import-status ${preflight.status}`}>{preflight.status === 'ready' ? '可导入' : '已阻断'}</span>
              </div>

              <dl className="import-metadata">
                <div><dt>主要语言</dt><dd>{preflight.metadata.language ?? '未知'}</dd></div>
                <div><dt>默认分支</dt><dd>{preflight.metadata.defaultBranch ?? '本地无 Git 分支'}</dd></div>
                <div><dt>许可证</dt><dd>{preflight.metadata.license ?? '未知'}</dd></div>
                <div><dt>仓库体积</dt><dd>{preflight.metadata.repositorySizeKb === null ? '未知' : `${preflight.metadata.repositorySizeKb.toLocaleString()} KB（GitHub 口径）`}</dd></div>
                <div><dt>候选源码</dt><dd>{preflight.candidatePaths.length} 文件 · {formatBytes(preflight.candidateBytes)}</dd></div>
                <div><dt>候选目录</dt><dd>{candidateDirectories.length} 个 · {candidateDirectories.slice(0, 3).join('、')}{candidateDirectories.length > 3 ? '…' : ''}</dd></div>
                <div><dt>源码行数</dt><dd>{preflight.candidateLines === null ? '获取后校验' : `${preflight.candidateLines.toLocaleString()} / ${preflight.filters.maxLines.toLocaleString()}`}</dd></div>
                <div><dt>静态兼容性</dt><dd>{preflight.compatibility === 'supported' ? '支持 TS/JS/Python' : preflight.compatibility === 'unknown' ? '未知' : '不支持'}</dd></div>
              </dl>

              <div className="import-scope-row">
                <label className="import-field">分析范围
                  <select value={preflight.scopeRoot} disabled={busy} onChange={(event) => void changeScope(event.target.value)}>
                    <option value="">整个仓库</option>
                    {availableScopes.map((scope) => <option key={scope} value={scope}>{scope}/（局部分析）</option>)}
                    {preflight.scopeRoot && !availableScopes.includes(preflight.scopeRoot) && <option value={preflight.scopeRoot}>{preflight.scopeRoot}/</option>}
                  </select>
                </label>
                <details className="import-limits">
                  <summary>导入上限</summary>
                  <div className="import-filter-grid">
                    <label className="import-field">单文件 MB<input type="number" min={0.1} step={0.1} value={maxFileMb} onChange={(event) => setMaxFileMb(Number(event.target.value))} /></label>
                    <label className="import-field">总体积 MB<input type="number" min={1} step={1} value={maxTotalMb} onChange={(event) => setMaxTotalMb(Number(event.target.value))} /></label>
                    <label className="import-field">最大行数<input type="number" min={1} max={DEFAULT_IMPORT_FILTERS.maxLines} value={maxLines} onChange={(event) => setMaxLines(Number(event.target.value))} /></label>
                    <label className="import-field">仓库体积 MB<input type="number" min={1} value={maxRepositoryMb} onChange={(event) => setMaxRepositoryMb(Number(event.target.value))} /></label>
                  </div>
                  <button className="btn btn-sm" type="button" disabled={preflighting || busy} onClick={() => void reprepare()}>按新上限重新预检</button>
                </details>
              </div>

              {sameRepoExisting.length > 0 && (
                <div className="import-existing">
                  <b>本机已有版本</b>
                  {sameRepoExisting.slice(0, 4).map((record) => (
                    <span key={record.reuseKey} className="mono">
                      {record.snapshot.repoVersion.slice(0, 12)}{record.snapshot.scopeRoot ? ` · ${record.snapshot.scopeRoot}` : ' · 整个仓库'}
                      <button className="btn btn-sm" type="button" disabled={opening} onClick={() => void openRepository(record.reuseKey)}>打开</button>
                    </span>
                  ))}
                  <span>相同版本、scope 与 parserConfig 会直接复用；更换 AI 模型不会重新下载。</span>
                </div>
              )}

              <div className="import-issues">
                {preflight.issues.map((issue, index) => <p key={`${issue.code}-${issue.path ?? index}`} className={issue.severity}>{issue.message}</p>)}
              </div>
              <details className="import-file-list">
                <summary>候选文件与跳过原因（{preflight.candidatePaths.length} 纳入 / {preflight.skipped.length} 跳过）</summary>
                <ul>{preflight.candidatePaths.map((path) => <li key={path} className="mono">{path}</li>)}</ul>
                <ul>{preflight.skipped.map((entry) => <li key={`${entry.path}-${entry.reason}`} className="mono">{entry.path} · {entry.reason}</li>)}</ul>
              </details>
            </section>
          )}

          {job && (
            <section className="import-job" aria-live="polite">
              <div className="import-job-head">
                <b>{STATUS_LABEL[job.status]}</b>
                <span>{STAGE_LABEL[job.progress.stage]} · {(job.progress.elapsedMs / 1000).toFixed(1)} 秒</span>
              </div>
              {job.progress.indeterminate
                ? <div className="import-progress indeterminate" />
                : <div className="import-progress"><span style={{ width: `${job.progress.total > 0 ? Math.min(100, job.progress.completed / job.progress.total * 100) : 0}%` }} /></div>}
              <p className="mono import-job-detail">
                {job.progress.unit === 'files' ? `${job.progress.completed} / ${job.progress.total} 文件` : '不定进度'}
                {job.progress.currentPath && ` · ${job.progress.currentPath}`}
              </p>
              <p className="import-hint">检查点已复用 {job.checkpoint.completedPaths.length} / {job.checkpoint.totalPaths} 文件。关闭或刷新页面不会后台续跑；重开后需重新选择并确认恢复。</p>
              {job.error && <p className="import-error" role="alert">{job.error.message} {job.error.suggestion}</p>}
              {job.result && (
                <div className="import-success">
                  <b>源码与结构工件已保存到本机 IndexedDB</b>
                  <span>{job.result.files.length} 文件 · {formatBytes(job.result.totalBytes)} · {job.result.totalLines.toLocaleString()} 行</span>
                  {job.analysis && (
                    <>
                      <span>{job.analysis.symbols.length} 符号 · {job.analysis.depEdges.length} 依赖 · 语法错误 {job.analysis.stats.syntaxErrors} · 缺失节点 {job.analysis.stats.missingNodes}</span>
                      <span>解析 {job.analysis.stats.durationMs}ms · 内存指标 {job.analysis.memory.metric}{job.analysis.memory.bytes === null ? '' : ` (${formatBytes(job.analysis.memory.bytes)})`}</span>
                      <span>{job.analysis.scope.partialAnalysis ? '局部分析：仅覆盖选定 scope。' : '范围分析：仅覆盖预检纳入的源码与必要配置。'} 语义层与门禁尚未生成。</span>
                    </>
                  )}
                  <button className="btn btn-primary" type="button" disabled={opening} onClick={() => void openRepository(preflight.reuseKey)}>
                    {opening ? '正在打开…' : '打开结构地图'}
                  </button>
                </div>
              )}
            </section>
          )}
        </div>

        <footer className="import-footer">
          <span>{tab === 'restore' ? '恢复仅写入本机 IndexedDB，不访问网络、不读取 Key。' : '无 Key、无 QCA、无平台写操作；仓库源码按不可信资料处理。'}</span>
          <div>
            {busy && tab !== 'restore' && <button className="btn" type="button" onClick={() => jobRef.current?.cancel()}>取消</button>}
            {tab !== 'restore' && (
              <button className="btn btn-primary" type="button" disabled={!preflight || preflight.status !== 'ready' || busy || preflighting} onClick={() => void start()}>
                {job?.status === 'succeeded' ? '重新获取/复用' : job?.status === 'cancelled' ? '从检查点继续' : '开始获取源码'}
              </button>
            )}
          </div>
        </footer>
      </section>
    </div>,
    document.body,
  )
}

function SearchResultCard({ repo, disabled, onSelect }: { repo: GithubRepo; disabled: boolean; onSelect: () => void }) {
  const compatibility = assessGithubCompatibility(repo)
  return (
    <article className="import-result-card">
      <div className="import-result-head">
        <h4>{repo.fullName}</h4>
        <span>★ {repo.stars.toLocaleString()}</span>
      </div>
      <p>{repo.description ?? 'GitHub 未提供描述。'}</p>
      <div className="import-result-meta">
        <span>{repo.language ?? '语言未知'}</span>
        <span>{repo.license ?? '许可证未知'}</span>
        <span>{repo.sizeKb.toLocaleString()} KB</span>
        <span className={compatibility}>{compatibility === 'supported' ? '语言兼容' : compatibility === 'unknown' ? '兼容性未知' : '当前不支持'}</span>
      </div>
      <button className="btn btn-sm" type="button" disabled={disabled} onClick={onSelect}>预检并导入</button>
    </article>
  )
}
