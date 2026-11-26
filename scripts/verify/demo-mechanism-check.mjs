// L2.8: real artifacts + explicitly isolated, memory-only TEST DOUBLE packs.
// No derive helper supplies an oracle. JS syntax is independently checked with
// the existing root TypeScript package; citations use the real shared checker.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  ROOT, BASE, launch, newPage, gotoApp, createReporter, fetchIndex, fetchPack,
  switchRepo, clickTab, ensureServer, shot, sleep,
} from './lib.mjs'

const r = createReporter('demo-mechanism-check')
const APP = '#root'
const HOST = '#demo-mechanism-test-host'
const SCENE_URL = '/src/lib/demo/derive/buildScene.ts'
const KINDS = ['invoke', 'stateDelta', 'branch', 'expand']
const MARKER = 'TEST DOUBLE / NOT REAL ARTIFACT'
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const labelOf = (cite) => `${cite.path}:${cite.startLine}${cite.endLine === cite.startLine ? '' : `–${cite.endLine}`}`
const parseCamera = (text) => {
  const match = text?.match(/^translate\(\s*([-\d.e+]+)[ ,]+([-\d.e+]+)\s*\)\s*scale\(\s*([-\d.e+]+)\s*\)$/i)
  if (!match) return null
  const [x, y, z] = match.slice(1).map(Number)
  return [x, y, z].every(Number.isFinite) && z > 0 ? { x, y, z } : null
}
const lineOf = (pack, cite) => pack.source[cite.path]?.split('\n')[cite.startLine - 1]
const citeKey = (cite) => JSON.stringify([cite.path, cite.startLine, cite.endLine, cite.repoVersion])
const bandGroupsOK = (step, state) => {
  const cards = step.actions.filter((action) => action.kind !== 'focus' && (action.kind !== 'flow' || action.edgeId === undefined))
  const mechanism = cards.filter((action) => ['invoke', 'stateDelta', 'branch'].includes(action.kind))
  const structural = cards.filter((action) => action.kind === 'expand' || action.kind === 'flow')
  const expected = [
    ...(mechanism.length ? [{ kind: 'mechanism', label: '源码机制', kinds: mechanism.map((action) => action.kind) }] : []),
    ...(structural.length ? [{ kind: 'structural', label: '结构展开', kinds: structural.map((action) => action.kind) }] : []),
  ]
  return same(state.groups, expected) && state.text.includes('源码机制') === (step.tier === 'mechanism')
}
const cameraFitOK = (state, maxZoom = 1) => {
  const camera = parseCamera(state.camera), fit = state.canvasFit
  if (!camera || !fit?.content || fit.local.width <= 0 || fit.local.height <= 0) return false
  const viewScale = Math.min(fit.viewport.width / fit.viewBox.width, fit.viewport.height / fit.viewBox.height)
  const fitted = Math.min((fit.viewport.width - 32) / viewScale / fit.local.width,
    (fit.viewport.height - 32) / viewScale / fit.local.height)
  return camera.z > 0 && Math.abs(camera.z - Math.min(maxZoom, fitted)) < 0.001 && camera.z <= 1
    && fit.viewBox.width === 1200 && fit.viewBox.height === 620
    && fit.content.left >= fit.viewport.left - 1 && fit.content.top >= fit.viewport.top - 1
    && fit.content.right <= fit.viewport.right + 1 && fit.content.bottom <= fit.viewport.bottom + 1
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

const cardDimensionsOK = (state) => state.cards.length === 0 || state.cards.every((card) =>
  (state.viewportWidth <= 760
    ? Math.abs(card.scale - Math.min(1, card.svgWidth / card.viewBoxWidth)) <= 0.005
    : card.scale >= 0.9 && card.scale <= 1)
  && (state.viewportWidth <= 760 || (Math.abs(card.width - 384) <= 1))
  && card.labelFontSizes.length > 0
  && (state.viewportWidth <= 760 || card.labelFontSizes.every((size) => size >= 10.5 && size <= 12.6))
  && card.strokeEffects.length > 0 && card.strokeEffects.every((effect) => effect === 'non-scaling-stroke'))
const markedDoublesOK = (cards) => cards.some((card) => card.testDouble)
  && cards.filter((card) => card.testDouble).every((card) => card.testDoubleLabel === MARKER && card.testDoubleLabelVisible)
const moduleFiles = (pack, id) => {
  const module = pack.modules.find((item) => item.id === id)
  if (!module) throw new Error(`Missing module: ${id}`)
  return new Set([module.entry.path, ...module.keySymbols.map((symbol) => symbol.path)])
}
let ts, checkCitation, server, browser
const observedPages = []
const visibleKinds = new Set()
const astCache = new Map()

async function guarded(label, work) {
  try { return await work() } catch (error) {
    r.ok(`${label} 执行无异常`, false, error?.stack ?? String(error))
    return undefined
  }
}

async function testPage(width = 1440, height = 900) {
  const observed = await newPage(browser, width, height)
  observedPages.push(observed)
  await observed.page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }])
  // Do not even send a third-party HTTP request (including an unexpected redirect).
  await observed.page.setRequestInterception(true)
  observed.page.on('request', (request) => {
    const url = new URL(request.url())
    if (['data:', 'blob:', 'about:'].includes(url.protocol) || url.origin === new URL(BASE).origin) {
      request.continue().catch((error) => observed.errors.push(`request: ${error.message}`))
    } else {
      observed.errors.push(`blocked non-local request: ${url.origin}`)
      request.abort().catch((error) => observed.errors.push(`abort: ${error.message}`))
    }
  })
  return observed.page
}

async function waitStep(page, index, scope = APP) {
  await page.waitForFunction((root, expected) => {
    const demo = document.querySelector(`${root} .demo-view`)
    const camera = demo?.querySelector('.demo-camera')
    const wrapper = demo?.closest('.app-body > .view')
    return Number(demo?.dataset.stepIndex) === expected && camera?.dataset.moving === 'false'
      && (!wrapper || getComputedStyle(wrapper).opacity === '1')
  }, { timeout: 15000, polling: 'raf' }, scope, index)
  await page.evaluate(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame) })
}

async function jump(page, index, scope = APP) {
  await page.evaluate((root, target) => {
    const button = document.querySelector(`${root} .demo-step[data-step-index="${target}"]`)
    if (!button) throw new Error(`Missing timeline step ${target} (${root})`)
    button.click()
  }, scope, index)
  await waitStep(page, index, scope)
}

async function snapshot(page, scope = APP) {
  return page.evaluate((root, kinds) => {
    const host = document.querySelector(root)
    const demo = host?.querySelector('.demo-view')
    if (!demo) throw new Error(`Missing DemoView: ${root}`)
    const visible = (element) => {
      for (let node = element; node; node = node.parentElement) {
        const style = getComputedStyle(node)
        if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0) return false
      }
      const box = element.getBoundingClientRect()
      return box.width > 0 && box.height > 0
    }
    const rows = [...demo.querySelectorAll('[data-row-kind]')].map((element) => ({
      kind: element.dataset.rowKind, text: element.textContent,
      sources: [...element.querySelectorAll('pre.demo-source-line')].map((pre) => ({
        text: pre.textContent, role: pre.dataset.evidenceRole, path: pre.dataset.path,
        line: Number(pre.dataset.line), visible: visible(pre),
      })),
      chips: [...element.querySelectorAll('.cite-chip')].map((chip) => ({
        label: chip.querySelector('.cite-path')?.textContent.trim(), visible: visible(chip),
      })),
    }))
    const actions = [...demo.querySelectorAll('[data-action-kind]')]
      .filter((element) => kinds.includes(element.dataset.actionKind)).map((element) => {
        const svg = element.matches('svg') ? element : element.querySelector('svg') ?? element.closest('svg')
        return { kind: element.dataset.actionKind, text: element.textContent,
          visible: visible(element) && !!svg && visible(svg), independentSvg: !!svg && !svg.closest('.demo-canvas'),
          stepId: element.dataset.stepId ?? svg?.dataset.stepId,
          paused: svg?.animationsPaused(), time: svg?.getCurrentTime() }
      })
    const svg = demo.querySelector('.demo-canvas')
    const boxes = [...demo.querySelectorAll('.demo-node[data-visible="true"], .demo-edges > g[data-visible="true"] .demo-edge')]
      .map((element) => element.getBoundingClientRect())
    const localBoxes = [...demo.querySelectorAll('.demo-node[data-visible="true"], .demo-edges > g[data-visible="true"] .demo-edge')]
      .map((element) => element.getBBox())
    const local = localBoxes.length ? { x: Math.min(...localBoxes.map((box) => box.x)),
      y: Math.min(...localBoxes.map((box) => box.y)), width: Math.max(...localBoxes.map((box) => box.x + box.width)) - Math.min(...localBoxes.map((box) => box.x)),
      height: Math.max(...localBoxes.map((box) => box.y + box.height)) - Math.min(...localBoxes.map((box) => box.y)) }
      : { x: 0, y: 0, width: 0, height: 0 }
    const canvasBox = svg.getBoundingClientRect()
    const wrap = demo.querySelector('.demo-canvas-wrap'), wrapBox = wrap.getBoundingClientRect()
    const cards = [...demo.querySelectorAll('.demo-action-card')].map((card) => {
      const actionSvg = card.querySelector('.demo-action-svg'), box = card.getBoundingClientRect(), svgBox = actionSvg.getBoundingClientRect()
      const testDoubleLabel = card.querySelector('[data-l29r-test-double-label]')
      return { kind: card.dataset.actionKind, groupKind: card.closest('.demo-mechanism-group')?.dataset.groupKind,
        testDouble: !!card.closest('[data-l29r-test-double="true"]'),
        testDoubleLabel: testDoubleLabel?.textContent ?? null,
        testDoubleLabelVisible: !!testDoubleLabel && visible(testDoubleLabel),
        width: box.width, svgWidth: svgBox.width, viewBoxWidth: actionSvg.viewBox.baseVal.width,
        scale: svgBox.width / actionSvg.viewBox.baseVal.width,
        labelFontSizes: [...actionSvg.querySelectorAll('.demo-mechanism-label')].map((label) =>
          Number.parseFloat(getComputedStyle(label).fontSize) * svgBox.width / actionSvg.viewBox.baseVal.width),
        labelBoxHeights: [...actionSvg.querySelectorAll('.demo-mechanism-label')].map((label) => label.getBoundingClientRect().height),
        strokeEffects: [...actionSvg.querySelectorAll('.demo-mechanism-node, .demo-mechanism-link, .demo-mechanism-arrow, .demo-invoke-pulse')]
          .map((shape) => shape.getAttribute('vector-effect')) }
    })
    const canvasFit = {
      viewport: { left: canvasBox.left, top: canvasBox.top, right: canvasBox.right, bottom: canvasBox.bottom,
        width: canvasBox.width, height: canvasBox.height },
      wrap: { width: wrapBox.width, height: wrapBox.height, fitContent: wrap.dataset.fitContent === 'true' },
      content: boxes.length ? { left: Math.min(...boxes.map((box) => box.left)), top: Math.min(...boxes.map((box) => box.top)),
        right: Math.max(...boxes.map((box) => box.right)), bottom: Math.max(...boxes.map((box) => box.bottom)) } : null,
      local: { x: local.x, y: local.y, width: local.width, height: local.height },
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
    const nodeText = [...demo.querySelectorAll('.demo-node[data-visible="true"] .demo-node-name')].map((el) => ({
      text: el.textContent,
      localFontSize: Number.parseFloat(getComputedStyle(el).fontSize),
      scaledFontSize: Number.parseFloat(getComputedStyle(el).fontSize) * viewScale,
      screenHeight: el.getBoundingClientRect().height,
    }))
    return { index: Number(demo.dataset.stepIndex), stepId: demo.dataset.stepId, viewportWidth: innerWidth,
      viewportHeight: innerHeight,
      moduleId: demo.dataset.moduleId, tier: demo.dataset.tier, playing: demo.dataset.playing === 'true',
      badgeTier: demo.querySelector('.demo-tier')?.dataset.tier,
      badgeText: demo.querySelector('.demo-tier')?.textContent, rows, actions,
      camera: demo.querySelector('.demo-camera')?.getAttribute('transform'),
      moving: demo.querySelector('.demo-camera')?.dataset.moving, canvasFit, nodeText,
      groups: [...demo.querySelectorAll('.demo-mechanism-group')].map((group) => ({ kind: group.dataset.groupKind,
        label: group.querySelector('.demo-mechanism-head strong')?.textContent.trim(),
        kinds: [...group.querySelectorAll('.demo-action-card')].map((card) => card.dataset.actionKind) })),
      cards,
      flowCount: demo.querySelectorAll('[data-action-kind="flow"], .demo-edge-flow, .demo-edge-pulse').length,
      visibleNodeCount: demo.querySelectorAll('.demo-node[data-visible="true"]').length,
      text: demo.textContent }
  }, scope, KINDS)
}

