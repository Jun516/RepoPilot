import type { Citation, PublicKnowledgePack } from '@schema'
import type { LearningRepositoryView } from '@repopilot/repository'
import { CitationChip } from '../../components/CitationChip'
import type { DemoScene, DemoStep, PanelRow } from './scene'

function sourceLine(pack: PublicKnowledgePack | undefined, repository: LearningRepositoryView | undefined, cite: Citation): string {
  return (repository?.sourceText[cite.path] ?? pack?.source[cite.path])?.split('\n')[cite.startLine - 1] ?? ''
}

const rowLabels = { calls: '调用线索', ops: '源码操作', events: '事件线索', structure: '符号结构' }

export function DemoPanel({ pack, repository, semantic = false, scene, step, stepIndex, onStep }: {
  pack?: PublicKnowledgePack
  repository?: LearningRepositoryView
  semantic?: boolean
  scene: DemoScene
  step: DemoStep
  stepIndex: number
  onStep: (index: number) => void
}) {
  const module = semantic
    ? repository?.modules?.find((item) => item.id === step.moduleId)
    : pack?.modules.find((item) => item.id === step.moduleId)
  const flows = step.actions.filter((action) => action.kind === 'flow')
  const nameOf = (id: string) => semantic
    ? repository?.modules?.find((item) => item.id === id)?.name
      ?? repository?.moduleScopes?.find((item) => item.id === id)?.name ?? id
    : repository?.graph.nodes.find((node) => node.id === id)?.label
      ?? pack?.modules.find((item) => item.id === id)?.name ?? id
  const title = module?.name ?? nameOf(step.moduleId)
  const sourceLabel = `演示第 ${stepIndex + 1} 步 · ${title}`
  return (
    <aside className="demo-narration" aria-label={`演示旁白：${title}`}>
      <div className="demo-narration-head">
        <div className="demo-step-kicker">
          <span className="demo-step-count">STEP {String(stepIndex + 1).padStart(2, '0')} / {String(scene.steps.length).padStart(2, '0')}</span>
          <span className="demo-tier" data-tier={step.tier}>
            {step.tier === 'mechanism' ? 'mechanism · 源码机制' : step.tier === 'structural' ? 'structural · 结构演示' : 'narration · 无行为证据'}
          </span>
        </div>
        <h2 className="demo-narration-title">{step.title}</h2>
        <p className="demo-narration-tagline">{semantic ? module?.tagline ?? step.title : repository ? step.title : module!.tagline}</p>
        <p className="demo-mechanism-note">{semantic ? 'BYOK 讲解与源码机制已通过校验；动画仅展示证据，不表示实际执行。' : repository ? '文件、符号与依赖来自 tree-sitter 结构工件；动画不表示实际执行。' : '源码启发式 · 非运行追踪；展示源码线索，不代表执行结果。'}</p>
        {semantic
          ? <span className="demo-provenance">BYOK 语义层 · 已校验</span>
          : module && <span className="demo-provenance">{module.fixture ? 'fixture · 测试示例' : `来源：${pack!.generator.semantic}`}</span>}
      </div>
      <div className="demo-narration-body">
        <div className="demo-section-label">图中进度 · 结构计数</div>
        <p className="demo-metrics-note">{semantic ? '计数仅来自已校验的结构范围，不代表实际执行。' : repository ? '计数仅来自当前结构工件，不代表实际执行。' : '按入口与关键符号引用文件计算；累计值取学习路径至当前步的并集，不代表实际执行。'}</p>
        <div className="demo-metrics" aria-label="结构计数">
          {step.panel.filter((row) => row.kind === 'metrics').map((row) => (
            <div className="demo-metric" key={row.label} data-row-kind={row.kind} data-metric={row.label} data-value={row.value} data-cumulative={row.cumulative ?? false}>
              <span>{row.label}</span><strong key={`${step.id}-${row.label}`}>{row.value}</strong>
            </div>
          ))}
        </div>
        {step.panel.filter((row) => row.kind === 'stateDelta').map((row, index) => (
          <div key={index} className="demo-state-delta" data-row-kind="stateDelta">
            <p>源码中可见的赋值：{row.text}</p>
            <span className="demo-source-label">初始赋值 · 源码</span>
            <pre className="demo-source-line" data-evidence-role="init" data-path={row.init.cite.path} data-line={row.init.cite.startLine}>{sourceLine(pack, repository, row.init.cite)}</pre>
            <CitationChip cite={row.init.cite} label={sourceLabel} />
            <span className="demo-source-label">后续赋值 · 源码，非执行结果</span>
            <pre className="demo-source-line" data-evidence-role="update" data-path={row.update.cite.path} data-line={row.update.cite.startLine}>{sourceLine(pack, repository, row.update.cite)}</pre>
            <CitationChip cite={row.update.cite} label={sourceLabel} />
          </div>
        ))}
        {step.panel.filter((row): row is Extract<PanelRow, { kind: 'calls' | 'ops' | 'events' | 'structure' }> => row.kind === 'calls' || row.kind === 'ops' || row.kind === 'events' || row.kind === 'structure').map((row, index) => (
          <div key={`${row.kind}-${index}`} className="demo-source-row" data-row-kind={row.kind}>
            <span className="demo-source-label">{rowLabels[row.kind]} · 源码原文</span>
            <pre className="demo-source-line" data-path={row.evidence.cite.path} data-line={row.evidence.cite.startLine}>{row.text}</pre>
            <CitationChip cite={row.evidence.cite} label={sourceLabel} />
          </div>
        ))}
        {module ? <>
          <div className="demo-section-label">本步旁白 · {semantic ? '来自 BYOK 模块卡' : '来自工件模块卡'}</div>
          <p className="demo-summary">{module.summary}</p>
          <div className="demo-section-label">理解要点</div>
          <ul className="demo-detail-list">{module.details.map((detail, index) => <li key={index}>{detail}</li>)}</ul>
        </> : <><div className="demo-section-label">结构事实</div><p className="demo-summary">本步只展示文件、源码符号与静态依赖，不生成模块总结或机制结论。</p></>}
        {flows.length > 0 && <>
          <div className="demo-section-label">工件结构关系 · {flows.length} 条</div>
          <p className="demo-metrics-note">{semantic ? '连线来自模块范围内真实文件依赖的确定性聚合；不证明函数调用。' : repository ? '每条连线对应 graph 中一条文件级 import / reexport 边；不证明函数调用。' : '连线仅演示工件叙述关系，不证明调用；上方依赖计数独立取自 depEdges。'}</p>
          <div className="demo-relations">
            {flows.map((flow, flowIndex) => {
              const target = flow.fromModuleId === step.moduleId ? flow.toModuleId : flow.fromModuleId
              const index = scene.steps.findIndex((item) => item.moduleId === target)
              return <button key={`${flow.edgeId ?? 'source'}:${flow.fromModuleId}:${flow.toModuleId}:${flowIndex}`} className="demo-relation" data-edge-id={flow.edgeId} onClick={() => index >= 0 && onStep(index)} title="跳到相关模块">
                <span className="demo-relation-name">{nameOf(flow.fromModuleId)}</span>
                <span className="demo-relation-arrow">→</span>
                <span className="demo-relation-name">{nameOf(flow.toModuleId)}</span>
                <span className="demo-relation-label">{flow.payloadLabel}</span>
              </button>
            })}
          </div>
        </>}
        <div className="demo-section-label">逐步证据 · 点击定位源码</div>
        <div className="demo-evidence">
          {step.panel.filter((row) => row.kind === 'evidenceOnly').map((row) => (
            <CitationChip key={row.evidence.where} cite={row.evidence.cite} label={sourceLabel} />
          ))}
        </div>
      </div>
    </aside>
  )
}
