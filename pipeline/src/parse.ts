import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'
import { Parser, Language, type Node as SyntaxNode } from 'web-tree-sitter'
import type { DepEdge, FileEntry, RepoSymbol, SymbolKind } from '@repopilot/schema'

const require = createRequire(import.meta.url)

export type RepoLang = 'ts' | 'js' | 'py'

export interface ParsedRepo {
  files: FileEntry[]
  symbols: RepoSymbol[]
  depEdges: DepEdge[]
  source: Record<string, string>
}

const EXT_LANG: Record<string, 'typescript' | 'javascript' | 'python'> = {
  '.ts': 'typescript',
  '.js': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.py': 'python',
}

const DECL_KIND: Record<string, SymbolKind> = {
  function_declaration: 'function',
  function_signature: 'function',
  generator_function_declaration: 'function',
  class_declaration: 'class',
  interface_declaration: 'interface',
  type_alias_declaration: 'type',
}

const PY_KIND: Record<string, SymbolKind> = {
  function_definition: 'function',
  class_definition: 'class',
}

async function walkDir(dir: string, base: string, out: string[]): Promise<void> {
  for (const ent of await readdir(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name)
    if (ent.isDirectory()) await walkDir(abs, base, out)
    else if (EXT_LANG[path.extname(ent.name)]) out.push(path.relative(base, abs).split(path.sep).join('/'))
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

function isPyPublic(node: SyntaxNode, name: string): boolean {
  if (name.startsWith('_')) return false
  let cur: SyntaxNode | null = node.parent
  while (cur) {
    if (cur.type === 'function_definition' || cur.type === 'class_definition') return false
    cur = cur.parent
  }
  return true
}

function collectSymbols(root: SyntaxNode, filePath: string, out: RepoSymbol[]): void {
  const isPy = filePath.endsWith('.py')
  const visit = (node: SyntaxNode): void => {
    if (isPy && node.type === 'decorated_definition') {
      const def = node.childForFieldName('definition')
      if (def) visit(def)
      return
    }
    const kind = isPy ? PY_KIND[node.type] : DECL_KIND[node.type]
    if (kind) {
      const name = node.childForFieldName('name')?.text
      if (name) {
        out.push({
          name,
          kind,
          path: filePath,
          line: node.startPosition.row + 1,
          endLine: node.endPosition.row + 1,
          exported: isPy ? isPyPublic(node, name) : isExported(node),
        })
      }
    } else if (!isPy && (node.type === 'lexical_declaration' || node.type === 'variable_declaration')) {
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
    } else if (isPy && node.type === 'expression_statement') {
      const assign = node.firstNamedChild
      if (assign?.type === 'assignment') {
        const left = assign.childForFieldName('left')
        const name = left?.type === 'identifier' ? left.text : undefined
        if (name) {
          out.push({
            name,
            kind: 'variable',
            path: filePath,
            line: assign.startPosition.row + 1,
            endLine: assign.endPosition.row + 1,
            exported: isPyPublic(assign, name),
          })
        }
      }
    }
    for (const child of node.namedChildren) if (child) visit(child)
  }
  visit(root)
}

function typescriptEmittedCandidates(base: string): string[] {
  const match = base.match(/^(.*)\.(js|jsx|mjs|cjs)$/)
  if (!match) return []
  const stem = match[1]!
  if (match[2] === 'jsx') return [`${stem}.tsx`]
  if (match[2] === 'mjs') return [`${stem}.mts`, `${stem}.d.mts`]
  if (match[2] === 'cjs') return [`${stem}.cts`, `${stem}.d.cts`]
  return [`${stem}.ts`, `${stem}.tsx`, `${stem}.d.ts`]
}

function resolveImport(fromFile: string, spec: string, known: Set<string>): string | null {
  if (!spec.startsWith('.')) return null
  const dir = path.posix.dirname(fromFile)
  const base = path.posix.normalize(path.posix.join(dir, spec))
  const isJs = /\.(mjs|cjs|js)$/.test(fromFile)
  const candidates = isJs
    ? [base, `${base}.js`, `${base}.mjs`, `${base}.cjs`, `${base}.jsx`, `${base}/index.js`]
    : [...typescriptEmittedCandidates(base), base, `${base}.ts`, `${base}.tsx`, `${base}.d.ts`, `${base}/index.ts`, `${base}/index.tsx`]
  for (const c of candidates) if (known.has(c)) return c
  return null
}

function cjsExportedNames(root: SyntaxNode): Set<string> {
  const names = new Set<string>()
  const addValue = (node: SyntaxNode): void => {
    if (node.type === 'identifier') names.add(node.text)
    else if (node.type === 'object') {
      for (const prop of node.namedChildren) {
        if (!prop) continue
        if (prop.type === 'shorthand_property_identifier') names.add(prop.text)
        else if (prop.type === 'pair') {
          const key = prop.childForFieldName('key')
          if (key) names.add(key.text.replace(/^['"]|['"]$/g, ''))
        }
      }
    }
  }
  const visit = (node: SyntaxNode): void => {
    if (node.type === 'assignment_expression') {
      const left = node.childForFieldName('left')
      if (left?.type === 'member_expression' && /^(module\.exports|exports)(\.|$)/.test(left.text)) {
        const right = node.childForFieldName('right')
        if (right) addValue(right)
      }
    }
    for (const child of node.namedChildren) if (child) visit(child)
  }
  visit(root)
  return names
}

function resolvePyImport(fromFile: string, module: string, known: Set<string>): string | null {
  const level = module.match(/^\.+/)?.[0].length ?? 0
  const parts = module.slice(level).split('.').filter(Boolean)
  if (parts.length === 0) return null
  let dir: string
  if (level > 0) {
    dir = path.posix.dirname(fromFile)
    for (let i = 1; i < level; i++) dir = path.posix.dirname(dir)
  } else {
    dir = ''
  }
  const base = path.posix.normalize(path.posix.join(dir, ...parts))
  const candidates = [`${base}.py`, `${base}/__init__.py`]
  for (const c of candidates) if (known.has(c)) return c
  return null
}

function collectEdges(root: SyntaxNode, filePath: string, known: Set<string>, out: DepEdge[]): void {
  const isPy = filePath.endsWith('.py')
  const visit = (node: SyntaxNode): void => {
    if (isPy) {
      if (node.type === 'import_statement' || node.type === 'import_from_statement') {
        const specs: string[] = []
        if (node.type === 'import_statement') {
          for (const child of node.namedChildren) {
            if (!child) continue
            if (child.type === 'dotted_name' || child.type === 'aliased_import') specs.push(child.text.split(/\s+as\s+/)[0]!)
          }
        } else {
          const mod = node.childForFieldName('module_name')
          if (mod) specs.push(mod.text)
        }
        for (const spec of specs) {
          const to = resolvePyImport(filePath, spec, known)
          if (to && to !== filePath) out.push({ from: filePath, to, kind: 'import', typeOnly: false })
        }
      }
    } else if (node.type === 'import_statement' || node.type === 'export_statement') {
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
    } else if (node.type === 'call_expression' && node.childForFieldName('function')?.text === 'require') {
      const arg = node.childForFieldName('arguments')?.firstNamedChild
      if (arg?.type === 'string') {
        const spec = arg.text.slice(1, -1)
        const to = resolveImport(filePath, spec, known)
        if (to && to !== filePath) out.push({ from: filePath, to, kind: 'import', typeOnly: false })
      }
    }
    for (const child of node.namedChildren) if (child) visit(child)
  }
  visit(root)
}

export async function parseRepo(repoDir: string, srcSubdir: string | string[] = 'src'): Promise<ParsedRepo> {
  await Parser.init()
  const dirs = Array.isArray(srcSubdir) ? srcSubdir : [srcSubdir]
  const relPaths: string[] = []
  for (const d of dirs) await walkDir(path.join(repoDir, d), repoDir, relPaths)
  relPaths.sort()

  const parsers = new Map<string, Parser>()
  const parserFor = async (lang: string): Promise<Parser> => {
    let p = parsers.get(lang)
    if (!p) {
      const wasmPath = require.resolve(`tree-sitter-wasms/out/tree-sitter-${lang}.wasm`)
      const language = await Language.load(wasmPath)
      p = new Parser()
      p.setLanguage(language)
      parsers.set(lang, p)
    }
    return p
  }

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
    const parser = await parserFor(EXT_LANG[path.extname(rel)]!)
    const tree = parser.parse(normalized)
    if (!tree) throw new Error(`tree-sitter 解析失败: ${rel}`)
    trees.push({ path: rel, root: tree.rootNode })
    const before = symbols.length
    collectSymbols(tree.rootNode, rel, symbols)
    if (/\.(mjs|cjs|js)$/.test(rel)) {
      const exported = cjsExportedNames(tree.rootNode)
      for (let i = before; i < symbols.length; i++) {
        if (exported.has(symbols[i]!.name)) symbols[i]!.exported = true
      }
    }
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