function evidenceOK(pack, evidence) {
  if (!evidence?.cite || typeof evidence.where !== 'string' || evidence.where.length === 0) return false
  const cite = evidence.cite, source = pack.source[cite.path]
  return Number.isInteger(cite.startLine) && cite.startLine > 0 && cite.startLine === cite.endLine
    && typeof source === 'string' && cite.endLine <= source.split('\n').length
    && checkCitation(cite, evidence.where, { ...pack, challenges: [] }).length === 0
}

// This parser is TEST-SIDE ONLY. Production scanning must not use it.
function jsOracle(filePath, source) {
  const key = `${filePath}\0${source}`
  if (astCache.has(key)) return astCache.get(key)
  const file = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true,
    /\.tsx$/.test(filePath) ? ts.ScriptKind.TSX : /\.jsx$/.test(filePath) ? ts.ScriptKind.JSX : ts.ScriptKind.TS)
  const calls = [], assignments = []
  const line = (position) => file.getLineAndCharacterOfPosition(position).line + 1
  const target = (node) => node.getText(file).replace(/\s+/g, '')
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      calls.push({ name: node.expression.text, line: line(node.expression.getStart(file)), endLine: line(node.end - 1) })
    }
    let lhs
    if (ts.isVariableDeclaration(node) && node.initializer) lhs = node.name
    else if (ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment
      && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment) lhs = node.left
    else if ((ts.isPostfixUnaryExpression(node) || ts.isPrefixUnaryExpression(node))
      && [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(node.operator)) lhs = node.operand
    else if (ts.isPropertyAssignment(node)) lhs = node.name
    if (lhs) assignments.push({ target: target(lhs), line: line(lhs.getStart(file)), endLine: line(node.end - 1) })
    ts.forEachChild(node, visit)
  }
  visit(file)
  const result = { calls, assignments }
  astCache.set(key, result)
  return result
}

// Small independent lexical oracle, not a Python evaluator. Synthetic Python
// expectations below are explicit source-line literals, not derive output.
function pythonCode(source) {
  let output = '', index = 0
  const blank = (text) => text.replace(/[^\n]/g, ' ')
  while (index < source.length) {
    if (source[index] === '#') {
      const end = source.indexOf('\n', index)
      const stop = end < 0 ? source.length : end
      output += blank(source.slice(index, stop)); index = stop
    } else if (source[index] === "'" || source[index] === '"') {
      const quote = source[index], start = index
      const delimiter = source.slice(index, index + 3) === quote.repeat(3) ? quote.repeat(3) : quote
      index += delimiter.length
      while (index < source.length) {
        if (source[index] === '\\') { index += 2; continue }
        if (source.startsWith(delimiter, index)) { index += delimiter.length; break }
        index++
      }
      output += blank(source.slice(start, index))
    } else output += source[index++]
  }
  return output
}

function sourceOracle(pack, filePath) {
  const source = pack.source[filePath]
  if (typeof source !== 'string') return { calls: [], assignments: [] }
  if (!/\.py$/.test(filePath)) return jsOracle(filePath, source)
  const calls = [], assignments = []
  pythonCode(source).split('\n').forEach((text, index) => {
    if (!/^\s*(?:async\s+)?(?:def|class)\s/.test(text)) {
      for (const match of text.matchAll(/(?<![\w.])([A-Za-z_]\w*)\s*\(/g)) {
        calls.push({ name: match[1], line: index + 1, endLine: index + 1 })
      }
    }
    const assignment = text.match(/^\s*([A-Za-z_]\w*(?:\.[A-Za-z_]\w*|\[[^\]]+\])*)\s*(?::[^=]+)?\s*(?:\+|-|\*|\/|\||&|\^|%)?=(?!=)/)
    if (assignment) assignments.push({ target: assignment[1].replace(/\s+/g, ''), line: index + 1, endLine: index + 1 })
  })
  return { calls, assignments }
}

function symbolOK(pack, reference) {
  return !!reference && pack.symbols.some((symbol) => ['name', 'path', 'line', 'endLine']
    .every((key) => symbol[key] === reference[key]))
}

function invokeOK(pack, action) {
  const cite = action.at?.cite
  return evidenceOK(pack, action.at) && symbolOK(pack, action.caller) && symbolOK(pack, action.callee)
    && cite.path === action.caller.path && cite.startLine >= action.caller.line && cite.endLine <= action.caller.endLine
    && sourceOracle(pack, cite.path).calls.some((call) => call.name === action.callee.name
      && call.line === cite.startLine && call.line >= action.caller.line && call.endLine <= action.caller.endLine)
}

function statePairOK(pack, row) {
  if (!evidenceOK(pack, row.init) || !evidenceOK(pack, row.update)) return false
  const init = row.init.cite, update = row.update.cite
  if (init.path === update.path && init.startLine === update.startLine) return false
  const first = sourceOracle(pack, init.path).assignments.filter((assignment) => assignment.line === init.startLine)
  const second = sourceOracle(pack, update.path).assignments.filter((assignment) => assignment.line === update.startLine)
  return first.some((assignment) => second.some((other) => assignment.target === other.target))
}

function stateDOMOK(pack, row, dom) {
  return !!dom && dom.sources.length === 2 && ['init', 'update'].every((role) => {
    const pre = dom.sources.filter((item) => item.role === role)
    const cite = row[role].cite
    return pre.length === 1 && pre[0].path === cite.path && pre[0].line === cite.startLine
      && pre[0].text === lineOf(pack, cite) && pre[0].visible
      && dom.chips.some((chip) => chip.label === labelOf(cite) && chip.visible)
  }) && dom.text.includes(row.text) && dom.chips.length === 2
}

function actionTextOK(action, text) {
  if (action.kind === 'invoke') return text.includes(action.caller.name) && text.includes(action.callee.name)
  if (action.kind === 'stateDelta') return [action.symbol, action.from, action.to].every((part) => text.includes(part))
  if (action.kind === 'branch') return action.arms.length > 0 && action.arms.every((arm) => text.includes(arm))
  return action.symbols.length > 0 && action.symbols.every((symbol) => text.includes(symbol.name))
}

function assertStep(pack, step, state, prefix) {
  r.ok(`${prefix} DOM/scene 步骤及三级徽章同步`, state.stepId === step.id && state.moduleId === step.moduleId
    && state.tier === step.tier && state.badgeTier === step.tier && state.badgeText?.includes(step.tier))
  r.ok(`${prefix} 机制带按卡种类分组且非 mechanism 无源码机制文案`, bandGroupsOK(step, state))
  r.ok(`${prefix} I1/I3 卡宽、示意图倍率、标签字高和 non-scaling-stroke 恒定`, cardDimensionsOK(state),
    JSON.stringify(state.cards))
  r.ok(`${prefix} 镜头按实测 bbox/视口拟合且内容完整落在视口内`, state.moving === 'false'
    && cameraFitOK(state), JSON.stringify({ camera: parseCamera(state.camera), fit: state.canvasFit }))
  const files = moduleFiles(pack, step.moduleId)
  const mechanisms = step.actions.filter((action) => KINDS.includes(action.kind))
  const dependencyRows = step.panel.filter((row) => row.kind === 'structure' && row.evidence.where.startsWith('dependency:'))
  const flowPairs = step.actions.filter((action) => action.kind === 'flow')
    .map((action, index) => ({ action, row: dependencyRows[index] }))
  for (const kind of KINDS) {
    const actions = mechanisms.filter((action) => action.kind === kind)
    const rendered = state.actions.filter((action) => action.kind === kind)
    r.ok(`${prefix} ${kind} 画面数量无缺失/旧步残留`, rendered.length === actions.length,
      JSON.stringify({ scene: actions.length, dom: rendered.length }))
    actions.forEach((action, index) => {
      const dom = rendered[index]
      r.ok(`${prefix} ${kind} #${index + 1} 独立 SVG 真可见且文案来自本步`, !!dom && dom.visible
        && dom.independentSvg && (!dom.stepId || dom.stepId === step.id) && actionTextOK(action, dom.text))
      if (dom?.visible && dom.independentSvg) visibleKinds.add(kind)
    })
  }
  const stateRows = step.panel.filter((row) => row.kind === 'stateDelta')
  const domStates = state.rows.filter((row) => row.kind === 'stateDelta')
  r.ok(`${prefix} stateDelta 面板数量精确`, domStates.length === stateRows.length)
  stateRows.forEach((row, index) => {
    const key = `${prefix} stateDelta #${index + 1}`
    r.ok(`${key} init/update 真实 checkCitation 通过且为不同赋值行`, statePairOK(pack, row))
    r.ok(`${key} 证据不越当前模块文件集`, files.has(row.init.cite.path) && files.has(row.update.cite.path))
    r.ok(`${key} 两个源码块与 pack.source 逐字一致（含空白）`, stateDOMOK(pack, row, domStates[index]),
      JSON.stringify({ init: row.init.cite, update: row.update.cite, dom: domStates[index]?.sources }))
    r.ok(`${key} 有匹配的真实画面动作`, step.actions.some((action) => action.kind === 'stateDelta'
      && citeKey(action.init.cite) === citeKey(row.init.cite) && citeKey(action.update.cite) === citeKey(row.update.cite)))
  })
  for (const kind of ['calls', 'ops', 'structure', 'events']) {
    const rows = step.panel.filter((row) => row.kind === kind), domRows = state.rows.filter((row) => row.kind === kind)
    r.ok(`${prefix} ${kind} 面板数量精确`, rows.length === domRows.length)
    rows.forEach((row, index) => {
      const cite = row.evidence.cite, dom = domRows[index]
      const flowPair = kind === 'structure' ? flowPairs.find((pair) => pair.row
        && citeKey(pair.row.evidence.cite) === citeKey(cite) && pair.row.evidence.where === row.evidence.where) : undefined
      const pairedIncomingOwner = flowPair?.action.direction === 'in' && flowPair.action.toModuleId === step.moduleId
        && moduleFiles(pack, flowPair.action.fromModuleId).has(cite.path)
      if (kind === 'structure') {
        r.ok(`${prefix} ${kind} #${index + 1} 真实 checkCitation 零错误`, evidenceOK(pack, row.evidence))
        r.ok(`${prefix} ${kind} #${index + 1} 证据路径 ∈ 本模块 ∪ 已配对入边引用方模块（闭集）`,
          files.has(cite.path) || pairedIncomingOwner)
      } else {
        r.ok(`${prefix} ${kind} #${index + 1} 真实 checkCitation / 当前模块证据`, evidenceOK(pack, row.evidence) && files.has(cite.path))
      }
      r.ok(`${prefix} ${kind} #${index + 1} row.text、pre、chip 与原始行精确一致`, row.text === lineOf(pack, cite)
        && dom?.sources.length === 1 && dom.sources[0].text === row.text && dom.sources[0].path === cite.path
        && dom.sources[0].line === cite.startLine && dom.sources[0].visible
        && dom.chips.length === 1 && dom.chips[0].label === labelOf(cite) && dom.chips[0].visible)
      if (kind === 'calls') r.ok(`${prefix} calls #${index + 1} 对应 invoke 而非 depEdge`, step.actions.some((action) =>
        action.kind === 'invoke' && citeKey(action.at.cite) === citeKey(cite) && invokeOK(pack, action)))
    })
  }
  for (const [index, action] of mechanisms.entries()) {
    if (action.kind === 'invoke') {
      r.ok(`${prefix} invoke #${index + 1} 独立语法 oracle / SymbolRef / caller span`, invokeOK(pack, action))
      r.ok(`${prefix} invoke #${index + 1} 面板有同一调用行`, step.panel.some((row) => row.kind === 'calls'
        && citeKey(row.evidence.cite) === citeKey(action.at.cite)))
    } else if (action.kind === 'stateDelta') {
      r.ok(`${prefix} stateDelta action #${index + 1} 双证据且面板对应`, statePairOK(pack, action)
        && stateRows.some((row) => citeKey(row.init.cite) === citeKey(action.init.cite)
          && citeKey(row.update.cite) === citeKey(action.update.cite)))
    } else if (action.kind === 'branch') {
      r.ok(`${prefix} branch #${index + 1} 实际源码证据`, evidenceOK(pack, action.at)
        && files.has(action.at.cite.path) && step.panel.some((row) => row.kind === 'ops'
          && citeKey(row.evidence.cite) === citeKey(action.at.cite)))
    } else {
      r.ok(`${prefix} expand #${index + 1} 真实 SymbolRef 与结构证据`, action.moduleId === step.moduleId
        && action.symbols.length > 0 && action.symbols.every((symbol) => symbolOK(pack, symbol) && files.has(symbol.path)
          && step.panel.some((row) => row.kind === 'structure' && row.evidence.cite.path === symbol.path
            && row.evidence.cite.startLine === symbol.line && evidenceOK(pack, row.evidence))))
    }
  }
  if (mechanisms.some((action) => ['invoke', 'stateDelta', 'branch'].includes(action.kind))) {
    r.ok(`${prefix} 源码机制层明示为 mechanism`, step.tier === 'mechanism')
  }
  r.ok(`${prefix} 无伪运行时统计`, !/(?:调用次数|耗时|命中率|队列深度|并发数)\s*[:：]?\s*\d/.test(state.text))
}

