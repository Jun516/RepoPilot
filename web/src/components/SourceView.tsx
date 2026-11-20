import { useMemo } from 'react'
import type { PublicKnowledgePack } from '@schema'
import { useApp } from '../store'
import { CodePane } from './CodePane'
import { FileIcon, FolderIcon, LocateIcon } from './Icons'

export function SourceView({ pack }: { pack: PublicKnowledgePack }) {
  const sourceTarget = useApp((s) => s.sourceTarget)
  const openSource = useApp((s) => s.openSource)
  const mobileFilesOpen = useApp((s) => s.mobileFilesOpen)
  const setMobileFiles = useApp((s) => s.setMobileFiles)

  const currentPath = sourceTarget?.path ?? 'src/vanilla.ts'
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

        <CodePane code={code} highlight={highlight} flashKey={sourceTarget?.nonce} />
      </div>
    </div>
  )
}