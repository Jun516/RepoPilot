import type { Citation } from '@schema'
import { citationLabel, useApp } from '../store'
import { LocateIcon, ShieldIcon } from './Icons'

export function CitationChip({ cite, label }: { cite: Citation; label?: string }) {
  const openSource = useApp((s) => s.openSource)
  return (
    <button
      className="cite-chip"
      title={`已验证引用 · 点击定位源码\n${cite.anchor ?? ''}`}
      onClick={() =>
        openSource({
          path: cite.path,
          startLine: cite.startLine,
          endLine: cite.endLine,
          label: label ?? '引用定位',
        })
      }
    >
      <LocateIcon />
      <span className="cite-path">{citationLabel(cite)}</span>
      <span className="cite-verified" aria-label="已验证">
        <ShieldIcon />
      </span>
    </button>
  )
}