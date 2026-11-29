import { useState } from 'react'
import type { GraphEdge, LearningStep, ModuleCard } from '@schema'
import { CitationChip } from './CitationChip'

interface Props {
  repoId:string
  version:string
  steps:LearningStep[]
  modules:Pick<ModuleCard,'id'|'summary'|'details'>[]
  edges:Pick<GraphEdge,'id'|'from'|'to'|'label'>[]
}

function initialOrder(repoId:string,version:string,steps:LearningStep[]) {
  let hash = 2166136261
  for (const ch of JSON.stringify([repoId,version,steps.map(s => s.id)])) {
    hash = Math.imul(hash ^ ch.charCodeAt(0),16777619) >>> 0
  }
  const shift = 1 + hash % (steps.length-1)
  return steps.slice(shift).concat(steps.slice(0,shift))
}

export function PathOrderChallenge({ repoId,version,steps,modules,edges }:Props) {
  const reset = () => initialOrder(repoId,version,steps)
  const [order,setOrder] = useState(reset)
  const [submitted,setSubmitted] = useState(false)
  const move = (index:number,delta:number) => {
    const next = [...order]
    const [step] = next.splice(index,1)
    next.splice(index+delta,0,step!)
    setOrder(next)
    setSubmitted(false)
  }
  return <section className="path-order-challenge">
    <h3>学习路径顺序还原题</h3>
    <p>按当前工件的学习路径排列步骤。本题独立练习，不计入掌握度。</p>
    <ol>{order.map((s,i) => <li key={s.id}>{s.title} <small>{s.id}</small>{[-1,1].map(delta => {
      const label = delta < 0 ? '上移' : '下移'
      return <button key={delta} type="button" aria-label={label+s.title} aria-pressed={false}
        disabled={i+delta<0 || i+delta>=order.length} onClick={() => move(i,delta)}>{label}</button>
    })}</li>)}</ol>
    <button type="button" aria-pressed={submitted} onClick={() => setSubmitted(true)}>提交顺序</button>
    <button type="button" aria-pressed={false} onClick={() => {setOrder(reset());setSubmitted(false)}}>重新开始</button>
    {submitted && <div aria-live="polite">
      <strong>{order.every((s,i) => s.id===steps[i]?.id) ? '顺序正确' : '与工件路径顺序不同'}</strong>
      <h4>工件原顺序与逐步解析</h4>
      <ol>{steps.map(s => {
        const m = modules.find(item => item.id===s.moduleId)
        return <li key={s.id}><b>{s.title}</b> · {s.id}
          {m && <><p>{m.summary}</p><ul>{m.details.map((detail,i) => <li key={i}>{detail}</li>)}</ul></>}
          {edges.filter(e => s.relationEdgeIds.includes(e.id)).map(e => <p key={e.id}>{e.from} → {e.to} · {e.label ?? e.id}</p>)}
          {s.evidence.map((cite,i) => <CitationChip key={i} cite={cite} label={s.title}/>)}
        </li>
      })}</ol>
    </div>}
  </section>
}
