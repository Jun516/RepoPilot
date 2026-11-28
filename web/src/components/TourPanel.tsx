import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { LAYER_META, useApp } from '../store'
import { computeLayout, relationsOf, repositorySemanticMapSource, type SemanticMapSource } from '../lib/mapLayout'
import { CitationChip } from './CitationChip'
import { ArrowRightIcon, ChevronLeftIcon, ChevronRightIcon, CodeIcon, TargetIcon, XIcon } from './Icons'

export function TourPanel({ moduleId }: { moduleId: string }) {
  const pack = useApp((s) => s.pack)
  const repository = useApp((s) => s.repository)
  const tourStep = useApp((s) => s.tourStep)
  const gotoStep = useApp((s) => s.gotoStep)
  const nextStep = useApp((s) => s.nextStep)
  const prevStep = useApp((s) => s.prevStep)
  const exitTour = useApp((s) => s.exitTour)
  const openSource = useApp((s) => s.openSource)
  const openChallenges = useApp((s) => s.openChallenges)

  const source = useMemo<SemanticMapSource | null>(() => pack ?? (repository ? repositorySemanticMapSource(repository) : null), [pack, repository])
  const tour = useMemo(() => source ? computeLayout(source).tour : [], [source])
  const module = source?.modules.find((m) => m.id === moduleId)
  if (!source || !module) return null
  const meta = LAYER_META[module.layer]!
  const relations = relationsOf(source, module.id)
  const nameOf = (id: string) => source.modules.find((m) => m.id === id)?.name ?? id
  const challengeCount = source.challenges.filter((c) => c.moduleId === module.id).length
  const symbols = source.symbols
  const nextName = tour[tourStep + 1] ? nameOf(tour[tourStep + 1]!) : null

  return (
    <motion.aside
      className="module-panel tour-panel"
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 40 }}
      transition={{ type: 'spring', stiffness: 380, damping: 34 }}
      aria-label={`学习路径第 ${tourStep + 1} 步：${module.name}`}
    >
      <div className="vars" style={{ '--layer-color': meta.color, '--layer-soft': meta.soft } as React.CSSProperties}>
        <div className="panel-head">
          <div className="panel-head-top">
            <span className="tour-step-chip mono">第 {tourStep + 1} / {tour.length} 步</span>
            <span className="layer-chip">{meta.label}</span>
            <button className="panel-close" onClick={exitTour} aria-label="退出学习路径">
              <XIcon />
            </button>
          </div>
          <h3 className="panel-title">{module.name}</h3>
          <div className="panel-tagline">{module.tagline}</div>
        </div>

        <div className="panel-body">
          <div className="panel-section-label">模块讲解</div>
          <p className="panel-summary">{module.summary}</p>

          <div className="panel-section-label">协作关系（真实依赖边）</div>
          <div className="relation-list">
            {relations.length === 0 && <div className="relation-empty">该模块无直接依赖边。</div>}
            {relations.map((r) => (
              <button
                key={r.edgeId}
                className="relation-row"
                onClick={() => gotoStep(tour.indexOf(r.otherId))}
                title="跳到该模块的步骤"
              >
                <span className={`relation-dir ${r.direction}`}>{r.direction === 'out' ? '依赖 →' : '← 被依赖'}</span>
                <span className="relation-name">{nameOf(r.otherId)}</span>
                <span className="relation-label">{r.label}{r.typeOnly ? ' · 类型' : ''}</span>
              </button>
            ))}
          </div>

          <div className="panel-section-label">关键事实</div>
          <ul className="panel-details">
            {module.details.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>

          <div className="panel-section-label">入口源码</div>
          <CitationChip cite={module.entry} label="模块入口" />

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
                  <span className="symbol-loc">{ks.path.replace('src/', '')}:{ks.line}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="panel-foot tour-foot">
          <div className="tour-nav">
            <button className="btn btn-ghost" onClick={prevStep} disabled={tourStep === 0}>
              <ChevronLeftIcon /> 上一步
            </button>
            <button className="btn btn-green" style={{ flex: 1 }} onClick={nextStep} disabled={tourStep >= tour.length - 1}>
              {nextName ? `下一步：${nextName}` : '已完成路径'} <ChevronRightIcon />
            </button>
          </div>
          <div className="tour-actions">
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
      </div>
    </motion.aside>
  )
}