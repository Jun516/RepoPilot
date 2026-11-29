import { useMemo } from 'react'
import type { LearningRepositoryView } from '@repopilot/repository'
import type { ModuleCard } from '@schema'
import { moduleFiles, repoHealth } from '../lib/analysis/repoHealth'
import { useApp } from '../store'

export function RepoHealthCard({ repo, cards }: { repo: LearningRepositoryView; cards: ModuleCard[] }) {
  const health = useMemo(() => repoHealth(repo), [repo])
  const owners = useMemo(() => moduleFiles(repo,cards), [repo,cards])
  const selectModule = useApp(s => s.selectModule)
  const setView = useApp(s => s.setView)
  const file = (path: string) => {
    const ids = owners.get(path)
    const card = ids?.size === 1 && cards.find(m => ids.has(m.id))
    return <span>{path}{card && <> · <button type="button" aria-pressed={false} onClick={() => {
      setView('map'); selectModule(card.id)
    }}>{card.name}</button></>}</span>
  }
  const { scope } = repo
  return <details className="health-card"><summary>文件级静态事实 · 仓库结构体检<br/>
    <small>{repo.repo.id} @ {repo.repo.version} · {scope.scopeRoot || '/'} · 纳入 {scope.includedFiles} 文件 · {scope.partialAnalysis ? '局部分析' : '全范围分析'}</small></summary>
    {!repo.files.length && <p>当前范围没有文件。</p>}
    <p>{[...health.languages].map(([lang,n]) => lang+' '+n+'（'+(n*100/repo.files.length).toFixed(1)+'%）').join(' · ')}</p>
    <p>范围内依赖 {health.edges}（其中 type-only {health.typeOnly}） · 范围外 {health.outside} · 未解析或端点缺失 {health.unresolved}</p>
    {!health.edges && <p>{health.outside && health.outside === repo.depEdges.length ? '所有依赖均在范围外。' : '当前范围没有可分析的依赖边。'}</p>}
    <h3>核心枢纽 · 前五</h3><ol>{health.hubs.map(f => <li key={f.path}>{file(f.path)} · 入 {f.inputs} / 出 {f.outputs} · {f.symbols} 符号 · {f.lines} 行</li>)}</ol>
    <details><summary>代表环与自环 · {health.cycles.length}</summary><ul>{health.cycles.map(c => <li key={JSON.stringify(c.path)}>{c.path.join(' → ')} · {c.typeOnly ? '纯类型环' : '含值依赖'}</li>)}</ul></details>
    <details><summary>孤岛文件 · {health.islands.length}</summary><ul>{health.islands.map(f => <li key={f.path}>{file(f.path)}</li>)}</ul></details>
  </details>
}
