import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { posix } from 'node:path'
import { checkCitation } from '../../packages/evidence/src/index.ts'
import { fitViewport } from '../../web/src/lib/demo/camera.ts'
import {
  BASE, launch, newPage, gotoApp, createReporter, fetchIndex, fetchPack,
  switchRepo, clickTab, ensureServer, shot, sleep,
} from './lib.mjs'

const r = createReporter('demo-engine-check')
const PURE_CAMERA_ONLY = process.argv.includes('--camera-pure')
const APP = '#root'
const HOST = '#demo-engine-test-host'
const SCENE_URL = '/src/lib/demo/derive/buildScene.ts'
const METRICS = [
  '模块 fan-in', '模块 fan-out', '涉及文件', '本步经过的依赖边',
  '本步激活符号', '总符号', '累计激活符号', '累计走过的依赖边',
]
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const sameIds = (a, b) => same([...a].sort(), [...b].sort())
const labelOf = (cite) => `${cite.path}:${cite.startLine}${cite.endLine === cite.startLine ? '' : `–${cite.endLine}`}`
let server, browser
const observedPages = []

function checkFitViewport() {
  const options = { minZoom: 0.4, maxZoom: 1, padding: 16 }
  const cases = [
    { id: 'fits-no-upscale', bounds: { x: 10, y: 20, width: 100, height: 50 }, viewport: { x: 120, y: 80, width: 500, height: 300 }, zoom: 1, below: false },
    { id: 'ten-times-wide', bounds: { x: 0, y: 0, width: 320000, height: 1000 }, viewport: { width: 32000, height: 20000 }, zoom: 0.0999, below: true },
    { id: 'one-pixel', bounds: { x: 0, y: 0, width: 1, height: 1 }, viewport: { width: 100, height: 100 }, zoom: 1, below: false },
    { id: 'zero-viewport-height', bounds: { x: 0, y: 0, width: 10, height: 10 }, viewport: { width: 100, height: 0 }, zoom: 1, below: false },
    { id: 'zero-bounds-width', bounds: { x: 0, y: 0, width: 0, height: 10 }, viewport: { width: 100, height: 100 }, zoom: 1, below: false },
    { id: 'zero-bounds-height', bounds: { x: 0, y: 0, width: 10, height: 0 }, viewport: { width: 100, height: 100 }, zoom: 1, below: false },
    { id: 'empty-bounds', bounds: { x: 0, y: 0, width: 0, height: 0 }, viewport: { width: 100, height: 100 }, zoom: 1, below: false },
    { id: 'ten-times-tall', bounds: { x: 0, y: 0, width: 10, height: 1000 }, viewport: { width: 100, height: 100 }, zoom: 0.068, below: true },
    { id: 'padding-preserved', bounds: { x: 0, y: 0, width: 32, height: 32 }, viewport: { width: 80, height: 80 }, zoom: 1, below: false },
    { id: 'max-hard-capped', bounds: { x: 0, y: 0, width: 1, height: 1 }, viewport: { width: 1000, height: 1000 }, zoom: 1, below: false, maxZoom: 2 },
    { id: 'negative-size-normalized', bounds: { x: 0, y: 0, width: -10, height: 10 }, viewport: { width: 100, height: 100 }, zoom: 1, below: false },
    { id: 'zero-viewport-width', bounds: { x: 0, y: 0, width: 10, height: 10 }, viewport: { width: 0, height: 100 }, zoom: 1, below: false },
    { id: 'nonfinite-viewport', bounds: { x: 0, y: 0, width: 10, height: 10 }, viewport: { width: Number.NaN, height: 100 }, zoom: 1, below: false },
    { id: 'wide-short', bounds: { x: -20, y: 5, width: 1000, height: 10 }, viewport: { width: 200, height: 100 }, zoom: 0.168, below: true },
    { id: 'i4c-wide-1728', bounds: { x: -264, y: 0, width: 1728, height: 620 }, viewport: { width: 1200, height: 620 }, zoom: 1168 / 1728, below: false },
    { id: 'i4c-tall-868', bounds: { x: 0, y: -124, width: 1200, height: 868 }, viewport: { width: 1200, height: 620 }, zoom: 588 / 868, below: false },
  ]
  for (const test of cases) {
    const viewport = { x: 0, y: 0, ...test.viewport }
    const result = fitViewport(test.bounds, viewport, { ...options, maxZoom: test.maxZoom ?? options.maxZoom })
    const width = Math.max(0, Number.isFinite(test.bounds.width) ? test.bounds.width : 0)
    const height = Math.max(0, Number.isFinite(test.bounds.height) ? test.bounds.height : 0)
    const viewportX = Number.isFinite(viewport.x) ? viewport.x : 0
    const viewportY = Number.isFinite(viewport.y) ? viewport.y : 0
    const viewportWidth = Number.isFinite(viewport.width) ? viewport.width : 0
    const viewportHeight = Number.isFinite(viewport.height) ? viewport.height : 0
    const expectedX = viewportX + viewportWidth / 2 - (test.bounds.x + width / 2) * result.zoom
    const expectedY = viewportY + viewportHeight / 2 - (test.bounds.y + height / 2) * result.zoom
    const usable = viewport.width > 32 && viewport.height > 32
    const contained = !usable || (width * result.zoom <= viewport.width - 32 + 1e-9
      && height * result.zoom <= viewport.height - 32 + 1e-9)
    r.ok(`[camera-pure:${test.id}] 包含优先且永不放大`, Number.isFinite(result.zoom)
      && Math.abs(result.zoom - test.zoom) < 1e-9 && result.zoom <= 1
      && result.belowReadableFloor === test.below && contained
      && Math.abs(result.x - expectedX) < 1e-9 && Math.abs(result.y - expectedY) < 1e-9,
    JSON.stringify(result))
  }
}

async function testPage(width = 1440, height = 900) {
  const result = await newPage(browser, width, height)
  // 镜头测试必须实际产生 RAF 中间态，不能继承系统的 reduced-motion 设置。
  await result.page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }])
  observedPages.push(result)
  return result.page
}

// Oracle 只读原始数组；不 import deriveMetrics / capabilities / layout 充当期望值。
function expectedMetrics(pack, index) {
  const filesOf = (id) => {
    const module = pack.modules.find((item) => item.id === id)
    if (!module) throw new Error(`learningPath 模块不存在：${id}`)
    return [module.entry.path, ...module.keySymbols.map((symbol) => symbol.path)]
  }
  const current = new Set(filesOf(pack.learningPath.steps[index].moduleId))
  const prefix = new Set(pack.learningPath.steps.slice(0, index + 1).flatMap((step) => filesOf(step.moduleId)))
  const touches = (edge, files) => files.has(edge.from) || files.has(edge.to)
  return [
    pack.depEdges.filter((edge) => current.has(edge.to)).length,
    pack.depEdges.filter((edge) => current.has(edge.from)).length,
    current.size,
    pack.depEdges.filter((edge) => touches(edge, current)).length,
    pack.symbols.filter((symbol) => current.has(symbol.path)).length,
    pack.symbols.length,
    pack.symbols.filter((symbol) => prefix.has(symbol.path)).length,
    pack.depEdges.filter((edge) => touches(edge, prefix)).length,
  ]
}

function neighborhood(pack, index) {
  const step = pack.learningPath.steps[index], id = step.moduleId
  const edges = pack.graph.edges.filter((edge) => step.relationEdgeIds.includes(edge.id) && (edge.from === id || edge.to === id))
  return { edges, ids: [...new Set([id, ...edges.flatMap((edge) => [edge.from, edge.to])])] }
}

const modulePaths = (pack, id) => {
  const module = pack.modules.find((item) => item.id === id)
  return new Set(module ? [module.entry.path, ...module.keySymbols.map((symbol) => symbol.path)] : [])
}
const sourceLine = (pack, cite) => pack.source[cite.path]?.split('\n')[cite.startLine - 1]
const lineCite = (pack, path, line) => ({ path, startLine: line, endLine: line,
  anchor: sourceLine(pack, { path, startLine: line }), repoVersion: pack.repo.commit })
function citationValid(pack, cite, where) {
  if (!cite) return false
  const issues = checkCitation(cite, where, { ...pack, challenges: [] })
  const lines = pack.source[cite.path]?.split('\n')
  return issues.length === 0 && !!lines && Number.isInteger(cite.startLine) && Number.isInteger(cite.endLine)
    && cite.startLine > 0 && cite.startLine <= cite.endLine && cite.endLine <= lines.length
}
function validCitations(pack, index) {
  const input = pack.learningPath.steps[index], paths = modulePaths(pack, input.moduleId)
  return input.evidence.filter((cite) => paths.has(cite.path) && citationValid(pack, cite, `learningPath:${input.id}`))
}
function sceneEvidence(step) {
  return [...step.actions.flatMap((action) => action.kind === 'stateDelta' ? [action.init, action.update]
    : action.at ? [action.at] : []), ...step.panel.flatMap((row) => row.kind === 'stateDelta' ? [row.init, row.update]
    : row.evidence ? [row.evidence] : [])]
}
const symbolRef = ({ name, path, line, endLine }) => ({ name, path, line, endLine })