async function measureScene(page, pack, repo) {
  const result = await page.evaluate(async (input, url) => {
    const { buildScene } = await import(url)
    const before = JSON.stringify(input), times = [], scenes = []
    // Clone outside the measured interval: first call is cold for this page/pack.
    for (let index = 0; index < 8; index++) {
      const value = structuredClone(input)
      const start = performance.now()
      const scene = buildScene(value)
      times.push(performance.now() - start)
      scenes.push(JSON.stringify(scene))
      if (JSON.stringify(value) !== before) throw new Error('buildScene mutated its input')
    }
    return { scene: JSON.parse(scenes[0]), coldMs: times[0], repeatedMs: times.slice(1),
      deterministic: scenes.every((scene) => scene === scenes[0]), unchanged: JSON.stringify(input) === before }
  }, pack, SCENE_URL)
  console.log(JSON.stringify({ label: 'REAL ARTIFACT buildScene performance.now', repo,
    coldMs: result.coldMs, repeatedMs: result.repeatedMs }))
  r.ok(`[${repo}] 冷构建一次 + 七次重复构建真实数字`, [result.coldMs, ...result.repeatedMs]
    .every((time) => Number.isFinite(time) && time >= 0) && result.repeatedMs.length === 7)
  r.ok(`[${repo}] 构建确定性且不改输入`, result.deterministic && result.unchanged)
  return result.scene
}

async function sampleChips(page, pack, scene, plans, repo) {
  // Actual CitationChip -> real store openSource -> real SourceView. No mocks.
  for (const plan of plans) await guarded(`[${repo}] chip ${plan.kind}/${plan.role ?? 'call'}`, async () => {
    await clickTab(page, '动态演示')
    await waitStep(page, 0)
    await jump(page, plan.step)
    const rows = await page.$$(`${APP} [data-row-kind="${plan.kind}"]`)
    const row = rows[plan.row]
    if (!row) throw new Error(`Missing ${plan.kind} row ${plan.row}`)
    const chips = await row.$$('.cite-chip')
    const labels = await Promise.all(chips.map((chip) => chip.$eval('.cite-path', (node) => node.textContent.trim())))
    const ordinal = labels.indexOf(labelOf(plan.cite))
    if (ordinal < 0) throw new Error(`Missing chip ${labelOf(plan.cite)}`)
    try { await chips[ordinal].click() } finally {
      await Promise.all([...chips, ...rows].map((handle) => handle.dispose()))
    }
    await page.waitForFunction((cite) => {
      const root = document.querySelector('#root')
      const lines = [...root.querySelectorAll('.source-view .code-line.hl')].map((line) => Number(line.dataset.line))
      return root.querySelector('.source-view .source-path')?.textContent.trim() === cite.path
        && lines.length === cite.endLine - cite.startLine + 1 && lines[0] === cite.startLine && lines.at(-1) === cite.endLine
    }, { timeout: 15000 }, plan.cite)
    const located = await page.evaluate(() => ({
      path: document.querySelector('#root .source-view .source-path')?.textContent.trim(),
      lines: [...document.querySelectorAll('#root .source-view .code-line.hl')].map((line) => Number(line.dataset.line)),
      label: document.querySelector('#root .source-view .source-target-label')?.textContent,
    }))
    r.ok(`[${repo}] ${plan.kind}/${plan.role ?? 'call'} 真点击 SourceView ${labelOf(plan.cite)}`,
      located.path === plan.cite.path && same(located.lines, [plan.cite.startLine])
      && located.label?.includes(`演示第 ${plan.step + 1} 步`) && evidenceOK(pack, plan.evidence))
  })
  await clickTab(page, '动态演示')
  await waitStep(page, 0)
  r.ok(`[${repo}] chip 往返后 scene 步数仍完整`, await page.$$eval(`${APP} .demo-step`, (nodes) => nodes.length) === scene.steps.length)
}

async function checkPlayback(page, pack, scene, scope, prefix) {
  const from = scene.steps.findIndex((step, index) => index < scene.steps.length - 1
    && step.actions.some((action) => KINDS.includes(action.kind)))
  r.ok(`${prefix} 有可播放的新动作步骤及后继`, from >= 0)
  if (from < 0) return
  await jump(page, from, scope)
  await page.click(`${scope} .demo-play`)
  await page.waitForFunction((root) => document.querySelector(`${root} .demo-view`)?.dataset.playing === 'true', {}, scope)
  const first = await snapshot(page, scope)
  await sleep(120) // Observe actual elapsed SVG time, not a server readiness poll.
  const moving = await snapshot(page, scope)
  r.ok(`${prefix} 新动作独立 SVG 播放时真实前进`, first.actions.length > 0
    && moving.actions.length === first.actions.length && moving.index === from
    && moving.actions.every((action, index) => action.paused === false && action.time > first.actions[index].time))
  await page.click(`${scope} .demo-play`)
  await page.waitForFunction((root) => document.querySelector(`${root} .demo-view`)?.dataset.playing === 'false', {}, scope)
  const paused = await snapshot(page, scope)
  await sleep(120)
  const frozen = await snapshot(page, scope)
  r.ok(`${prefix} 暂停同时冻结新 SVG（不只冻结旧 demo-canvas）`, !frozen.playing && frozen.index === from
    && frozen.actions.length === paused.actions.length && frozen.actions.length > 0
    && frozen.actions.every((action, index) => action.paused === true && Math.abs(action.time - paused.actions[index].time) < 0.02))
  await page.click(`${scope} .demo-play`)
  await jump(page, from + 1, scope)
  const next = await snapshot(page, scope)
  r.ok(`${prefix} 播放中 seek 必须暂停`, !next.playing && next.actions.every((action) => action.paused === true))
  assertStep(pack, scene.steps[from + 1], next, `${prefix} seek 后无旧动作`)
  await jump(page, from, scope)
  assertStep(pack, scene.steps[from], await snapshot(page, scope), `${prefix} 返回前步无旧动作`)
}

async function checkLayout(page, scope, prefix, requireLong = false) {
  const layout = await page.evaluate((root) => {
    const demo = document.querySelector(`${root} .demo-view`)
    const body = demo.querySelector('.demo-narration-body'), bounds = body.getBoundingClientRect()
    const sources = [...demo.querySelectorAll('pre.demo-source-line')].map((pre) => {
      const box = pre.getBoundingClientRect(), style = getComputedStyle(pre)
      const max = pre.scrollWidth - pre.clientWidth
      pre.scrollLeft = max
      const reachesEnd = Math.abs(pre.scrollLeft - max) <= 1
      pre.scrollLeft = 0
      return { length: pre.textContent.length, width: box.width, left: box.left, right: box.right,
        client: pre.clientWidth, scroll: pre.scrollWidth, overflow: style.overflowX, reachesEnd }
    })
    return { viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth,
      panel: { left: bounds.left, right: bounds.right, width: bounds.width }, sources }
  }, scope)
  r.ok(`${prefix} 文档无横向溢出`, layout.document <= layout.viewport + 1 && layout.body <= layout.viewport + 1, JSON.stringify(layout))
  r.ok(`${prefix} 源码块收束于面板且长行末尾可读`, layout.sources.length > 0 && layout.sources.every((source) =>
    source.width > 0 && source.width <= layout.panel.width + 1 && source.left >= layout.panel.left - 1
    && source.right <= layout.panel.right + 1 && (source.scroll <= source.client + 1
      || (['auto', 'scroll'].includes(source.overflow) && source.reachesEnd))))
  if (requireLong) r.ok(`${prefix} 确实渲染超过 500 字符的原始源码行`, layout.sources.some((source) => source.length > 500))
  await page.evaluate((root) => {
    const chips = document.querySelectorAll(`${root} .demo-narration .cite-chip`)
    const last = chips[ chips.length - 1 ]
    if (!last) throw new Error('No final panel citation chip')
    last.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
  }, scope)
  const last = await page.evaluate((root) => {
    const chips = document.querySelectorAll(`${root} .demo-narration .cite-chip`), chip = chips[chips.length - 1]
    const box = chip.getBoundingClientRect(), x = (box.left + box.right) / 2, y = (box.top + box.bottom) / 2
    const hit = document.elementFromPoint(x, y)
    return { text: chip.textContent, reachable: hit === chip || chip.contains(hit),
      visible: box.top >= 0 && box.bottom <= innerHeight + 1 && box.left >= 0 && box.right <= innerWidth + 1 }
  }, scope)
  r.ok(`${prefix} 面板末尾 chip 可滚到且可真实命中`, last.visible && last.reachable && last.text.length > 0, JSON.stringify(last))
}

