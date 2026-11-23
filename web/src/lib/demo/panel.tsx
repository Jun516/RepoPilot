import type { PublicKnowledgePack } from '@schema'
import { CitationChip } from '../../components/CitationChip'
import type { DemoScene, DemoStep } from './scene'

export function DemoPanel({ pack, scene, step, stepIndex, onStep }: {
  pack: PublicKnowledgePack
  scene: DemoScene
  step: DemoStep
  stepIndex: number
  onStep: (index: number) => void
}) {
  const module = pack.modules.find((item) => item.id === step.moduleId)!
  const flows = step.actions.filter((action) => action.kind === 'flow')
  const nameOf = (id: string) => pack.modules.find((item) => item.id === id)?.name ?? id
  const sourceLabel = `演示第 ${stepIndex + 1} 步 · ${module.name}`
  return (
    <aside className="demo-narration" aria-label={`演示旁白：${module.name}`}>
      <div className="demo-narration-head">
        <div className="demo-step-kicker">
          <span className="demo-step-count">STEP {String(stepIndex + 1).padStart(2, '0')} / {String(scene.steps.length).padStart(2, '0')}</span>
          <span className="demo-tier" data-tier={step.tier}>
            {step.tier === 'mechanism' ? 'mechanism · 源码机制' : step.tier === 'structural' ? 'structural · 结构演示' : 'narration · 无行为证据'}
          </span>
        </div>
        <h2 className="demo-narration-title">{step.title}</h2>
        <p className="demo-narration-tagline">{module.tagline}</p>
        <span className="demo-provenance">{module.fixture ? 'fixture · 测试示例' : `来源：${pack.generator.semantic}`}</span>
      </div>
      <div className="demo-narration-body">
        <div className="demo-section-label">图中进度 · 结构计数</div>
        <p className="demo-metrics-note">按入口与关键符号引用文件计算；累计值取学习路径至当前步的并集，不代表实际执行。</p>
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
            <CitationChip cite={row.init.cite} label={sourceLabel} />
            <CitationChip cite={row.update.cite} label={sourceLabel} />
          </div>
        ))}
        <div className="demo-section-label">本步旁白 · 来自工件模块卡</div>
        <p className="demo-summary">{module.summary}</p>
        <div className="demo-section-label">理解要点</div>
        <ul className="demo-detail-list">{module.details.map((detail, index) => <li key={index}>{detail}</li>)}</ul>
        {flows.length > 0 && <>
          <div className="demo-section-label">工件结构关系 · {flows.length} 条</div>
          <p className="demo-metrics-note">连线仅演示工件叙述关系，不证明调用；上方依赖计数独立取自 depEdges。</p>
          <div className="demo-relations">
            {flows.map((flow) => {
              const target = flow.fromModuleId === step.moduleId ? flow.toModuleId : flow.fromModuleId
              const index = scene.steps.findIndex((item) => item.moduleId === target)
              return <button key={flow.edgeId} className="demo-relation" data-edge-id={flow.edgeId} onClick={() => index >= 0 && onStep(index)} title="跳到相关模块">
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