// 独立 oracle：只解析工件源码/符号；禁止 import 生产 derive、reader 或 dependency matcher。
// JS/TS 用 TypeScript AST，Python 用保留行号的词法 token；字符串/注释内文字不是调用/赋值。
function sourceOracle(pack) {
  const cache = new Map()
  const read = (path) => {
    if (cache.has(path)) return cache.get(path)
    const text = pack.source[path] ?? '', result = { calls: [], assignments: [], branches: [], imports: [], functions: [] }
    if (path.endsWith('.py')) {
      const tokens = [], pattern = /#[^\n]*|(?:[rubf]{0,2})?(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*')|[A-Za-z_]\w*|-?\d+(?:\.\d+)?|==|!=|<=|>=|:=|\S/gi
      let line = 1, end = 0
      for (const match of text.matchAll(pattern)) {
        line += text.slice(end, match.index).split('\n').length - 1
        const value = match[0]
        if (!value.startsWith('#')) tokens.push({ value, line, string: /^(?:[rubf]{0,2})?["']/i.test(value) })
        line += value.split('\n').length - 1
        end = match.index + value.length
      }
      for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i], previous = tokens[i - 1]?.value, next = tokens[i + 1]?.value
        if (!token.string && /^[A-Za-z_]\w*$/.test(token.value) && next === '(' && !['.', 'def', 'class'].includes(previous)) {
          result.calls.push({ name: token.value, line: token.line })
        }
      }
      const byLine = new Map()
      for (const token of tokens) {
        const row = byLine.get(token.line) ?? []
        row.push(token); byLine.set(token.line, row)
      }
      for (const [line, row] of byLine) {
        const values = row.map((token) => token.value), first = values[0]
        if (['if', 'elif'].includes(first) && values.includes(':')) result.branches.push(line)
        if (first === 'def' || (first === 'async' && values[1] === 'def')) result.functions.push(line)
        const equals = values.indexOf('=')
        const name = values.slice(0, equals).join(''), value = values[equals + 1]
        if (equals > 0 && /^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*$/.test(name)
          && /^(?:True|False|None|-?\d+(?:\.\d+)?|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*')$/.test(value ?? '')
          && (equals + 2 === values.length || values[equals + 2] === ';')) result.assignments.push({ name, value, line })
        if (first === 'from' && values.includes('import')) result.imports.push({ specifier: values.slice(1, values.indexOf('import')).join(''), line, kind: 'import', typeOnly: false })
        if (first === 'import') {
          for (const group of values.slice(1).join('').split(',')) result.imports.push({ specifier: group.split('as')[0], line, kind: 'import', typeOnly: false })
        }
      }
    } else {
      const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
      const lineOf = (node) => file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1
      const literal = (node) => node && (ts.isStringLiteral(node) || ts.isNumericLiteral(node)
        || [ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.NullKeyword].includes(node.kind)
        || (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(node.operand)))
      const assignment = (name, value) => {
        if (name && literal(value) && /^(?:[A-Za-z_$][\w$]*)(?:\.[A-Za-z_$][\w$]*)*$/.test(name.getText(file))) {
          result.assignments.push({ name: name.getText(file), value: value.getText(file), line: lineOf(name) })
        }
      }
      const callableValue = (node) => {
        let value = node
        while (value && (ts.isParenthesizedExpression(value) || ts.isAsExpression(value)
          || ts.isTypeAssertionExpression(value) || ts.isNonNullExpression(value) || ts.isSatisfiesExpression(value))) {
          value = value.expression
        }
        return value
      }
      const walk = (node) => {
        if (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) {
          result.functions.push({ line: lineOf(node), endLine: file.getLineAndCharacterOfPosition(node.end - 1).line + 1 })
        }
        if (ts.isVariableDeclaration(node) && node.initializer) {
          const value = callableValue(node.initializer)
          if (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) {
            result.functions.push({ line: lineOf(node), endLine: file.getLineAndCharacterOfPosition(node.end - 1).line + 1 })
          }
        }
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
          result.calls.push({ name: node.expression.text, line: lineOf(node.expression) })
          if (node.expression.text === 'require' && node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0])) {
            result.imports.push({ specifier: node.arguments[0].text, line: lineOf(node), kind: 'import', typeOnly: false })
          }
        }
        if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
          if (node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) result.imports.push({
            specifier: node.moduleSpecifier.text, line: lineOf(node.moduleSpecifier),
            kind: ts.isImportDeclaration(node) ? 'import' : 'reexport',
            typeOnly: ts.isImportDeclaration(node) ? !!node.importClause?.isTypeOnly : !!node.isTypeOnly,
          })
        }
        if (ts.isVariableDeclaration(node)) assignment(node.name, node.initializer)
        if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) assignment(node.left, node.right)
        if (ts.isIfStatement(node)) result.branches.push(lineOf(node))
        ts.forEachChild(node, walk)
      }
      walk(file)
    }
    cache.set(path, result)
    return result
  }
  const callable = (symbol) => ['function', 'const', 'variable'].includes(symbol.kind) && read(symbol.path).functions.some((fn) =>
    typeof fn === 'number' ? fn === symbol.line : fn.line === symbol.line && fn.endLine <= symbol.endLine)
  const owner = (path, line) => pack.symbols.filter((symbol) => symbol.path === path && symbol.line <= line
    && line <= symbol.endLine && callable(symbol)).sort((a, b) => (a.endLine - a.line) - (b.endLine - b.line))[0]
  const resolve = (path, specifier) => {
    let candidates
    if (path.endsWith('.py')) {
      const dots = specifier.match(/^\.+/)?.[0].length ?? 0
      let base = dots ? posix.dirname(path) : '.'
      for (let n = 1; n < dots; n++) base = posix.dirname(base)
      base = posix.join(base, specifier.slice(dots).replaceAll('.', '/'))
      candidates = [`${base}.py`, `${base}/__init__.py`]
    } else {
      if (!specifier.startsWith('.')) return undefined
      const base = posix.join(posix.dirname(path), specifier), ext = /\.(?:c|m)?js$/.test(path) ? 'js' : 'ts'
      candidates = [base, `${base}.${ext}`, ...(ext === 'ts' ? [`${base}.d.ts`] : []), `${base}/index.${ext}`]
    }
    return candidates.find((candidate) => pack.files.some((file) => file.path === candidate))
  }
  return { read, callable, owner, resolve }
}

function expectedFlows(pack, step, oracle) {
  if (!pack.symbols.length) return []
  const paths = modulePaths(pack, step.moduleId)
  const evidenceFor = (edge) => {
    const statement = oracle.read(edge.from).imports.find((item) => item.kind === edge.kind && item.typeOnly === edge.typeOnly
      && oracle.resolve(edge.from, item.specifier) === edge.to)
    if (!statement) return undefined
    const cite = { ...lineCite(pack, edge.from, statement.line), anchor: sourceLine(pack, { path: edge.from, startLine: statement.line }) }
    return citationValid(pack, cite, 'oracle:dependency') ? { cite, where: `dependency:${edge.from}:${edge.to}` } : undefined
  }
  const outgoing = pack.depEdges.filter((edge) => paths.has(edge.from)).slice(0, 4).flatMap((edge) => {
    const evidence = evidenceFor(edge)
    if (!evidence) return []
    const targets = pack.modules.filter((module) => modulePaths(pack, module.id).has(edge.to))
    const target = targets.find((module) => module.id !== step.moduleId) ?? targets[0]
    if (!target) return []
    const graph = pack.graph.edges.find((item) => item.from === step.moduleId && item.to === target.id && step.relationEdgeIds.includes(item.id))
    return [{ depEdge: edge, action: { kind: 'flow', edgeId: graph?.id, direction: 'out', fromModuleId: step.moduleId, toModuleId: target.id,
      payloadLabel: `${edge.kind}${edge.typeOnly ? ' type' : ''}: ${edge.from} → ${edge.to} · 非调用事实` },
      row: { kind: 'structure', text: sourceLine(pack, evidence.cite), evidence } }]
  })
  const incoming = pack.depEdges.filter((edge) => paths.has(edge.to)).flatMap((edge) => {
    const graph = pack.graph.edges.find((item) => step.relationEdgeIds.includes(item.id) && item.to === step.moduleId
      && modulePaths(pack, item.from).has(edge.from))
    if (!graph) return []
    const evidence = evidenceFor(edge)
    if (!evidence) return []
    return [{ depEdge: edge, action: { kind: 'flow', edgeId: graph.id, direction: 'in', fromModuleId: graph.from, toModuleId: graph.to,
      payloadLabel: `被依赖 · ${edge.kind}${edge.typeOnly ? ' type' : ''} · 工件结构关系，非调用事实` },
      row: { kind: 'structure', text: sourceLine(pack, evidence.cite), evidence } }]
  }).slice(0, 4)
  return [...outgoing, ...incoming]
}