async function checkReal(meta, pack) {
  const page = await testPage()
  await gotoApp(page)
  await switchRepo(page, meta.id, meta.github)
  r.ok(`[${meta.id}] 确为真实 QCA，非 fixture`, pack.generator.semantic === 'qca'
    && pack.modules.length > 0 && pack.modules.every((module) => module.fixture === false))
  const scene = await measureScene(page, pack, meta.id)
  r.ok(`[${meta.id}] scene 与真实 learningPath 全部步骤一一对应`, scene.repoCommit === pack.repo.commit
    && scene.steps.length > 0 && same(scene.steps.map((step) => [step.id, step.moduleId]),
      pack.learningPath.steps.map((step) => [step.id, step.moduleId])))
  await clickTab(page, '动态演示')
  await waitStep(page, 0)
  const plans = [], records = []
  let invokeCount = 0, stateRowCount = 0, visited = 0, screenshotStep = 0
  for (let index = 0; index < scene.steps.length; index++) await guarded(`[${meta.id}] step ${index}`, async () => {
    await jump(page, index)
    const step = scene.steps[index], state = await snapshot(page)
    assertStep(pack, step, state, `[${meta.id}][${step.id}]`)
    visited++
    const states = step.panel.filter((row) => row.kind === 'stateDelta')
    const domStates = state.rows.filter((row) => row.kind === 'stateDelta')
    stateRowCount += states.length
    states.forEach((row, rowIndex) => {
      if (statePairOK(pack, row) && stateDOMOK(pack, row, domStates[rowIndex])) {
        records.push({ label: 'REAL ARTIFACT stateDelta evidence', repo: meta.id, commit: pack.repo.commit,
          stepId: step.id, path: row.init.cite.path, initLine: row.init.cite.startLine,
          initText: lineOf(pack, row.init.cite), updatePath: row.update.cite.path,
          updateLine: row.update.cite.startLine, updateText: lineOf(pack, row.update.cite),
          finalPanelText: domStates[rowIndex].text, summary: row.text })
        if (!plans.some((plan) => plan.kind === 'stateDelta')) {
          for (const role of ['init', 'update']) plans.push({ kind: 'stateDelta', row: rowIndex,
            role, step: index, cite: row[role].cite, evidence: row[role] })
          screenshotStep = index
        }
      }
    })
    invokeCount += step.actions.filter((action) => action.kind === 'invoke' && invokeOK(pack, action)).length
    const calls = step.panel.filter((row) => row.kind === 'calls')
    if (calls.length > 0 && !plans.some((plan) => plan.kind === 'calls')) {
      plans.push({ kind: 'calls', row: 0, step: index, cite: calls[0].evidence.cite, evidence: calls[0].evidence })
    }
  })
  r.ok(`[${meta.id}] 实际走完全部步骤`, visited === pack.learningPath.steps.length, `${visited}/${pack.learningPath.steps.length}`)
  // Every rendered row must be genuine; a repository with zero rows is valid.
  // Synthetic positive controls below prevent an all-reject false green.
  r.ok(`[${meta.id}] 每条真实 stateDelta 均通过双引用/原文/DOM 正向校验`, records.length === stateRowCount, `verified=${records.length}/${stateRowCount}`)
  if (records.length > 0) console.log(JSON.stringify(records[0]))
  if (meta.id === 'zustand') r.ok('[zustand] 至少一条独立 oracle 验证的真实 invoke', invokeCount >= 1, `verified=${invokeCount}`)
  r.ok(`[${meta.id}] state init/update 点击计划与真实行数一致`, plans.filter((plan) => plan.kind === 'stateDelta').length === (records.length > 0 ? 2 : 0))
  if (invokeCount > 0) r.ok(`[${meta.id}] 调用 chip 点击计划存在`, plans.some((plan) => plan.kind === 'calls'))
  await guarded(`[${meta.id}] 新 SVG 播放/暂停`, () => checkPlayback(page, pack, scene, APP, `[${meta.id}]`))
  await sampleChips(page, pack, scene, plans, meta.id)
  const requiredSteps = meta.id === 'zustand' ? [0, 6, 9] : meta.id === 'httpie' ? [9] : []
  for (const index of requiredSteps) {
    if (!scene.steps[index]) throw new Error(`[${meta.id}] 缺少用户指定走查步骤 ${index + 1}`)
    await jump(page, index)
    const state = await snapshot(page), step = scene.steps[index]
    r.ok(`[${meta.id}] 用户指定步 ${index + 1} 标签与 fit-to-content 不变量成立`, state.stepId === step.id
      && bandGroupsOK(step, state) && cameraFitOK(state), JSON.stringify(state.canvasFit))
    const expectedShape = meta.id === 'zustand' && index === 0 ? { total: 3, mechanism: 2, structural: 1 }
      : meta.id === 'zustand' && index === 6 ? { total: 1, mechanism: 0, structural: 1 }
        : meta.id === 'zustand' && index === 9 ? { total: 5, mechanism: 3, structural: 2 } : null
    r.ok(`[${meta.id}] 用户指定步 ${index + 1} 实际卡片形状符合派生结果`, expectedShape === null
      || (state.cards.length === expectedShape.total
        && state.cards.filter((card) => card.groupKind === 'mechanism').length === expectedShape.mechanism
        && state.cards.filter((card) => card.groupKind === 'structural').length === expectedShape.structural),
      JSON.stringify(state.cards.map((card) => ({ kind: card.kind, group: card.groupKind, width: card.width }))))
    const tallScreenshot = meta.id === 'zustand' && index === 9
    if (tallScreenshot) {
      await page.setViewport({ width: 2560, height: 1440 })
      await page.evaluate(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame) })
    }
    await page.evaluate(() => {
      for (const element of document.querySelectorAll('#root .demo-view, #root .demo-stage, #root .demo-narration-body')) element.scrollTop = 0
    })
    await shot(page, `l2.10-${meta.id}-step-${String(index + 1).padStart(2, '0')}.png`)
    if (meta.id === 'httpie' && index === 9) {
      await page.click('#root .demo-context-toggle')
      await waitStep(page, index)
      const full = await snapshot(page), local = full.canvasFit.local
      const overflows = local.x < 0 || local.y < 0 || local.x + local.width > 1200 || local.y + local.height > 620
      r.ok('[I4c][httpie][step 10] 真实越界全图由相机视口包含，节点局部字号不被归一化',
        overflows && cameraFitOK(full)
          && full.nodeText.length > 0 && full.nodeText.every((label) => Math.abs(label.localFontSize - 12.5) < 0.001),
        JSON.stringify({ camera: parseCamera(full.camera), local, nodeText: full.nodeText, fit: full.canvasFit }))
      await page.evaluate(() => {
        for (const element of document.querySelectorAll('#root .demo-view, #root .demo-stage, #root .demo-narration-body')) element.scrollTop = 0
      })
      await shot(page, 'l2.10-httpie-step-10-full-context.png')
      await page.click('#root .demo-context-toggle')
      await waitStep(page, index)
    }
    if (tallScreenshot) await page.setViewport({ width: 1440, height: 900 })
  }
  await jump(page, screenshotStep)
  await checkLayout(page, APP, `[${meta.id}] desktop`)
  await jump(page, screenshotStep)
  await page.evaluate(() => {
    for (const element of document.querySelectorAll('#root .demo-view, #root .demo-narration-body')) element.scrollTop = 0
  })
  await shot(page, `demo-mechanism-${meta.id}.png`)
  return { scene, screenshotStep }
}

