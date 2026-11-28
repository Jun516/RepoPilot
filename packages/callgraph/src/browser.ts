import {
  CallGraphArtifactSchema,
  functionNodeId,
  type CallGraphArtifact,
  type CallGraphEdge,
  type CallGraphNode,
  type CallSite,
  type Resolution,
} from './index'

export interface BrowserSyntaxNode {
  readonly type: string
  readonly text: string
  readonly startPosition: { row: number; column: number }
  readonly endPosition: { row: number; column: number }
  readonly hasError: boolean
  readonly parent: BrowserSyntaxNode | null
  readonly namedChildren: readonly BrowserSyntaxNode[]
  childForFieldName(name: string): BrowserSyntaxNode | null
}

export interface BrowserCallGraphFile {
  path: string
  source: string
  root: BrowserSyntaxNode
}

export interface BrowserCallGraphInput {
  repo: { id: string; commit: string }
  files: BrowserCallGraphFile[]
  generatedAt: string
}

export interface BrowserCallGraphResult {
  artifact: CallGraphArtifact
  diagnostics: { path: string; reason: string }[]
}

export interface CallGraphExpectation {
  repoId: string
  repoVersion: string
  analysisHash?: string
}

export interface CallGraphGoldEdge {
  callerId: string
  calleeId: string
  callSite: CallSite
}

export interface CallGraphGateResult {
  status: 'passed' | 'failed'
  precision?: number
  recall?: number
  locatableRate?: number
  reasons: string[]
}

export interface BrowserCallGraphAdaptation {
  capability: 'function' | 'file'
  status: 'ready' | 'degraded' | 'rejected'
  artifact?: CallGraphArtifact
  issues: { code: string; message: string }[]
}

interface Definition {
  node: CallGraphNode
  syntax: BrowserSyntaxNode
  bindingName: string
}

interface ImportBinding {
  local: string
  targetPath: string
  importedName: string
  namespace: boolean
}

const JS_FUNCTIONS = new Set([
  'function_declaration',
  'generator_function_declaration',
  'function_expression',
  'generator_function',
  'arrow_function',
  'method_definition',
])
const PY_FUNCTIONS = new Set(['function_definition'])
const CLASSES = new Set(['class_declaration', 'class_definition'])
const TS_EXTENSIONS = ['.ts', '.tsx', '.d.ts']
const JS_EXTENSIONS = ['.js', '.mjs', '.cjs', '.jsx']

function isPython(path: string): boolean {
  return path.endsWith('.py')
}