function assertStepEvidence(prefix, pack, step, state, oracle, flowPlan) {
  const paths = modulePaths(pack, step.moduleId)
  const assertCite = (evidence, tag, single = true) => {
    const cite = evidence?.cite
    const pairedIncoming = flowPlan.some((item) => item.action.direction === 'in' && same(item.row.evidence, evidence))
    r.ok(`${prefix} ${tag} 真实 checkCitation + 本步文件或已配对入边引用方原文行`, !!evidence?.where
      && citationValid(pack, cite, evidence.where) && (paths.has(cite.path) || pairedIncoming)
      && (!single || (cite.startLine === cite.endLine && !!sourceLine(pack, cite)?.trim())), JSON.stringify(cite))
  }
  const assertSymbol = (ref, tag) => {
    const cite = { path: ref.path, startLine: ref.line, endLine: ref.endLine, repoVersion: pack.repo.commit }
    r.ok(`${prefix} ${tag} 精确 symbol-span + checkCitation`, pack.symbols.some((symbol) => same(symbolRef(symbol), ref))
      && paths.has(ref.path) && citationValid(pack, cite, tag) && citationValid(pack, lineCite(pack, ref.path, ref.line), tag), JSON.stringify(ref))
  }
  const invokes = step.actions.filter((action) => action.kind === 'invoke')
  const states = step.actions.filter((action) => action.kind === 'stateDelta')
  const branches = step.actions.filter((action) => action.kind === 'branch')
  const expands = step.actions.filter((action) => action.kind === 'expand')
  r.ok(`${prefix} 动作上限 out-flow4/in-flow4/invoke2/state2/branch1/expand3`,
    flowPlan.filter((item) => item.action.direction === 'out').length <= 4
    && flowPlan.filter((item) => item.action.direction === 'in').length <= 4
    && invokes.length <= 2 && states.length <= 2 && branches.length <= 1 && expands.length <= 1
    && expands.every((action) => action.symbols.length > 0 && action.symbols.length <= 3))
  const module = pack.modules.find((item) => item.id === step.moduleId)
  assertCite({ cite: module.entry, where: `focus:${step.moduleId}` }, 'focus 入口证据', false)
  for (const [i, action] of invokes.entries()) {
    assertCite(action.at, `invoke${i}`)
    assertSymbol(action.caller, `invoke${i} caller`); assertSymbol(action.callee, `invoke${i} callee`)
    const cite = action.at.cite, owner = oracle.owner(cite.path, cite.startLine)
    const named = pack.symbols.filter((symbol) => paths.has(symbol.path) && symbol.name === action.callee.name && oracle.callable(symbol))
    const local = named.filter((symbol) => symbol.path === cite.path), choices = local.length ? local : named
    r.ok(`${prefix} invoke${i} 真调用点/最内层 caller/唯一 callee（非注释/字符串/声明）`, !!owner
      && same(symbolRef(owner), action.caller) && choices.length === 1 && same(symbolRef(choices[0]), action.callee)
      && oracle.read(cite.path).calls.some((call) => call.line === cite.startLine && call.name === action.callee.name))
  }
  for (const [i, action] of states.entries()) {
    assertCite(action.init, `state${i} init`); assertCite(action.update, `state${i} update`)
    const init = action.init.cite, update = action.update.cite
    const first = oracle.owner(init.path, init.startLine), last = oracle.owner(update.path, update.startLine)
    r.ok(`${prefix} state${i} 双引用不同有序行/同 symbol-span/不同源码字面量`, init.path === update.path
      && init.startLine < update.startLine && !!first && !!last && same(symbolRef(first), symbolRef(last))
      && action.from !== action.to && [init, update].every((cite, n) => oracle.read(cite.path).assignments.some((assignment) =>
        assignment.line === cite.startLine && assignment.name === action.symbol && assignment.value === [action.from, action.to][n])))
    if (first) assertSymbol(symbolRef(first), `state${i} owner`)
  }
  for (const [i, action] of branches.entries()) {
    assertCite(action.at, `branch${i}`)
    const cite = action.at.cite, owner = oracle.owner(cite.path, cite.startLine)
    r.ok(`${prefix} branch${i} symbol-span 内真实条件分支且不推断走向`, !!owner
      && oracle.read(cite.path).branches.includes(cite.startLine)
      && same(action.arms, ['条件成立', '条件不成立（未推断执行路径）']))
    if (owner) assertSymbol(symbolRef(owner), `branch${i} owner`)
  }
  const expanded = module.keySymbols.flatMap((ref) => {
    const candidates = pack.symbols.filter((symbol) => symbol.path === ref.path && symbol.name === ref.name)
    if (candidates.length !== 1) return []
    const symbol = candidates[0], cite = lineCite(pack, symbol.path, symbol.line)
    return symbol.line <= symbol.endLine && symbol.endLine <= (pack.source[symbol.path]?.split('\n').length ?? 0)
      && !!cite.anchor?.trim() && citationValid(pack, cite, 'oracle:expand') ? [symbolRef(symbol)] : []
  }).slice(0, 3)
  const canExpand = invokes.length + states.length + branches.length + flowPlan.length > 0
  r.ok(`${prefix} expand 仅有机制/结构证据时展开当前模块真实 keySymbols`, same(expands,
    canExpand && expanded.length ? [{ kind: 'expand', moduleId: step.moduleId, symbols: expanded }] : []))
  for (const action of expands) for (const ref of action.symbols) assertSymbol(ref, 'expand')
  const expectedRows = [
    ...flowPlan.map((item) => item.row),
    ...invokes.map((action) => ({ kind: 'calls', text: sourceLine(pack, action.at.cite), evidence: action.at })),
    ...states.map((action) => ({ kind: 'stateDelta', text: `${action.symbol}: ${action.from} → ${action.to}（源码赋值，非运行结果）`, init: action.init, update: action.update })),
    ...branches.map((action) => ({ kind: 'ops', text: sourceLine(pack, action.at.cite), evidence: action.at })),
    ...expands.flatMap((action) => action.symbols.map((ref) => ({ kind: 'structure', text: sourceLine(pack, { path: ref.path, startLine: ref.line }),
      evidence: { cite: lineCite(pack, ref.path, ref.line), where: `expand:${step.id}:${ref.name}` } }))),
  ]
  const rows = step.panel.filter((row) => row.kind !== 'metrics' && row.kind !== 'evidenceOnly')
  r.ok(`${prefix} action ↔ panel 一一对应，原文逐字相等且无无据额外行`, same(rows, expectedRows),
    same(rows, expectedRows) ? undefined : JSON.stringify({ rows, expectedRows }))
  for (const [i, row] of step.panel.entries()) {
    if (row.kind === 'stateDelta') {
      assertCite(row.init, `panel${i} init`); assertCite(row.update, `panel${i} update`)
      r.ok(`${prefix} panel${i} state 两引用不同`, row.init.cite.path === row.update.cite.path && row.init.cite.startLine < row.update.cite.startLine)
    } else if (row.evidence) assertCite(row.evidence, `panel${i} ${row.kind}`, row.kind !== 'evidenceOnly')
  }
  const domOrder = [...rows.filter((row) => row.kind === 'stateDelta'), ...rows.filter((row) => row.kind !== 'stateDelta')]
  r.ok(`${prefix} DOM 每个机制/结构行都 rendered 且顺序/数量精确`, same(state.sourceRows.map((row) => row.kind), domOrder.map((row) => row.kind))
    && state.sourceRows.every((row) => row.visible))
  for (const [i, row] of domOrder.entries()) {
    const cites = row.kind === 'stateDelta' ? [row.init.cite, row.update.cite] : [row.evidence.cite]
    const dom = state.sourceRows[i]
    r.ok(`${prefix} DOM 源码行${i} PRE/角色/路径/行号/原文逐字一致 + 每行 chip`, !!dom
      && same(dom.chips, cites.map(labelOf)) && dom.lines.length === cites.length && cites.every((cite, n) => {
        const line = dom.lines[n]
        return line?.tag === 'PRE' && line.visible && line.path === cite.path && line.line === cite.startLine
          && line.text === sourceLine(pack, cite) && (row.kind !== 'stateDelta' || line.role === ['init', 'update'][n])
      }) && (row.kind !== 'stateDelta' || dom.text.includes(row.text)))
  }
  const cards = step.actions.filter((action) => action.kind !== 'focus' && (action.kind !== 'flow' || action.edgeId === undefined))
  const mechanismCards = cards.filter((action) => ['invoke', 'stateDelta', 'branch'].includes(action.kind))
  const structuralCards = cards.filter((action) => action.kind === 'expand' || action.kind === 'flow')
  const groupedCards = [...mechanismCards, ...structuralCards]
  const expectedGroups = [
    ...(mechanismCards.length ? [{ kind: 'mechanism', label: '源码机制', kinds: mechanismCards.map((action) => action.kind) }] : []),
    ...(structuralCards.length ? [{ kind: 'structural', label: '结构展开', kinds: structuralCards.map((action) => action.kind) }] : []),
  ]
  r.ok(`${prefix} 机制带按实际卡种类分组且非 mechanism 无源码机制文案`, same(state.groups, expectedGroups)
    && state.text.includes('源码机制') === (step.tier === 'mechanism'))
  r.ok(`${prefix} 所有机制与结构卡按分组顺序完整渲染`, same(state.cards.map((card) => card.kind), groupedCards.map((action) => action.kind))
    && state.cards.every((card) => card.visible))
  for (const [i, action] of groupedCards.entries()) {
    const card = state.cards[i]
    let grounded = false
    if (card && action.kind === 'invoke') grounded = same(card.values, [action.caller.name, action.callee.name])
      && [action.caller, action.callee].every((ref) => card.text.includes(`${ref.path}:${ref.line}`))
    if (card && action.kind === 'stateDelta') grounded = card.symbol === action.symbol && same(card.values, [action.from, action.to])
    if (card && action.kind === 'branch') grounded = same(card.list, action.arms)
    if (card && action.kind === 'expand') grounded = same(card.list, action.symbols.map((ref) => ref.name))
      && action.symbols.every((ref) => card.text.includes(`${ref.path}:${ref.line}–${ref.endLine}`))
    if (card && action.kind === 'flow') grounded = card.text.includes(action.payloadLabel) && card.text.includes('非调用事实')
    r.ok(`${prefix} 动作卡${i} ${action.kind} 内容精确同步 scene 且 SVG 随暂停冻结`, grounded
      && card.svgs.length > 0 && card.svgs.every((paused) => paused === !state.playing))
  }
  return domOrder.flatMap((row) => row.kind === 'stateDelta' ? [row.init.cite, row.update.cite] : [row.evidence.cite])
}

async function waitStep(page, index, root = APP, settle = true) {
  await page.waitForFunction((scope, expected) => {
    const host = document.querySelector(scope)
    const demo = host?.querySelector('.demo-view')
    const wraps = scope === '#root' ? [...host.querySelectorAll('.app-body > .view')] : []
    return demo && Number(demo.dataset.stepIndex) === expected
      && (scope !== '#root' || (wraps.length === 1 && getComputedStyle(wraps[0]).opacity === '1'))
  }, { timeout: 15000, polling: 'raf' }, root, index)
  if (settle) {
    await page.waitForFunction((scope) => {
      const camera = document.querySelector(`${scope} .demo-camera`)
      return camera?.dataset.moving === 'false' && camera.hasAttribute('transform')
    }, { timeout: 8000, polling: 'raf' }, root)
  }
  await page.evaluate(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame) })
}

async function jump(page, index, root = APP, settle = true) {
  await page.evaluate((scope, target) => {
    const button = document.querySelector(`${scope} .demo-step[data-step-index="${target}"]`)
    if (!button) throw new Error(`缺失时间轴步骤 ${target} (${scope})`)
    button.click()
  }, root, index)
  await waitStep(page, index, root, settle)
}

