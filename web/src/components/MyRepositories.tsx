import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CapabilityStatus, SemanticFeature, SemanticLayerArtifact } from '@repopilot/repository'
import { getLatestGenerationJob, getSemanticArtifact } from '../lib/generation/storage'
import type { GenerationJob } from '../lib/generation/types'
import { buildRepoExport, deleteImportedRepository } from '../lib/import/exportRestore'
import { listImportAnalyses, listImportSources } from '../lib/import/storage'
import type { ImportCacheRecord } from '../lib/import/types'
import type { ImportAnalysisCacheRecord } from '../lib/repository/analyzeImport'

type CapabilityState = CapabilityStatus['state']

interface RepositoryItem {
  analysis: ImportAnalysisCacheRecord
  source: ImportCacheRecord
  semantic: SemanticLayerArtifact | null
  job: GenerationJob | null
}

const STATE_LABEL: Record<CapabilityState, string> = {
  ready: '就绪',
  generating: '生成中',
  partial: '部分完成',
  'not-generated': '未生成',
  unsupported: '不支持',
  failed: '失败',
}

const JOB_LABEL: Record<GenerationJob['status'], string> = {
  running: '正在生成',
  completed: '生成已完成',
  partial: '已部分停止',
  failed: '生成失败',
  cancelled: '已取消',
}

function hasFeatureContent(item: RepositoryItem, feature: SemanticFeature): boolean {
  if (!item.semantic) return false
  if (feature === 'knowledge-card') return item.semantic.modules.length > 0
  if (feature === 'mechanism-demo') return item.semantic.demoScenes.length > 0
  return item.semantic.challenges.length > 0
}

function featureState(item: RepositoryItem, feature: SemanticFeature): CapabilityState {
  const semanticState = item.semantic?.features[feature].state
  if (semanticState === 'ready' && hasFeatureContent(item, feature)) return 'ready'
  if (item.job?.status === 'running' || semanticState === 'running') return 'generating'
  if (semanticState === 'failed' || semanticState === 'gate-failed') return 'failed'
  if (semanticState === 'generated') return 'partial'
  if (item.job?.status === 'failed' || item.semantic?.generation.status === 'failed') return 'failed'
  if (item.job?.status === 'partial' || item.semantic?.generation.status === 'partial') return 'partial'
  return 'not-generated'
}

function repositoryStates(item: RepositoryItem): { overall: CapabilityState; structural: CapabilityState; cards: CapabilityState; demo: CapabilityState; challenges: CapabilityState } {
  const noSource = item.analysis.artifact.files.length === 0
  const configOnly = !noSource && item.analysis.artifact.files.every((file) => file.language === 'config')
  const noMechanism = item.analysis.artifact.symbols.length === 0 && item.analysis.artifact.depEdges.length === 0
  const structural: CapabilityState = noSource ? 'unsupported' : 'ready'
  const cards = featureState(item, 'knowledge-card')
  const demo = noMechanism ? 'unsupported' : featureState(item, 'mechanism-demo')
  const challenges = noSource || configOnly ? 'unsupported' : featureState(item, 'challenges')
  const features = [cards, demo, challenges]
  let overall: CapabilityState
  if (structural === 'unsupported') overall = 'unsupported'
  else if (item.job?.status === 'running') overall = 'generating'
  else if (features.every((state) => state === 'ready')) overall = 'ready'
  else if (features.includes('failed')) overall = 'failed'
  else if (features.includes('generating')) overall = 'generating'
  else if (features.includes('ready') || features.includes('partial')) overall = 'partial'
  else if (features.every((state) => state === 'unsupported')) overall = 'unsupported'
  else overall = 'not-generated'
  return { overall, structural, cards, demo, challenges }
}

function StateBadge({ state }: { state: CapabilityState }) {
  return <span className={`my-repo-state ${state}`}>{STATE_LABEL[state]}</span>
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败。'
}