async function checkCardWindowMatrix(page, manifest, packs, results) {
  const rows = [], readability = new Map(), i8Rows = [], i9Rows = []
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  for (const { width, height } of [
    { width: 1280, height: 900 }, { width: 1440, height: 900 },
    { width: 1920, height: 900 }, { width: 2560, height: 900 },
    { width: 1920, height: 1200 }, { width: 2560, height: 1440 },
  ]) {
    await page.setViewport({ width, height })
    for (const id of ['zustand', 'httpie', 'fastify']) {
      const meta = manifest.repos.find((repo) => repo.id === id), scene = results.get(id).scene
      await switchRepo(page, id, meta.github)
      await clickTab(page, '动态演示')
      await page.waitForFunction(({ count, first }) => document.querySelectorAll('#root .demo-step').length === count
        && document.querySelector('#root .demo-step')?.dataset.stepId === first,
        { timeout: 10000 }, { count: scene.steps.length, first: scene.steps[0].id })
      const cardRows = [], groupRows = []
      for (let index = 0; index < scene.steps.length; index++) {
        await jump(page, index)
        const state = await snapshot(page)
        r.ok(`[I1/I3][${id}][${width}px][${scene.steps[index].id}] 卡宽/倍率/字高/描边与卡数和分组无关`,
          bandGroupsOK(scene.steps[index], state) && cardDimensionsOK(state), JSON.stringify(state.cards))
        if (state.groups.length > 1) {
          const groupWidths = state.groups.map((group) => {
            const cards = state.cards.filter((card) => card.groupKind === group.kind)
            return { kind: group.kind, count: cards.length, widths: cards.map((card) => card.width) }
          })
          const firstWidth = groupWidths[0].widths[0]
          r.ok(`[I3][${id}][${width}px][${scene.steps[index].id}] 机制组与结构组等宽且同为 384px 口径`,
            Number.isFinite(firstWidth) && groupWidths.every((group) => group.count > 0
              && group.widths.length === group.count
              && group.widths.every((cardWidth) => Math.abs(cardWidth - 384) <= 1
                && Math.abs(cardWidth - firstWidth) <= 1)), JSON.stringify(groupWidths))
        }
        if (state.cards.length > 0) {
          cardRows.push({ index, count: state.cards.length, widths: state.cards.map((card) => card.width) })
          for (const kind of new Set(state.cards.map((card) => card.groupKind))) {
            const cards = state.cards.filter((card) => card.groupKind === kind)
            groupRows.push({ kind, count: cards.length, widths: cards.map((card) => card.width) })
          }
        }
        const readabilityKey = `${width}x${height}:${id}`
        readability.set(readabilityKey, [...(readability.get(readabilityKey) ?? []),
          ...state.nodeText.map((label) => label.scaledFontSize)])
        const viewScale = Math.min(state.canvasFit.viewport.width / 1200, state.canvasFit.viewport.height / 620)
        r.ok(`[I7][${id}][${width}x${height}][${scene.steps[index].id}] 节点名保持 12.5 viewBox 单位 × k`,
          state.nodeText.length > 0 && state.nodeText.every((label) =>
            Math.abs(label.scaledFontSize - 12.5 * viewScale) <= 0.05), JSON.stringify(state.nodeText))
        i8Rows.push({ width, height, repo: id, step: index + 1, context: 'single', ...state.canvasFit.centerDelta })
        r.ok(`[I8][${id}][${width}x${height}][${scene.steps[index].id}] 单跳页面坐标内容中心偏差 ≤ 8px`,
          state.canvasFit.centerDelta !== null && state.canvasFit.centerDelta.distance <= 8,
          JSON.stringify(state.canvasFit.centerDelta))
        r.ok(`[I9][${id}][${width}x${height}][${scene.steps[index].id}] 单跳${height >= 1200 ? '实测字高 ≥ 9px' : 'clamp 生效且高度 ≥ 420px'}`,
          canvasClampOK(state) && state.nodeText.length > 0
            && (height < 1200 || state.nodeText.every((label) => label.screenHeight >= 9)),
          JSON.stringify({ expected: expectedCanvasHeight(state), wrap: state.canvasFit.wrap, nodeText: state.nodeText }))
        await page.click('#root .demo-context-toggle')
        await waitStep(page, index)
        const full = await snapshot(page)
        i8Rows.push({ width, height, repo: id, step: index + 1, context: 'full', ...full.canvasFit.centerDelta })
        i9Rows.push({ width, height, repo: id, step: index + 1,
          singleCanvasHeight: state.canvasFit.wrap.height, fullCanvasHeight: full.canvasFit.wrap.height,
          singleMinTextHeight: Math.min(...state.nodeText.map((label) => label.screenHeight)),
          fullMinTextHeight: Math.min(...full.nodeText.map((label) => label.screenHeight)) })
        r.ok(`[I8][${id}][${width}x${height}][${scene.steps[index].id}] 完整上下文页面坐标内容中心偏差 ≤ 8px`,
          full.canvasFit.centerDelta !== null && full.canvasFit.centerDelta.distance <= 8,
          JSON.stringify(full.canvasFit.centerDelta))
        r.ok(`[I9][${id}][${width}x${height}][${scene.steps[index].id}] 完整上下文${height >= 1200 ? '实测字高 ≥ 9px' : 'clamp 生效且高度 ≥ 420px'}`,
          canvasClampOK(full) && full.nodeText.length > 0
            && (height < 1200 || full.nodeText.every((label) => label.screenHeight >= 9)),
          JSON.stringify({ expected: expectedCanvasHeight(full), wrap: full.canvasFit.wrap, nodeText: full.nodeText }))
        await page.click('#root .demo-context-toggle')
        await waitStep(page, index)
      }
      let one = cardRows.find((row) => row.count === 1), syntheticOne = null
      if (!one && cardRows.length > 0) {
        const base = cardRows[0]
        await jump(page, base.index)
        await page.evaluate((marker) => {
          const band = document.querySelector('#root .demo-mechanism-band')
          const group = document.createElement('div')
          group.className = 'demo-mechanism-group'
          group.dataset.groupKind = 'structural'
          group.dataset.l29rTestDouble = 'true'
          const head = document.createElement('div')
          head.className = 'demo-mechanism-head'
          head.textContent = `${marker} · 结构展开`
          const grid = document.createElement('div')
          grid.className = 'demo-mechanism-cards'
          const card = band.querySelector('.demo-action-card').cloneNode(true)
          card.dataset.l29rTestDouble = 'true'
          const badge = document.createElement('span')
          badge.dataset.l29rTestDoubleLabel = 'true'
          badge.textContent = marker
          card.append(badge)
          grid.append(card)
          group.append(head, grid)
          band.append(group)
        }, MARKER)
        await page.evaluate(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame) })
        syntheticOne = await snapshot(page)
        one = { index: base.index, count: 1, widths: syntheticOne.cards.filter((card) => card.testDouble).map((card) => card.width) }
        await page.evaluate(() => document.querySelector('#root [data-l29r-test-double="true"].demo-mechanism-group').remove())
      }
      let many = cardRows.find((row) => row.count >= 4), syntheticMany = null
      if (one && !many) {
        await jump(page, one.index)
        await page.evaluate((marker) => {
          const grids = [...document.querySelectorAll('#root .demo-mechanism-cards')]
          const total = () => grids.reduce((sum, grid) => sum + grid.querySelectorAll('.demo-action-card').length, 0)
          while (total() < 4) {
            const grid = grids.find((item) => item.querySelector('.demo-action-card'))
            const clone = grid.querySelector('.demo-action-card').cloneNode(true)
            clone.dataset.l29rTestDouble = 'true'
            const badge = document.createElement('span')
            badge.dataset.l29rTestDoubleLabel = 'true'
            badge.textContent = marker
            clone.append(badge)
            grid.append(clone)
          }
        }, MARKER)
        await page.evaluate(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame) })
        syntheticMany = await snapshot(page)
        many = { count: syntheticMany.cards.length, widths: syntheticMany.cards.map((card) => card.width) }
        await page.evaluate(() => document.querySelectorAll('[data-l29r-test-double="true"]').forEach((node) => node.remove()))
      }
      const counts = await page.$$eval('#root .demo-step', (nodes) => nodes.length)
      r.ok(`[I2][${id}][${width}px] 1 张卡与 ≥4 张卡等宽`, counts === scene.steps.length
        && !!one && !!many && Math.abs(one.widths[0] - many.widths[0]) <= 1
        && (!syntheticMany || (cardDimensionsOK(syntheticMany) && markedDoublesOK(syntheticMany.cards)))
        && (!syntheticOne || (cardDimensionsOK({ ...syntheticOne, cards: syntheticOne.cards.filter((card) => card.testDouble) })
          && markedDoublesOK(syntheticOne.cards))),
        JSON.stringify({ one: one?.widths, many: many?.widths, syntheticOne: !!syntheticOne, syntheticMany: !!syntheticMany }))
      const groupPairs = [...new Set(groupRows.map((row) => row.kind))].map((kind) => {
        const rowsForKind = groupRows.filter((row) => row.kind === kind)
        const groupOne = rowsForKind.find((row) => row.count === 1)
        const groupMany = rowsForKind.find((row) => row.count >= 4)
        return { kind, one: groupOne?.widths ?? null, many: groupMany?.widths ?? null,
          allWidths: rowsForKind.flatMap((row) => row.widths) }
      })
      r.ok(`[I3][${id}][${width}px] 机制组与结构组真实卡宽各自恒定`, groupPairs.length === 2
        && groupPairs.every((pair) => pair.allWidths.every((cardWidth) => Math.abs(cardWidth - 384) <= 1
          && (!pair.one || !pair.many || Math.abs(pair.one[0] - pair.many[0]) <= 1))), JSON.stringify(groupPairs))
      const syntheticGroups = []
      if (id === 'zustand') {
        await jump(page, 1)
        for (const kind of ['mechanism', 'structural']) {
          const before = await snapshot(page)
          const beforeCards = before.cards.filter((card) => card.groupKind === kind)
          await page.evaluate((groupKind, marker) => {
            const grid = document.querySelector(`#root .demo-mechanism-group[data-group-kind="${groupKind}"] .demo-mechanism-cards`)
            const original = grid.querySelector('.demo-action-card')
            while (grid.querySelectorAll('.demo-action-card').length < 4) {
              const clone = original.cloneNode(true)
              clone.dataset.l29rTestDouble = 'true'
              const badge = document.createElement('span')
              badge.dataset.l29rTestDoubleLabel = 'true'
              badge.textContent = marker
              clone.append(badge)
              grid.append(clone)
            }
          }, kind, MARKER)
          await page.evaluate(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame) })
          const after = await snapshot(page), cards = after.cards.filter((card) => card.groupKind === kind)
          r.ok(`[I3][${MARKER}][${width}px][${kind}] 单组 1 卡→4 卡等宽且 I1 不退化`, beforeCards.length === 1
            && cards.length === 4 && cards.filter((card) => card.testDouble).length === 3
            && cards.every((card) => Math.abs(card.width - beforeCards[0].width) <= 1)
            && cardDimensionsOK({ ...after, cards }) && markedDoublesOK(cards), JSON.stringify({ before: beforeCards, after: cards }))
          syntheticGroups.push({ kind, one: beforeCards[0]?.width ?? null, four: cards.map((card) => card.width) })
          await page.evaluate((groupKind) => document.querySelectorAll(
            `#root .demo-mechanism-group[data-group-kind="${groupKind}"] [data-l29r-test-double="true"]`).forEach((node) => node.remove()), kind)
        }
      }
      rows.push({ width, height, repo: id, oneCardWidth: one?.widths[0] ?? null, manyCardWidth: many?.widths[0] ?? null,
        syntheticOne: !!syntheticOne, syntheticMany: !!syntheticMany, groupPairs, syntheticGroups })
      if (width === 2560 && height === 900 && id === 'zustand') {
        await jump(page, 0)
        const first = await snapshot(page)
        r.ok('[I1][zustand][2560px] 步 1 实际为 invoke/branch/expand 三卡且各自不放大',
          first.cards.length === 3 && first.cards.map((card) => card.kind).join(',') === 'invoke,branch,expand'
          && cardDimensionsOK(first), JSON.stringify({ step: scene.steps[0].id, cards: first.cards }))
        await jump(page, 6)
        const state = await snapshot(page), step = scene.steps[6]
        r.ok('[I1][zustand][2560px] 步 7 确实只有 1 张 expand 卡且不放大', state.cards.length === 1
          && state.cards[0].kind === 'expand' && state.cards[0].scale >= 0.9 && state.cards[0].scale <= 1
          && state.cards[0].labelFontSizes.length > 0
          && state.cards[0].labelFontSizes.every((size) => size >= 10.5 && size <= 12.6),
          JSON.stringify({ step: step.id, cards: state.cards }))
        await page.evaluate(() => {
          for (const element of document.querySelectorAll('#root .demo-view, #root .demo-stage, #root .demo-narration-body')) element.scrollTop = 0
        })
        await shot(page, 'l2.10-zustand-step-07-2560.png')
      }
    }
    if (height === 900) {
      const samples = ['zustand', 'httpie', 'fastify'].map((repo) => ({
        repo, fontSizes: readability.get(`${width}x${height}:${repo}`) ?? [],
      }))
      const fontSizes = samples.flatMap((sample) => sample.fontSizes)
      const min = Math.min(...fontSizes), max = Math.max(...fontSizes)
      r.ok(`[I7][${width}x${height}] 三仓库全步骤节点名跨仓库字高差 ≤ 0.05px`,
        samples.every((sample) => sample.fontSizes.length > 0) && fontSizes.length > 0 && max - min <= 0.05,
        JSON.stringify({ samples: samples.map(({ repo, fontSizes }) => ({ repo, labels: fontSizes.length,
          min: Math.min(...fontSizes), max: Math.max(...fontSizes) })), min, max, delta: max - min }))
    }
  }
  const i8Summary = []
  for (const { width, height } of [
    { width: 1280, height: 900 }, { width: 1440, height: 900 },
    { width: 1920, height: 900 }, { width: 2560, height: 900 },
    { width: 1920, height: 1200 }, { width: 2560, height: 1440 },
  ]) for (const repo of ['zustand', 'httpie', 'fastify']) {
    for (const context of ['single', 'full']) {
      const matches = i8Rows.filter((row) => row.width === width && row.height === height
        && row.repo === repo && row.context === context)
      const worst = matches.reduce((current, row) => row.distance > current.distance ? row : current, matches[0])
      i8Summary.push({ width, height, repo, context, samples: matches.length, maxDistance: worst?.distance,
        worstStep: worst?.step, dx: worst?.x, dy: worst?.y })
    }
  }
  console.log(`I8_CENTER_MATRIX ${JSON.stringify(i8Summary)}`)
  console.log(`I9_READABILITY_MATRIX ${JSON.stringify(i9Rows)}`)
  console.log(`I1_I2_I3_WINDOW_MATRIX ${JSON.stringify(rows)}`)
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }])
  await page.setViewport({ width: 1440, height: 900 })
}