async function snapshot(page, root = APP) {
  return page.evaluate((scope) => {
    const host = document.querySelector(scope)
    if (!host) throw new Error(`缺失测试容器 ${scope}`)
    const demo = host.querySelector('.demo-view')
    if (!demo) throw new Error(`缺失 DemoView (${scope})`)
    const all = (selector) => [...demo.querySelectorAll(selector)]
    // 可滚动到的节点也算 rendered；不把 display:none 或零面积节点冒充可见。
    const visible = (el) => {
      for (let node = el; node && node !== host; node = node.parentElement) {
        const style = getComputedStyle(node)
        if (style.display === 'none' || style.visibility === 'hidden') return false
      }
      const rect = el.getBoundingClientRect()
      // SVG 水平/垂直关系线的几何 bbox 可有一维为 0；stroke 仍真实可见。
      return el instanceof SVGGraphicsElement ? rect.width > 0 || rect.height > 0 : rect.width > 0 && rect.height > 0
    }
    const svg = demo.querySelector('.demo-canvas')
    const camera = demo.querySelector('.demo-camera')
    const badge = demo.querySelector('.demo-tier')
    const contentBoxes = all('.demo-node[data-visible="true"], .demo-edges > g[data-visible="true"] .demo-edge').map((el) => el.getBoundingClientRect())
    const localBoxes = all('.demo-node[data-visible="true"], .demo-edges > g[data-visible="true"] .demo-edge').map((el) => el.getBBox())
    const localBounds = localBoxes.length ? { x: Math.min(...localBoxes.map((box) => box.x)),
      y: Math.min(...localBoxes.map((box) => box.y)), width: Math.max(...localBoxes.map((box) => box.x + box.width)) - Math.min(...localBoxes.map((box) => box.x)),
      height: Math.max(...localBoxes.map((box) => box.y + box.height)) - Math.min(...localBoxes.map((box) => box.y)) }
      : { x: 0, y: 0, width: 0, height: 0 }
    const canvasBox = svg.getBoundingClientRect()
    const wrap = demo.querySelector('.demo-canvas-wrap'), wrapBox = wrap.getBoundingClientRect(), wrapStyle = getComputedStyle(wrap)
    const canvasFit = {
      viewport: { left: canvasBox.left, top: canvasBox.top, right: canvasBox.right, bottom: canvasBox.bottom,
        width: canvasBox.width, height: canvasBox.height },
      wrap: { width: wrapBox.width, height: wrapBox.height, fitContent: wrap.dataset.fitContent === 'true',
        flexGrow: Number(wrapStyle.flexGrow), flexShrink: Number(wrapStyle.flexShrink), flexBasis: wrapStyle.flexBasis },
      content: contentBoxes.length ? { left: Math.min(...contentBoxes.map((box) => box.left)),
        top: Math.min(...contentBoxes.map((box) => box.top)), right: Math.max(...contentBoxes.map((box) => box.right)),
        bottom: Math.max(...contentBoxes.map((box) => box.bottom)) } : null,
      local: { x: localBounds.x, y: localBounds.y, width: localBounds.width, height: localBounds.height },
      viewBox: { width: svg.viewBox.baseVal.width, height: svg.viewBox.baseVal.height },
    }
    const content = canvasFit.content
    canvasFit.centerDelta = content ? {
      x: Math.abs((content.left + content.right) / 2 - (canvasBox.left + canvasBox.right) / 2),
      y: Math.abs((content.top + content.bottom) / 2 - (canvasBox.top + canvasBox.bottom) / 2),
      distance: Math.hypot((content.left + content.right) / 2 - (canvasBox.left + canvasBox.right) / 2,
        (content.top + content.bottom) / 2 - (canvasBox.top + canvasBox.bottom) / 2),
    } : null
    const viewScale = Math.min(canvasBox.width / canvasFit.viewBox.width, canvasBox.height / canvasFit.viewBox.height)
    const nodeText = all('.demo-node[data-visible="true"] .demo-node-name').map((el) => ({
      text: el.textContent,
      localFontSize: Number.parseFloat(getComputedStyle(el).fontSize),
      scaledFontSize: Number.parseFloat(getComputedStyle(el).fontSize) * viewScale,
      screenHeight: el.getBoundingClientRect().height,
    }))
    const chips = (selector) => all(selector).filter(visible).map((el) => el.querySelector('.cite-path')?.textContent.trim())
    return {
      index: Number(demo.dataset.stepIndex), stepId: demo.dataset.stepId, moduleId: demo.dataset.moduleId,
      viewportHeight: innerHeight,
      tier: demo.dataset.tier, badgeTier: badge?.dataset.tier, badgeText: badge?.textContent.trim(),
      title: demo.querySelector('.demo-narration-title')?.textContent.trim(),
      playing: demo.dataset.playing === 'true', paused: svg?.animationsPaused(),
      prevDisabled: demo.querySelector('.demo-prev')?.disabled,
      nextDisabled: demo.querySelector('.demo-next')?.disabled,
      camera: camera?.getAttribute('transform'), moving: camera?.dataset.moving, canvasFit, nodeText,
      context: demo.querySelector('.demo-context-toggle')?.checked,
      groups: all('.demo-mechanism-group').map((group) => ({ kind: group.dataset.groupKind,
        label: group.querySelector('.demo-mechanism-head strong')?.textContent.trim(),
        kinds: [...group.querySelectorAll('.demo-action-card')].map((card) => card.dataset.actionKind) })),
      nodes: all('.demo-node').map((el) => ({
        id: el.dataset.moduleId, active: el.dataset.active === 'true', index: Number(el.dataset.stepIndex),
        relation: el.dataset.relation, dataVisible: el.dataset.visible,
        visible: visible(el), display: getComputedStyle(el).display,
        opacity: Number(getComputedStyle(el).opacity), ariaHidden: el.getAttribute('aria-hidden'), tabIndex: el.tabIndex,
      })),
      edges: all('.demo-edges > g').map((el) => ({
        id: el.dataset.edgeId, active: el.dataset.active === 'true', flowing: el.dataset.flowing === 'true', visible: visible(el),
      })),
      flowEdges: all('.demo-edge-pulse animateMotion').map((el) => el.closest('[data-edge-id]')?.dataset.edgeId),
      flowPaths: all('.demo-edge-flow').length,
      flowAnimations: all('.demo-canvas animateMotion').length,
      relationIds: all('.demo-relation').map((el) => el.dataset.edgeId),
      relationText: all('.demo-relation-label').map((el) => el.textContent.trim()),
      edgeSemantics: demo.querySelector('.demo-edges')?.getAttribute('aria-label'),
      metrics: all('[data-row-kind="metrics"]').map((el) => ({
        label: el.dataset.metric, raw: el.dataset.value, value: Number(el.dataset.value),
        displayed: el.querySelector('strong')?.textContent.trim(),
      })),
      rowKinds: all('[data-row-kind]').map((el) => el.dataset.rowKind),
      stateDeltaRows: all('[data-row-kind="stateDelta"]').length,
      invokeRows: all('[data-row-kind="invoke"], [data-row-kind="calls"]').length,
      forbiddenActions: all('[data-action-kind="stateDelta"], [data-action-kind="invoke"]').length,
      panelChips: chips('.demo-evidence .cite-chip'), canvasChips: chips('.demo-canvas-evidence .cite-chip'),
      allChips: chips('.cite-chip'),
      totalChips: all('.cite-chip').length,
      mechanismChips: chips('[data-row-kind="stateDelta"] .cite-chip, .demo-source-row .cite-chip'),
      sourceRows: all('[data-row-kind]').filter((el) => !['metrics', 'evidenceOnly'].includes(el.dataset.rowKind)).map((el) => ({
        kind: el.dataset.rowKind, visible: visible(el), text: el.textContent,
        chips: [...el.querySelectorAll('.cite-chip')].filter(visible).map((chip) => chip.querySelector('.cite-path')?.textContent.trim()),
        lines: [...el.querySelectorAll('.demo-source-line')].map((line) => ({
          tag: line.tagName, role: line.dataset.evidenceRole, path: line.dataset.path, line: Number(line.dataset.line),
          text: line.textContent, visible: visible(line),
        })),
      })),
      cards: all('.demo-action-card').map((el) => ({
        kind: el.dataset.actionKind, visible: visible(el), text: el.textContent,
        symbol: el.querySelector('.demo-action-symbol')?.textContent,
        values: [...el.querySelectorAll('.demo-action-values code')].map((code) => code.textContent),
        list: [...el.querySelectorAll('.demo-action-list li code')].map((code) => code.textContent),
        svgs: [...el.querySelectorAll('svg')].map((svg) => svg.animationsPaused()),
      })),
      runtimeValues: all('[data-row-kind]').filter((el) => /(?:调用次数|耗时|命中率|队列深度|并发数)\s*[:：]?\s*\d/.test(el.textContent)).length,
      text: demo.textContent,
    }
  }, root)
}

function assertMetrics(prefix, expected, sceneStep, state) {
  const rows = sceneStep.panel.filter((row) => row.kind === 'metrics')
  r.ok(`${prefix} 8 类结构量顺序/标签完整`, same(rows.map((row) => row.label), METRICS)
    && same(state.metrics.map((row) => row.label), METRICS))
  METRICS.forEach((label, index) => {
    const row = rows[index], dom = state.metrics[index]
    r.ok(`${prefix} ${label} = ${expected[index]}（独立复算）`,
      row?.value === expected[index] && dom?.raw !== '' && dom?.value === expected[index]
      && dom?.displayed === String(expected[index]),
      JSON.stringify({ scene: row?.value, dom: dom?.value, rendered: dom?.displayed }))
  })
}

async function buildScene(page, pack) {
  return page.evaluate(async (input, url) => {
    const before = JSON.stringify(input)
    const { buildScene: build } = await import(url)
    const scene = build(input)
    return { scene, unchanged: before === JSON.stringify(input) }
  }, pack, SCENE_URL)
}

function parseCamera(text) {
  const match = text?.match(/^translate\(\s*([-\d.e+]+)[ ,]+([-\d.e+]+)\s*\)\s*scale\(\s*([-\d.e+]+)\s*\)$/i)
  if (!match) return null
  const [x, y, z] = match.slice(1).map(Number)
  return [x, y, z].every(Number.isFinite) && z > 0 ? { x, y, z } : null
}
function expectedCanvasHeight(state) {
  const fit = state.canvasFit
  return Math.max(420, Math.min(Math.min(660, state.viewportHeight * 0.45),
    (fit.viewport.width - 32) * fit.local.height / fit.local.width + 32))
}

function canvasClampOK(state) {
  return state.canvasFit.wrap.fitContent && state.canvasFit.wrap.height >= 420
    && Math.abs(state.canvasFit.wrap.height - expectedCanvasHeight(state)) <= 1
}

const nearCamera = (a, b) => !!a && !!b && ['x', 'y', 'z'].every((key) => Math.abs(a[key] - b[key]) < 0.001)

function cameraFitOK(state, maxZoom) {
  const camera = parseCamera(state.camera), fit = state.canvasFit
  if (!camera || !fit?.content || fit.local.width <= 0 || fit.local.height <= 0) return false
  const viewScale = Math.min(fit.viewport.width / fit.viewBox.width, fit.viewport.height / fit.viewBox.height)
  const fitted = Math.min((fit.viewport.width - 32) / viewScale / fit.local.width,
    (fit.viewport.height - 32) / viewScale / fit.local.height)
  const expected = Math.min(maxZoom, fitted)
  return camera.z > 0 && Math.abs(camera.z - expected) < 0.001 && camera.z <= maxZoom + 0.001
    && fit.viewBox.width === 1200 && fit.viewBox.height === 620
    && fit.content.left >= fit.viewport.left - 1 && fit.content.top >= fit.viewport.top - 1
    && fit.content.right <= fit.viewport.right + 1 && fit.content.bottom <= fit.viewport.bottom + 1
}

async function checkCamera(page, pack, scene, cameras, prefix) {
  const from = 0, startCamera = cameras[from]
  const to = cameras.findIndex((camera, index) => index !== from && camera && startCamera
    && Math.hypot(camera.x - startCamera.x, camera.y - startCamera.y) > 1)
  r.ok(`${prefix} 存在不同落点镜头的可测步对`, to >= 0)
  if (to < 0) return
  await jump(page, from)
  const trace = await page.evaluate(async (target) => {
    const camera = document.querySelector('#root .demo-camera')
    const read = () => ({ transform: camera.getAttribute('transform'), moving: camera.dataset.moving, time: performance.now() })
    const start = read(), frames = []
    document.querySelector(`#root .demo-step[data-step-index="${target}"]`).click()
    const deadline = performance.now() + 5000
    let sawMoving = false
    while (performance.now() < deadline) {
      await new Promise(requestAnimationFrame)
      const frame = read()
      frames.push(frame)
      sawMoving ||= frame.moving === 'true'
      if (sawMoving && frame.moving === 'false') return { start, frames, end: frame, timedOut: false }
    }
    return { start, frames, end: read(), timedOut: true }
  }, to)
  const start = parseCamera(trace.start.transform), end = parseCamera(trace.end.transform)
  r.ok(`${prefix} RAF 镜头从 moving=true 落定 false`, !trace.timedOut
    && trace.frames.some((frame) => frame.moving === 'true') && trace.end.moving === 'false')
  r.ok(`${prefix} 镜头起终态平移改变且缩放保持有限正数`, !!start && !!end
    && Math.hypot(end.x - start.x, end.y - start.y) > 1 && end.z > 0)
  r.ok(`${prefix} 捕获非起点/非终点的真实中间态`, !!start && !!end && trace.frames.some((frame) => {
    const middle = parseCamera(frame.transform)
    return frame.moving === 'true' && middle && !nearCamera(middle, start) && !nearCamera(middle, end)
      && (Math.abs(start.z - end.z) < 0.001 || (middle.z > Math.min(start.z, end.z) && middle.z < Math.max(start.z, end.z)))
      && Math.hypot(middle.x - start.x, middle.y - start.y) > 0.01
      && Math.hypot(middle.x - end.x, middle.y - end.y) > 0.01
  }))
  r.ok(`${prefix} 镜头终点等于此前同一步落定值`, nearCamera(end, cameras[to]))

  // 每次只隔两帧，刻意在 650ms 过渡内打断；最终必须归属于最后一次跳转。
  await page.evaluate(async (targets) => {
    for (const target of targets) {
      document.querySelector(`#root .demo-step[data-step-index="${target}"]`).click()
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
    }
  }, [0, pack.learningPath.steps.length - 1, 1, 0, to])
  await waitStep(page, to)
  const final = await snapshot(page)
  r.ok(`${prefix} 快速跳步最后的 step/module/tier 正确`, final.stepId === scene.steps[to].id
    && final.moduleId === scene.steps[to].moduleId && final.tier === scene.steps[to].tier && !final.playing)
  r.ok(`${prefix} 旧 RAF 被取消且最终镜头不被覆盖`, nearCamera(parseCamera(final.camera), cameras[to]))
  r.ok(`${prefix} 快速跳步累计量按前缀重算（不是点击次数）`,
    same(final.metrics.map((row) => row.value), expectedMetrics(pack, to)))
}

