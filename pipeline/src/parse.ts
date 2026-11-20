import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'
import { Parser, Language, type Node as SyntaxNode } from 'web-tree-sitter'
import type { DepEdge, FileEntry, RepoSymbol, SymbolKind } from '@repopilot/schema'

const require = createRequire(import.meta.url)

export interface ParsedRepo {
  files: FileEntry[]
  symbols: RepoSymbol[]
  depEdges: DepEdge[]
  source: Record<string, string>
}

const DECL_KIND: Record<string, SymbolKind> = {
  function_declaration: 'function',
  function_signature: 'function',
  generator_function_declaration: 'function',
  class_declaration: 'class',
  interface_declaration: 'interface',
  type_alias_declaration: 'type',
}

async function walkDir(dir: string, base: string, out: string[]): Promise<void> {
  for (const ent of await readdir(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name)
    if (ent.isDirectory()) await walkDir(abs, base, out)
    else if (ent.name.endsWith('.ts')) out.push(path.relative(base, abs).split(path.sep).join('/'))
  }
}

function isExported(node: SyntaxNode): boolean {
  let cur: SyntaxNode | null = node.parent
  while (cur) {
    if (cur.type === 'export_statement') return true
    if (cur.type === 'ambient_declaration') return true
    cur = cur.parent
  }
  return false
}

function collectSymbols(root: SyntaxNode, filePath: string, out: RepoSymbol[]): void {
  const visit = (node: SyntaxNode): void => {
    const kind = DECL_KIND[node.type]
    if (kind) {
      const name = node.childForFieldName('name')?.text
      if (name) {
        out.push({
          name,
          kind,
          path: filePath,
          line: node.startPosition.row + 1,
          endLine: node.endPosition.row + 1,
          exported: isExported(node),
        })
      }
    } else if (node.type === 'lexical_declaration' || node.type === 'variable_declaration') {
      // 'const' 关键字是匿名节点，firstNamedChild 会跳过它
      const isConst = node.firstChild?.type === 'const'
      for (const decl of node.namedChildren) {
        if (!decl || decl.type !== 'variable_declarator') continue
        const name = decl.childForFieldName('name')?.text
        if (!name || !/^[A-Za-z_$][\w$]*$/.test(name)) continue
        out.push({
          name,
          kind: isConst ? 'const' : 'variable',
          path: filePath,
          line: decl.startPosition.row + 1,
          endLine: decl.endPosition.row + 1,
          exported: isExported(node),
        })
      }
    }
    for (const child of node.namedChildren) if (child) visit(child)
  }
  visit(root)
}

function resolveImport(fromFile: string, spec: string, known: Set<string>): string | null {
  if (!spec.startsWith('.')) return null
  const dir = path.posix.dirname(fromFile)
  const base = path.posix.normalize(path.posix.join(dir, spec))
  const candidates = [base, `${base}.ts`, `${base}.d.ts`, `${base}/index.ts`]
  for (const c of candidates) if (known.has(c)) return c
  return null
}

function collectEdges(root: SyntaxNode, filePath: string, known: Set<string>, out: DepEdge[]): void {
  const visit = (node: SyntaxNode): void => {
    if (node.type === 'import_statement' || node.type === 'export_statement') {
      const sourceNode = node.childForFieldName('source')
      if (sourceNode) {
        const spec = sourceNode.text.slice(1, -1)
        const to = resolveImport(filePath, spec, known)
        if (to && to !== filePath) {
          const typeOnly =
            node.type === 'import_statement' &&
            node.children.some((c) => c?.type === 'type' && c.text === 'type')
          out.push({
            from: filePath,
            to,
            kind: node.type === 'import_statement' ? 'import' : 'reexport',
            typeOnly,
          })
        }
      }
    }
    for (const child of node.namedChildren) if (child) visit(child)
  }
  visit(root)
}

export async function parseRepo(repoDir: string, srcSubdir = 'src'): Promise<ParsedRepo> {
  await Parser.init()
  const wasmPath = require.resolve('tree-sitter-wasms/out/tree-sitter-typescript.wasm')
  const language = await Language.load(wasmPath)
  const parser = new Parser()
  parser.setLanguage(language)

  const srcDir = path.join(repoDir, srcSubdir)
  const relPaths: string[] = []
  await walkDir(srcDir, repoDir, relPaths)
  relPaths.sort()

  const files: FileEntry[] = []
  const symbols: RepoSymbol[] = []
  const source: Record<string, string> = {}
  const trees: { path: string; root: SyntaxNode }[] = []

  for (const rel of relPaths) {
    const content = await readFile(path.join(repoDir, rel), 'utf8')
    const normalized = content.replace(/\r\n/g, '\n')
    source[rel] = normalized
    files.push({
      path: rel,
      size: Buffer.byteLength(normalized, 'utf8'),
      lineCount: normalized.replace(/\n$/, '').split('\n').length,
    })
    const tree = parser.parse(normalized)
    if (!tree) throw new Error(`tree-sitter 解析失败: ${rel}`)
    trees.push({ path: rel, root: tree.rootNode })
    collectSymbols(tree.rootNode, rel, symbols)
  }

  const known = new Set(relPaths)
  const depEdges: DepEdge[] = []
  const seen = new Set<string>()
  for (const { path: rel, root } of trees) {
    const edges: DepEdge[] = []
    collectEdges(root, rel, known, edges)
    for (const e of edges) {
      const key = `${e.from}|${e.to}|${e.kind}|${e.typeOnly}`
      if (!seen.has(key)) {
        seen.add(key)
        depEdges.push(e)
      }
    }
  }

  symbols.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line)
  return { files, symbols, depEdges, source }
}