function resolveModule(from: string, specifier: string, known: Set<string>): string | undefined {
  if (isPython(from)) {
    const level = specifier.match(/^\.+/)?.[0].length ?? 0
    const parts = specifier.slice(level).split('.').filter(Boolean)
    if (parts.length === 0) return undefined
    let directory = level === 0 ? '' : from.slice(0, from.lastIndexOf('/') + 1).replace(/\/$/, '')
    for (let index = 1; index < level; index++) {
      const slash = directory.lastIndexOf('/')
      directory = slash < 0 ? '' : directory.slice(0, slash)
    }
    const base = [directory, ...parts].filter(Boolean).join('/')
    return [`${base}.py`, `${base}/__init__.py`].find((candidate) => known.has(candidate))
  }
  if (!specifier.startsWith('.')) return undefined
  const parts: string[] = []
  for (const part of `${from.slice(0, from.lastIndexOf('/') + 1)}${specifier}`.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  const base = parts.join('/')
  const extensions = JS_EXTENSIONS.some((extension) => from.endsWith(extension))
    ? ['', '.js', '.jsx', '.mjs', '.cjs', '/index.js']
    : ['', ...TS_EXTENSIONS, '/index.ts']
  return extensions.map((extension) => `${base}${extension}`).find((candidate) => known.has(candidate))
}

function syntaxKey(path: string, node: BrowserSyntaxNode): string {
  return JSON.stringify([path, node.type, node.startPosition.row, node.startPosition.column, node.endPosition.row, node.endPosition.column])
}

function definitionName(node: BrowserSyntaxNode): string | undefined {
  const declared = node.childForFieldName('name')?.text
  if (declared) return declared
  let parent = node.parent
  if (parent?.type === 'variable_declarator') return parent.childForFieldName('name')?.text
  if (parent?.type === 'pair') return parent.childForFieldName('key')?.text
  if (parent?.type === 'assignment_expression') {
    const left = parent.childForFieldName('left')
    if (left?.type === 'identifier') return left.text
  }
  return undefined
}

function collectDefinitions(file: BrowserCallGraphFile, out: Definition[]): void {
  const visit = (node: BrowserSyntaxNode): void => {
    const python = isPython(file.path)
    if ((python ? PY_FUNCTIONS : JS_FUNCTIONS).has(node.type) || CLASSES.has(node.type)) {
      const name = definitionName(node)
      if (name) {
        const kind = CLASSES.has(node.type) ? 'class' : node.type === 'method_definition' ? 'method' : 'function'
        const startLine = node.startPosition.row + 1
        out.push({
          node: {
            id: functionNodeId(file.path, kind, name, startLine),
            name,
            kind,
            path: file.path,
            startLine,
            endLine: node.endPosition.row + 1,
          },
          syntax: node,
          bindingName: name,
        })
      }
    }
    for (const child of node.namedChildren) visit(child)
  }
  visit(file.root)
}

function collectImports(file: BrowserCallGraphFile, known: Set<string>): ImportBinding[] {
  const bindings: ImportBinding[] = []
  const visit = (node: BrowserSyntaxNode): void => {
    if (isPython(file.path)) {
      if (node.type === 'import_from_statement') {
        const match = node.text.match(/^from\s+([.\w]+)\s+import\s+(.+)$/s)
        const targetPath = match ? resolveModule(file.path, match[1]!, known) : undefined
        if (targetPath && match) {
          for (const part of match[2]!.split(',').map((item) => item.trim()).filter(Boolean)) {
            const imported = part.split(/\s+as\s+/)[0]?.replace(/^[('"]|[)'"]$/g, '').trim()
            const local = part.split(/\s+as\s+/)[1] ?? imported
            if (imported && local && imported !== '*') bindings.push({ local, targetPath, importedName: imported, namespace: false })
          }
        }
      } else if (node.type === 'import_statement') {
        for (const part of node.text.replace(/^import\s+/, '').split(',').map((item) => item.trim()).filter(Boolean)) {
          const [imported, alias] = part.split(/\s+as\s+/)
          const targetPath = imported ? resolveModule(file.path, imported, known) : undefined
          if (imported && targetPath) bindings.push({ local: alias ?? imported.split('.')[0]!, targetPath, importedName: imported.split('.').at(-1)!, namespace: true })
        }
      }
    } else if (node.type === 'import_statement') {
      const source = node.childForFieldName('source')?.text
      const targetPath = source ? resolveModule(file.path, source.slice(1, -1), known) : undefined
      const clause = node.namedChildren.find((child) => child.type === 'import_clause')
      if (targetPath && clause) {
        if (/\btype\b/.test(clause.text)) return
        for (const child of clause.namedChildren) {
          if (child.type === 'identifier') bindings.push({ local: child.text, targetPath, importedName: 'default', namespace: false })
          else if (child.type === 'namespace_import') {
            const local = child.namedChildren[0]?.text
            if (local) bindings.push({ local, targetPath, importedName: '*', namespace: true })
          } else if (child.type === 'named_imports') {
            for (const specifier of child.namedChildren) {
              if (specifier.type !== 'import_specifier') continue
              const imported = specifier.childForFieldName('name')?.text
              const local = specifier.childForFieldName('alias')?.text ?? imported
              if (imported && local) bindings.push({ local, targetPath, importedName: imported, namespace: false })
            }
          }
        }
      }
    }
    for (const child of node.namedChildren) visit(child)
  }
  visit(file.root)
  return bindings
}

function localBindings(syntax: BrowserSyntaxNode, path: string): Set<string> {
  const names = new Set<string>()
  const parameters = syntax.childForFieldName('parameters') ?? syntax.childForFieldName('parameter')
  if (parameters) {
    const visitParameters = (node: BrowserSyntaxNode): void => {
      if (node.type === 'identifier') names.add(node.text)
      for (const child of node.namedChildren) visitParameters(child)
    }
    visitParameters(parameters)
  }
  const visit = (node: BrowserSyntaxNode): void => {
    if (node !== syntax && (JS_FUNCTIONS.has(node.type) || PY_FUNCTIONS.has(node.type) || CLASSES.has(node.type))) return
    if (node.type === 'variable_declarator' || node.type === 'assignment_expression') {
      const name = node.childForFieldName('name') ?? node.childForFieldName('left')
      if (name?.type === 'identifier') names.add(name.text)
    }
    if (isPython(path) && node.type === 'function_definition') {
      const name = node.childForFieldName('name')?.text
      if (name) names.add(name)
    }
    for (const child of node.namedChildren) visit(child)
  }
  visit(syntax)
  return names
}

function calleeParts(syntax: BrowserSyntaxNode): { root?: string; property?: string } {
  if (syntax.type === 'identifier' || syntax.type === 'property_identifier') return { root: syntax.text }
  if (syntax.type === 'member_expression' || syntax.type === 'attribute') {
    const object = syntax.childForFieldName('object') ?? syntax.childForFieldName('function')
    const property = syntax.childForFieldName('property') ?? syntax.childForFieldName('attribute')
    if (object?.type === 'identifier') return { root: object.text, ...(property ? { property: property.text } : {}) }
  }
  return {}
}

export function analyzeBrowserCallGraph(input: BrowserCallGraphInput): BrowserCallGraphResult {
  const diagnostics: BrowserCallGraphResult['diagnostics'] = []
  const usable = input.files.filter((file) => {
    if (file.root.hasError) {
      diagnostics.push({ path: file.path, reason: 'tree-sitter parse error; file excluded' })
      return false
    }
    return true
  })
  const known = new Set(usable.map((file) => file.path))
  const definitions = new Map<string, Definition[]>()
  const definitionBySyntax = new Map<string, Definition>()
  const imports = new Map<string, ImportBinding[]>()
  for (const file of usable) {
    const collected: Definition[] = []
    collectDefinitions(file, collected)
    definitions.set(file.path, collected)
    for (const definition of collected) definitionBySyntax.set(syntaxKey(file.path, definition.syntax), definition)
    imports.set(file.path, collectImports(file, known))
  }

  const nodes = [...definitions.values()].flat().map((definition) => definition.node)
    .sort((a, b) => a.path.localeCompare(b.path) || a.startLine - b.startLine || a.id.localeCompare(b.id))
  const edges: CallGraphEdge[] = []
  const unresolved: CallGraphArtifact['unresolved'] = []
  const seen = new Set<string>()
  const toolVersion = 'tree-sitter-browser-1'

  for (const file of usable) {
    const visit = (syntax: BrowserSyntaxNode): void => {
      const isCall = isPython(file.path) ? syntax.type === 'call' : syntax.type === 'call_expression'
      if (isCall) {
        const callee = syntax.childForFieldName('function')
        let caller: Definition | undefined
        for (let parent = syntax.parent; parent; parent = parent.parent) {
          caller = definitionBySyntax.get(syntaxKey(file.path, parent))
          if (caller) break
        }
        if (caller && callee) {
          const { root, property } = calleeParts(callee)
          const shadowed = root ? localBindings(caller.syntax, file.path).has(root) : false
          const binding = root ? imports.get(file.path)?.find((item) => item.local === root) : undefined
          let targets: Definition[] = []
          if (!shadowed && root && property && binding?.namespace) {
            targets = (definitions.get(binding.targetPath) ?? []).filter((item) => item.bindingName === property)
          } else if (!shadowed && root && !property) {
            if (binding && !binding.namespace) {
              targets = (definitions.get(binding.targetPath) ?? []).filter((item) => item.bindingName === binding.importedName
                || (binding.importedName === 'default' && item.node.kind === 'function'))
            } else if (!binding) {
              targets = (definitions.get(file.path) ?? []).filter((item) => item.bindingName === root)
            }
          }
          const unique = [...new Map(targets.map((item) => [item.node.id, item])).values()]
          const callSite: CallSite = {
            path: file.path,
            startLine: syntax.startPosition.row + 1,
            endLine: syntax.endPosition.row + 1,
            anchor: `column:${syntax.startPosition.column}`,
          }
          const resolution: Resolution = unique.length === 1 ? 'resolved' : unique.length > 1 ? 'possible' : 'unresolved'
          const edge: CallGraphEdge = {
            callerId: caller.node.id,
            ...(resolution === 'resolved' ? { calleeId: unique[0]!.node.id } : {}),
            calleeCandidates: resolution === 'possible' ? unique.map((item) => item.node.id).sort() : [],
            callSite,
            resolution,
            basis: 'tree-sitter',
            toolVersion,
            ...(resolution === 'unresolved' ? { unresolvedReason: shadowed ? 'local binding shadows callee' : 'no unique static target' } : {}),
          }
          const key = JSON.stringify([edge.callerId, edge.calleeId, edge.calleeCandidates, callSite.path, callSite.startLine, callSite.anchor])
          if (!seen.has(key)) {
            seen.add(key)
            edges.push(edge)
            if (resolution === 'unresolved') unresolved.push({ callerId: caller.node.id, callSite, reason: edge.unresolvedReason!, toolVersion })
          }
        }
      }
      for (const child of syntax.namedChildren) visit(child)
    }
    visit(file.root)
  }
  edges.sort((a, b) => a.callSite.path.localeCompare(b.callSite.path) || a.callSite.startLine - b.callSite.startLine
    || (a.callSite.anchor ?? '').localeCompare(b.callSite.anchor ?? '') || a.callerId.localeCompare(b.callerId))
  unresolved.sort((a, b) => a.callSite.path.localeCompare(b.callSite.path) || a.callSite.startLine - b.callSite.startLine
    || (a.callSite.anchor ?? '').localeCompare(b.callSite.anchor ?? ''))

  const artifact: CallGraphArtifact = {
    schemaVersion: 1,
    repo: input.repo,
    generator: { analyzers: ['tree-sitter'], configHash: 'tree-sitter-browser-v1', generatedAt: input.generatedAt },
    status: 'complete',
    nodes,
    edges,
    unresolved,
    stats: {
      resolved: edges.filter((edge) => edge.resolution === 'resolved').length,
      possible: edges.filter((edge) => edge.resolution === 'possible').length,
      unresolved: unresolved.length,
      durationMs: 0,
    },
    gate: { status: 'not-evaluated' },
  }
  return { artifact, diagnostics }
}

function siteKey(site: CallSite): string {
  return JSON.stringify([site.path, site.startLine, site.endLine, site.anchor ?? ''])
}

export function callGraphFingerprint(artifact: CallGraphArtifact): string {
  return JSON.stringify({
    schemaVersion: artifact.schemaVersion,
    repo: artifact.repo,
    generator: { analyzers: artifact.generator.analyzers, configHash: artifact.generator.configHash },
    status: artifact.status,
    nodes: artifact.nodes,
    edges: artifact.edges,
    unresolved: artifact.unresolved,
    stats: { resolved: artifact.stats.resolved, possible: artifact.stats.possible, unresolved: artifact.stats.unresolved },
  })
}

export function evaluateCallGraphGate(
  artifact: CallGraphArtifact,
  gold: CallGraphGoldEdge[],
  sources: Record<string, string>,
): CallGraphGateResult {
  const reasons: string[] = []
  const resolved = artifact.edges.filter((edge) => edge.resolution === 'resolved')
  const predicted = new Set(resolved.map((edge) => JSON.stringify([edge.callerId, edge.calleeId, siteKey(edge.callSite)])))
  const expected = new Set(gold.map((edge) => JSON.stringify([edge.callerId, edge.calleeId, siteKey(edge.callSite)])))
  let truePositive = 0
  for (const key of predicted) if (expected.has(key)) truePositive += 1
  const precision = predicted.size === 0 ? undefined : truePositive / predicted.size
  const recall = expected.size === 0 ? undefined : truePositive / expected.size
  const located = artifact.edges.filter((edge) => {
    const lines = sources[edge.callSite.path]?.replace(/\n$/, '').split('\n').length ?? 0
    return edge.callSite.startLine >= 1 && edge.callSite.endLine >= edge.callSite.startLine && edge.callSite.endLine <= lines
  }).length
  const locatableRate = artifact.edges.length === 0 ? undefined : located / artifact.edges.length
  if (precision === undefined || precision < 0.95) reasons.push('precision below 0.95 or no resolved predictions')
  if (recall === undefined || recall < 0.85) reasons.push('recall below 0.85 or empty gold set')
  if (locatableRate !== 1) reasons.push('locatableRate is not 1')
  if (artifact.unresolved.some((item) => !item.reason.trim())) reasons.push('unresolved call missing reason')
  if (artifact.edges.some((edge) => edge.resolution === 'unresolved' && !edge.unresolvedReason?.trim())) reasons.push('unresolved edge missing reason')
  return {
    status: reasons.length === 0 ? 'passed' : 'failed',
    ...(precision !== undefined ? { precision } : {}),
    ...(recall !== undefined ? { recall } : {}),
    ...(locatableRate !== undefined ? { locatableRate } : {}),
    reasons,
  }
}

export function adaptBrowserCallGraph(
  input: unknown,
  expected: CallGraphExpectation,
  sources: Record<string, string>,
): BrowserCallGraphAdaptation {
  const parsed = CallGraphArtifactSchema.safeParse(input)
  if (!parsed.success) {
    return { capability: 'file', status: 'rejected', issues: [{ code: 'callgraph_schema_invalid', message: parsed.error.issues.map((issue) => issue.message).join('; ') }] }
  }
  const artifact = parsed.data
  const issues: BrowserCallGraphAdaptation['issues'] = []
  if (artifact.repo.id !== expected.repoId || artifact.repo.commit !== expected.repoVersion) {
    issues.push({ code: 'callgraph_identity_mismatch', message: 'repo id/commit does not match expected version' })
  }
  if (artifact.status === 'not-run') issues.push({ code: 'callgraph_not_run', message: 'function analysis has not run; file-level fallback' })
  if (artifact.status === 'failed') issues.push({ code: 'callgraph_failed', message: 'function analysis failed; file-level fallback' })
  if (artifact.gate.status !== 'passed') issues.push({ code: 'callgraph_gate_not_passed', message: 'accuracy gate has not passed; file-level fallback' })
  if (artifact.status === 'complete' && artifact.generator.analyzers.length === 0) {
    issues.push({ code: 'callgraph_analyzer_missing', message: 'complete artifact has no analyzer' })
  }
  const nodeById = new Map<string, CallGraphNode>()
  for (const node of artifact.nodes) {
    if (nodeById.has(node.id)) issues.push({ code: 'callgraph_duplicate_node', message: `duplicate node: ${node.id}` })
    nodeById.set(node.id, node)
    if (node.id !== functionNodeId(node.path, node.kind, node.name, node.startLine)) {
      issues.push({ code: 'callgraph_unstable_node_id', message: `node id is not deterministic: ${node.id}` })
    }
    const lines = sources[node.path]?.replace(/\n$/, '').split('\n').length ?? 0
    if (!lines || node.startLine < 1 || node.endLine < node.startLine || node.endLine > lines) {
      issues.push({ code: 'callgraph_node_location_invalid', message: `node location is not locatable: ${node.id}` })
    }
  }
  for (const edge of artifact.edges) {
    if (!nodeById.has(edge.callerId)) issues.push({ code: 'callgraph_caller_missing', message: `missing caller: ${edge.callerId}` })
    if (edge.resolution === 'resolved' && (!edge.calleeId || !nodeById.has(edge.calleeId))) {
      issues.push({ code: 'callgraph_callee_missing', message: `missing resolved callee: ${edge.calleeId ?? ''}` })
    }
    if (edge.calleeCandidates.some((id) => !nodeById.has(id))) issues.push({ code: 'callgraph_candidate_missing', message: 'possible candidate missing from nodes' })
    const lines = sources[edge.callSite.path]?.replace(/\n$/, '').split('\n').length ?? 0
    if (!lines || edge.callSite.startLine < 1 || edge.callSite.endLine < edge.callSite.startLine || edge.callSite.endLine > lines) {
      issues.push({ code: 'callgraph_site_invalid', message: `call site is not locatable: ${edge.callSite.path}:${edge.callSite.startLine}` })
    }
  }
  for (const item of artifact.unresolved) {
    if (!nodeById.has(item.callerId)) issues.push({ code: 'callgraph_caller_missing', message: `missing unresolved caller: ${item.callerId}` })
  }
  const counts = {
    resolved: artifact.edges.filter((edge) => edge.resolution === 'resolved').length,
    possible: artifact.edges.filter((edge) => edge.resolution === 'possible').length,
    unresolved: artifact.edges.filter((edge) => edge.resolution === 'unresolved').length,
  }
  if (counts.resolved !== artifact.stats.resolved || counts.possible !== artifact.stats.possible
    || counts.unresolved !== artifact.stats.unresolved || artifact.unresolved.length !== counts.unresolved) {
    issues.push({ code: 'callgraph_stats_mismatch', message: 'stats do not match edges/unresolved' })
  }
  if (issues.length > 0) return { capability: 'file', status: artifact.status === 'not-run' || artifact.status === 'failed' ? 'degraded' : 'rejected', issues }
  return { capability: 'function', status: 'ready', artifact, issues: [] }
}