async function checkControls(page, pack, scene, prefix) {
  const last = pack.learningPath.steps.length - 1
  await jump(page, 0)
  await page.evaluate(() => document.activeElement?.blur())
  await page.keyboard.press('ArrowLeft')
  let state = await snapshot(page)
  r.ok(`${prefix} 首步上一步禁用且 ← 不越界`, state.prevDisabled && state.index === 0 && !state.playing)
  await page.keyboard.press('ArrowRight')
  await waitStep(page, 1)
  r.ok(`${prefix} → 前进一步`, (await snapshot(page)).stepId === scene.steps[1].id)
  await page.keyboard.press('ArrowLeft')
  await waitStep(page, 0)
  r.ok(`${prefix} ← 返回首步`, (await snapshot(page)).stepId === scene.steps[0].id)
  await jump(page, last)
  await page.keyboard.press('ArrowRight')
  state = await snapshot(page)
  r.ok(`${prefix} 末步下一步禁用且 → 不越界`, state.nextDisabled && state.index === last && !state.playing)
  await page.click('#root .demo-play')
  await waitStep(page, 0, APP, false)
  state = await snapshot(page)
  r.ok(`${prefix} 末步重播回首步并启动 SVG`, state.playing && state.paused === false && state.stepId === scene.steps[0].id)
  await page.click('#root .demo-play')
  await page.waitForFunction(() => document.querySelector('#root .demo-view')?.dataset.playing === 'false')
  state = await snapshot(page)
  r.ok(`${prefix} 暂停同步冻结 SVG`, !state.playing && state.paused === true)
  await sleep(scene.steps[0].durationMs + 150)
  r.ok(`${prefix} 暂停后超过一个步长仍不推进`, (await snapshot(page)).index === 0)
  await page.click('#root .demo-play')
  await page.click('#root .demo-next')
  await waitStep(page, 1)
  state = await snapshot(page)
  r.ok(`${prefix} 播放中手动下一步取消计时器并暂停`, state.index === 1 && !state.playing && state.paused === true)
  await jump(page, 0)
  await page.click('#root .demo-play')
  await waitStep(page, 1, APP, false)
  await page.click('#root .demo-play')
  state = await snapshot(page)
  r.ok(`${prefix} 自动播放真实推进后可暂停`, state.stepId === scene.steps[1].id && !state.playing && state.paused === true)
}

let legacyChipClicks = 0
async function checkEveryChip(page, pack, index, step, expectedLabels, prefix) {
  const valid = sceneEvidence(step).filter((evidence) => citationValid(pack, evidence.cite, evidence.where)).map((evidence) => evidence.cite)
  const legacy = validCitations(pack, index).map(labelOf)
  const legacyOrdinals = new Set([...legacy.map((_, n) => n), ...legacy.map((_, n) => expectedLabels.length - legacy.length + n)])
  // 所有 rendered chip（含需滚动的面板 chip）逐一真正点击，不以 openSource mock 替代。
  for (let ordinal = 0; ordinal < expectedLabels.length; ordinal++) {
    const label = expectedLabels[ordinal]
    const cite = valid.find((item) => labelOf(item) === label)
    if (!cite) throw new Error(`${prefix} 未验证的可见 citation：${label}`)
    const selector = '#root .demo-view .cite-chip'
    const handles = await page.$$(selector)
    if (!handles[ordinal]) throw new Error(`${prefix} citation #${ordinal} 丢失`)
    try { await handles[ordinal].click() } finally { await Promise.all(handles.map((handle) => handle.dispose())) }
    await page.waitForFunction((path, start, end) => {
      const root = document.querySelector('#root')
      const lines = [...root.querySelectorAll('.source-view .code-line.hl')].map((line) => Number(line.dataset.line))
      return root.querySelector('.source-view .source-path')?.textContent.trim() === path
        && lines.length === end - start + 1 && lines[0] === start && lines.at(-1) === end
    }, { timeout: 12000, polling: 'raf' }, cite.path, cite.startLine, cite.endLine)
    const source = await page.evaluate(() => ({
      path: document.querySelector('#root .source-path')?.textContent.trim(),
      lines: [...document.querySelectorAll('#root .source-view .code-line.hl')].map((line) => Number(line.dataset.line)),
      label: document.querySelector('#root .source-target-label')?.textContent,
    }))
    r.ok(`${prefix} chip ${ordinal + 1}/${expectedLabels.length} → SourceView ${label}`,
      source.path === cite.path && same(source.lines, Array.from({ length: cite.endLine - cite.startLine + 1 }, (_, n) => cite.startLine + n))
      && source.label?.includes(`演示第 ${index + 1} 步`))
    if (legacyOrdinals.has(ordinal) && legacy.includes(label)) legacyChipClicks++
    await clickTab(page, '动态演示')
    await waitStep(page, 0, APP, false)
    await jump(page, index, APP, false)
  }
}

