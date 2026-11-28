import { Language, Parser } from 'web-tree-sitter'
import coreUrl from 'web-tree-sitter/tree-sitter.wasm?url'
import { analyzeBrowserCallGraph, type BrowserCallGraphFile } from '../../../../packages/callgraph/src/browser'

interface AnalyzeRequest {
  type: 'analyze'
  requestId: string
  repo: { id: string; commit: string }
  files: { path: string; source: string }[]
  wasm: { typescript: ArrayBuffer; javascript: ArrayBuffer; python: ArrayBuffer }
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<AnalyzeRequest>) => void) | null
  postMessage: (message: unknown) => void
}

scope.onmessage = async (event: MessageEvent<AnalyzeRequest>) => {
  const request = event.data
  if (request.type !== 'analyze') return
  try {
    await Parser.init({ locateFile: () => coreUrl })
    const languages = {
      typescript: await Language.load(request.wasm.typescript),
      javascript: await Language.load(request.wasm.javascript),
      python: await Language.load(request.wasm.python),
    }
    const parsers = new Map<string, Parser>()
    const parserFor = (language: keyof typeof languages): Parser => {
      let parser = parsers.get(language)
      if (!parser) {
        parser = new Parser()
        parser.setLanguage(languages[language])
        parsers.set(language, parser)
      }
      return parser
    }
    const parsed: BrowserCallGraphFile[] = []
    for (const file of request.files) {
      const language = file.path.endsWith('.py') ? 'python' : /\.(mjs|cjs|js|jsx)$/.test(file.path) ? 'javascript' : 'typescript'
      const tree = parserFor(language).parse(file.source)
      if (!tree) throw new Error(`tree-sitter returned no tree: ${file.path}`)
      parsed.push({ path: file.path, source: file.source, root: tree.rootNode })
    }
    const result = analyzeBrowserCallGraph({ repo: request.repo, files: parsed, generatedAt: new Date().toISOString() })
    scope.postMessage({ type: 'result', requestId: request.requestId, ...result })
  } catch (error) {
    scope.postMessage({ type: 'error', requestId: request.requestId, message: error instanceof Error ? error.message : String(error) })
  }
}
