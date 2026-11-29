import { useMemo } from 'react'
import type { LearningRepositoryView } from '@repopilot/repository'
import type { PublicKnowledgePack } from '@schema'
import { useApp } from '../store'
import { SourceReader } from './SourceReader'
import { CompassIcon, FileIcon, FolderIcon, LocateIcon } from './Icons'

// V1.0 UI-2：工具栏尾部提供「问 AI 取证」入口，把当前文件带到问答页 BYOK 输入框（不自动发送）。
function AskFileButton({ path }: { path: string }) {
  const askQuestion = useApp((s) => s.askQuestion)
  if (!path) return null
  return (
    <button
      type="button"
      className="btn btn-sm source-ask-btn"
      onClick={() => askQuestion(`文件 ${path} 的职责、导出符号与被谁依赖？请只读源码并附可点击的 file:line 引用。`, { mode: 'byok' })}
    >
      <CompassIcon /> 问 AI 取证
    </button>
  )
}

function PresetSourceView({ pack }: { pack: PublicKnowledgePack }) {
  const sourceTarget = useApp((s) => s.sourceTarget)
  const openSource = useApp((s) => s.openSource)
  const mobileFilesOpen = useApp((s) => s.mobileFilesOpen)
  const setMobileFiles = useApp((s) => s.setMobileFiles)

  const currentPath = sourceTarget?.path ?? (pack.source['src/vanilla.ts'] !== undefined ? 'src/vanilla.ts' : pack.files[0]?.path ?? '')
  const file = pack.files.find((f) => f.path === currentPath)
  const code = pack.source[currentPath] ?? ''

  const groups = useMemo(() => {
    const map = new Map<string, typeof pack.files>()
    for (const f of pack.files) {
      const dir = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : 'src'
      const list = map.get(dir) ?? []
      list.push(f)
      map.set(dir, list)
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [pack])

  const fileSymbols = useMemo(
    () => pack.symbols.filter((s) => s.path === currentPath && s.exported),
    [pack, currentPath],
  )

  const highlight =
    sourceTarget?.path === currentPath && sourceTarget.startLine
      ? { startLine: sourceTarget.startLine, endLine: sourceTarget.endLine ?? sourceTarget.startLine }
      : null

  return (
    <div className="view source-view">
      <aside className={`file-tree${mobileFilesOpen ? ' mobile-open' : ''}`}>
        <div className="file-tree-head">
          <span>文件清单 · {pack.files.length}</span>
          <button className="panel-close mobile-files-btn" onClick={() => setMobileFiles(false)} aria-label="关闭文件列表">✕</button>
        </div>
        <div className="file-tree-body">
          {groups.map(([dir, files]) => (
            <div key={dir}>
              <div className="file-group-label">
                <FolderIcon /> {dir}/
              </div>
              {files.map((f) => (
                <button
                  key={f.path}
                  className={`file-item${f.path === currentPath ? ' active' : ''}`}
                  onClick={() => openSource({ path: f.path })}
                >
                  <FileIcon />
                  {f.path.slice(dir.length + 1)}
                  <span className="file-lines">{f.lineCount}L</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      </aside>

      <div className="source-main">
        <div className="source-toolbar">
          <button className="icon-btn mobile-files-btn" onClick={() => setMobileFiles(true)}>
            <FolderIcon /> 文件
          </button>
          <span className="source-path">
            <FileIcon /> {currentPath}
          </span>
          <span className="source-meta">{file?.lineCount ?? 0} 行 · {file?.size ?? 0} B</span>
          {highlight && sourceTarget?.label && (
            <span className="source-target-label">
              <LocateIcon /> {sourceTarget.label} · L{highlight.startLine}
              {highlight.endLine !== highlight.startLine ? `–${highlight.endLine}` : ''}
            </span>
          )}
          <AskFileButton path={currentPath} />
        </div>

        {fileSymbols.length > 0 && (
          <div className="symbol-strip" aria-label="当前文件导出符号">
            {fileSymbols.map((s) => (
              <button
                key={`${s.name}:${s.line}`}
                className="symbol-pill"
                onClick={() => openSource({ path: s.path, startLine: s.line, endLine: s.endLine, label: `符号 ${s.name}` })}
                title={`${s.kind} · 第 ${s.line} 行`}
              >
                <span className="k">{s.kind}</span>
                {s.name}
              </button>
            ))}
          </div>
        )}

        <SourceReader path={currentPath} code={code} highlight={highlight} flashKey={sourceTarget?.nonce} />
      </div>
    </div>
  )
}

function StructuralSourceView({ repository }: { repository: LearningRepositoryView }) {
  const sourceTarget = useApp((s) => s.sourceTarget)
  const openSource = useApp((s) => s.openSource)
  const mobileFilesOpen = useApp((s) => s.mobileFilesOpen)
  const setMobileFiles = useApp((s) => s.setMobileFiles)
  const currentPath = sourceTarget?.path ?? repository.files[0]?.path ?? ''
  const file = repository.files.find((item) => item.path === currentPath)
  const code = repository.sourceText[currentPath] ?? ''
  const groups = useMemo(() => repository.groups.filter((group) => group.kind !== 'root'), [repository])
  const fileSymbols = useMemo(() => repository.symbols.filter((symbol) => symbol.path === currentPath), [repository, currentPath])
  const highlight = sourceTarget?.path === currentPath && sourceTarget.startLine
    ? { startLine: sourceTarget.startLine, endLine: sourceTarget.endLine ?? sourceTarget.startLine }
    : null
  return (
    <div className="view source-view">
      <aside className={`file-tree${mobileFilesOpen ? ' mobile-open' : ''}`}>
        <div className="file-tree-head"><span>文件清单 · {repository.files.length}</span><button className="panel-close mobile-files-btn" onClick={() => setMobileFiles(false)} aria-label="关闭文件列表">✕</button></div>
        <div className="file-tree-body">
          {groups.map((group) => <div key={group.id}>
            <div className="file-group-label"><FolderIcon /> {group.path}/</div>
            {repository.files.filter((item) => item.path.startsWith(`${group.path}/`) && !item.path.slice(group.path.length + 1).includes('/')).map((item) => (
              <button key={item.path} className={`file-item${item.path === currentPath ? ' active' : ''}`} onClick={() => openSource({ path: item.path })}>
                <FileIcon />{item.path.slice(group.path.length + 1)}<span className="file-lines">{item.lineCount}L</span>
              </button>
            ))}
          </div>)}
          {repository.files.filter((item) => !item.path.includes('/')).map((item) => (
            <button key={item.path} className={`file-item${item.path === currentPath ? ' active' : ''}`} onClick={() => openSource({ path: item.path })}>
              <FileIcon />{item.path}<span className="file-lines">{item.lineCount}L</span>
            </button>
          ))}
        </div>
      </aside>
      <div className="source-main">
        <div className="source-toolbar"><button className="icon-btn mobile-files-btn" onClick={() => setMobileFiles(true)}><FolderIcon /> 文件</button>
          <span className="source-path"><FileIcon /> {currentPath || '无源码文件'}</span>
          <span className="source-meta">{file?.lineCount ?? 0} 行 · {file?.bytes ?? 0} B · {file?.language ?? '—'}</span>
          {highlight && sourceTarget?.label && <span className="source-target-label"><LocateIcon /> {sourceTarget.label} · L{highlight.startLine}{highlight.endLine !== highlight.startLine ? `–${highlight.endLine}` : ''}</span>}
          <AskFileButton path={currentPath} />
        </div>
        {fileSymbols.length > 0 && <div className="symbol-strip" aria-label="当前文件符号">{fileSymbols.map((symbol) => (
          <button key={`${symbol.name}:${symbol.line}`} className="symbol-pill" onClick={() => openSource({ path: symbol.path, startLine: symbol.line, endLine: symbol.endLine, label: `符号 ${symbol.name}` })} title={`${symbol.kind} · 第 ${symbol.line} 行`}>
            <span className="k">{symbol.kind}</span>{symbol.name}
          </button>
        ))}</div>}
        <SourceReader path={currentPath} code={code} highlight={highlight} flashKey={sourceTarget?.nonce} />
        {repository.scope.partialAnalysis && <div className="source-scope-note">局部分析 · scopeRoot = {repository.scope.scopeRoot || '.'} · 仅展示已纳入工件 {repository.files.length} 个文件。</div>}
      </div>
    </div>
  )
}

export function SourceView({ pack, repository }: { pack?: PublicKnowledgePack; repository?: LearningRepositoryView }) {
  if (pack) return <PresetSourceView pack={pack} />
  if (repository) return <StructuralSourceView repository={repository} />
  return <div className="view-empty">仓库源码工件不可用。</div>
}