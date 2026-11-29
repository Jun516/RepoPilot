import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { SemanticFeature } from '@repopilot/repository'
import { getConfigSnapshot, isConfigReady, subscribeConfig } from '../lib/agent/session'
import { generateSemanticLayer } from '../lib/generation/orchestrator'
import { createGenerationPlan, generationModuleScopes, generationProviderHost, resolveGenerationPlan } from '../lib/generation/planner'
import { getImportAnalysis } from '../lib/import/storage'
import {
  DEFAULT_GENERATION_BUDGET,
  EMPTY_GENERATION_USAGE,
  type GenerationPlan,
  type GenerationProgress,
  type GenerationProvider,
  type GenerationScope,
} from '../lib/generation/types'
import type { RepoAnalysisArtifact } from '@repopilot/repository'
import { useApp } from '../store'
import { AgentSettings } from './AgentSettings'
import { ShieldIcon, ZapIcon } from './Icons'

const FEATURE_LABELS: Record<SemanticFeature, string> = {
  'knowledge-card': '知识卡与学习路径',
  'mechanism-demo': '机制演示',
  challenges: '学习挑战',
}

function usageText(value: number | null): string {
  return value === null ? '未知' : value.toLocaleString()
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
  const [provider, setProvider] = useState<GenerationProvider>('byok')
  const [scope, setScope] = useState<GenerationScope>({ kind: 'repository' })
  const [modelOverride, setModelOverride] = useState('')
  const budget = DEFAULT_GENERATION_BUDGET
  const [plan, setPlan] = useState<GenerationPlan | null>(null)
  const [planning, setPlanning] = useState(false)
  const [progress, setProgress] = useState<GenerationProgress | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const controller = useRef<AbortController | null>(null)
  const model = modelOverride.trim() || config?.model.trim() || ''
  const isQca = provider === 'qca'
  const generationModel = isQca ? 'qfmodel' : model
  const running = progress?.status === 'running' || progress?.status === 'preparing'
  const modules = useMemo(() => analysis ? generationModuleScopes(analysis, semanticLayer) : [], [analysis, semanticLayer])
  const currentModule = modules.find((module) => module.id === selectedModuleId)
  const byokReady = Boolean(config && model && isConfigReady({ ...config, model }))
  const qcaReady = isQca && scope.kind !== 'repository' && Boolean(scope.moduleId) && modules.some((module) => module.id === scope.moduleId)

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
  }, [provider, scope, modelOverride, config?.baseUrl])

  useEffect(() => {
    if (!isQca) return
    setFeatures((current) => current.length === 1 && current[0] === 'knowledge-card' ? current : ['knowledge-card'])
    if (scope.kind !== 'repository' && scope.moduleId) return
    const moduleId = currentModule?.id ?? modules[0]?.id
    if (moduleId) setScope({ kind: 'module', moduleId })
  }, [isQca, scope.kind, scope.moduleId, currentModule?.id, modules])

  useEffect(() => () => controller.current?.abort(), [])

  useEffect(() => {
    if (!analysis || !generationModel || features.length === 0 || running || (isQca && !qcaReady)) {
      setPlan(null)
      return
    }
    let active = true
    setPlanning(true)
    setNotice(null)
    const generationConfig = { model: generationModel, providerHost: isQca ? 'qca' : generationProviderHost(config?.baseUrl ?? ''), provider, budget }
    const candidate = createGenerationPlan(analysis, semanticLayer, features, scope, generationConfig, generationModel)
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
  }, [analysis, generationModel, config?.baseUrl, features, scope, semanticLayer, running, isQca, provider, qcaReady])

  const projected = useMemo(() => plan ? {
    input: plan.estimatedInputTokens,
    output: plan.estimatedOutputTokens,
    total: plan.estimatedInputTokens + plan.estimatedOutputTokens,
  } : null, [plan])

  const toggleFeature = (feature: SemanticFeature) => {
    if (isQca) return
    setFeatures((current) => current.includes(feature) ? current.filter((item) => item !== feature) : [...current, feature])
    setConfirmed(false)
  }

  const start = async () => {
    if (!analysis || !confirmed || features.length === 0 || !plan || (isQca ? !qcaReady : !config || !byokReady)) return
    const run = new AbortController()
    controller.current = run
    setProgress({ status: 'preparing', completedBatches: 0, totalBatches: plan.batches.length, currentLabel: null, usage: { ...EMPTY_GENERATION_USAGE } })
    const result = await generateSemanticLayer({
      analysis,
      current: semanticLayer,
      config: isQca ? null : config ? { ...config, model } : null,
      provider,
      features,
      scope,
      budget,
      signal: run.signal,
      onProgress: setProgress,
    })
    if (!run.signal.aborted) applySemanticLayer(result.artifact)
    const degradeNote = result.artifact.gate.structure === 'degraded'
      ? result.artifact.features['knowledge-card'].reason ?? '学习路径部分步骤未通过门禁，已保留合格步骤并标记降级。'
      : null
    setNotice(result.error?.message ?? ([
      result.artifact.generation.status === 'paused-budget' ? '已达到预算边界，未继续发起请求。' : null,
      degradeNote,
    ].filter(Boolean).join(' ') || null))
    controller.current = null
  }

  if (!repository || pack) {
    return <div className="center-state"><h3>语义生成面向已导入仓库</h3><p>预置仓库已有语义工件；导入仓库会复用现有结构分析，不重新下载或解析。</p><button className="btn" onClick={() => setView('home')}>返回首页</button></div>
  }

  return (
    <div className="generation-view">
      <header className="generation-head">
        <div><span className="home-semantic byok">{isQca ? 'QCA · 实验验证' : 'BYOK · 本机生成'}</span><h1>为 {repository.repo.name} 生成语义学习层</h1><p>复用已有结构工件；按功能独立生成，候选通过结构、引用、依赖与演示门禁后才发布。</p></div>
        <ShieldIcon />
      </header>

      <div className="generation-grid">
        <section className="generation-card">
          <h2>1. 服务商配置</h2>
          <div className="generation-features">
            <label className="generation-check"><input type="radio" name="generation-provider" checked={!isQca} disabled={running} onChange={() => setProvider('byok')} /><span>BYOK · 默认</span></label>
            <label className="generation-check"><input type="radio" name="generation-provider" checked={isQca} disabled={running} onChange={() => setProvider('qca')} /><span>QCA · 单模块实验验证</span></label>
          </div>
          {isQca
            ? <div><p className="generation-hint">固定模型 <code>qfmodel</code>，由站点 Function 使用平台托管凭证调用 QCA；无需填写 BYOK Key。</p><p className="generation-warning">所选模块的源码、符号与依赖会发送到 Qoder Cloud Agents，并消耗站点所有者 credits。此入口只验证知识卡与学习路径，不自动回退或扩展到其他功能。</p></div>
            : <AgentSettings />}
        </section>
        <section className="generation-card">
          <h2>2. 生成范围与功能</h2>
          <label className="agent-field"><span>范围</span><select className="agent-input" value={scope.kind} onChange={(event) => {
            const kind = event.target.value as GenerationScope['kind']
            setScope({ kind, moduleId: kind === 'current' ? currentModule?.id : modules[0]?.id })
            setConfirmed(false)
          }}>
            <option value="repository" disabled={isQca}>整个仓库</option>
            <option value="module" disabled={modules.length === 0}>指定模块</option>
            <option value="current" disabled={!currentModule}>当前学习模块{currentModule ? ` · ${currentModule.name}` : ''}</option>
          </select></label>
          {scope.kind === 'module' && <label className="agent-field"><span>模块</span><select className="agent-input" value={scope.moduleId ?? ''} onChange={(event) => { setScope({ kind: 'module', moduleId: event.target.value }); setConfirmed(false) }}>
            {modules.map((module) => <option key={module.id} value={module.id}>{module.name}</option>)}
          </select></label>}
          {scope.kind === 'module' && modules.length === 0 && <p className="generation-hint">正在读取当前仓库的结构工件；加载后可按真实文件选择生成范围。</p>}
          {scope.kind === 'module' && modules.length > 0 && <p className="generation-hint">已发现的语义模块优先显示；其余范围按真实文件列出，可直接选择单个文件生成。</p>}
          <div className="generation-features">
            {(Object.keys(FEATURE_LABELS) as SemanticFeature[]).map((feature) => <label key={feature} className="generation-check"><input type="checkbox" checked={isQca ? feature === 'knowledge-card' : features.includes(feature)} disabled={isQca || running} onChange={() => toggleFeature(feature)} /><span>{FEATURE_LABELS[feature]}</span></label>)}
          </div>
          {!isQca && <label className="agent-field"><span>本次生成模型（可覆盖问答模型）</span><input className="agent-input" value={modelOverride} onChange={(event) => { setModelOverride(event.target.value); setConfirmed(false) }} placeholder={config?.model ?? '沿用服务商配置模型'} /></label>}
          <p className="generation-hint">{isQca ? 'QCA 实验每次只生成一个指定模块的知识卡与学习路径；缓存与 BYOK 隔离。' : '生成与 Agent 问答使用独立请求、取消和用量；修改这里不会改写问答配置。'}</p>
        </section>
        <section className="generation-card">
          <h2>3. 运行方式</h2>
          <p className="generation-hint">不设请求数、token 或时长上限；批次会一直执行到完成、失败或你主动停止。可恢复错误最多自动重试 3 次，仅用于防止无限重试。</p>
          <div className="generation-estimate">
            <span>{planning ? '正在估算…' : plan ? `待请求 ${plan.batches.filter((batch) => !batch.cached).length} 批 · 缓存命中 ${plan.cacheHits} 批` : '完成配置后显示估算'}</span>
            {projected && <span>本地估算：输入 {projected.input.toLocaleString()} / 输出 {projected.output.toLocaleString()} / 合计 {projected.total.toLocaleString()} tokens</span>}
          </div>
          <p className="generation-warning">{isQca ? '开始即会向 Qoder Cloud Agents 发送所选模块资料，并可能消耗站点所有者 credits。停止请求不保证零计费；候选仍须通过同一套本地门禁。' : '开始前请确认模型与范围。停止请求不保证供应商零计费；Key 不写入缓存或工件，源码按不可信资料处理，不会自动回退 QCA。'}</p>
          <label className="generation-check generation-confirm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>{isQca ? '我确认向 QCA 发送此模块资料并承担站点 credits 消耗' : '我已确认本次模型与范围'}</span></label>
          <div className="generation-actions">
            <button className="btn btn-primary" disabled={!plan || planning || running || !confirmed || (isQca ? !qcaReady : !byokReady)} onClick={() => void start()}><ZapIcon /> 开始生成</button>
            {running && <button className="btn" onClick={() => controller.current?.abort()}>停止后续请求</button>}
          </div>
        </section>
      </div>

      {notice && <p className="generation-notice" role="status">{notice}</p>}
      {progress && <section className="generation-card generation-progress" aria-live="polite">
        <h2>生成进度 · {progress.status}</h2>
        <p>{progress.currentLabel ?? '等待下一批请求'} · {progress.completedBatches}/{progress.totalBatches} 批</p>
        <div className="generation-usage"><span>请求 {progress.usage.requests}</span><span>耗时 {(progress.usage.durationMs / 1000).toFixed(1)} 秒</span><span>供应商输入 {usageText(progress.usage.providerInputTokens)}</span><span>供应商输出 {usageText(progress.usage.providerOutputTokens)}</span><span>供应商总计 {usageText(progress.usage.providerTotalTokens)}</span>{isQca && <span>QCA credits {usageText(progress.usage.providerCredits)}</span>}</div>
        <p className="generation-hint">本地字符估算：输入 {progress.usage.estimatedInputTokens.toLocaleString()} / 输出 {progress.usage.estimatedOutputTokens.toLocaleString()}；供应商未报告用量时显示“未知”，不按字符伪造。{isQca && progress.usage.providerSessionId ? ` 最近会话：${progress.usage.providerSessionId}` : ''}</p>
        {progress.usage.stopReason && <p>停止原因：{progress.usage.stopReason}</p>}
        {progress.error && <p className="agent-field-error">{progress.error.code} · {progress.error.message}</p>}
      </section>}
      {semanticLayer && <section className="generation-card"><h2>当前语义工件</h2><p>{semanticLayer.provenance.kind === 'qca' ? 'QCA（实验）' : 'BYOK'} · 模型 {semanticLayer.provenance.model} · 服务商 {semanticLayer.provenance.providerHost} · 生成于 {semanticLayer.provenance.generatedAt}</p><div className="generation-features">{(Object.keys(FEATURE_LABELS) as SemanticFeature[]).map((feature) => <span className="generation-feature-state" key={feature} title={semanticLayer.features[feature].reason}>{FEATURE_LABELS[feature]}：{semanticLayer.features[feature].state}{feature === 'knowledge-card' && semanticLayer.gate.structure === 'degraded' ? '（降级）' : ''}</span>)}</div></section>}
    </div>
  )
}
