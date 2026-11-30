import type { Node as SyntaxNode } from 'web-tree-sitter'
import {
  hashRepositoryAnalysis,
  sha256Hex,
  type RepoAnalysisArtifact,
  type RepositoryDependency,
  type RepositoryFile,
  type RepositoryLanguage,
  type RepositoryScope,
  type RepositorySymbol,
  type SourceProvenance,
} from './index'

export interface ParsedStructuralFile {
  path: string
  source: string
  bytes: number
  contentHash?: string
  language: RepositoryLanguage
  root: SyntaxNode | null
}

export interface StructuralAnalysisInput {
  repo: { id: string; url: string; ref: string; commit: string | null; contentHash: string; version: string }
  sourceProvenance: SourceProvenance
  scope: RepositoryScope
  parserVersion: string
  configHash: string
  generatedAt: string
  files: ParsedStructuralFile[]
  durationMs: number
  memory: RepoAnalysisArtifact['memory']
}

function countSourceLines(source: string): number {
  if (!source) return 0
  return source.split(/\r\n|\n|\r/).length - (source.endsWith('\n') || source.endsWith('\r') ? 1 : 0)
}

function countSyntax(root: SyntaxNode | null): { errors: number; missing: number } {
  if (!root) return { errors: 0, missing: 0 }
  let errors = root.type === 'ERROR' ? 1 : 0
  let missing = root.isMissing ? 1 : 0
  for (const child of root.namedChildren) {
    if (!child) continue
    const nested = countSyntax(child)
    errors += nested.errors
    missing += nested.missing
  }
  return { errors, missing }
}

function isExported(node: SyntaxNode): boolean {
  let current = node.parent
  while (current) {
    if (current.type === 'export_statement' || current.type === 'ambient_declaration') return true
    current = current.parent
  }
  return false
}

function isPublicPythonSymbol(node: SyntaxNode, name: string): boolean {
  if (name.startsWith('_')) return false
  let current = node.parent
  while (current) {
    if (current.type === 'function_definition' || current.type === 'class_definition') return false
    current = current.parent
  }
  return true
}

const DECL_KIND: Record<string, RepositorySymbol['kind']> = {
  function_declaration: 'function',
  function_signature: 'function',
  generator_function_declaration: 'function',
  class_declaration: 'class',
  interface_declaration: 'interface',
  type_alias_declaration: 'type',
  method_definition: 'method',
  method_signature: 'method',
  abstract_method_signature: 'method',
}

const PY_KIND: Record<string, RepositorySymbol['kind']> = {
  function_definition: 'function',
  class_definition: 'class',
}

function symbolId(path: string, kind: string, name: string, line: number): string {
  return `${path}#${kind}:${name}@${line}`
}

function collectSymbols(root: SyntaxNode | null, filePath: string, declarationFile: boolean,
  declarations: NonNullable<RepoAnalysisArtifact['astDeclarations']>): RepositorySymbol[] {
  if (!root) return []
  const symbols: RepositorySymbol[] = []
  const isPython = filePath.endsWith('.py')
  const add = (node: SyntaxNode, kind: RepositorySymbol['kind'], name: string, rangeNode = node): void => {
    const declaration = node.childForFieldName('value') ?? node
    const parameters = declaration.childForFieldName('parameters') ?? declaration.childForFieldName('parameter')
    const returns = declaration.childForFieldName('return_type') ?? node.childForFieldName('type')
    const parts = [parameters, returns].filter(part => part !== null)
    const signature = name.length + parts.reduce((n, part) => n + part.endIndex - part.startIndex, 0) <= 256
      ? name + parts.map(part => part.text).join('') : undefined
    const id = symbolId(filePath, kind, name, node.startPosition.row + 1)
    declarations[id] = { startColumn: node.startPosition.column, endColumn: rangeNode.endPosition.column, signature }
    symbols.push({
      id,
      name,
      kind,
      path: filePath,
      line: node.startPosition.row + 1,
      endLine: rangeNode.endPosition.row + 1,
      exported: isPython ? isPublicPythonSymbol(node, name) : isExported(node),
      declarationFile,
    })
  }
  const visit = (node: SyntaxNode): void => {
    if (isPython && node.type === 'decorated_definition') {
      const definition = node.childForFieldName('definition')
      if (definition) visit(definition)
      return
    }
    const kind = isPython ? PY_KIND[node.type] : DECL_KIND[node.type]
    if (kind) {
      const name = node.childForFieldName('name')?.text
      if (name) add(node, kind, name)
    } else if (!isPython && (node.type === 'lexical_declaration' || node.type === 'variable_declaration')) {
      const isConst = node.firstChild?.type === 'const'
      for (const declaration of node.namedChildren) {
        if (declaration?.type !== 'variable_declarator') continue
        const name = declaration.childForFieldName('name')?.text
        if (!name || !/^[A-Za-z_$][\w$]*$/.test(name)) continue
        add(declaration, isConst ? 'const' : 'variable', name)
      }
    } else if (isPython && node.type === 'expression_statement') {
      const assignment = node.firstNamedChild
      if (assignment?.type === 'assignment') {
        const name = assignment.childForFieldName('left')?.text
        if (name && /^[A-Za-z_]\w*$/.test(name)) add(assignment, 'variable', name)
      }
    }
    for (const child of node.namedChildren) if (child) visit(child)
  }
  visit(root)
  return symbols
}