function makePack(base, id, sources, symbols, options = {}) {
  const pack = structuredClone(base)
  const commit = `TEST_DOUBLE_${id}`
  const paths = Object.keys(sources), entryPath = options.entryPath ?? paths[0]
  const cite = (filePath, line = 1) => ({ path: filePath, startLine: line, endLine: line,
    repoVersion: commit, ...(sources[filePath]?.split('\n')[line - 1] ? { anchor: sources[filePath].split('\n')[line - 1] } : {}) })
  pack.repo = { ...pack.repo, name: `${MARKER}: ${id}`, commit }
  pack.generator = { ...pack.generator, semantic: 'mock' }
  pack.source = Object.fromEntries(Object.entries(sources).filter(([, source]) => typeof source === 'string'))
  pack.files = paths.map((filePath) => ({ path: filePath, size: sources[filePath]?.length ?? 0,
    lineCount: options.lineCounts?.[filePath] ?? sources[filePath]?.split('\n').length ?? 3 }))
  pack.symbols = symbols
  const included = options.modulePaths ?? paths.filter((filePath) => !filePath.includes('unrelated'))
  const keys = symbols.filter((symbol) => included.includes(symbol.path)).map(({ name, path: filePath, line }) => ({ name, path: filePath, line }))
  pack.modules = [{ ...structuredClone(base.modules[0]), id: 'test-module', name: `${MARKER}: ${id}`,
    fixture: true, entry: cite(entryPath), keySymbols: keys.length ? keys : [{ name: 'no-symbol', path: entryPath, line: 1 }],
    tagline: MARKER, summary: 'Memory-only mechanism rejection/positive-control test.', details: [MARKER] }]
  pack.learningPath = { steps: [{ id: `test-step-${id}`, moduleId: 'test-module', title: `${MARKER}: ${id}`,
    relationEdgeIds: [], evidence: [cite(entryPath)] }] }
  pack.depEdges = []
  pack.graph = { nodes: [{ id: 'test-module', moduleId: 'test-module', x: 0, y: 0 }], edges: [] }
  // Do not retain unrelated real challenge citations or a real graph description.
  pack.challenges = []
  delete pack.graphMermaid
  return pack
}

function cameraFixture(base, id, names, neighborCount) {
  const pack = structuredClone(base), filePath = 'test/camera.ts', commit = `TEST_DOUBLE_${id}`
  const lines = names.map((_, index) => `function cameraSymbol${index}() { return ${index} }`)
  const cite = (line) => ({ path: filePath, startLine: line, endLine: line, repoVersion: commit, anchor: lines[line - 1] })
  const symbols = names.map((_, index) => symbol(`cameraSymbol${index}`, filePath, index + 1, index + 1))
  const modules = names.map((name, index) => ({ ...structuredClone(base.modules[0]), id: `camera-module-${index}`,
    name, fixture: true, entry: cite(index + 1), keySymbols: [{ name: symbols[index].name, path: filePath, line: index + 1 }],
    tagline: MARKER, summary: 'Memory-only fit-to-content camera test.', details: [MARKER] }))
  const edges = Array.from({ length: neighborCount }, (_, index) => ({ id: `camera-edge-${index}`,
    from: modules[0].id, to: modules[index + 1].id, typeOnly: false }))
  pack.repo = { ...pack.repo, name: `${MARKER}: ${id}`, commit }
  pack.generator = { ...pack.generator, semantic: 'mock' }
  pack.source = { [filePath]: lines.join('\n') }
  pack.files = [{ path: filePath, size: lines.join('\n').length, lineCount: lines.length }]
  pack.symbols = symbols
  pack.modules = modules
  pack.learningPath = { steps: [{ id: `camera-step-${id}`, moduleId: modules[0].id, title: `${MARKER}: ${id}`,
    relationEdgeIds: edges.map((edge) => edge.id), evidence: [cite(1)] }] }
  pack.depEdges = []
  pack.graph = { nodes: modules.map((module) => ({ id: module.id, moduleId: module.id, x: 0, y: 0 })), edges }
  pack.challenges = []
  delete pack.graphMermaid
  return pack
}

async function checkCameraFixtures(page, base) {
  const longName = `camera-long-module-name-${'x'.repeat(64)}`
  const cases = [
    { id: 'single-symbol', names: ['camera-single'], neighbors: 0,
      shape: (pack, state) => pack.symbols.length === 1 && state.visibleNodeCount === 1 },
    { id: 'three-long-names', names: [longName, `${longName}-b`, `${longName}-c`], neighbors: 2,
      shape: (pack, state) => pack.modules.length === 3 && state.visibleNodeCount === 3
        && pack.modules.every((module) => Array.from(module.name).length >= 60) },
    { id: 'zero-neighbors', names: ['camera-isolated'], neighbors: 0,
      shape: (pack, state) => pack.graph.edges.length === 0 && state.visibleNodeCount === 1 },
    { id: 'twelve-neighbors', names: Array.from({ length: 13 }, (_, index) => `camera-module-${index}`), neighbors: 12,
      shape: (pack, state) => pack.graph.edges.length === 12 && state.visibleNodeCount === 13 },
  ]
  for (const test of cases) {
    const pack = cameraFixture(base, test.id, test.names, test.neighbors)
    const scene = await page.evaluate(async (input) => {
      const harness = window.__demoMechanismTest
      const scene = harness.buildScene(input)
      await harness.render(input, input.repo.name)
      return scene
    }, pack)
    await waitStep(page, 0, HOST)
    const state = await snapshot(page, HOST), prefix = `[${MARKER}][camera:${test.id}]`
    r.ok(`${prefix} 极端夹具实测 bbox/视口拟合且 1px 内容包含不变量成立`, test.shape(pack, state)
      && cameraFitOK(state), JSON.stringify({ camera: parseCamera(state.camera), fit: state.canvasFit }))
    r.ok(`${prefix} 合成夹具机制带标签与 tier 一致`, bandGroupsOK(scene.steps[0], state))
  }
}

const symbol = (name, filePath, line, endLine, kind = 'function') => ({ name, path: filePath, line, endLine, kind, exported: true })

function stateFixture(base, language, id, variant = 'positive') {
  const py = language === 'py', filePath = `test/state.${language}`, other = `test/update.${language}`
  const lines = py ? ['def owner():', '    count = 0', '    count = 1', '    return count']
    : ['function owner() {', '  let count = 0', '  count = 1', '  return count', '}']
  if (variant === 'init-only') lines[2] = py ? '    pass' : '  void count'
  if (variant === 'update-only') lines[1] = py ? '    # no initializer' : '  // no initializer'
  if (variant === 'same-line-increment' || variant === 'same-line-assignment') {
    lines[1] = py ? `    count = 0; count ${variant === 'same-line-increment' ? '+=' : '='} 1`
      : `  let count = 0; count${variant === 'same-line-increment' ? '++' : ' = 1'}`
    lines[2] = py ? '    pass' : '  void count'
  }
  if (variant === 'long') {
    lines[1] = `${py ? '    count' : '  let count'} = "${'long-source-value-'.repeat(40)}"`
    lines[2] = `${py ? '    ' : '  '}count = "changed"`
  }
  if (variant === 'shadowed') {
    lines.splice(0, lines.length, 'function owner() {', '  let count = 1', '  {', '    let count;', '    count = 0', '  }', '  void count', '}')
  }
  if (variant === 'block-exit') {
    lines.splice(0, lines.length, 'function owner() {', '  {', '    let count = 1', '  }', '  count = 0', '  void count', '}')
  }
  if (variant === 'default-parameter') {
    lines.splice(0, lines.length, ...(py ? ['def owner(count=0):', '    count = 1', '    return count']
      : ['function owner(count = 0) {', '  count = 1', '  return count', '}']))
  }
  const sources = { [filePath]: lines.join('\n'), [`test/unrelated.${language}`]: py ? 'unrelated = 41\nunrelated += 1' : 'let unrelated = 41\nunrelated += 1' }
  if (variant === 'out-of-range') sources[filePath] = lines.slice(0, 2).join('\n')
  const countLine = variant === 'block-exit' ? 3 : variant === 'default-parameter' ? 1 : 2
  const symbols = [symbol('owner', filePath, 1, lines.length), symbol('count', filePath, countLine, countLine, 'variable'),
    symbol('unrelated', `test/unrelated.${language}`, 1, 2, 'variable')]
  if (variant === 'missing-update-source') {
    lines[2] = py ? '    pass' : '  void count'
    sources[filePath] = lines.join('\n')
    sources[other] = undefined
    symbols.push(symbol('update', other, 1, 3))
  }
  const pack = makePack(base, id, sources, symbols, {
    modulePaths: [filePath, ...(variant === 'missing-update-source' ? [other] : [])],
    lineCounts: variant === 'out-of-range' ? { [filePath]: 2 } : undefined,
  })
  return { id, pack, positive: ['positive', 'long'].includes(variant), kind: 'stateDelta',
    invalidEvidence: variant === 'missing-update-source' ? { path: other, line: 1 }
      : variant === 'out-of-range' ? { path: filePath, line: 3 } : undefined,
    expected: { path: filePath, initLine: 2, updateLine: 3, initText: lines[1], updateText: lines[2] } }
}

function callFixture(base, language, id, body, variant = 'normal') {
  const py = language === 'py', filePath = `test/calls.${language}`
  const prefix = py ? ['def caller():'] : ['function caller() {']
  const callerLines = [...prefix, ...body, ...(py ? [] : ['}'])]
  const outside = variant === 'outside-span' ? ['target()'] : []
  const calleeStart = callerLines.length + outside.length + 1
  const lines = [...callerLines, ...outside, ...(py ? ['def target():', '    return 7'] : ['function target() {', '  return 7', '}'])]
  const symbols = [symbol('caller', filePath, 1, callerLines.length)]
  if (variant !== 'missing-callee-symbol') symbols.push(symbol('target', filePath, calleeStart, lines.length))
  const sources = { [filePath]: variant === 'missing-source' ? undefined : lines.join('\n'),
    [`test/unrelated.${language}`]: py ? 'def unrelated():\n    target()' : 'function unrelated() { target() }' }
  symbols.push(symbol('unrelated', `test/unrelated.${language}`, 1, py ? 2 : 1))
  return { id, pack: makePack(base, id, sources, symbols, { modulePaths: [filePath], lineCounts: { [filePath]: lines.length } }),
    kind: 'invoke', positive: id.endsWith('positive'), expected: { path: filePath, line: 2, text: body[0] } }
}

function typeAliasFixture(base) {
  const filePath = 'test/calls.js'
  const lines = ['function caller() {', '  alias()', '}', 'const alias: (value: string) => void = target',
    'function target() {', '  return 7', '}']
  const symbols = [symbol('caller', filePath, 1, 3), symbol('alias', filePath, 4, 4, 'const'), symbol('target', filePath, 5, 7)]
  return { id: 'js-call-type-arrow-alias', pack: makePack(base, 'js-call-type-arrow-alias',
    { [filePath]: lines.join('\n'), 'test/unrelated.js': 'function unrelated() { target() }' }, symbols,
    { modulePaths: [filePath] }), kind: 'invoke', positive: false }
}

