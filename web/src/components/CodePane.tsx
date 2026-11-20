import { useEffect, useRef } from 'react'
import { Highlight, type PrismTheme } from 'prism-react-renderer'

const honeyInkTheme: PrismTheme = {
  plain: { color: '#ede4d3', backgroundColor: 'transparent' },
  styles: [
    { types: ['comment', 'prolog', 'doctype', 'cdata'], style: { color: '#7d6e59', fontStyle: 'italic' } },
    { types: ['punctuation'], style: { color: '#a8987f' } },
    { types: ['keyword', 'operator'], style: { color: '#f0a832' } },
    { types: ['string', 'char', 'attr-value'], style: { color: '#8fd6a8' } },
    { types: ['function', 'function-variable'], style: { color: '#82b4f5' } },
    { types: ['number', 'boolean', 'constant'], style: { color: '#e8c07a' } },
    { types: ['class-name', 'builtin', 'interface'], style: { color: '#c9a6f7' } },
    { types: ['property', 'attr-name', 'symbol'], style: { color: '#e0b88a' } },
    { types: ['parameter', 'variable'], style: { color: '#ede4d3' } },
    { types: ['regex', 'important'], style: { color: '#f28b82' } },
    { types: ['deleted'], style: { color: '#f28b82' } },
    { types: ['inserted'], style: { color: '#8fd6a8' } },
  ],
}

interface CodePaneProps {
  code: string
  highlight?: { startLine: number; endLine: number } | null
  flashKey?: number
}

export function CodePane({ code, highlight, flashKey }: CodePaneProps) {
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!highlight || !scrollRef.current) return
    const el = scrollRef.current.querySelector<HTMLElement>(`[data-line="${highlight.startLine}"]`)
    if (el) {
      const container = scrollRef.current
      const top = el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2
      container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
    }
  }, [highlight?.startLine, highlight?.endLine, flashKey])

  return (
    <div className="code-scroll" ref={scrollRef}>
      <Highlight theme={honeyInkTheme} code={code.replace(/\n$/, '')} language="tsx">
        {({ tokens, getLineProps, getTokenProps }) => (
          <pre key={flashKey ?? 0} className="code-pane" style={{ margin: 0, background: 'transparent' }}>
            {tokens.map((line, i) => {
              const lineNo = i + 1
              const inRange =
                highlight && lineNo >= highlight.startLine && lineNo <= highlight.endLine
              const lineProps = getLineProps({ line })
              return (
                <div
                  key={i}
                  {...lineProps}
                  data-line={lineNo}
                  className={`code-line${inRange ? ' hl' : ''}${inRange && flashKey ? ' flash' : ''}`}
                  style={{ ...lineProps.style, animationDelay: '0s' }}
                >
                  <span className="ln">{lineNo}</span>
                  <span className="lc">
                    {line.map((token, key) => (
                      <span key={key} {...getTokenProps({ token })} />
                    ))}
                  </span>
                </div>
              )
            })}
          </pre>
        )}
      </Highlight>
    </div>
  )
}