function cjsExportedNames(root: SyntaxNode | null): Set<string> {
  const names = new Set<string>()
  if (!root) return names
  const addValue = (node: SyntaxNode): void => {
    if (node.type === 'identifier') names.add(node.text)
    else if (node.type === 'object') {
      for (const property of node.namedChildren) {
        if (property?.type === 'shorthand_property_identifier') names.add(property.text)
        else if (property?.type === 'pair') {
          const key = property.childForFieldName('key')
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

function normalizeBase(fromFile: string, specifier: string): string {
  const parts = fromFile.split('/')
  parts.pop()
  for (const part of specifier.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  return parts.join('/').replace(/^\.\//, '')
}

function typescriptEmittedCandidates(base: string): string[] {
  const match = base.match(/^(.*)\.(js|jsx|mjs|cjs)$/)
  if (!match) return []
  const stem = match[1]
  if (match[2] === 'jsx') return [`${stem}.tsx`]
  if (match[2] === 'mjs') return [`${stem}.mts`, `${stem}.d.mts`]
  if (match[2] === 'cjs') return [`${stem}.cts`, `${stem}.d.cts`]
  return [`${stem}.ts`, `${stem}.tsx`, `${stem}.d.ts`]
}

function resolveDependency(
  fromFile: string,
  specifier: string,
  known: Set<string>,
  language: RepositoryLanguage,
): { to: string | null; resolution: RepositoryDependency['resolution'] } {
  if (language === 'python') {
    const level = specifier.match(/^\.+/)?.[0].length ?? 0
    const parts = specifier.slice(level).split('.').filter(Boolean)
    if (parts.length === 0) return { to: null, resolution: 'unresolved' }
    let directory = fromFile.split('/').slice(0, -1)
    for (let index = 1; index < level; index += 1) directory.pop()
    const base = [...directory, ...parts].join('/')
    const candidates = [`${base}.py`, `${base}/__init__.py`]
    const resolved = candidates.find((candidate) => known.has(candidate))
    if (resolved) return { to: resolved, resolution: 'in-scope' }
    if (level === 0) return { to: null, resolution: 'external' }
    return { to: null, resolution: 'out-of-scope' }
  }
  if (!specifier.startsWith('.')) return { to: null, resolution: 'external' }
  const base = normalizeBase(fromFile, specifier)
  const javascript = language === 'javascript'
  const candidates = javascript
    ? [base, `${base}.js`, `${base}.mjs`, `${base}.cjs`, `${base}.jsx`, `${base}/index.js`]
    : [...typescriptEmittedCandidates(base), base, `${base}.ts`, `${base}.tsx`, `${base}.d.ts`, `${base}/index.ts`, `${base}/index.tsx`]
  const resolved = candidates.find((candidate) => known.has(candidate))
  if (resolved) return { to: resolved, resolution: 'in-scope' }
  return { to: null, resolution: 'out-of-scope' }
}

function collectDependencies(
  root: SyntaxNode | null,
  file: ParsedStructuralFile,
  known: Set<string>,
): RepositoryDependency[] {
  if (!root) return []
  const edges: RepositoryDependency[] = []
  const add = (specifier: string, kind: RepositoryDependency['kind'], typeOnly: boolean): void => {
    if (specifier === file.path) return
    const resolved = resolveDependency(file.path, specifier, known, file.language)
    edges.push({ from: file.path, specifier, kind, typeOnly, ...resolved })
  }
  const visit = (node: SyntaxNode): void => {
    if (file.language === 'python') {
      if (node.type === 'import_statement' || node.type === 'import_from_statement') {
        const specifiers: string[] = []
        if (node.type === 'import_statement') {
          for (const child of node.namedChildren) {
            if (child?.type === 'dotted_name' || child?.type === 'aliased_import') {
              specifiers.push(child.text.split(/\s+as\s+/)[0] ?? child.text)
            }
          }
        } else {
          const moduleName = node.childForFieldName('module_name')
          if (moduleName) specifiers.push(moduleName.text)
        }
        for (const specifier of specifiers) add(specifier, 'import', false)
      }
    } else if (node.type === 'import_statement' || node.type === 'export_statement') {
      const sourceNode = node.childForFieldName('source')
      if (sourceNode) {
        const typeOnly = node.type === 'import_statement' && node.children.some((child) => child?.type === 'type')
        add(sourceNode.text.slice(1, -1), node.type === 'import_statement' ? 'import' : 'reexport', Boolean(typeOnly))
      }
    } else if (node.type === 'call_expression' && node.childForFieldName('function')?.text === 'require') {
      const argument = node.childForFieldName('arguments')?.firstNamedChild
      if (argument?.type === 'string') add(argument.text.slice(1, -1), 'import', false)
    }
    for (const child of node.namedChildren) if (child) visit(child)
  }
  visit(root)
  return edges
}

export async function analyzeParsedRepository(input: StructuralAnalysisInput): Promise<RepoAnalysisArtifact> {
  const astDeclarations: NonNullable<RepoAnalysisArtifact['astDeclarations']> = {}
  const files: RepositoryFile[] = []
  const symbols: RepositorySymbol[] = []
  const dependencies: RepositoryDependency[] = []
  const sourceText: Record<string, string> = {}
  const hashedFiles: Array<{ path: string; contentHash: string }> = []
  const known = new Set(input.files.map((file) => file.path))
  let sourceLines = 0
  let syntaxErrors = 0
  let missingNodes = 0

  for (const file of input.files) {
    const normalized = file.source.replace(/\r\n/g, '\n')
    const contentHash = file.contentHash ?? await sha256Hex(normalized)
    const lineCount = countSourceLines(normalized)
    const quality = countSyntax(file.root)
    const declarationFile = file.path.endsWith('.d.ts')
    files.push({
      path: file.path,
      language: file.language,
      declarationFile,
      bytes: file.bytes,
      lineCount,
      contentHash,
      errorCount: quality.errors,
      missingCount: quality.missing,
    })
    sourceText[file.path] = normalized
    hashedFiles.push({ path: file.path, contentHash })
    sourceLines += lineCount
    syntaxErrors += quality.errors
    missingNodes += quality.missing
    const fileSymbols = collectSymbols(file.root, file.path, declarationFile, astDeclarations)
    if (/\.(mjs|cjs|js|jsx)$/.test(file.path)) {
      const exported = cjsExportedNames(file.root)
      for (const symbol of fileSymbols) if (exported.has(symbol.name)) symbol.exported = true
    }
    symbols.push(...fileSymbols)
    dependencies.push(...collectDependencies(file.root, file, known))
  }

  files.sort((a, b) => a.path.localeCompare(b.path))
  symbols.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line || a.id.localeCompare(b.id))
  dependencies.sort((a, b) => a.from.localeCompare(b.from) || a.specifier.localeCompare(b.specifier)
    || a.kind.localeCompare(b.kind) || Number(a.typeOnly) - Number(b.typeOnly))
  const analysisHash = await hashRepositoryAnalysis({
    repoVersion: input.repo.version,
    scopeHash: input.scope.scopeHash,
    configHash: input.configHash,
    files: hashedFiles.sort((a, b) => a.path.localeCompare(b.path)),
  })

  return {
    schemaVersion: 1,
    analysisHash,
    repo: input.repo,
    sourceProvenance: input.sourceProvenance,
    scope: input.scope,
    files,
    symbols,
    astDeclarations,
    depEdges: dependencies,
    sourceText,
    generator: {
      kind: 'static-analysis',
      parserVersion: input.parserVersion,
      configHash: input.configHash,
      generatedAt: input.generatedAt,
    },
    stats: {
      files: files.length,
      symbols: symbols.length,
      dependencies: dependencies.length,
      sourceLines,
      syntaxErrors,
      missingNodes,
      durationMs: input.durationMs,
      coverage: {
        fileDenominator: input.scope.candidateFiles,
        fileNumerator: files.length,
        lineDenominator: input.scope.candidateLines ?? sourceLines,
        lineNumerator: sourceLines,
      },
    },
    memory: input.memory,
  }
}