async function checkRealRepo(page, meta, pack) {
  const prefix = `[${meta.id}]`
  await switchRepo(page, meta.id, meta.github)
  await clickTab(page, '动态演示')
  await waitStep(page, 0)
  r.ok(`${prefix} 真实 QCA pack，非 fixture`, pack.generator.semantic === 'qca'
    && pack.modules.length > 0 && pack.modules.every((module) => module.fixture === false))
  if (!pack.learningPath?.steps?.length || pack.learningPath.steps.length < 2) throw new Error(`${prefix} 需要至少两步真实 learningPath`)
  const { scene, unchanged } = await buildScene(page, pack)
  r.ok(`${prefix} buildScene 不修改输入 pack`, unchanged)
  r.ok(`${prefix} scene commit 与步骤身份完整来自 learningPath`, scene.repoCommit === pack.repo.commit
    && same(scene.steps.map(({ id, moduleId, title }) => ({ id, moduleId, title })),
      pack.learningPath.steps.map(({ id, moduleId, title }) => ({ id, moduleId, title }))))
  const oracle = sourceOracle(pack)
  const tierOf = (step) => step.actions.some((action) => ['invoke', 'stateDelta', 'branch'].includes(action.kind)) ? 'mechanism'
    : step.actions.some((action) => action.kind === 'flow') ? 'structural' : 'narration'
  const capabilities = pack.symbols.length === 0 ? ['narration'] : [
    ...(scene.steps.some((step) => tierOf(step) === 'mechanism') ? ['mechanism'] : []),
    ...(scene.steps.some((step) => step.actions.some((action) => action.kind === 'flow')) ? ['structural'] : []), 'narration',
  ]
  r.ok(`${prefix} capabilities 精确来自实际且逐条验源的 step 动作`, same(scene.capabilities, capabilities))
  const durations = scene.steps.map((step) => [step.actions.length, step.durationMs]).sort((a, b) => a[0] - b[0])
  r.ok(`${prefix} duration 随动作数推导而非全程常量`, new Set(durations.map(([count]) => count)).size > 1
    && durations.every(([count, duration], index) => Number.isFinite(duration) && duration > 0 && duration < 15000
      && (index === 0 || (count === durations[index - 1][0] ? duration === durations[index - 1][1] : duration > durations[index - 1][1]))))

  const cameras = [], chipPlans = [], boundsSamples = []
  let previous
  for (let index = 0; index < scene.steps.length; index++) {
    await jump(page, index)
    await page.mouse.move(0, 0)
    const state = await snapshot(page), step = scene.steps[index], input = pack.learningPath.steps[index]
    const p = `${prefix}[${input.id}]`, near = neighborhood(pack, index)
    const edgeIds = near.edges.map((edge) => edge.id)
    const tier = tierOf(step), flowPlan = expectedFlows(pack, input, oracle)
    const focus = step.actions.filter((action) => action.kind === 'focus')
    const flows = step.actions.filter((action) => action.kind === 'flow')
    // 多条源码依赖可能映射到同一模块边；图中只激活一条，旁白仍保留全部 flow。
    const flowIds = [...new Set(flows.flatMap((flow) => flow.edgeId === undefined ? [] : [flow.edgeId]))]
    const outFlows = flows.filter((flow) => flow.direction === 'out'), inFlows = flows.filter((flow) => flow.direction === 'in')
    const incomingPlan = flowPlan.filter((item) => item.action.direction === 'in')
    const legacyMechanisms = step.actions.filter((action) => ['invoke', 'stateDelta', 'branch'].includes(action.kind))
    const legacyExpands = step.actions.filter((action) => action.kind === 'expand')
    const legacyOutFlows = flowPlan.filter((item) => item.action.direction === 'out')
    const legacyTier = legacyMechanisms.length ? 'mechanism' : legacyOutFlows.length || legacyExpands.length ? 'structural' : 'narration'
    const legacyCards = legacyTier === 'narration' ? 0 : legacyMechanisms.length + legacyExpands.length
      + legacyOutFlows.filter((item) => item.action.edgeId === undefined).length
    r.ok(`${p} 原始 relationEdgeIds = 当前模块单跳关系`, sameIds(input.relationEdgeIds, edgeIds))
    r.ok(`${p} DOM step/module/title 与 pack 一致`, state.index === index && state.stepId === input.id
      && state.moduleId === input.moduleId && state.title === input.title)
    r.ok(`${p} scene/DOM/badge tier = mechanism > structural > narration（按证据动作）`, step.tier === tier && state.tier === tier && state.badgeTier === tier
      && state.badgeText.includes({ mechanism: '源码机制', structural: '结构演示', narration: '无行为证据' }[tier]))
    r.ok(`${p} focus 恰一条且邻居/relationEdgeIds/镜头聚焦集正确`, focus.length === 1 && focus[0].moduleId === input.moduleId
      && sameIds(focus[0].neighbors, near.ids.filter((id) => id !== input.moduleId))
      && sameIds(focus[0].relationEdgeIds, edgeIds) && sameIds(step.camera.focusModuleIds, near.ids))
    r.ok(`${p} 动作/面板/DOM 类型与计数精确对应，无运行时量`, step.actions.length > 0
      && step.actions.every((action) => ['focus', 'flow', 'invoke', 'stateDelta', 'branch', 'expand'].includes(action.kind))
      && step.panel.every((row) => ['metrics', 'evidenceOnly', 'stateDelta', 'calls', 'ops', 'structure'].includes(row.kind))
      && state.stateDeltaRows === step.actions.filter((action) => action.kind === 'stateDelta').length
      && state.invokeRows === step.actions.filter((action) => action.kind === 'invoke').length
      && state.forbiddenActions === step.actions.filter((action) => ['stateDelta', 'invoke'].includes(action.kind)).length
      && state.runtimeValues === 0 && sameIds(state.rowKinds, step.panel.map((row) => row.kind).filter((kind) => kind !== 'evidenceOnly'))
      && (tier !== 'narration' || (step.actions.length === 1 && state.cards.length === 0)))
    r.ok(`${p} flow 源自 depEdges 双向真实 import/reexport/require，端点/direction/payload/graph 映射精确`,
      same(flows, flowPlan.map((item) => item.action)) && outFlows.length <= 4 && inFlows.length <= 4)
    const incomingChecks = incomingPlan.map((item) => {
      const evidence = item.row.evidence, ownerFiles = modulePaths(pack, item.action.fromModuleId)
      const checks = {
        structure: item.row.kind === 'structure',
        where: evidence.where.startsWith('dependency:'),
        depFrom: evidence.cite.path === item.depEdge.from,
        owner: ownerFiles.has(evidence.cite.path),
        notCurrent: !modulePaths(pack, input.moduleId).has(evidence.cite.path),
        citation: citationValid(pack, evidence.cite, evidence.where),
        panel: step.panel.some((row) => same(row, item.row)),
        chip: state.sourceRows.some((row) => row.kind === 'structure' && row.text.includes(item.row.text)
          && row.chips.includes(`${evidence.cite.path}:${evidence.cite.startLine}`)),
      }
      return { path: evidence.cite.path, line: evidence.cite.startLine, checks,
        dom: state.sourceRows.filter((row) => row.kind === 'structure' && row.chips.some((chip) => chip?.includes(evidence.cite.path))) }
    })
    r.ok(`${p} J5/J5d 每条入边 flow 配引用方 structure 证据，cite 属于 graph.from 邻居模块且验源零错误`,
      incomingChecks.every((item) => Object.values(item.checks).every(Boolean)),
      JSON.stringify(incomingChecks.filter((item) => !Object.values(item.checks).every(Boolean)).slice(0, 2)))
    r.ok(`${p} J5c 入边文案含被依赖/非调用事实且无肯定式运行时语义，out 文案保持原样`,
      inFlows.every((flow) => flow.payloadLabel.includes('被依赖') && flow.payloadLabel.includes('非调用事实')
        && !/运行时|实际调用|真实调用|调用链|调用顺序|调用次数|执行过/.test(flow.payloadLabel))
      && same(outFlows.map((flow) => flow.payloadLabel), flowPlan.filter((item) => item.action.direction === 'out').map((item) => item.action.payloadLabel)))
    r.ok(`${p} J6 入边 edgeId 必填，机制带 cards.length 与 L2.10 逐步基线一致(${legacyCards})`,
      inFlows.every((flow) => typeof flow.edgeId === 'string' && flow.edgeId.length > 0) && state.cards.length === legacyCards,
      JSON.stringify({ actual: state.cards.length, legacyCards }))
    if (meta.id === 'zustand' && index === 0) {
      r.ok(`${p} J5d 防空真：首步至少一条真实入边 flow`, inFlows.length >= 1)
      r.ok(`${p} J5e 首步亮边 9 / pulse 4（入边成功集独立 cap）`, edgeIds.length === 9 && flowIds.length === 4
        && state.edges.filter((edge) => edge.active).length === 9 && state.flowEdges.length === 4)
    }
    if (meta.id === 'zustand' && index === 4) {
      r.ok(`${p} J5d 第 5 步 depIn≠graphIn，入边 flow 必须 0`, inFlows.length === 0
        && near.edges.filter((edge) => edge.to === input.moduleId).length === 0)
    }
    r.ok(`${p} duration 精确为 1600 + actions.length × 420`, step.durationMs === 1600 + step.actions.length * 420)
    const actionCites = assertStepEvidence(p, pack, step, state, oracle, flowPlan)
    r.ok(`${p} 所有 DOM 节点保留且步骤标识正确`, sameIds(state.nodes.map((node) => node.id), pack.modules.map((module) => module.id))
      && state.nodes.every((node) => node.index === pack.learningPath.steps.findIndex((item) => item.moduleId === node.id)))
    r.ok(`${p} 默认可见节点严格等于当前 + 单跳集`, state.context === false && sameIds(state.nodes.filter((node) => node.visible).map((node) => node.id), near.ids))
    r.ok(`${p} J2 非单跳节点 display:none / data-visible=false / aria-hidden / 不可聚焦`,
      state.nodes.filter((node) => !near.ids.includes(node.id)).every((node) => node.display === 'none'
        && node.dataVisible === 'false' && node.relation === 'other' && node.ariaHidden === 'true' && node.tabIndex === -1))
    r.ok(`${p} J1/J2 单跳三档 computed opacity = focus 1 / neighbor .55 / other .16`,
      sameIds(state.nodes.filter((node) => node.active).map((node) => node.id), [input.moduleId])
      && state.nodes.every((node) => node.relation === (node.active ? 'focus' : near.ids.includes(node.id) ? 'neighbor' : 'other')
        && Math.abs(node.opacity - ({ focus: 1, neighbor: 0.55, other: 0.16 }[node.relation])) <= 0.01)
      && state.nodes.filter((node) => node.relation === 'other').every((node) => !node.visible && node.opacity <= 0.17))
    r.ok(`${p} DOM 全量边保留且单跳可见边精确`, sameIds(state.edges.map((edge) => edge.id), pack.graph.edges.map((edge) => edge.id))
      && sameIds(state.edges.filter((edge) => edge.visible).map((edge) => edge.id), edgeIds))
    r.ok(`${p} J4 静态亮边 = relationEdgeIds；pulse = 双向取证 flow，旁白含全部 flow（含无映射）`,
      sameIds(state.edges.filter((edge) => edge.active).map((edge) => edge.id), edgeIds)
      && sameIds(state.flowEdges, flowIds) && state.flowPaths === flowIds.length
      && same(state.relationIds, flows.map((flow) => flow.edgeId))
      && same(state.relationText, flows.map((flow) => flow.payloadLabel)))
    r.ok(`${p} J8 亮边数 = graph 现场出度 + 入度，未硬判每步必须有入边`,
      state.edges.filter((edge) => edge.active).length === near.edges.filter((edge) => edge.from === input.moduleId).length
        + near.edges.filter((edge) => edge.to === input.moduleId).length)
    r.ok(`${p} 图明确说明非调用事实`, state.edgeSemantics?.includes('非调用事实')
      && state.relationText.every((text) => text.includes('非调用事实')))
    const expected = expectedMetrics(pack, index)
    assertMetrics(p, expected, step, state)
    if (previous) r.ok(`${p} 相邻步骤至少 2 项结构量实际改变`,
      state.metrics.filter((row, metric) => row.value !== previous.metrics[metric]?.value).length >= 2)
    previous = state
    const cites = validCitations(pack, index), labels = cites.map(labelOf)
    r.ok(`${p} scene evidence 全部为验证通过的 learningStep 引用`, cites.length > 0
      && same(step.panel.filter((row) => row.kind === 'evidenceOnly').map((row) => row.evidence.cite), cites))
    r.ok(`${p} panel/canvas chip = learningStep ∪ 本步动作引用且全部验源`, same(state.panelChips, labels)
      && same(state.canvasChips, labels) && state.canvasChips.length > 0
      && same(state.mechanismChips, actionCites.map(labelOf))
      && same(state.allChips, [...labels, ...actionCites.map(labelOf), ...labels])
      && state.totalChips === state.allChips.length)
    chipPlans.push(state.allChips)
    cameras.push(parseCamera(state.camera))
    boundsSamples.push({ stepId: input.id, context: false, ...state.canvasFit.local })
    r.ok(`${p} I4a/I4b 镜头包含实测 bounds 且永不放大（允许局部越界）`, state.moving === 'false' && cameras[index] !== null
      && cameraFitOK(state, 1),
      JSON.stringify({ camera: cameras[index], fit: state.canvasFit }))
    r.ok(`${p} I5 单跳 DOM scale 恒 ≤ 1`, cameras[index] !== null && cameras[index].z <= 1,
      JSON.stringify(cameras[index]))
    r.ok(`${p} I9 单跳矮视口 clamp 生效且画布高度 ≥ 420px`, canvasClampOK(state),
      JSON.stringify({ expected: expectedCanvasHeight(state), wrap: state.canvasFit.wrap, nodeText: state.nodeText }))
    r.ok(`${p} I8 单跳页面坐标内容中心偏差 ≤ 8px`, state.canvasFit.centerDelta !== null
      && state.canvasFit.centerDelta.distance <= 8, JSON.stringify(state.canvasFit.centerDelta))

    await page.click('#root .demo-context-toggle')
    await waitStep(page, index)
    const full = await snapshot(page)
    boundsSamples.push({ stepId: input.id, context: true, ...full.canvasFit.local })
    r.ok(`${p} 打开完整上下文后可见节点/边严格等于全量`, full.context === true
      && sameIds(full.nodes.filter((node) => node.visible).map((node) => node.id), pack.modules.map((module) => module.id))
      && sameIds(full.edges.filter((edge) => edge.visible).map((edge) => edge.id), pack.graph.edges.map((edge) => edge.id)))
    r.ok(`${p} J3 完整上下文 neighbor/other 属性可区分，三档 opacity 且 other≤.16`, full.context === true
      && full.nodes.every((node) => node.relation === (node.active ? 'focus' : near.ids.includes(node.id) ? 'neighbor' : 'other')
        && Math.abs(node.opacity - ({ focus: 1, neighbor: 0.55, other: 0.16 }[node.relation])) <= 0.01)
      && full.nodes.filter((node) => node.relation === 'other').every((node) => node.opacity <= 0.17))
    r.ok(`${p} 完整上下文不会改变步骤/结构量/双向亮边`, full.stepId === input.id
      && same(full.metrics.map((row) => row.value), expected) && sameIds(full.edges.filter((edge) => edge.active).map((edge) => edge.id), edgeIds))
    r.ok(`${p} 完整上下文共用实测 bbox fit 与 I9 矮视口 clamp`, full.moving === 'false'
      && cameraFitOK(full, 1) && canvasClampOK(full),
      JSON.stringify({ camera: parseCamera(full.camera), expected: expectedCanvasHeight(full),
        fit: full.canvasFit, nodeText: full.nodeText }))
    r.ok(`${p} I8 完整上下文页面坐标内容中心偏差 ≤ 8px`, full.canvasFit.centerDelta !== null
      && full.canvasFit.centerDelta.distance <= 8, JSON.stringify(full.canvasFit.centerDelta))
    await page.click('#root .demo-context-toggle')
    await waitStep(page, index)
    const restored = await snapshot(page)
    r.ok(`${p} 关闭完整上下文恢复精确单跳集`, restored.context === false
      && sameIds(restored.nodes.filter((node) => node.visible).map((node) => node.id), near.ids)
      && sameIds(restored.edges.filter((edge) => edge.visible).map((edge) => edge.id), edgeIds))
  }
  const boundsDomain = {
    repo: meta.id,
    samples: boundsSamples.length,
    minX: Math.min(...boundsSamples.map((sample) => sample.x)),
    maxRight: Math.max(...boundsSamples.map((sample) => sample.x + sample.width)),
    minY: Math.min(...boundsSamples.map((sample) => sample.y)),
    maxBottom: Math.max(...boundsSamples.map((sample) => sample.y + sample.height)),
    maxWidth: Math.max(...boundsSamples.map((sample) => sample.width)),
    maxHeight: Math.max(...boundsSamples.map((sample) => sample.height)),
    outOfViewBox: boundsSamples.filter((sample) => sample.x < 0 || sample.y < 0
      || sample.x + sample.width > 1200 || sample.y + sample.height > 620).length,
  }
  console.log(`I4C_REAL_BOUNDS ${JSON.stringify(boundsDomain)}`)
  r.ok(`${prefix} I4c 真实 bounds 输入域完整记录（允许越界，仅作信息断言）`,
    boundsSamples.length === scene.steps.length * 2 && Object.values(boundsDomain).every((value) =>
      typeof value === 'string' || Number.isFinite(value)), JSON.stringify(boundsDomain))
  r.ok(`${prefix} 测试确实覆盖被隐藏的非单跳节点/边`, scene.steps.some((_, index) => {
    const near = neighborhood(pack, index)
    return near.ids.length < pack.modules.length && near.edges.length < pack.graph.edges.length
  }))
  await checkCamera(page, pack, scene, cameras, prefix)
  await checkControls(page, pack, scene, prefix)
  await jump(page, 0)
  await shot(page, `demo-engine-${meta.id}.png`)
  for (let index = 0; index < chipPlans.length; index++) {
    await jump(page, index)
    await checkEveryChip(page, pack, index, scene.steps[index], chipPlans[index], `${prefix}[${scene.steps[index].id}]`)
  }
  if (meta.id === 'zustand') {
    await jump(page, 0)
    await shot(page, 'l2.11-zustand-step1.png')
    await jump(page, 3)
    await shot(page, 'l2.11-zustand-step4.png')
    await page.click('#root .demo-context-toggle')
    await waitStep(page, 3)
    await shot(page, 'l2.11-context-neighbor.png')
    await page.click('#root .demo-context-toggle')
    await waitStep(page, 3)
    await page.setViewport({ width: 2560, height: 1440 })
    await jump(page, 0)
    await shot(page, 'l2.11-wide-2560.png')
    await page.setViewport({ width: 1440, height: 900 })
    await jump(page, 0)
  }
}

