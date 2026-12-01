import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { SemanticFeature } from '@repopilot/repository'
import { getConfigSnapshot, isConfigReady, subscribeConfig } from '../lib/agent/session'
import { generateSemanticLayer } from '../lib/generation/orchestrator'
import { createGenerationPlan, generationConfigHash, generationModuleScopes, generationProviderHost, resolveGenerationPlan } from '../lib/generation/planner'
import { getImportAnalysis } from '../lib/import/storage'
import { getLatestOpenGenerationJob, listGenerationBatchEvents } from '../lib/generation/storage'
import {
  DEFAULT_GENERATION_BUDGET,
  EMPTY_GENERATION_USAGE,
  batchProgressCounts,
  finishedBatchOutcomes,
  type GenerationJob,
  type GenerationPlan,
  type GenerationProgress,
  type GenerationObservation,
  type GenerationScope,
} from '../lib/generation/types'
import type { RepoAnalysisArtifact } from '@repopilot/repository'
import { useApp } from '../store'
import { AgentSettings } from './AgentSettings'
import { GenerationAuditPanel } from './GenerationAuditPanel'
import { ShieldIcon, ZapIcon } from './Icons'

const FEATURE_LABELS: Record<SemanticFeature, string> = {
  'knowledge-card': '知识卡与学习路径',
  'mechanism-demo': '机制演示',
  challenges: '学习挑战',
}

function usageText(value: number | null): string {
  return value === null ? '未知' : value.toLocaleString()
}

const FINGERPRINT_LABELS = {
  repoVersion: '仓库版本',
  scopeHash: '分析范围',
  analysisHash: '结构工件',
  generationConfigHash: '模型与服务商配置',
} as const

const JOB_STATUS_LABELS: Record<GenerationJob['status'], string> = {
  running: '仍在进行或已中断',
  completed: '已完成',
  partial: '部分完成',
  failed: '失败',
  cancelled: '已停止',
}

