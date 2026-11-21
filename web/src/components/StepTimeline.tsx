import { useEffect } from 'react'
import type { PublicKnowledgePack } from '@schema'
import { useApp } from '../store'

export function StepTimeline({ tour, pack }: { tour: string[]; pack: PublicKnowledgePack }) {
  const tourStep = useApp((s) => s.tourStep)
  const gotoStep = useApp((s) => s.gotoStep)
  const nextStep = useApp((s) => s.nextStep)
  const prevStep = useApp((s) => s.prevStep)
  const nameOf = (id: string) => pack.modules.find((m) => m.id === id)?.name ?? id

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); nextStep() }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); prevStep() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [nextStep, prevStep])

  return (
    <div className="step-timeline" role="tablist" aria-label="学习路径步骤">
      <div className="step-timeline-head">
        <span className="step-timeline-title">学习路径</span>
        <span className="step-timeline-count mono">第 {tourStep + 1} 步，共 {tour.length} 步</span>
      </div>
      <div className="step-track">
        {tour.map((id, i) => (
          <button
            key={id}
            role="tab"
            aria-selected={i === tourStep}
            className={`step-item${i === tourStep ? ' active' : ''}${i < tourStep ? ' done' : ''}`}
            onClick={() => gotoStep(i)}
            title={nameOf(id)}
          >
            <span className="step-dot mono">{i + 1}</span>
            <span className="step-label">{nameOf(id)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}