async function checkMobile(meta, pack) {
  const page = await testPage(390, 844)
  await gotoApp(page)
  await switchRepo(page, meta.id, meta.github)
  await clickTab(page, '动态演示')
  await waitStep(page, 0)
  const layout = await page.evaluate(() => {
    const rect = (selector) => {
      const box = document.querySelector(`#root ${selector}`).getBoundingClientRect()
      return { top: box.top, bottom: box.bottom, left: box.left, right: box.right, width: box.width, height: box.height }
    }
    return { viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth,
      stage: rect('.demo-stage'), controls: rect('.demo-controls'), narration: rect('.demo-narration'),
      canvas: rect('.demo-canvas'), wrap: rect('.demo-canvas-wrap') }
  })
  r.ok('[mobile] 390×844 文档无横向溢出', layout.viewport === 390 && layout.document <= 390 && layout.body <= 390, JSON.stringify(layout))
  r.ok('[mobile] 可视顺序 stage → controls → narration 不重叠', layout.stage.bottom <= layout.controls.top + 1 && layout.controls.bottom <= layout.narration.top + 1)
  r.ok('[mobile] SVG 实际宽度不超过包裹（非仅隐藏溢出）', layout.canvas.width > 0 && layout.canvas.width <= layout.wrap.width + 1
    && layout.canvas.left >= layout.wrap.left - 1 && layout.canvas.right <= layout.wrap.right + 1 && layout.wrap.right <= 391)
  r.ok('[mobile] 画布不随内容收缩，保持 270px', Math.abs(layout.wrap.height - 270) <= 1)
  r.ok('[mobile] 三段均收束在视口内', [layout.stage, layout.controls, layout.narration].every((rect) => rect.left >= -1 && rect.right <= 391))
  await jump(page, pack.learningPath.steps.length - 1)
  const state = await snapshot(page)
  r.ok('[mobile] 末步时间轴跳转与 8 项结构量正确', state.stepId === pack.learningPath.steps.at(-1).id
    && same(state.metrics.map((row) => row.value), expectedMetrics(pack, pack.learningPath.steps.length - 1)))
  r.ok('[mobile] 390×844 镜头按实测 bbox 拟合且内容不溢出', cameraFitOK(state, 1), JSON.stringify(state.canvasFit))
  await page.evaluate(() => {
    const demo = document.querySelector('#root .demo-view')
    demo.scrollTop = demo.scrollHeight
    const body = demo.querySelector('.demo-narration-body')
    body.scrollTop = body.scrollHeight
    const last = demo.querySelector('.demo-evidence .cite-chip:last-child')
    if (!last) throw new Error('移动端末步缺失可读 evidence chip')
    last.scrollIntoView({ block: 'end', behavior: 'instant' })
  })
  const bottom = await page.evaluate(() => {
    const demo = document.querySelector('#root .demo-view')
    const el = demo.querySelector('.demo-evidence .cite-chip:last-child')
    const box = el.getBoundingClientRect(), clip = demo.getBoundingClientRect()
    const centerX = (box.left + box.right) / 2, centerY = (box.top + box.bottom) / 2
    const hit = document.elementFromPoint(centerX, centerY)
    return { scrollTop: demo.scrollTop, scrollHeight: demo.scrollHeight, height: demo.clientHeight,
      visible: box.top >= Math.max(0, clip.top) && box.bottom <= Math.min(innerHeight, clip.bottom) + 1,
      reachable: hit === el || el.contains(hit), text: el.textContent.trim() }
  })
  r.ok('[mobile] 能滚到底并实际读/点击面板末尾证据', bottom.scrollHeight > bottom.height && bottom.scrollTop > 0
    && bottom.visible && bottom.reachable && bottom.text.length > 0, JSON.stringify(bottom))
  // 截图回到顶端，另用上面的命中检测证明面板尾部并非被 overflow 截断。
  await page.evaluate(() => { document.querySelector('#root .demo-view').scrollTop = 0 })
  await shot(page, 'demo-engine-mobile.png')
  await shot(page, 'l2.11-mobile-390x844.png')
}

async function mountTestHost(page, realPack) {
  return page.evaluate(async (input, sceneUrl) => {
    // 从 Vite 实际转换结果发现 React 导入 URL；不猜 deps/react-dom_client 等打包名字。
    const response = await fetch('/src/main.tsx')
    if (!response.ok) throw new Error(`测试宿主无法读取 Vite main: ${response.status}`)
    const transformed = await response.text()
    const imports = [...transformed.matchAll(/\bimport\s+([^;\n]+?)\s+from\s*["']([^"']+)["']/g)]
      .filter((match) => /react/i.test(match[1])).map((match) => match[2])
    const modules = await Promise.all([...new Set(imports)].map((url) => import(url)))
    const candidates = modules.flatMap((module) => [module, module.default]).filter(Boolean)
    const React = candidates.find((module) => typeof module.createElement === 'function')
    const dom = candidates.find((module) => typeof module.createRoot === 'function')
    if (!React || !dom) throw new Error(`Vite main 中未发现 React/createRoot，imports=${JSON.stringify(imports)}`)
    const [{ DemoView }, { buildScene: build }, { useApp }] = await Promise.all([
      import('/src/components/DemoView.tsx'), import(sceneUrl), import('/src/store.ts'),
    ])
    const storage = () => JSON.stringify([localStorage, sessionStorage].map((store) =>
      Object.keys(store).sort().map((key) => [key, store.getItem(key)])))
    const originalPack = useApp.getState().pack
    const originalState = JSON.stringify(useApp.getState())
    const originalStorage = storage()
    const originalInput = JSON.stringify(input)
    const clone = structuredClone(input)
    const testDouble = { ...clone, symbols: [], generator: { ...clone.generator, semantic: 'mock' },
      modules: clone.modules.map((module) => ({ ...module, fixture: true })) }
    const app = document.querySelector('#root')
    app.style.display = 'none'
    const shell = document.createElement('section')
    shell.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:10000;overflow:auto;'
    const marker = document.createElement('h1')
    marker.textContent = 'TEST DOUBLE / NOT REAL ARTIFACT — empty-symbols (memory only)'
    marker.style.cssText = 'margin:0;padding:12px;color:#a00;background:#fff;font-size:18px;'
    const host = document.createElement('div')
    host.id = 'demo-engine-test-host'
    host.style.cssText = 'position:relative;height:840px;min-height:840px;'
    shell.append(marker, host)
    document.body.append(shell)
    const root = dom.createRoot(host)
    let key = 0
    // commit fence：同为第 0 步/同为零 chip 的连续用例不能误读上一个 React render。
    const render = (pack) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('TEST DOUBLE React root 10s 内未提交')), 10000)
      function MountedDemo() {
        React.useLayoutEffect(() => { clearTimeout(timer); resolve() }, [])
        return React.createElement(DemoView, { pack })
      }
      root.render(React.createElement(MountedDemo, { key: ++key }))
    })
    // 此句柄只由测试脚本注入专用页面；应用本身没有生产调试入口。
    window.__demoEngineTest = { testDouble, build, render, marker,
      unchanged: () => useApp.getState().pack === originalPack && JSON.stringify(useApp.getState()) === originalState
        && storage() === originalStorage && JSON.stringify(input) === originalInput,
      dispose: () => { root.unmount(); shell.remove(); app.style.removeProperty('display') },
    }
    console.info('TEST DOUBLE / NOT REAL ARTIFACT: empty-symbols; isolated React root; original App pack retained')
    await render(testDouble)
    return { scene: build(testDouble), semantic: testDouble.generator.semantic,
      fixture: testDouble.modules.every((module) => module.fixture), symbolCount: testDouble.symbols.length,
      marker: marker.textContent, imports }
  }, realPack, SCENE_URL)
}

