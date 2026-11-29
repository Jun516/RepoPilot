import { useId } from 'react'

interface Props {
  mastered: number
  learning: number
  total: number
  size?: number
  caption?: string
}

// 掌握度环：只画本机档案的真实计数，total 为 0 时显示「—」而不是 0%。
export function MasteryRing({ mastered, learning, total, size = 108, caption = '整体掌握度' }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const stroke = Math.max(8, Math.round(size * 0.09))
  const r = (size - stroke) / 2
  const circ = 2 * Math.PI * r
  const done = total > 0 ? Math.min(1, mastered / total) : 0
  const ongoing = total > 0 ? Math.min(1 - done, learning / total) : 0
  return (
    <div className="ui-ring" style={{ width: size, height: size }} role="img"
      aria-label={`${caption}：已掌握 ${mastered} / ${total || '—'}${total > 0 ? ` · ${Math.round(done * 100)}%` : ''}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <defs>
          <linearGradient id={`ring-done-${uid}`} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#f97316" />
            <stop offset="100%" stopColor="#7c3aed" />
          </linearGradient>
        </defs>
        <circle className="ui-ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
        {ongoing > 0 && (
          <circle className="ui-ring-ongoing" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke}
            strokeDasharray={`${circ * ongoing} ${circ}`}
            transform={`rotate(${-90 + done * 360} ${size / 2} ${size / 2})`} />
        )}
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round"
          stroke={`url(#ring-done-${uid})`} strokeDasharray={circ} strokeDashoffset={circ * (1 - done)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <div className="ui-ring-label" style={{ fontSize: Math.max(10, Math.round(size * 0.17)) }}>
        <b>{total > 0 ? `${Math.round(done * 100)}%` : '—'}</b>
        {caption && <span>{caption}</span>}
      </div>
    </div>
  )
}