function fixtures(base) {
  const cases = []
  for (const language of ['js', 'py']) {
    cases.push(stateFixture(base, language, `${language}-state-positive`))
    for (const [id, variant] of [['R1', 'init-only'], ['R2', 'update-only'], ['R3a', 'missing-update-source'],
      ['R3b', 'out-of-range'], ['R4-increment', 'same-line-increment'], ['R4-assignment', 'same-line-assignment'],
      ['R7-default-parameter', 'default-parameter']]) {
      cases.push(stateFixture(base, language, `${language}-${id}`, variant))
    }
    const py = language === 'py'
    const bodies = py ? [
      ['positive', ['    target()']], ['single-comment', ['    # target()', '    pass']],
      ['single-string', ["    text = 'target()'"]], ['double-string', ['    text = "target()"']],
      ['triple-single-string', ["    text = '''", 'target()', "'''", '    pass']],
      ['triple-double-string', ['    text = """', 'target()', '"""', '    pass']],
    ] : [
      ['positive', ['  target()']], ['single-comment', ['  // target()']],
      ['block-comment-inline', ['  /* target() */']], ['block-comment-multiline', ['  /*', '  target()', '  */']],
      ['single-string', ["  const text = 'target()'"]], ['double-string', ['  const text = "target()"']],
      ['template-string', ['  const text = `target()`']], ['template-multiline', ['  const text = `', '  target()', '  `']],
    ]
    for (const [id, body] of bodies) cases.push(callFixture(base, language, `${language}-call-${id}`, body))
    cases.push(callFixture(base, language, `${language}-unknown-name`, [py ? '    missing()' : '  missing()']))
    cases.push(callFixture(base, language, `${language}-outside-span`, [py ? '    return 0' : '  return 0'], 'outside-span'))
    cases.push(callFixture(base, language, `${language}-missing-source`, [py ? '    target()' : '  target()'], 'missing-source'))
    cases.push(callFixture(base, language, `${language}-missing-callee-symbol`, [py ? '    target()' : '  target()'], 'missing-callee-symbol'))
  }
  cases.push(stateFixture(base, 'js', 'js-R5-shadowed-binding', 'shadowed'))
  cases.push(stateFixture(base, 'js', 'js-R6-block-exit', 'block-exit'))
  cases.push(typeAliasFixture(base))
  return cases
}

async function mountHost(page, realPack) {
  await page.evaluate(async (input, sceneUrl, markerText) => {
    const response = await fetch('/src/main.tsx')
    if (!response.ok) throw new Error(`Vite main: ${response.status}`)
    const transformed = await response.text()
    const imports = [...transformed.matchAll(/\bimport\s+([^;\n]+?)\s+from\s*["']([^"']+)["']/g)]
      .filter((match) => /react/i.test(match[1])).map((match) => match[2])
    if (imports.some((url) => new URL(url, location.href).origin !== location.origin)) throw new Error('Non-local React import')
    const modules = await Promise.all([...new Set(imports)].map((url) => import(url)))
    const candidates = modules.flatMap((module) => [module, module.default]).filter(Boolean)
    const React = candidates.find((module) => typeof module.createElement === 'function')
    const dom = candidates.find((module) => typeof module.createRoot === 'function')
    if (!React || !dom) throw new Error('Cannot discover local React/createRoot')
    const [{ DemoView }, { buildScene }, { useApp }] = await Promise.all([
      import('/src/components/DemoView.tsx'), import(sceneUrl), import('/src/store.ts'),
    ])
    const storage = () => JSON.stringify([localStorage, sessionStorage].map((store) =>
      Object.keys(store).sort().map((key) => [key, store.getItem(key)])))
    const originalPack = useApp.getState().pack, originalState = JSON.stringify(useApp.getState())
    const originalInput = JSON.stringify(input), originalStorage = storage()
    const app = document.querySelector('#root'), display = app.style.display
    app.style.display = 'none'
    const shell = document.createElement('section')
    shell.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:10000;overflow:auto;'
    const marker = document.createElement('h1')
    marker.textContent = markerText
    marker.style.cssText = 'margin:0;padding:10px;color:#a00;background:#fff;font-size:16px;'
    const host = document.createElement('div')
    host.id = 'demo-mechanism-test-host'
    host.style.cssText = 'position:relative;height:calc(100vh - 64px);min-width:0;'
    shell.append(marker, host); document.body.append(shell)
    const root = dom.createRoot(host)
    let key = 0
    const render = (pack, name) => new Promise((resolve, reject) => {
      marker.textContent = `${markerText} — ${name} (memory only)`
      const timer = setTimeout(() => reject(new Error(`React commit timeout: ${name}`)), 10000)
      function MountedDemo() {
        React.useLayoutEffect(() => { clearTimeout(timer); resolve() }, [])
        return React.createElement(DemoView, { pack })
      }
      root.render(React.createElement(MountedDemo, { key: ++key }))
    })
    window.__demoMechanismTest = { buildScene, render, marker,
      unchanged: () => useApp.getState().pack === originalPack && JSON.stringify(useApp.getState()) === originalState
        && JSON.stringify(input) === originalInput && storage() === originalStorage,
      dispose: () => { root.unmount(); shell.remove(); app.style.display = display },
    }
  }, realPack, SCENE_URL, MARKER)
}

async function runFixture(page, test) {
  console.log(JSON.stringify({ label: MARKER, case: test.id, expected: test.positive ? 'positive control' : `zero ${test.kind}` }))
  const result = await page.evaluate(async (input, name, invalidEvidence) => {
    const harness = window.__demoMechanismTest, reads = new Set(), before = JSON.stringify(input)
    const pack = { ...input, source: new Proxy(input.source, {
      get(target, key, receiver) {
        if (typeof key === 'string') reads.add(key)
        return Reflect.get(target, key, receiver)
      },
    }) }
    const scene = harness.buildScene(pack)
    const buildReads = [...reads]
    await harness.render(input, name)
    let invalidRejected = true
    if (invalidEvidence) {
      const { createSourceReader } = await import('/src/lib/demo/derive/source.ts')
      invalidRejected = createSourceReader(input).cite(invalidEvidence.path, invalidEvidence.line, 'TEST_DOUBLE:R3') === undefined
    }
    return { scene, reads: buildReads, unchanged: JSON.stringify(input) === before, invalidRejected,
      marker: harness.marker.textContent, appUnchanged: harness.unchanged() }
  }, test.pack, test.id, test.invalidEvidence)
  await waitStep(page, 0, HOST)
  const state = await snapshot(page, HOST), prefix = `[${MARKER}][${test.id}]`
  const step = result.scene.steps[0]
  const allowed = new Set(moduleFiles(test.pack, test.pack.learningPath.steps[0].moduleId))
  for (const edge of test.pack.graph.edges.filter((edge) => test.pack.learningPath.steps[0].relationEdgeIds.includes(edge.id)
    && edge.to === test.pack.learningPath.steps[0].moduleId)) {
    for (const filePath of moduleFiles(test.pack, edge.from)) allowed.add(filePath)
  }
  r.ok(`${prefix} 显式 mock/fixture 且真实 buildScene 未改 pack/App`, test.pack.generator.semantic === 'mock'
    && test.pack.modules.every((module) => module.fixture) && result.marker.includes(MARKER) && result.unchanged && result.appUnchanged)
  r.ok(`${prefix} 单步只读本模块 ∪ graph 已配对入边邻居 entry/keySymbol，未扫描 unrelated`, (!test.positive || result.reads.length > 0)
    && result.reads.every((filePath) => allowed.has(filePath)), JSON.stringify({ reads: result.reads, allowed: [...allowed] }))
  r.ok(`${prefix} 真实引擎确实产出并渲染该单步`, result.scene.steps.length === 1 && state.stepId === test.pack.learningPath.steps[0].id)
  if (test.invalidEvidence) r.ok(`${prefix} R3 缺源/越界引用被真实 cite 防线拒绝`, result.invalidRejected)
  const actions = step.actions.filter((action) => action.kind === test.kind)
  const rows = step.panel.filter((row) => row.kind === (test.kind === 'invoke' ? 'calls' : 'stateDelta'))
  const domRows = state.rows.filter((row) => row.kind === (test.kind === 'invoke' ? 'calls' : 'stateDelta'))
  if (!test.positive) {
    // Each R1/R2/R3a/R3b/R4 and every lexical negative gets its own hard assertion.
    r.ok(`${prefix} 负例必须拒绝：scene action/row + 实际 DOM 全为 0`, actions.length === 0 && rows.length === 0
      && domRows.length === 0 && state.actions.filter((action) => action.kind === test.kind).length === 0,
      JSON.stringify({ actions, rows, domRows }))
  } else if (test.kind === 'stateDelta') {
    const expected = test.expected
    const matching = rows.findIndex((row) => row.init.cite.path === expected.path && row.update.cite.path === expected.path
      && row.init.cite.startLine === expected.initLine && row.update.cite.startLine === expected.updateLine)
    r.ok(`${prefix} 双行正例不能全拒绝假绿`, actions.length >= 1 && matching >= 0
      && statePairOK(test.pack, rows[matching]) && stateDOMOK(test.pack, rows[matching], domRows[matching])
      && lineOf(test.pack, rows[matching].init.cite) === expected.initText
      && lineOf(test.pack, rows[matching].update.cite) === expected.updateText)
  } else {
    r.ok(`${prefix} 真调用正例不能全拒绝假绿`, actions.some((action) => action.caller.name === 'caller'
      && action.callee.name === 'target' && action.at.cite.path === test.expected.path
      && action.at.cite.startLine === test.expected.line && invokeOK(test.pack, action))
      && rows.some((row) => row.text === test.expected.text) && domRows.length >= 1)
  }
  assertStep(test.pack, step, state, prefix)
  return result.scene
}

function checkMemoSource() {
  const filePath = path.join(ROOT, 'web/src/components/DemoView.tsx')
  const source = readFileSync(filePath, 'utf8')
  const file = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  let found = 0
  const visit = (node) => {
    if (ts.isCallExpression(node) && node.expression.getText(file) === 'useMemo') {
      const [factory, dependencies] = node.arguments
      const calls = []
      const scan = (child) => {
        if (ts.isCallExpression(child) && child.expression.getText(file) === 'buildScene') calls.push(child)
        ts.forEachChild(child, scan)
      }
      if (factory) scan(factory)
      if (calls.length === 1 && calls[0].arguments.length === 1 && calls[0].arguments[0].getText(file) === 'pack'
        && dependencies && ts.isArrayLiteralExpression(dependencies) && dependencies.elements.length === 1
        && dependencies.elements[0].getText(file) === 'pack') found++
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  r.ok('DemoView 静态 AST：唯一 useMemo(() => buildScene(pack), [pack])', found === 1, `${filePath}: matches=${found}`)
}

function checkCameraSource() {
  const buildPath = path.join(ROOT, 'web/src/lib/demo/derive/buildScene.ts')
  const enginePath = path.join(ROOT, 'web/src/lib/demo/engine.tsx')
  const cameraPath = path.join(ROOT, 'web/src/lib/demo/camera.ts')
  const cssPath = path.join(ROOT, 'web/src/components/DemoView.css')
  const isoPath = path.join(ROOT, 'web/src/lib/isoLayout.ts')
  const build = readFileSync(buildPath, 'utf8'), engine = readFileSync(enginePath, 'utf8')
  const camera = readFileSync(cameraPath, 'utf8'), css = readFileSync(cssPath, 'utf8'), iso = readFileSync(isoPath, 'utf8')
  const nameLines = engine.match(/function nameLines[\s\S]*?\n}/)?.[0] ?? ''
  r.ok('L2.9R grep：buildScene/engine 无 600 魔数与 neighbors.length 缩放系数',
    !/\b600\b|neighbors\.length/.test(build) && !/\b600\b|neighbors\.length/.test(engine))
  const cameraData = build.match(/camera:\s*\{[^}]+\}/)?.[0] ?? ''
  r.ok('L2.9R 静态：camera 形状保留，fitViewport 独立纯函数且组件只量 bbox 与调用',
    /zoom:\s*1\s*[,}]/.test(cameraData)
    && camera.includes('export function fitViewport(')
    && camera.includes('Math.min(maxZoom, fitted)')
    && !camera.includes('Math.max(minZoom, fitted)')
    && camera.includes('belowReadableFloor')
    && engine.includes("import { fitCanvasHeight, fitViewport } from './camera'")
    && engine.includes('fitViewport(bounds,')
    && !engine.includes('fittedZoom')
    && engine.includes('content.querySelectorAll<SVGGraphicsElement>(')
    && engine.includes('.demo-node[data-visible="true"], .demo-edges > g[data-visible="true"] .demo-edge')
    && engine.includes('element.getBBox()')
    && engine.includes('viewport.width / layout.width') && engine.includes('viewport.height / layout.height'))
  r.ok('L2.10 静态：viewBox 原点矩形、可读高度、布局与完整名称回退',
    /export interface CameraViewport\s*\{\s*x: number\s*y: number\s*width: number\s*height: number\s*\}/.test(camera)
    && camera.includes('finiteOrZero(viewport.x) + viewportWidth / 2')
    && camera.includes('finiteOrZero(viewport.y) + viewportHeight / 2')
    && engine.includes('x: (layout.width - w) / 2') && engine.includes('y: (layout.height - h) / 2')
    && engine.includes('CANVAS_MAX_HEIGHT_RATIO = 0.45')
    && engine.includes('CANVAS_MIN_READABLE_HEIGHT_PX = 420')
    && engine.includes('CANVAS_DESKTOP_HEIGHT_CAP_PX = 660')
    && engine.includes('CANVAS_MAX_HEIGHT_RATIO * window.innerHeight')
    && !engine.includes('node.scale') && !iso.includes('scale')
    && nameLines.length > 0 && !nameLines.includes('…') && !nameLines.includes('clip')
    && /var\(--demo-canvas-fit-height,\s*280px\)/.test(css)
    && engine.includes('if (wrap && !mobile)') && !engine.includes('if (wrap && !showContext && !mobile)')
    && !css.includes('flex: 1 0 280px')
    && css.includes('flex: 1 0 420px; min-height: 420px') && css.includes('height: 270px'))
  r.ok('L2.9R 静态：固定卡轨道与 SVG 宽度上限切断卡片数量倍率',
    /grid-template-columns:\s*repeat\(auto-fill,\s*384px\)/.test(css)
    && /justify-content:\s*start/.test(css)
    && /width:\s*min\(360px,\s*100%\)/.test(css)
    && !css.includes('auto-fit'))
}

