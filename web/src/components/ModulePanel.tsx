import { useEffect } from 'react'
import { motion } from 'framer-motion'
import { LAYER_META, useApp } from '../store'
import { CitationChip } from './CitationChip'
import { ArrowRightIcon, CodeIcon, CompassIcon, TargetIcon, XIcon } from './Icons'

export function ModulePanel({ moduleId, goal }: { moduleId: string; goal?: {reason:string; files:string[]} }) {
  const pack = useApp((s) => s.pack)
  const repository = useApp((s) => s.repository)
  const selectModule = useApp((s) => s.selectModule)
  const openSource = useApp((s) => s.openSource)
  const openChallenges = useApp((s) => s.openChallenges)
  const askQuestion = useApp((s) => s.askQuestion)

  const module = pack?.modules.find((m) => m.id === moduleId) ?? repository?.modules?.find((m) => m.id === moduleId)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && selectModule(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectModule])

  if (!module) return null
  const meta = LAYER_META[module.layer]!
  const challengeCount = pack?.challenges.filter((c) => c.moduleId === module.id).length
    ?? repository?.challenges.filter((c) => c.moduleId === module.id).length ?? 0
  const symbols = pack?.symbols ?? repository?.symbols ?? []
  const pathSteps = pack?.learningPath?.steps ?? repository?.learningPath?.steps ?? []
  const stepIndex = pathSteps.findIndex((s) => s.moduleId === module.id)

  return (
    <motion.aside
      className="module-panel"
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 40 }}
      transition={{ type: 'spring', stiffness: 380, damping: 34 }}
      aria-label={`模块卡：${module.name}`}
    >
      <div className="vars" style={{ '--layer-color': meta.color, '--layer-soft': meta.soft } as React.CSSProperties}>
      <div className="panel-head">
        <div className="panel-head-top">
          <span className="layer-chip">{meta.label}</span>
          <button className="panel-close" onClick={() => selectModule(null)} aria-label="关闭模块卡">
            <XIcon />
          </button>
        </div>
        <h3 className="panel-title">{module.name}</h3>
        <div className="panel-tagline">{module.tagline}</div>
      </div>

      <div className="panel-body">
        {goal && <div className="goal-evidence"><strong>{goal.reason}</strong>
          {goal.files.length > 0 && <details><summary>参与计算的文件（仅唯一映射）</summary><ul>{goal.files.map(path => <li key={path}>{path}</li>)}</ul></details>}
        </div>}
        <div className="panel-section-label">模块讲解</div>
        <p className="panel-summary">{module.summary}</p>

        <div className="panel-section-label">关键事实</div>
        <ul className="panel-details">
          {module.details.map((d, i) => (
            <li key={i}>{d}</li>
          ))}
        </ul>

        <div className="panel-section-label">入口源码</div>
        <CitationChip cite={module.entry} label="模块入口" />

        <div className="panel-section-label">建议学习顺序</div>
        <div className="panel-order">
          <span className="panel-order-no mono">{stepIndex >= 0 ? `第 ${stepIndex + 1} / ${pathSteps.length} 步` : '未编入路径'}</span>
          <p className="panel-order-note">
            {stepIndex >= 0
              ? stepIndex === 0
                ? '路径起点：先读这个模块的入口与关键符号，再看它依赖谁。'
                : `建议在路径第 ${stepIndex} 步之后阅读；自由探索模式下顺序仅为建议。`
              : '学习路径未收录该模块，可按依赖入度与文件规模自由排序阅读。'}
          </p>
        </div>
        <div className="panel-ask-row">
          <button
            className="btn"
            type="button"
            onClick={() => askQuestion(`模块「${module.name}」的职责、入口与主要依赖是什么？请附可点击的源码引用。`, { mode: 'byok' })}
          >
            <CompassIcon /> 问 AI 取证
          </button>
          <span className="panel-ask-note">带入问答页 BYOK 输入框；Key 仅存页面内存，不自动发送。</span>
        </div>

        <div className="panel-section-label">关键符号（tree-sitter 解析）</div>
        <div className="symbol-list">
          {module.keySymbols.map((ks) => {
            const sym = symbols.find((s) => s.name === ks.name && s.path === ks.path && s.line === ks.line)
            return (
              <button
                key={`${ks.path}:${ks.line}:${ks.name}`}
                className="symbol-row"
                onClick={() => openSource({ path: ks.path, startLine: ks.line, endLine: sym?.endLine ?? ks.line, label: `符号 ${ks.name}` })}
                title="点击在源码查看器中定位"
              >
                <span className={`symbol-kind ${sym?.kind ?? ''}`}>{sym?.kind ?? '?'}</span>
                <span className="symbol-name">{ks.name}</span>
                <span className="symbol-loc">
                  {ks.path.replace('src/', '')}:{ks.line}
                </span>
              </button>
            )
          })}
        </div>

        <div className="panel-fixture-note">
          {repository?.provenance.semantic === 'byok'
            ? '本模块讲解由你的 BYOK 服务商生成，入口引用与关键符号均通过程序校验；未自动回退 QCA。'
            : module.fixture
              ? '本模块讲解为手工 fixture，已逐条对照源码并通过引用校验。符号与行号来自真实 tree-sitter 解析。'
              : '本模块讲解由 QCA 从真实源码生成，入口引用与关键符号均经程序校验。符号与行号来自真实 tree-sitter 解析。'}
        </div>
      </div>

      <div className="panel-foot">
        <button
          className="btn btn-primary"
          style={{ flex: 1 }}
          onClick={() => openSource({ path: module.entry.path, startLine: module.entry.startLine, endLine: module.entry.endLine, label: '模块入口' })}
        >
          <CodeIcon /> 查看源码
        </button>
        <button className="btn btn-honey" onClick={() => openChallenges(module.id)} disabled={challengeCount === 0}>
          <TargetIcon /> 挑战 {challengeCount > 0 ? `(${challengeCount})` : ''}
          <ArrowRightIcon />
        </button>
      </div>
      </div>
    </motion.aside>
  )
}