import {
  BASE, launch, newPage, gotoApp, createReporter, fetchIndex, fetchPack,
  switchRepo, clickTab, ensureServer, shot, sleep,
} from './lib.mjs'

const r = createReporter('demo-engine-check')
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
  const id = pack.learningPath.steps[index].moduleId
  const edges = pack.graph.edges.filter((edge) => edge.from === id || edge.to === id)
  return { edges, ids: [...new Set([id, ...edges.flatMap((edge) => [edge.from, edge.to])])] }
}

function validCitations(pack, index) {
  return pack.learningPath.steps[index].evidence.filter((cite) => {
    const file = pack.files.find((item) => item.path === cite.path)
    const source = pack.source[cite.path]
    return file && typeof source === 'string' && cite.repoVersion === pack.repo.commit
      && Number.isInteger(cite.startLine) && Number.isInteger(cite.endLine)
      && cite.startLine > 0 && cite.startLine <= cite.endLine && cite.endLine <= file.lineCount
      && (!cite.anchor || source.split('\n').slice(cite.startLine - 1, cite.endLine).join('\n').includes(cite.anchor))
  })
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
    const chips = (selector) => all(selector).filter(visible).map((el) => el.querySelector('.cite-path')?.textContent.trim())
    return {
      index: Number(demo.dataset.stepIndex), stepId: demo.dataset.stepId, moduleId: demo.dataset.moduleId,
      tier: demo.dataset.tier, badgeTier: badge?.dataset.tier, badgeText: badge?.textContent.trim(),
      title: demo.querySelector('.demo-narration-title')?.textContent.trim(),
      playing: demo.dataset.playing === 'true', paused: svg?.animationsPaused(),
      prevDisabled: demo.querySelector('.demo-prev')?.disabled,
      nextDisabled: demo.querySelector('.demo-next')?.disabled,
      camera: camera?.getAttribute('transform'), moving: camera?.dataset.moving,
      context: demo.querySelector('.demo-context-toggle')?.checked,
      nodes: all('.demo-node').map((el) => ({
        id: el.dataset.moduleId, active: el.dataset.active === 'true', index: Number(el.dataset.stepIndex),
        visible: visible(el), display: getComputedStyle(el).display,
        opacity: Number(getComputedStyle(el).opacity), ariaHidden: el.getAttribute('aria-hidden'), tabIndex: el.tabIndex,
      })),
      edges: all('.demo-edges > g').map((el) => ({
        id: el.dataset.edgeId, active: el.dataset.active === 'true', visible: visible(el),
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
      runtimeValues: all('[data-row-kind]').filter((el) => /(?:调用次数|耗时|命中率|队列深度|并发数)\s*[:：]?\s*\d/.test(el.textContent)).length,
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
const nearCamera = (a, b) => !!a && !!b && ['x', 'y', 'z'].every((key) => Math.abs(a[key] - b[key]) < 0.001)

async function checkCamera(page, pack, scene, cameras, prefix) {
  const from = 0
  const to = scene.steps.findIndex((step) => step.moduleId !== scene.steps[from].moduleId
    && Math.abs(step.camera.zoom - scene.steps[from].camera.zoom) > 0.001)
  r.ok(`${prefix} 存在不同聚焦且不同 zoom 的可测步对`, to >= 0)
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
  r.ok(`${prefix} 镜头起终态平移与缩放均改变`, !!start && !!end
    && Math.hypot(end.x - start.x, end.y - start.y) > 1 && Math.abs(end.z - start.z) > 0.001)
  r.ok(`${prefix} 捕获非起点/非终点的真实中间态`, !!start && !!end && trace.frames.some((frame) => {
    const middle = parseCamera(frame.transform)
    return frame.moving === 'true' && middle && !nearCamera(middle, start) && !nearCamera(middle, end)
      && middle.z > Math.min(start.z, end.z) && middle.z < Math.max(start.z, end.z)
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

async function checkEveryChip(page, pack, index, expectedLabels, prefix) {
  const valid = validCitations(pack, index)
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
  const structural = pack.symbols.length > 0 && pack.depEdges.length > 0 && pack.graph.edges.length > 0
  r.ok(`${prefix} capabilities 无 mechanism 冒充行为证据`, same(scene.capabilities, structural ? ['structural', 'narration'] : ['narration']))
  const durations = scene.steps.map((step) => [step.actions.length, step.durationMs]).sort((a, b) => a[0] - b[0])
  r.ok(`${prefix} duration 随动作数推导而非全程常量`, new Set(durations.map(([count]) => count)).size > 1
    && durations.every(([count, duration], index) => Number.isFinite(duration) && duration > 0 && duration < 15000
      && (index === 0 || (count === durations[index - 1][0] ? duration === durations[index - 1][1] : duration > durations[index - 1][1]))))

  const cameras = [], chipPlans = []
  let previous
  for (let index = 0; index < scene.steps.length; index++) {
    await jump(page, index)
    await page.mouse.move(0, 0)
    const state = await snapshot(page), step = scene.steps[index], input = pack.learningPath.steps[index]
    const p = `${prefix}[${input.id}]`, near = neighborhood(pack, index)
    const edgeIds = near.edges.map((edge) => edge.id)
    const tier = structural && edgeIds.length > 0 ? 'structural' : 'narration'
    const flowIds = tier === 'structural' ? edgeIds : []
    const focus = step.actions.filter((action) => action.kind === 'focus')
    const flows = step.actions.filter((action) => action.kind === 'flow')
    r.ok(`${p} 原始 relationEdgeIds = 当前模块单跳关系`, sameIds(input.relationEdgeIds, edgeIds))
    r.ok(`${p} DOM step/module/title 与 pack 一致`, state.index === index && state.stepId === input.id
      && state.moduleId === input.moduleId && state.title === input.title)
    r.ok(`${p} scene/DOM/badge tier 一致且无伪机制`, step.tier === tier && state.tier === tier && state.badgeTier === tier
      && (tier !== 'narration' || state.badgeText.includes('无行为证据')))
    r.ok(`${p} focus 恰一条且邻居/镜头聚焦集正确`, focus.length === 1 && focus[0].moduleId === input.moduleId
      && sameIds(focus[0].neighbors, near.ids.filter((id) => id !== input.moduleId)) && sameIds(step.camera.focusModuleIds, near.ids))
    r.ok(`${p} 本轮只有 focus/flow，无 stateDelta/invoke/B 类或运行时量`, step.actions.length > 0
      && step.actions.every((action) => ['focus', 'flow'].includes(action.kind))
      && step.panel.every((row) => ['metrics', 'evidenceOnly'].includes(row.kind))
      && state.stateDeltaRows === 0 && state.invokeRows === 0 && state.forbiddenActions === 0 && state.runtimeValues === 0
      && state.rowKinds.every((kind) => ['metrics', 'evidenceOnly'].includes(kind)))
    r.ok(`${p} flow 标识/端点来自 graph 而非虚构调用`, sameIds(flows.map((flow) => flow.edgeId), flowIds)
      && flows.every((flow) => near.edges.some((edge) => edge.id === flow.edgeId && edge.from === flow.fromModuleId && edge.to === flow.toModuleId)
        && flow.payloadLabel?.includes('非调用事实')))
    r.ok(`${p} 所有 DOM 节点保留且步骤标识正确`, sameIds(state.nodes.map((node) => node.id), pack.modules.map((module) => module.id))
      && state.nodes.every((node) => node.index === pack.learningPath.steps.findIndex((item) => item.moduleId === node.id)))
    r.ok(`${p} 默认可见节点严格等于当前 + 单跳集`, state.context === false && sameIds(state.nodes.filter((node) => node.visible).map((node) => node.id), near.ids))
    r.ok(`${p} 非单跳节点真正 display:none / aria-hidden / 不可聚焦`,
      state.nodes.filter((node) => !near.ids.includes(node.id)).every((node) => node.display === 'none' && node.ariaHidden === 'true' && node.tabIndex === -1))
    r.ok(`${p} 当前唯一高亮，所有可见非当前节点 opacity=.16`,
      sameIds(state.nodes.filter((node) => node.active).map((node) => node.id), [input.moduleId])
      && state.nodes.filter((node) => node.visible).every((node) => Math.abs(node.opacity - (node.active ? 1 : 0.16)) < 0.005))
    r.ok(`${p} DOM 全量边保留且单跳可见边精确`, sameIds(state.edges.map((edge) => edge.id), pack.graph.edges.map((edge) => edge.id))
      && sameIds(state.edges.filter((edge) => edge.visible).map((edge) => edge.id), edgeIds))
    r.ok(`${p} 活动边/flow 动画/旁白关系精确对应本步`,
      sameIds(state.edges.filter((edge) => edge.active).map((edge) => edge.id), flowIds)
      && sameIds(state.flowEdges, flowIds) && state.flowPaths === flowIds.length && sameIds(state.relationIds, flowIds))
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
    r.ok(`${p} panel/canvas chip 均来自该步已验证证据`, same(state.panelChips, labels)
      && state.canvasChips.length > 0 && state.canvasChips.every((label) => labels.includes(label))
      && state.allChips.length === state.panelChips.length + state.canvasChips.length)
    chipPlans.push(state.allChips)
    cameras.push(parseCamera(state.camera))
    r.ok(`${p} 镜头落定且 scale 与 scene 一致`, state.moving === 'false' && cameras[index] !== null
      && Math.abs(cameras[index].z - step.camera.zoom) < 0.001)

    await page.click('#root .demo-context-toggle')
    await waitStep(page, index)
    const full = await snapshot(page)
    r.ok(`${p} 打开完整上下文后可见节点/边严格等于全量`, full.context === true
      && sameIds(full.nodes.filter((node) => node.visible).map((node) => node.id), pack.modules.map((module) => module.id))
      && sameIds(full.edges.filter((edge) => edge.visible).map((edge) => edge.id), pack.graph.edges.map((edge) => edge.id)))
    r.ok(`${p} 完整上下文不会改变步骤/结构量/活动边`, full.stepId === input.id
      && same(full.metrics.map((row) => row.value), expected) && sameIds(full.edges.filter((edge) => edge.active).map((edge) => edge.id), flowIds))
    await page.click('#root .demo-context-toggle')
    await waitStep(page, index)
    const restored = await snapshot(page)
    r.ok(`${p} 关闭完整上下文恢复精确单跳集`, restored.context === false
      && sameIds(restored.nodes.filter((node) => node.visible).map((node) => node.id), near.ids)
      && sameIds(restored.edges.filter((edge) => edge.visible).map((edge) => edge.id), edgeIds))
  }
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
    await checkEveryChip(page, pack, index, chipPlans[index], `${prefix}[${scene.steps[index].id}]`)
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
      return { top: box.top, bottom: box.bottom, left: box.left, right: box.right, width: box.width }
    }
    return { viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth,
      stage: rect('.demo-stage'), controls: rect('.demo-controls'), narration: rect('.demo-narration'),
      canvas: rect('.demo-canvas'), wrap: rect('.demo-canvas-wrap') }
  })
  r.ok('[mobile] 390×844 文档无横向溢出', layout.viewport === 390 && layout.document <= 390 && layout.body <= 390, JSON.stringify(layout))
  r.ok('[mobile] 可视顺序 stage → controls → narration 不重叠', layout.stage.bottom <= layout.controls.top + 1 && layout.controls.bottom <= layout.narration.top + 1)
  r.ok('[mobile] SVG 实际宽度不超过包裹（非仅隐藏溢出）', layout.canvas.width > 0 && layout.canvas.width <= layout.wrap.width + 1
    && layout.canvas.left >= layout.wrap.left - 1 && layout.canvas.right <= layout.wrap.right + 1 && layout.wrap.right <= 391)
  r.ok('[mobile] 三段均收束在视口内', [layout.stage, layout.controls, layout.narration].every((rect) => rect.left >= -1 && rect.right <= 391))
  await jump(page, pack.learningPath.steps.length - 1)
  const state = await snapshot(page)
  r.ok('[mobile] 末步时间轴跳转与 8 项结构量正确', state.stepId === pack.learningPath.steps.at(-1).id
    && same(state.metrics.map((row) => row.value), expectedMetrics(pack, pack.learningPath.steps.length - 1)))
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
    r.ok(`${prefix} 0 flow 路径/动画/活动关系（非仅暂停）`, state.flowPaths === 0 && state.flowAnimations === 0
      && state.flowEdges.length === 0 && state.relationIds.length === 0 && state.edges.every((edge) => !edge.active))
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

try {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(BASE).hostname)) throw new Error('本专项只允许本机 RP_BASE_URL')
  server = await ensureServer()
  browser = await launch()
  const index = await fetchIndex()
  r.ok('manifest 恰为三个真实 QCA 仓库', sameIds(index.repos.map((repo) => repo.id), ['zustand', 'httpie', 'fastify'])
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