async function checkMemoRuntime(page, base) {
  const test = stateFixture(base, 'js', 'memo-positive')
  test.pack.learningPath.steps.push({ ...structuredClone(test.pack.learningPath.steps[0]), id: 'memo-second-step' })
  const before = await page.evaluate(async (input) => {
    const harness = window.__demoMechanismTest
    const counts = { total: 0, build: 0, ui: 0, paths: {}, buildStack: '', unclassifiedStack: '' }
    const source = new Proxy(input.source, { get(target, key, receiver) {
      if (typeof key === 'string') {
        const previousLimit = Error.stackTraceLimit
        let stack
        try { Error.stackTraceLimit = 80; stack = new Error().stack ?? '' } finally { Error.stackTraceLimit = previousLimit }
        counts.total++; counts.paths[key] = (counts.paths[key] ?? 0) + 1
        if (/\bat buildScene\b|\bat .*\/derive\/buildScene\.ts/.test(stack)) {
          counts.build++; counts.buildStack ||= stack
        } else { counts.ui++; counts.unclassifiedStack ||= stack }
      }
      return Reflect.get(target, key, receiver)
    } })
    harness.memoCounts = counts
    await harness.render({ ...input, source }, 'memo-source-getter')
    await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame)
    return structuredClone(counts)
  }, test.pack)
  await waitStep(page, 0, HOST)
  r.ok('[memo] 初次构建真实命中 source getter 且 buildScene 栈可识别', before.total > 0 && before.build > 0,
    JSON.stringify({ total: before.total, build: before.build, buildStack: before.buildStack, unclassifiedStack: before.unclassifiedStack }))
  await page.click(`${HOST} .demo-play`)
  await page.waitForFunction((root) => document.querySelector(`${root} .demo-view`)?.dataset.playing === 'true', {}, HOST)
  await sleep(180)
  await page.click(`${HOST} .demo-play`)
  await jump(page, 1, HOST)
  await jump(page, 0, HOST)
  const after = await page.evaluate(() => structuredClone(window.__demoMechanismTest.memoCounts))
  r.ok('[memo] 播放/暂停/seek 不重扫源码；允许 UI 直接取原文', before.build > 0 && after.build === before.build
    && after.total >= before.total, JSON.stringify({ before, after }))
  // If stacks cannot classify a real build, this is FAIL, never a fabricated pass.
  if (before.build === 0) console.log('NEEDS MAIN AGENT CONFIRMATION: buildScene stack attribution unavailable; memo runtime proof FAILED.')
}

async function checkEmptySymbols(page, base) {
  const pack = structuredClone(base)
  pack.repo.commit = 'TEST_DOUBLE_empty_symbols'
  pack.generator.semantic = 'mock'
  pack.symbols = []
  pack.modules = pack.modules.map((module) => ({ ...module, fixture: true,
    entry: { ...module.entry, repoVersion: pack.repo.commit } }))
  pack.learningPath.steps = pack.learningPath.steps.map((step) => ({ ...step,
    evidence: step.evidence.map((cite) => ({ ...cite, repoVersion: pack.repo.commit })) }))
  pack.challenges = []
  const scene = await page.evaluate(async (input) => {
    const harness = window.__demoMechanismTest
    const scene = harness.buildScene(input)
    await harness.render(input, 'empty-symbols')
    return scene
  }, pack)
  r.ok('[TEST DOUBLE empty-symbols] capabilities 仅 narration 且保留全部步骤', same(scene.capabilities, ['narration'])
    && scene.steps.length === base.learningPath.steps.length && scene.steps.length > 0)
  for (let index = 0; index < scene.steps.length; index++) await guarded(`[empty-symbols] ${index}`, async () => {
    await jump(page, index, HOST)
    const step = scene.steps[index], state = await snapshot(page, HOST)
    r.ok(`[empty-symbols][${step.id}] 实际引擎 narration，0 invoke/stateDelta/flow`, step.tier === 'narration'
      && state.tier === 'narration' && state.badgeTier === 'narration' && state.badgeText?.includes('无行为证据')
      && step.actions.every((action) => action.kind === 'focus') && state.actions.length === 0 && state.flowCount === 0
      && step.panel.every((row) => ['metrics', 'evidenceOnly'].includes(row.kind))
      && state.rows.every((row) => ['metrics', 'evidenceOnly'].includes(row.kind)))
  })
}

async function checkSynthetic(base) {
  const page = await testPage()
  await gotoApp(page)
  await mountHost(page, base)
  try {
    for (const test of fixtures(base)) await guarded(`[TEST DOUBLE] ${test.id}`, () => runFixture(page, test))
    await guarded('[TEST DOUBLE] camera extremes', () => checkCameraFixtures(page, base))
    // Branch/expand are derived from SOURCE, not hand-authored DemoScene actions.
    const branch = callFixture(base, 'js', 'branch-expand-positive', ['  if (true) { target() }'])
    await guarded('[TEST DOUBLE] branch/expand positive', async () => {
      const scene = await runFixture(page, branch)
      r.ok('[TEST DOUBLE] 分支和结构展开正例实际派生', scene.steps[0].actions.some((action) => action.kind === 'branch')
        && scene.steps[0].actions.some((action) => action.kind === 'expand'))
    })
    await guarded('[TEST DOUBLE] empty-symbols', () => checkEmptySymbols(page, base))
    await guarded('[TEST DOUBLE] memo', () => checkMemoRuntime(page, base))
    await guarded('[TEST DOUBLE] long-source mobile', async () => {
      await page.setViewport({ width: 390, height: 844 })
      const test = stateFixture(base, 'js', 'long-source-positive', 'long')
      await runFixture(page, test)
      await checkLayout(page, HOST, '[TEST DOUBLE] 390×844 长源码', true)
    })
    r.ok('[TEST DOUBLE] 原 App pack 引用/完整 store/storage 始终未改', await page.evaluate(() => window.__demoMechanismTest.unchanged()))
  } finally {
    await page.evaluate(() => { window.__demoMechanismTest.dispose(); delete window.__demoMechanismTest })
    r.ok('[TEST DOUBLE] 专用 React root 已卸载，原 App 恢复', await page.evaluate(() =>
      !window.__demoMechanismTest && !document.querySelector('#demo-mechanism-test-host')
      && getComputedStyle(document.querySelector('#root')).display !== 'none'))
  }
}

async function checkMobile(meta, pack, result) {
  const page = await testPage(390, 844)
  await gotoApp(page)
  await switchRepo(page, meta.id, meta.github)
  await clickTab(page, '动态演示')
  await waitStep(page, 0)
  await jump(page, result.screenshotStep)
  assertStep(pack, result.scene.steps[result.screenshotStep], await snapshot(page), '[mobile real]')
  await checkLayout(page, APP, '[mobile real] 390×844')
  await page.evaluate(() => {
    for (const element of document.querySelectorAll('#root .demo-view, #root .demo-narration-body')) element.scrollTop = 0
  })
  await shot(page, 'l2.10-mobile-390x844.png')
}

try {
  const base = new URL(BASE)
  if (!['http:', 'https:'].includes(base.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) {
    throw new Error('Only loopback RP_BASE_URL is allowed')
  }
  ;({ default: ts } = await import('typescript'))
  ;({ checkCitation } = await import('@repopilot/evidence'))
  checkMemoSource()
  checkCameraSource()
  server = await ensureServer()
  browser = await launch()
  const manifest = await fetchIndex()
  r.ok('manifest 恰含 zustand/httpie/fastify/preact 四个真实 QCA 仓库',
    same(manifest.repos.map((repo) => repo.id).sort(), ['fastify', 'httpie', 'preact', 'zustand'])
    && manifest.repos.every((repo) => repo.semantic === 'qca'))
  const packs = new Map(), results = new Map()
  for (const id of ['zustand', 'httpie', 'fastify']) await guarded(`[${id}] real repository`, async () => {
    const meta = manifest.repos.find((repo) => repo.id === id)
    if (!meta) throw new Error(`Missing real repository: ${id}`)
    const pack = await fetchPack(id)
    packs.set(id, pack)
    results.set(id, await checkReal(meta, pack))
  })
  const basePack = packs.get('zustand')
  if (!basePack) throw new Error('Missing base real pack for isolated synthetic tests')
  await guarded('I1-I3 window matrix', async () => {
    const page = await testPage()
    await gotoApp(page)
    await checkCardWindowMatrix(page, manifest, packs, results)
  })
  await guarded('synthetic suite', () => checkSynthetic(basePack))
  await guarded('mobile real artifact', async () => {
    const result = results.get('zustand')
    if (!result) throw new Error('Missing zustand real scene for mobile proof')
    await checkMobile(manifest.repos.find((repo) => repo.id === 'zustand'), basePack, result)
  })
  for (const kind of KINDS) r.ok(`${kind} 至少一次在真实引擎独立 SVG 中可见`, visibleKinds.has(kind))
} catch (error) {
  r.ok('专项执行无异常', false, error?.stack ?? String(error))
} finally {
  for (const [index, { errors }] of observedPages.entries()) {
    r.ok(`page ${index + 1} console/pageerror/non-local requests = 0`, errors.length === 0, errors.join(' | '))
  }
  try { await browser?.close() } catch (error) { r.ok('关闭浏览器', false, String(error)) }
  try { await server?.stop() } catch (error) { r.ok('停止本地服务器', false, String(error)) }
  r.finish()
}