export function GenerationView() {
  const repository = useApp((s) => s.repository)
  const pack = useApp((s) => s.pack)
  const semanticLayer = useApp((s) => s.semanticLayer)
  const importReuseKey = useApp((s) => s.importReuseKey)
  const selectedModuleId = useApp((s) => s.selectedModuleId)
  const applySemanticLayer = useApp((s) => s.applySemanticLayer)
  const setView = useApp((s) => s.setView)
  const config = useSyncExternalStore(subscribeConfig, getConfigSnapshot)
  const [analysis, setAnalysis] = useState<RepoAnalysisArtifact | null>(null)
  const [features, setFeatures] = useState<SemanticFeature[]>(['knowledge-card', 'mechanism-demo', 'challenges'])
  const [scope, setScope] = useState<GenerationScope>({ kind: 'repository' })
  const [modelOverride, setModelOverride] = useState('')
  const budget = DEFAULT_GENERATION_BUDGET
  const [plan, setPlan] = useState<GenerationPlan | null>(null)
  const [planning, setPlanning] = useState(false)
  const [progress, setProgress] = useState<GenerationProgress | null>(null)
  const [observation, setObservation] = useState<GenerationObservation>()
  const [confirmed, setConfirmed] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [stopping, setStopping] = useState(false)
  const [recovery, setRecovery] = useState<{ job: GenerationJob; mismatch: string[] } | null>(null)
  const [recoverTick, setRecoverTick] = useState(0)
  const controller = useRef<AbortController | null>(null)
  const model = modelOverride.trim() || config?.model.trim() || ''
  const running = progress?.status === 'running' || progress?.status === 'preparing'
  const modules = useMemo(() => analysis ? generationModuleScopes(analysis, semanticLayer) : [], [analysis, semanticLayer])
  const currentModule = modules.find((module) => module.id === selectedModuleId)

  useEffect(() => {
    if (!importReuseKey) return
    let active = true
    void getImportAnalysis(importReuseKey).then((record) => {
      if (active) setAnalysis(record?.artifact ?? null)
    }).catch(() => {
      if (active) setNotice('无法读取当前结构工件，请重新打开导入记录。')
    })
    return () => { active = false }
  }, [importReuseKey])

  useEffect(() => {
    setConfirmed(false)
  }, [scope, modelOverride, config?.baseUrl])

  useEffect(() => () => controller.current?.abort(), [])

  useEffect(() => {
    if (!analysis || !model || features.length === 0 || running) {
      setPlan(null)
      return
    }
    let active = true
    setPlanning(true)
    setNotice(null)
    const generationConfig = { model, providerHost: generationProviderHost(config?.baseUrl ?? ''), budget }
    const candidate = createGenerationPlan(analysis, semanticLayer, features, scope, generationConfig, model)
    void resolveGenerationPlan(candidate).then((resolved) => {
      if (active) {
        setPlan(resolved)
        setPlanning(false)
      }
    }).catch(() => {
      if (active) {
        setPlan(null)
        setPlanning(false)
        setNotice('无法读取本机生成缓存。')
      }
    })
    return () => { active = false }
  }, [analysis, model, config?.baseUrl, features, scope, semanticLayer, running])

  useEffect(() => {
    if (!analysis) {
      setRecovery(null)
      return
    }
    let active = true
    const fingerprint = {
      repoVersion: analysis.repo.version,
      scopeHash: analysis.scope.scopeHash,
      analysisHash: analysis.analysisHash,
      generationConfigHash: generationConfigHash({ model, providerHost: generationProviderHost(config?.baseUrl ?? ''), budget }),
    }
    void getLatestOpenGenerationJob(analysis.analysisHash).then(async (job) => {
      if (!active) return
      if (!job) {
        setRecovery(null)
        return
      }
      const mismatch = (Object.keys(FINGERPRINT_LABELS) as (keyof typeof FINGERPRINT_LABELS)[])
        .filter((key) => job.fingerprint[key] !== fingerprint[key])
        .map((key) => FINGERPRINT_LABELS[key])
      let progress = job.progress
      if (progress.cancelledBatches === undefined) {
        const events = await listGenerationBatchEvents(job.jobId).catch(() => null)
        if (events) {
          const outcomes = finishedBatchOutcomes(events.filter(event => event.fingerprint?.analysisHash === fingerprint.analysisHash))
          if (outcomes.size >= progress.completedBatches) {
            progress = { ...progress, ...batchProgressCounts(outcomes, progress.totalBatches) }
          }
        }
      }
      if (active) setRecovery({ job: { ...job, progress }, mismatch })
    }).catch(() => {
      if (active) setRecovery(null)
    })
    return () => { active = false }
  }, [analysis, budget, config?.baseUrl, model, recoverTick])

  const projected = useMemo(() => plan ? {
    input: plan.estimatedInputTokens,
    output: plan.estimatedOutputTokens,
    total: plan.estimatedInputTokens + plan.estimatedOutputTokens,
  } : null, [plan])

  const toggleFeature = (feature: SemanticFeature) => {
    setFeatures((current) => current.includes(feature) ? current.filter((item) => item !== feature) : [...current, feature])
    setConfirmed(false)
  }

  const start = async (resume?: GenerationJob, regenerate = false) => {
    const runFeatures = resume ? resume.features : features
    const runScope = resume ? resume.scope : scope
    if (!analysis || !config || !isConfigReady({ ...config, model }) || runFeatures.length === 0) return
    if (!resume && (!confirmed || !plan)) return
    const run = new AbortController()
    controller.current = run
    setObservation(undefined)
    setProgress({
      status: 'preparing',
      completedBatches: resume?.progress.completedBatches ?? 0,
      totalBatches: resume?.progress.totalBatches ?? plan?.batches.length ?? 0,
      remainingBatches: resume ? Math.max(0, resume.progress.totalBatches - resume.progress.completedBatches) : plan?.batches.length ?? 0,
      inFlightBatches: 0,
      currentLabel: null,
      usage: resume ? { ...resume.usage } : { ...EMPTY_GENERATION_USAGE },
    })
    const result = await generateSemanticLayer({
      analysis,
      current: semanticLayer,
      config: { ...config, model },
      features: runFeatures,
      scope: runScope,
      budget,
      signal: run.signal,
      onProgress: setProgress,
      onObservation: setObservation,
      resumeJobId: resume?.jobId,
      regenerate: resume?.regenerate ?? regenerate,
    })
    applySemanticLayer(result.artifact)
    setObservation(result.observation)
    const degradeNote = result.artifact.gate.structure === 'degraded'
      ? result.artifact.features['knowledge-card'].reason ?? '学习路径部分步骤未通过门禁，已保留合格步骤并标记降级。'
      : null
    setNotice([
      run.signal.aborted ? '已停止后续请求，已完成并校验通过的批次与事件日志已保留，填回 Key 后可仅继续未完成批次' : null,
      result.error?.message,
      result.artifact.generation.status === 'paused-budget' ? '已达到预算边界，未继续发起请求。' : null,
      result.artifact.generation.status === 'partial' && result.job && result.job.missingMaterials.length > 0
        ? `部分完成：${result.job.missingMaterials.length} 批材料缺失，详见下方恢复卡。` : null,
      degradeNote,
    ].filter((note): note is string => Boolean(note)).join(' ') || null)
    setRecoverTick((tick) => tick + 1)
    setStopping(false)
    controller.current = null
  }

  if (!repository || pack) {
    return <div className="center-state"><h3>BYOK 语义生成面向已导入仓库</h3><p>预置仓库已有语义工件；导入仓库会复用现有结构分析，不重新下载或解析。</p><button className="btn" onClick={() => setView('home')}>返回首页</button></div>
  }

  return (
    <div className="generation-view">
      <header className="generation-head">
        <div><span className="home-semantic byok">BYOK · 本机生成</span><h1>为 {repository.repo.name} 生成语义学习层</h1><p>复用已有结构工件；按功能独立生成，候选通过结构、引用、依赖与演示门禁后才发布。</p></div>
        <ShieldIcon />
      </header>

      <div className="generation-grid">
        <section className="generation-card">
          <h2>1. 服务商配置</h2>
          <AgentSettings />
        </section>
        <section className="generation-card">
          <h2>2. 生成范围与功能</h2>
          <label className="agent-field"><span>范围</span><select className="agent-input" value={scope.kind} onChange={(event) => {
            const kind = event.target.value as GenerationScope['kind']
            setScope({ kind, moduleId: kind === 'current' ? currentModule?.id : modules[0]?.id })
            setConfirmed(false)
          }}>
            <option value="repository">整个仓库</option>
            <option value="module" disabled={modules.length === 0}>指定模块</option>
            <option value="current" disabled={!currentModule}>当前学习模块{currentModule ? ` · ${currentModule.name}` : ''}</option>
          </select></label>
          {scope.kind === 'module' && <label className="agent-field"><span>模块</span><select className="agent-input" value={scope.moduleId ?? ''} onChange={(event) => { setScope({ kind: 'module', moduleId: event.target.value }); setConfirmed(false) }}>
            {modules.map((module) => <option key={module.id} value={module.id}>{module.name}</option>)}
          </select></label>}
          {scope.kind === 'module' && modules.length === 0 && <p className="generation-hint">正在读取当前仓库的结构工件；加载后可按真实文件选择生成范围。</p>}
          {scope.kind === 'module' && modules.length > 0 && <p className="generation-hint">已发现的语义模块优先显示；其余范围按真实文件列出，可直接选择单个文件生成。</p>}
          <div className="generation-features">
            {(Object.keys(FEATURE_LABELS) as SemanticFeature[]).map((feature) => <label key={feature} className="generation-check"><input type="checkbox" checked={features.includes(feature)} onChange={() => toggleFeature(feature)} /><span>{FEATURE_LABELS[feature]}</span></label>)}
          </div>
          <label className="agent-field"><span>本次生成模型（可覆盖问答模型）</span><input className="agent-input" value={modelOverride} onChange={(event) => { setModelOverride(event.target.value); setConfirmed(false) }} placeholder={config?.model ?? '沿用服务商配置模型'} /></label>
          <p className="generation-hint">生成与 Agent 问答使用独立请求、取消和用量；修改这里不会改写问答配置。</p>
        </section>
        <section className="generation-card">
          <h2>3. 运行方式</h2>
          <p className="generation-hint">不设请求数、token 或时长上限；批次会一直执行到完成、失败或你主动停止。可恢复错误最多自动重试 3 次，仅用于防止无限重试。</p>
          <div className="generation-estimate">
            <span>{planning ? '正在估算…' : plan ? `计划待请求 ${plan.batches.filter((batch) => !batch.cached).length} 批 · 缓存存在 ${plan.cacheHits} 批` : '完成配置后显示估算'}</span>
            {projected && <span>本地估算：输入 {projected.input.toLocaleString()} / 输出 {projected.output.toLocaleString()} / 合计 {projected.total.toLocaleString()} tokens</span>}
          </div>
          <p className="generation-warning">开始前请确认模型与范围。停止请求不保证供应商零计费；Key 不写入缓存或工件，源码按不可信资料处理，不会自动回退 QCA。</p>
          <label className="generation-check generation-confirm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>我已确认本次模型与范围</span></label>
          <div className="generation-actions">
            <button className="btn btn-primary" disabled={!plan || planning || running || !confirmed || !config || !isConfigReady({ ...config, model })} onClick={() => void start()}><ZapIcon /> 开始生成</button>
            {!!plan?.cacheHits && <button className="btn" disabled={running || planning || !confirmed || !config || !isConfigReady({ ...config, model })} onClick={() => void start(undefined, true)}>重新生成所选范围（重新请求 {plan.batches.length} 批）</button>}
            {running && <button className="btn" disabled={stopping} onClick={() => { setStopping(true); controller.current?.abort() }}>{stopping ? '正在停止…' : '停止后续请求'}</button>}
          </div>
          {running && <p className="generation-hint">切换页面会停止后续请求；已成功并通过门禁的批次会保留，可从恢复卡继续。</p>}
        </section>
      </div>

      {notice && <p className="generation-notice" role="status">{notice}</p>}
      {recovery && <section className="generation-card generation-recovery" aria-live="polite">
        <h2>上次未完成的生成任务 · {JOB_STATUS_LABELS[recovery.job.status]}</h2>
        <p>最近批次：{recovery.job.lastLabel ?? '尚未记录到批次'} · {recovery.job.stopReason === 'completed' ? '已处理完计划队列' : `停止原因：${recovery.job.stopReason ?? '未知'}`} · 记录于 {recovery.job.updatedAt}</p>
        <div className="generation-usage">
          <span>计划 {recovery.job.progress.totalBatches} 批</span>
          {recovery.job.progress.cancelledBatches === undefined
            ? <span>历史批次日志不完整，分类暂不可用</span>
            : <>
              <span>已应用 {recovery.job.progress.appliedBatches}</span>
              <span>缓存复用 {recovery.job.progress.skippedCacheBatches}</span>
              <span>门禁失败 {recovery.job.progress.gateFailedBatches}</span>
              <span>供应商失败 {recovery.job.progress.providerFailedBatches}</span>
              <span>能力边界跳过（未发请求） {recovery.job.progress.boundaryBatches}</span>
              <span>已停止/取消 {recovery.job.progress.cancelledBatches}</span>
              <span>未执行 {recovery.job.progress.unresolvedBatches}</span>
            </>}
        </div>
        <p className="generation-hint">事件日志记录的真实用量：请求 {recovery.job.usage.requests} · 供应商输入 {usageText(recovery.job.usage.providerInputTokens)} / 输出 {usageText(recovery.job.usage.providerOutputTokens)} / 合计 {usageText(recovery.job.usage.providerTotalTokens)}（不是本地字符估算）</p>
        {recovery.job.missingMaterials.length > 0 && <ul className="generation-hint">
          {recovery.job.missingMaterials.slice(0, 8).map((item, index) => <li key={`${item.label}-${index}`}>{FEATURE_LABELS[item.feature]}{item.moduleId ? ` · ${item.moduleId}` : ''}：{item.reason}</li>)}
          {recovery.job.missingMaterials.length > 8 && <li>另有 {recovery.job.missingMaterials.length - 8} 条缺失材料未展开。</li>}
        </ul>}
        {recovery.mismatch.length > 0
          ? <p className="generation-warning">当前配置与上次任务不一致（{recovery.mismatch.join('、')}）。为避免错用旧批次与重复计费，已禁止直接恢复：请切回上次的模型与范围，或确认后用第 3 步重新开始一次全新任务。</p>
          : <>
            <p className="generation-warning">继续只重发未应用与失败的批次，已应用批次按事件日志跳过；上次有 {recovery.job.openRequests} 批请求已发出但没有回执{recovery.job.openRequests > 0 ? '，供应商可能已计费' : ''}。Key 仍只留在本页面内存，不写入事件日志。</p>
            <div className="generation-actions">
              <button className="btn btn-primary" disabled={running || !analysis || !config || !isConfigReady({ ...config, model })} onClick={() => void start(recovery.job)}>填入 Key 后仅继续未完成批次</button>
            </div>
            {(!config || !isConfigReady({ ...config, model })) && <p className="generation-hint">请先在第 1 步填写 Base URL、API Key 与模型名，按钮会自动解锁。</p>}
          </>}
      </section>}
      {progress && <section className="generation-card generation-progress" aria-live="polite">
        <h2>生成进度 · {progress.status}</h2>
        <p>{progress.currentLabel ?? (running ? '等待下一批请求' : '本轮已结束')} · {progress.completedBatches}/{progress.totalBatches} 批 · 剩余 {progress.remainingBatches} 批 · {progress.inFlightBatches} 批在途</p>
        <div className="generation-usage"><span>请求 {progress.usage.requests}</span><span>耗时 {(progress.usage.durationMs / 1000).toFixed(1)} 秒</span><span>供应商输入 {usageText(progress.usage.providerInputTokens)}</span><span>供应商输出 {usageText(progress.usage.providerOutputTokens)}</span><span>供应商总计 {usageText(progress.usage.providerTotalTokens)}</span></div>
        <p className="generation-hint">本地字符估算：输入 {progress.usage.estimatedInputTokens.toLocaleString()} / 输出 {progress.usage.estimatedOutputTokens.toLocaleString()}；供应商未报告用量时显示“未知”，不按字符伪造。</p>
        {progress.usage.stopReason && <p>{progress.usage.stopReason === 'completed' ? '已处理完计划队列' : `停止原因：${progress.usage.stopReason}`}</p>}
        {progress.error && <p className="agent-field-error">{progress.error.code} · {progress.error.message}</p>}
      </section>}
      {observation && observation.analysisHash === repository.provenance.analysis && <GenerationAuditPanel report={observation} running={running} />}
      {semanticLayer && <section className="generation-card"><h2>当前语义工件</h2><p>模型 {semanticLayer.provenance.model} · 服务商 {semanticLayer.provenance.providerHost} · 生成于 {semanticLayer.provenance.generatedAt}</p><div className="generation-features">{(Object.keys(FEATURE_LABELS) as SemanticFeature[]).map((feature) => <span className="generation-feature-state" key={feature} title={semanticLayer.features[feature].reason}>{FEATURE_LABELS[feature]}：{feature === 'mechanism-demo' && semanticLayer.features[feature].state === 'generated' ? '部分完成' : semanticLayer.features[feature].state}{feature === 'knowledge-card' && semanticLayer.gate.structure === 'degraded' ? '（降级）' : ''}</span>)}</div>
        {(Object.keys(FEATURE_LABELS) as SemanticFeature[]).map(feature => {
          const reason = semanticLayer.features[feature]?.reason
          return reason && <p key={feature}>{FEATURE_LABELS[feature]}：{reason}</p>
        })}
      </section>}
    </div>
  )
}