async function checkTestDoubles(meta, realPack) {
  const page = await testPage()
  await gotoApp(page)
  await switchRepo(page, meta.id, meta.github)
  console.log('TEST DOUBLE / NOT REAL ARTIFACT — empty-symbols; memory only; no artifact/store replacement')
  const hosted = await mountTestHost(page, realPack)
  await waitStep(page, 0, HOST)
  const { scene } = hosted
  r.ok('[TEST DOUBLE] 醒目标注且 semantic=mock / fixture=true / symbols=[]',
    hosted.marker.includes('TEST DOUBLE / NOT REAL ARTIFACT') && hosted.semantic === 'mock' && hosted.fixture && hosted.symbolCount === 0)
  r.ok('[TEST DOUBLE] 空 symbols 保留全部步骤、全部 narration，capabilities 仅 narration',
    scene.steps.length === realPack.learningPath.steps.length && scene.steps.length > 0
    && scene.steps.every((step) => step.tier === 'narration') && same(scene.capabilities, ['narration']))
  r.ok('[TEST DOUBLE] buildScene 每一步恰一条 focus（零 flow/invoke/stateDelta）',
    scene.steps.every((step) => step.actions.length === 1 && step.actions[0].kind === 'focus' && step.actions[0].moduleId === step.moduleId))
  // 同样明确标记为 mock/fixture；这个独立副本只在 Node 侧复算，不传给 App store。
  const testOracle = { ...structuredClone(realPack), symbols: [],
    generator: { ...realPack.generator, semantic: 'mock' },
    modules: realPack.modules.map((module) => ({ ...structuredClone(module), fixture: true })) }
  const samples = []
  for (let index = 0; index < scene.steps.length; index++) {
    await jump(page, index, HOST)
    const state = await snapshot(page, HOST)
    const prefix = `[TEST DOUBLE][${scene.steps[index].id}]`
    r.ok(`${prefix} DOM/badge 均为 narration 且明说无行为证据`, state.tier === 'narration'
      && state.badgeTier === 'narration' && state.badgeText.includes('无行为证据'))
    r.ok(`${prefix} 0 stateDelta/invoke/B 类行与运行时量`, state.stateDeltaRows === 0 && state.invokeRows === 0
      && state.forbiddenActions === 0 && state.runtimeValues === 0
      && scene.steps[index].panel.every((row) => ['metrics', 'evidenceOnly'].includes(row.kind)))
    r.ok(`${prefix} 0 flow 路径/动画；静态亮边仍精确等于 relationEdgeIds（非仅暂停）`, state.flowPaths === 0 && state.flowAnimations === 0
      && state.flowEdges.length === 0 && state.relationIds.length === 0
      && sameIds(state.edges.filter((edge) => edge.active).map((edge) => edge.id), testOracle.learningPath.steps[index].relationEdgeIds))
    r.ok(`${prefix} narration 仍正确聚焦当前模块`, state.stepId === scene.steps[index].id
      && sameIds(state.nodes.filter((node) => node.active).map((node) => node.id), [scene.steps[index].moduleId]))
    assertMetrics(prefix, expectedMetrics(testOracle, index), scene.steps[index], state)
    samples.push({ stepId: state.stepId, tier: state.tier, badgeTier: state.badgeTier,
      actions: scene.steps[index].actions.map((action) => action.kind),
      stateDeltaRows: state.stateDeltaRows, invokeRows: state.invokeRows,
      flowAnimations: state.flowAnimations, flowPaths: state.flowPaths,
      symbolValues: Object.fromEntries(state.metrics.filter((row) => row.label.includes('符号')).map((row) => [row.label, row.value])),
      metrics: Object.fromEntries(state.metrics.map((row) => [row.label, row.value])) })
  }
  console.log(JSON.stringify({ label: 'TEST DOUBLE / NOT REAL ARTIFACT', case: 'empty-symbols',
    sourceRepo: meta.id, sourceCommit: realPack.repo.commit, steps: samples.length, tiers: samples.map((sample) => sample.tier),
    stateDeltaRows: samples.reduce((n, sample) => n + sample.stateDeltaRows, 0),
    invokeRows: samples.reduce((n, sample) => n + sample.invokeRows, 0),
    flowAnimations: samples.reduce((n, sample) => n + sample.flowAnimations, 0),
    symbolValues: samples.map((sample) => sample.symbolValues),
    consoleErrors: observedPages.find((entry) => entry.page === page).errors.length, observations: samples }))

  // 错路径/版本/越界/anchor 均直接交给真实 buildScene + DemoView；零伪造引用成功路径。
  for (const invalid of ['path', 'version', 'range', 'anchor']) {
    const result = await page.evaluate(async (kind) => {
      const harness = window.__demoEngineTest
      const pack = structuredClone(harness.testDouble)
      pack.learningPath.steps = pack.learningPath.steps.map((step) => {
        const cite = { ...step.evidence[0] }
        if (kind === 'path') cite.path = '__TEST_DOUBLE_missing_source__'
        if (kind === 'version') cite.repoVersion = 'TEST_DOUBLE_wrong_commit'
        if (kind === 'range') cite.endLine = pack.files.find((file) => file.path === cite.path).lineCount + 1
        if (kind === 'anchor') cite.anchor = '__TEST_DOUBLE_absent_anchor__'
        return { ...step, evidence: [cite] }
      })
      harness.marker.textContent = `TEST DOUBLE / NOT REAL ARTIFACT — invalid-citation:${kind}`
      const scene = harness.build(pack)
      await harness.render(pack)
      return scene
    }, invalid)
    await waitStep(page, 0, HOST)
    const state = await snapshot(page, HOST)
    r.ok(`[TEST DOUBLE invalid:${invalid}] scene 全部拒绝无效 evidence`, result.steps.length > 0
      && result.steps.every((step) => step.panel.every((row) => row.kind !== 'evidenceOnly')))
    r.ok(`[TEST DOUBLE invalid:${invalid}] canvas/panel 无 chip，但 8 项结构量仍渲染`,
      state.allChips.length === 0 && state.panelChips.length === 0 && state.canvasChips.length === 0
      && same(state.metrics.map((row) => row.value), expectedMetrics(testOracle, 0)))
  }
  for (const empty of ['missing-learningPath', 'empty-steps']) {
    const result = await page.evaluate(async (kind) => {
      const harness = window.__demoEngineTest
      const pack = structuredClone(harness.testDouble)
      if (kind === 'missing-learningPath') delete pack.learningPath
      else pack.learningPath = { steps: [] }
      harness.marker.textContent = `TEST DOUBLE / NOT REAL ARTIFACT — ${kind}`
      const scene = harness.build(pack)
      await harness.render(pack)
      return scene
    }, empty)
    await page.waitForSelector(`${HOST} .demo-empty`, { visible: true })
    r.ok(`[TEST DOUBLE ${empty}] buildScene 返回零步`, result.steps.length === 0)
    r.ok(`[TEST DOUBLE ${empty}] 显式空态，无残留 controls/canvas/chips`, await page.evaluate((scope) => {
      const host = document.querySelector(scope)
      return host.querySelector('.demo-empty')?.textContent.includes('没有可演示的学习路径')
        && host.querySelectorAll('.demo-view, .demo-controls, .demo-canvas, .cite-chip').length === 0
    }, HOST))
  }
  r.ok('[TEST DOUBLE] 原 App pack 引用/完整 store/输入/浏览器持久化完全未改',
    await page.evaluate(() => window.__demoEngineTest.unchanged()))
  await page.evaluate(() => { window.__demoEngineTest.dispose(); delete window.__demoEngineTest })
  r.ok('[TEST DOUBLE] 卸载宿主恢复原 App，未留下调试入口', await page.evaluate(() =>
    !window.__demoEngineTest && !document.querySelector('#demo-engine-test-host')
    && getComputedStyle(document.querySelector('#root')).display !== 'none'))
}

const demoSourceRoot = fileURLToPath(new URL('../../web/src/lib/demo/', import.meta.url))
const demoSourceFiles = readdirSync(demoSourceRoot, { recursive: true })
  .filter((name) => /\.(?:ts|tsx)$/.test(name))
const repoNameHits = demoSourceFiles.flatMap((name) => {
  const source = readFileSync(`${demoSourceRoot}${name}`, 'utf8')
  return /\b(?:zustand|httpie|fastify)\b/i.test(source) ? [name] : []
})
r.ok('J7 demo 渲染与派生逻辑仓库名特判 grep = 0', demoSourceFiles.length > 0 && repoNameHits.length === 0, JSON.stringify(repoNameHits))
checkFitViewport()
if (PURE_CAMERA_ONLY) {
  r.finish()
} else {
try {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(BASE).hostname)) throw new Error('本专项只允许本机 RP_BASE_URL')
  server = await ensureServer()
  browser = await launch()
  const index = await fetchIndex()
  r.ok('manifest 恰含四个真实 QCA 仓库', sameIds(index.repos.map((repo) => repo.id), ['zustand', 'httpie', 'fastify', 'preact'])
    && index.repos.every((repo) => repo.semantic === 'qca'))
  const packs = new Map()
  const page = await testPage()
  await gotoApp(page)
  for (const meta of index.repos) {
    const pack = await fetchPack(meta.id)
    packs.set(meta.id, pack)
    await checkRealRepo(page, meta, pack)
  }
  const meta = index.repos[0], pack = packs.get(meta.id)
  await checkMobile(meta, pack)
  await checkTestDoubles(meta, pack)
} catch (error) {
  // ensureServer、launch、fetch、evaluate、timeout、截图等异常也必须进入报告并非 0 退出。
  r.ok('专项执行无异常', false, error?.stack ?? String(error))
} finally {
  for (let index = 0; index < observedPages.length; index++) {
    const { errors } = observedPages[index]
    r.ok(`page ${index + 1} console/pageerror = 0`, errors.length === 0, errors.join(' | '))
  }
  try { await browser?.close() } catch (error) { r.ok('关闭浏览器', false, String(error)) }
  try { await server?.stop() } catch (error) { r.ok('停止本地服务器', false, String(error)) }
  r.finish()
}
}
