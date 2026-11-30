import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { LearningRepositoryView } from '@repopilot/repository'
import type { DisplayKnowledgePack } from '../store'
import { buildScene } from '../lib/demo/derive/buildScene'
import { buildStructuralScene } from '../lib/demo/derive/buildStructuralScene'
import { DemoEngine, type DemoSource } from '../lib/demo/engine'
import { DemoPanel } from '../lib/demo/panel'
import { DemoSceneSchema, type DemoScene } from '../lib/demo/scene'
import { useApp } from '../store'
import { ChevronLeftIcon, ChevronRightIcon, PlayIcon, XIcon } from './Icons'
import './DemoView.css'

function PauseIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M8 5v14M16 5v14" /></svg>
}

export function DemoView({ pack, repository }: { pack?: DisplayKnowledgePack; repository?: LearningRepositoryView }) {
  const semanticScene = useMemo<DemoScene | null>(() => {
    if (!repository?.capabilities.semanticDemo) return null
    for (const candidate of repository.demoScenes ?? []) {
      const parsed = DemoSceneSchema.safeParse(candidate)
      if (parsed.success && parsed.data.repoCommit === repository.repo.version) return parsed.data
    }
    return null
  }, [repository])
  const demo = useMemo<{ source: DemoSource; scene: DemoScene } | null>(() => {
    if (semanticScene && repository) return { source: { kind: 'semantic', repository }, scene: semanticScene }
    if (pack) return { source: { kind: 'preset', pack }, scene: buildScene(pack) }
    if (repository) return { source: { kind: 'structural', repository }, scene: buildStructuralScene(repository) }
    return null
  }, [semanticScene, pack, repository])
  const scene = demo?.scene
  const steps = scene?.steps ?? []
  const setView = useApp((s) => s.setView)
  const exitTour = useApp((s) => s.exitTour)
  const [stepIndex, setStepIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [showContext, setShowContext] = useState(false)
  const timelineRef = useRef<HTMLDivElement>(null)
  const activeStep = steps[stepIndex] ?? steps[0]
  const duration = activeStep?.durationMs ?? 0

  const goTo = useCallback((index: number) => {
    if (steps.length === 0) return
    setPlaying(false)
    setStepIndex(Math.max(0, Math.min(steps.length - 1, index)))
  }, [steps.length])

  const togglePlay = useCallback(() => {
    if (steps.length < 2) return
    if (playing) { setPlaying(false); return }
    if (stepIndex >= steps.length - 1) setStepIndex(0)
    setPlaying(true)
  }, [playing, stepIndex, steps.length])

  const exitDemo = useCallback(() => {
    setPlaying(false)
    exitTour()
    setView('map')
  }, [exitTour, setView])

  useEffect(() => { exitTour() }, [exitTour])
  useEffect(() => { setStepIndex(0); setPlaying(false); setShowContext(false) }, [pack, repository])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.matches('input, textarea, select, [contenteditable="true"]')) return
      if (event.key === 'ArrowRight') { event.preventDefault(); goTo(stepIndex + 1) }
      else if (event.key === 'ArrowLeft') { event.preventDefault(); goTo(stepIndex - 1) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goTo, stepIndex])

  useEffect(() => {
    if (!playing || steps.length < 2) return
    if (stepIndex >= steps.length - 1) { setPlaying(false); return }
    const timer = window.setTimeout(() => setStepIndex((index) => Math.min(index + 1, steps.length - 1)), duration)
    return () => window.clearTimeout(timer)
  }, [duration, playing, stepIndex, steps.length])

  useEffect(() => {
    const track = timelineRef.current
    const current = track?.querySelector<HTMLElement>(`[data-step-index="${stepIndex}"]`)
    if (track && current) track.scrollTo({ left: current.offsetLeft - track.clientWidth / 2 + current.clientWidth / 2, behavior: 'smooth' })
  }, [stepIndex])

  if (!demo || !scene || !activeStep) return <div className="demo-empty">当前工件没有可演示的结构。</div>
  const { source } = demo
  const stepIndices = Object.fromEntries(scene.steps.map((item, index) => [item.moduleId, index]))
  const repoName = source.kind === 'preset' ? source.pack.repo.name : source.repository.repo.name

  return (
    <div className="demo-view" data-playing={playing} data-step-index={stepIndex} data-step-id={activeStep.id} data-module-id={activeStep.moduleId} data-tier={activeStep.tier} data-full-context={showContext}>
      <section className="demo-stage" aria-label="等轴测模块协作演示">
        <div className="demo-stage-head">
          <div>
            <p className="demo-eyebrow">Architecture in focus</p>
            <h2 className="demo-stage-title">结构演示 · {repoName}</h2>
            <p className="demo-stage-subtitle">{source.kind === 'semantic' ? 'BYOK 模块讲解与已校验源码机制，非仓库运行追踪。' : source.kind === 'structural' ? '聚焦真实文件、符号与静态依赖，非仓库运行追踪。' : '沿学习路径探索结构，非仓库运行追踪。'}</p>
          </div>
          <span className="demo-live"><span className="demo-live-dot" />{playing ? 'PLAYING' : 'PAUSED'}</span>
        </div>
        <div className="demo-focus-tools">
          <label><input type="checkbox" className="demo-context-toggle" checked={showContext} onChange={(event) => setShowContext(event.target.checked)} />显示完整上下文</label>
          <span>{showContext ? '全图概览' : '仅当前模块与 1 跳邻居'}</span>
        </div>
        <DemoEngine source={source} step={activeStep} stepIndex={stepIndex} playing={playing} showContext={showContext} onStep={goTo} stepIndices={stepIndices} />
        <div className="demo-stage-foot"><span>当前聚焦 <strong>{activeStep.title}</strong></span></div>
      </section>
      <DemoPanel source={source} scene={scene} step={activeStep} stepIndex={stepIndex} onStep={goTo} />
      <section className="demo-controls" aria-label="演示播放控制">
        <div className="demo-control-head">
          <div className="demo-control-buttons">
            <button className="demo-control-btn demo-prev" onClick={() => goTo(stepIndex - 1)} disabled={stepIndex === 0} aria-label="上一步"><ChevronLeftIcon /> 上一步</button>
            <button className="demo-control-btn demo-play" onClick={togglePlay} aria-label={playing ? '暂停' : '播放'} aria-pressed={playing}>{playing ? <PauseIcon /> : <PlayIcon />}{playing ? '暂停' : stepIndex === steps.length - 1 ? '重播' : '播放'}</button>
            <button className="demo-control-btn demo-next" onClick={() => goTo(stepIndex + 1)} disabled={stepIndex === steps.length - 1} aria-label="下一步">下一步 <ChevronRightIcon /></button>
            <button className="demo-control-btn demo-exit" onClick={exitDemo} aria-label="退出演示"><XIcon /> 退出演示</button>
          </div>
          <div className="demo-control-status"><strong>第 {stepIndex + 1} / {steps.length} 步</strong><span>←/→ 切换 · 演示停留 {(duration / 1000).toFixed(1)} 秒</span></div>
        </div>
        <div className="demo-progress" aria-hidden><div className="demo-progress-fill" style={{ width: `${((stepIndex + 1) / steps.length) * 100}%` }} /></div>
        <div ref={timelineRef} className="demo-timeline" role="tablist" aria-label="演示步骤时间轴">
          {steps.map((step, index) => (
            <button key={step.id} className={`demo-step${index === stepIndex ? ' is-active' : ''}${index < stepIndex ? ' is-done' : ''}`}
              data-step-index={index} data-step-id={step.id} role="tab" aria-selected={index === stepIndex} onClick={() => goTo(index)} title={step.title}>
              <span className="demo-step-number">{index + 1}</span><span className="demo-step-name">{step.title}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