export function MyRepositories({ refreshKey, onOpen, onGenerate }: {
  refreshKey: number
  onOpen: (reuseKey: string) => Promise<boolean>
  onGenerate: (reuseKey: string) => Promise<void>
}) {
  const [items, setItems] = useState<RepositoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [analyses, sources] = await Promise.all([listImportAnalyses(), listImportSources()])
      const sourceByKey = new Map(sources.map((source) => [source.reuseKey, source]))
      const next = await Promise.all(analyses.map(async (analysis): Promise<RepositoryItem | null> => {
        const source = sourceByKey.get(analysis.cacheKey)
        if (!source) return null
        return {
          analysis,
          source,
          semantic: await getSemanticArtifact(analysis.analysisHash),
          job: await getLatestGenerationJob(analysis.analysisHash),
        }
      }))
      setItems(next.filter((item): item is RepositoryItem => item !== null))
    } catch (loadError) {
      setError(messageOf(loadError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload, refreshKey])

  const sorted = useMemo(() => [...items].sort((a, b) =>
    a.source.snapshot.repoName.localeCompare(b.source.snapshot.repoName)
    || b.source.savedAt.localeCompare(a.source.savedAt)), [items])

  const open = async (reuseKey: string) => {
    setBusyKey(reuseKey)
    setError(null)
    setNotice(null)
    try {
      if (!await onOpen(reuseKey)) setError('无法打开该导入仓库，请确认本机分析工件仍存在。')
    } catch (openError) {
      setError(messageOf(openError))
    } finally {
      setBusyKey(null)
    }
  }

  const generate = async (reuseKey: string) => {
    setBusyKey(reuseKey)
    setError(null)
    setNotice(null)
    try {
      await onGenerate(reuseKey)
    } catch (generateError) {
      setError(messageOf(generateError))
    } finally {
      setBusyKey(null)
    }
  }

  const exportPackage = async (reuseKey: string) => {
    setBusyKey(reuseKey)
    setError(null)
    setNotice(null)
    try {
      const result = await buildRepoExport(reuseKey)
      const blob = new Blob([result.content], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = result.filename
      anchor.click()
      URL.revokeObjectURL(url)
      setNotice(`已导出 ${result.filename}。包内不含 API Key、供应商配置或问答历史。`)
    } catch (exportError) {
      setError(messageOf(exportError))
    } finally {
      setBusyKey(null)
    }
  }

  const remove = async (reuseKey: string) => {
    setBusyKey(reuseKey)
    setError(null)
    setNotice(null)
    try {
      await deleteImportedRepository(reuseKey)
      setPendingDelete(null)
      setNotice('本机导入记录、对应语义工件与生成日志已删除；其他仓库和版本不受影响。')
      await reload()
    } catch (deleteError) {
      setError(messageOf(deleteError))
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <section className="my-repos" aria-label="我的仓库">
      <div className="my-repos-head">
        <div>
          <h2>我的仓库</h2>
          <p>本机导入的仓库，按版本与分析范围保存。</p>
        </div>
        <button className="btn btn-sm" type="button" disabled={loading} onClick={() => void reload()}>刷新列表</button>
      </div>
      {error && <p className="import-error" role="alert">{error}</p>}
      {notice && <p className="my-repo-notice" role="status">{notice}</p>}
      {loading ? <div className="my-repo-empty">正在读取本机仓库…</div> : sorted.length === 0 ? (
        <div className="my-repo-empty">还没有导入仓库。点击上方“导入其他仓库”，或从“恢复本机包”导入 JSON。</div>
      ) : (
        <div className="my-repo-grid my-repo-list">
          {sorted.map((item) => {
            const { source, analysis } = item
            const states = repositoryStates(item)
            const versionLabel = source.snapshot.provider === 'github' ? 'commit' : 'contentHash'
            const busy = busyKey === source.reuseKey
            return (
              <article className="my-repo-card my-repo-row" key={source.reuseKey}>
                <div className="my-repo-summary">
                  <div className="my-repo-card-head">
                    <div>
                      <h3>{source.snapshot.repoName}</h3>
                      <p>
                        <span className="mono" title={source.repoVersion}>{versionLabel} {source.repoVersion.slice(0, 12)}</span>
                        {' · '}{source.snapshot.scopeRoot || '整个仓库'}
                        {!item.semantic && ' · 免费结构模式'}
                      </p>
                    </div>
                    <StateBadge state={states.overall} />
                  </div>
                  {pendingDelete !== source.reuseKey && (
                    <div className="my-repo-actions my-repo-primary">
                      <button className="btn btn-sm btn-primary" type="button" disabled={busy} onClick={() => void open(source.reuseKey)}>打开学习</button>
                      <button className="btn btn-sm" type="button" disabled={busy} onClick={() => void generate(source.reuseKey)}>生成/继续恢复语义</button>
                    </div>
                  )}
                </div>
                {item.job && (
                  <p className={`my-repo-job ${item.job.status}`}>
                    {JOB_LABEL[item.job.status]} · 批次 {item.job.progress.completedBatches} / {item.job.progress.totalBatches}
                    {item.job.error?.message ? ` · ${item.job.error.message}` : ''}
                  </p>
                )}
                <details className="my-repo-details">
                  <summary>能力与管理</summary>
                  <dl className="my-repo-meta">
                    <div><dt>来源</dt><dd>{source.snapshot.provider === 'github' ? 'GitHub' : '本地文件夹'}</dd></div>
                    <div><dt>文件 / 符号</dt><dd>{analysis.artifact.files.length} / {analysis.artifact.symbols.length}</dd></div>
                  </dl>
                  <div className="my-repo-capabilities" aria-label="六态能力面板">
                    <div><span>结构分析</span><StateBadge state={states.structural} /></div>
                    <div><span>知识卡</span><StateBadge state={states.cards} /></div>
                    <div><span>机制演示</span><StateBadge state={states.demo} /></div>
                    <div><span>挑战</span><StateBadge state={states.challenges} /></div>
                  </div>
                  {pendingDelete !== source.reuseKey && (
                    <div className="my-repo-actions">
                      <button className="btn btn-sm" type="button" disabled={busy} onClick={() => void exportPackage(source.reuseKey)}>导出本机包</button>
                      <button className="btn btn-sm my-repo-delete" type="button" disabled={busy} onClick={() => setPendingDelete(source.reuseKey)}>删除</button>
                    </div>
                  )}
                </details>
                {pendingDelete === source.reuseKey && (
                  <div className="my-repo-delete-confirm" role="alert">
                    <b>确认删除这条本机记录？</b>
                    <span>将删除该版本/范围的源码快照、结构工件、语义工件与生成日志，不可撤销；预置仓库、其他版本和范围不受影响。</span>
                    <div>
                      <button className="btn btn-sm my-repo-delete-yes" type="button" disabled={busy} onClick={() => void remove(source.reuseKey)}>确认删除</button>
                      <button className="btn btn-sm" type="button" disabled={busy} onClick={() => setPendingDelete(null)}>取消</button>
                    </div>
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
