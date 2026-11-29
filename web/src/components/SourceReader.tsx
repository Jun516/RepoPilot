import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { LearningRepositoryView } from '@repopilot/repository'
import type { PublicKnowledgePack } from '@schema'
import { useApp } from '../store'
import { importPortals } from '../lib/analysis/importPortal'
import { explainSelection, type SourceSelection } from '../lib/agent/explainSelection'
import { getConfigSnapshot, isConfigReady, subscribeConfig } from '../lib/agent/session'
import { AgentSettings } from './AgentSettings'
import { CodePane } from './CodePane'

type Picked = SourceSelection & { side: string }
type Answer = Awaited<ReturnType<typeof explainSelection>>
interface ReaderProps {
  path:string
  code:string
  highlight:{ startLine:number; endLine:number } | null
  flashKey?:number
}

function SourceReadingSession({ path, code, highlight, flashKey, repository, pack, pinned }: ReaderProps & {
  repository:LearningRepositoryView; pack?:PublicKnowledgePack; pinned:string | null
}) {
  const config = useSyncExternalStore(subscribeConfig,getConfigSnapshot)
  const open = useApp(s => s.openSource)
  const pin = useApp(s => s.pinSource)
  const back = useApp(s => s.backSource)
  const canBack = useApp(s => s.sourceHistory.length > 0)
  const root = useRef<HTMLDivElement>(null)
  const controller = useRef<AbortController | null>(null)
  const [picked,setPicked] = useState<Picked | null>(null)
  const [settings,setSettings] = useState(false)
  const [busy,setBusy] = useState(false)
  const [answer,setAnswer] = useState<Answer | null>(null)
  const [message,setMessage] = useState('')
  const portals = useMemo(() => importPortals(path,code,repository,pack),[path,code,repository,pack])
  const secondary = pinned ? repository.sourceText[pinned] ?? '' : ''
  const secondaryPortals = useMemo(() => pinned ? importPortals(pinned,secondary,repository,pack) : undefined,[pinned,secondary,repository,pack])
  const invalidate = useCallback(() => {
    controller.current?.abort()
    controller.current = null
    setBusy(false)
    setAnswer(null)
    setMessage('')
  },[])
  const select = useCallback((next:Picked | null) => {
    invalidate()
    setSettings(false)
    setPicked(next)
  },[invalidate])
  useLayoutEffect(() => {
    const unsubscribe = subscribeConfig(invalidate)
    const changed = () => {
      const selection = document.getSelection()
      if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return
      const range = selection.getRangeAt(0)
      const element = (n:Node) => n instanceof Element ? n : n.parentElement
      const first = element(range.startContainer)?.closest<HTMLElement>('.lc')
      const last = element(range.endContainer)?.closest<HTMLElement>('.lc')
      const pane = first?.closest<HTMLElement>('.code-scroll')
      if (!pane || !root.current?.contains(pane) || last?.closest('.code-scroll') !== pane || !first || !last) {
        if (root.current && [...root.current.querySelectorAll('.code-scroll')].some(el => range.intersectsNode(el))) select(null)
        return
      }
      const startLine = Number(first.parentElement?.dataset.line), endLine = Number(last.parentElement?.dataset.line)
      const file = pane.dataset.sourcePath!
      const lines = (repository.sourceText[file] ?? '').split('\n').slice(startLine-1,endLine)
      const offset = (el:Element,node:Node,index:number) => {
        const prefix = document.createRange()
        prefix.selectNodeContents(el)
        prefix.setEnd(node,index)
        return prefix.toString().length
      }
      if (!lines.length) return
      const end = offset(last,range.endContainer,range.endOffset)
      lines[lines.length-1] = lines.at(-1)!.slice(0,end)
      lines[0] = lines[0]!.slice(offset(first,range.startContainer,range.startOffset))
      const text = lines.join('\n')
      select(text ? {repoId:repository.repo.id,repoVersion:repository.repo.version,path:file,startLine,endLine,text,side:pane.parentElement!.dataset.side!} : null)
    }
    document.addEventListener('selectionchange',changed)
    return () => { document.removeEventListener('selectionchange',changed); unsubscribe(); controller.current?.abort(); controller.current=null }
  },[repository,select,invalidate])

  const linePick = (side:string,file:string,line:number,extend:boolean) => {
    const anchor = extend && picked?.side === side ? picked.startLine : line
    const startLine = Math.min(anchor,line), endLine = Math.max(anchor,line)
    select({repoId:repository.repo.id,repoVersion:repository.repo.version,path:file,startLine,endLine,side,
      text:(repository.sourceText[file] ?? '').split('\n').slice(startLine-1,endLine).join('\n')})
  }
  const send = async () => {
    if (!picked) return
    if (!isConfigReady(getConfigSnapshot())) { setSettings(true); return }
    invalidate()
    const request = new AbortController()
    controller.current = request
    setBusy(true)
    const { repoId,repoVersion,path,startLine,endLine,text } = picked
    try {
      const result = await explainSelection({repoId,repoVersion,path,startLine,endLine,text},request.signal)
      if (controller.current === request) setAnswer(result)
    } catch (error) {
      if (controller.current === request) setMessage(error instanceof Error ? error.message : '请求失败。')
    } finally {
      if (controller.current === request) { controller.current=null; setBusy(false) }
    }
  }

  return <div className="source-reader" ref={root}>
    <div className="reader-tools">
      <button type="button" aria-pressed={false} disabled={!canBack} onClick={back}>返回上个位置</button>
      <button type="button" aria-pressed={Boolean(pinned)} disabled={!pinned && !Object.hasOwn(repository.sourceText,path)} onClick={() => pin(pinned ? null : path)}>{pinned ? '关闭对照' : '固定到副栏'}</button>
      <small>选词或点行号提问，Shift 可连续选行</small>
    </div>
    <div onPointerDown={event => {
      if (picked && event.target instanceof Element && event.target.closest('.lc')) select(null)
    }} className={'reader-panes'+(pinned ? ' split' : '')}>
      <div className="reader-pane" data-side="main"><CodePane path={path} code={code} portals={portals} onPortal={p => open({path:p})}
        highlight={highlight} flashKey={flashKey} selected={picked?.side === 'main' ? picked : null} onLine={(n,e) => linePick('main',path,n,e)} /></div>
      {pinned && <div className="reader-pane" data-side="pinned"><strong>固定 · {pinned}</strong>
        <CodePane path={pinned} code={secondary} portals={secondaryPortals} onPortal={p => open({path:p})}
          selected={picked?.side === 'pinned' ? picked : null} onLine={(n,e) => linePick('pinned',pinned,n,e)} /></div>}
    </div>
    {picked && <aside className="selection-explanation" aria-label="源码选区解释">
      <strong>{picked.path} · L{picked.startLine}–{picked.endLine}</strong>
      <p>所选源码将发送给用户填写的 BYOK provider。</p>
      <button type="button" aria-pressed={settings} disabled={busy} onClick={send}>{isConfigReady(config) ? '发送所选源码并解释' : '配置 BYOK'}</button>
      {busy && <button type="button" aria-pressed={false} onClick={() => { invalidate(); setMessage('已取消。') }}>取消解释</button>}
      <button type="button" aria-pressed={false} onClick={() => select(null)}>关闭选区</button>
      {settings && <AgentSettings onSaved={() => setSettings(false)} />}
      <div role="status">{busy ? '正在解释…' : message}</div>
      {answer && <><p>{answer.text || '模型未返回文本'}</p>{answer.partial && <p>部分结果 · {answer.reason}</p>}<small>用量 · {answer.usage}</small></>}
    </aside>}
  </div>
}

export function SourceReader(props:ReaderProps) {
  const repository = useApp(s => s.repository)
  const pack = useApp(s => s.pack)
  const pinned = useApp(s => s.pinnedSource)
  if (!repository) return null
  return <SourceReadingSession key={JSON.stringify([repository.repo.id,repository.repo.version,props.path,props.flashKey,pinned])}
    {...props} repository={repository} pack={pack ?? undefined} pinned={pinned} />
}
