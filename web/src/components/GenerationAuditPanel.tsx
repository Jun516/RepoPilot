import { GATE_AUDIT_MODE } from '../lib/generation/version'
import { useState } from 'react'
import type { GenerationObservation } from '../lib/generation/types'

export function GenerationAuditPanel({ report, running }: { report: GenerationObservation; running: boolean }) {
  const [expanded, setExpanded] = useState(false)
  const counts = { a: 0, b: 0, c: 0, missing: 0, mismatch: 0 }
  for (const issue of report.issues) {
    counts[issue.checkType]++
    if (issue.checkType === 'a' && issue.reason === 'missing_anchor') counts.missing++
    if (issue.checkType === 'a' && issue.reason === 'anchor_mismatch') counts.mismatch++
  }
  return (
    <section className="generation-card">
      <h2>本次生成 · 门禁观察</h2>
      <p>门禁模式 {GATE_AUDIT_MODE} · 新增候选已复核 {report.checked} 批次（按响应计）。缓存回放不计入。</p>
      <dl>
        <dt>快照一致性</dt><dd>{counts.a} 条，其中缺 anchor {counts.missing} 条（单列，不计入误杀抽样分母），anchor 与区间原文不符 {counts.mismatch} 条</dd>
        <dt>符号归属</dt><dd>{counts.b} 条</dd>
        <dt>证据绑定</dt><dd>{counts.c} 条</dd>
        <dt>严格门禁未采用的候选动作与引用</dt><dd>{report.blockedItems} 项</dd>
        <dt>定向重修请求</dt><dd>{report.repairs.reduce((sum, item) => sum + item.requests, 0)} 次</dd>
        <dt>原门禁实际剔除</dt><dd>{report.removed} 项（已采用的新候选中的步骤、证据、关系、动作、展开符号和非指标面板行）</dd>
        <dt>本次仅按静态结构展示的模块</dt><dd>{running ? '生成结束后汇总' : report.structuralModules.join('、') || '无'}</dd>
      </dl>
      {report.repairs.map(item => <details key={item.moduleId}><summary>{item.moduleId} · {item.status} · {item.requests} 次请求</summary>
        <ul>{item.reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>
      </details>)}
      {!!report.unavailable.length && <p className="generation-warning">未完成影子检查的批次：{report.unavailable.join('、')}</p>}
      <details><summary>原门禁诊断（{report.gateReasons.length}）</summary>
        <ul>{report.gateReasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
      </details>
      <details onToggle={event => setExpanded(event.currentTarget.open)}>
        <summary>影子标记明细（{report.issues.length}）</summary>
        {expanded && <ol>{report.issues.map((issue, index) => <li key={index}>
          <strong>{issue.moduleOrBatch}</strong> · {issue.checkType} · {issue.reason}
          <div>{issue.citationLoc}</div>
          {issue.anchor && <div>候选原始锚点 <code>{issue.anchor}</code></div>}
          {issue.batchKey && <small>{issue.batchKey} · {issue.symbolId || '无符号 ID'}</small>}
          {issue.sourceSnippet && <code style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{issue.sourceSnippet}</code>}
        </li>)}</ol>}
      </details>
    </section>
  )
}
