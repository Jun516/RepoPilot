// L2.5 动态演示专项（zustand）：独立 SVG 画布、播放/暂停、逐步/键盘/时间轴、
// 真实关系边动画、learningPath evidence → 源码定位、退出自由地图与 390×844 移动端。
// 所有模块数、步数、边数、标题、证据路径与行号均读取真实 pack，不写死业务数字。
import {
  launch, newPage, gotoApp, createReporter, fetchPack, clickTab, enterTour,
  ensureServer, shot,
} from './lib.mjs'

import path from 'node:path'

const server = await ensureServer()
const browser = await launch()
const r = createReporter('demo-mode-check')

async function waitDemo(page, index) {
  await page.waitForFunction((expected) => {
    const wraps = [...document.querySelectorAll('.app-body > .view')]
    const demo = document.querySelector('.demo-view')
    return wraps.length === 1 && getComputedStyle(wraps[0]).opacity === '1' && demo
      && (expected === undefined || Number(demo.dataset.stepIndex) === expected)
  }, { timeout: 12000, polling: 100 }, index)
}

async function waitMap(page, moduleCount) {
  await page.waitForFunction((count) => {
    const wraps = [...document.querySelectorAll('.app-body > .view')]
    return wraps.length === 1 && getComputedStyle(wraps[0]).opacity === '1'
      && document.querySelectorAll('.module-node').length === count
  }, { timeout: 12000, polling: 100 }, moduleCount)
}

async function jumpTimeline(page, index) {
  await page.evaluate((i) => {
    const button = document.querySelector(`.demo-step[data-step-index="${i}"]`)
    if (!button) throw new Error(`找不到演示时间轴步骤 ${i}`)
    button.click()
  }, index)
  await waitDemo(page, index)
}

async function demoState(page) {
  return page.evaluate(() => {
    const demo = document.querySelector('.demo-view')
    const svg = document.querySelector('.demo-canvas')
    return {
      index: Number(demo?.dataset.stepIndex),
      moduleId: demo?.dataset.moduleId,
      stepId: demo?.dataset.stepId,
      playing: demo?.dataset.playing === 'true',
      animationsPaused: svg?.animationsPaused(),
      title: document.querySelector('.demo-narration-title')?.textContent.trim(),
      activeNodes: document.querySelectorAll('.demo-node[data-active="true"]').length,
      activeEdges: document.querySelectorAll('.demo-edges > g[data-active="true"]').length,
      pulses: document.querySelectorAll('.demo-edge-pulse animateMotion').length,
      relations: document.querySelectorAll('.demo-relation').length,
      evidence: document.querySelectorAll('.demo-evidence .cite-chip').length,
      progress: document.querySelector('.demo-progress-fill')?.style.width,
    }
  })
}

try {
  const pack = await fetchPack('zustand')
  const steps = pack.learningPath.steps
  const moduleOf = (index) => pack.modules.find((m) => m.id === steps[index].moduleId)
  const filesOf = (module) => new Set([module.entry.path, ...module.keySymbols.map((symbol) => symbol.path)])
  const dependenciesAt = (index) => {
    const step = steps[index], current = moduleOf(index), paths = filesOf(current)
    const resolve = (from, specifier) => {
      if (!specifier.startsWith('.')) return undefined
      const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), specifier))
      return [base, `${base}.ts`, `${base}.d.ts`, `${base}/index.ts`].find((candidate) => pack.files.some((file) => file.path === candidate))
    }
    const evidenced = (edge) => {
      const lines = pack.source[edge.from]?.split('\n') ?? []
      for (let start = 0; start < lines.length; start++) {
        const code = lines[start].replace(/\/\/.*$/, '')
        if (/^\s*(?:import|export)\b/.test(code)) {
          for (let end = start; end < Math.min(lines.length, start + 50); end++) {
            const statement = lines.slice(start, end + 1).join('\n')
            const match = statement.match(/\bfrom\s*['"]([^'"]+)['"]/)
              ?? (start === end ? lines[end].match(/^\s*import\s*['"]([^'"]+)['"]/) : null)
            if (match) {
              const kind = /^\s*import\b/.test(code) ? 'import' : 'reexport'
              const typeOnly = kind === 'import' && /^\s*import\s+type\b/.test(code)
              if (kind === edge.kind && typeOnly === edge.typeOnly && resolve(edge.from, match[1]) === edge.to) return true
              break
            }
            if (end > start && /^\s*(?:import|export|const|let|var|function|class)\b/.test(lines[end])) break
          }
        }
        const required = lines[start].match(/(?<![\w$.])require\s*\(\s*['"]([^'"]+)['"]\s*\)/)
        if (required && edge.kind === 'import' && !edge.typeOnly && resolve(edge.from, required[1]) === edge.to) return true
      }
      return false
    }
    const outgoing = pack.depEdges.filter((edge) => paths.has(edge.from)).slice(0, 4).filter(evidenced).map((edge) => {
      const target = pack.modules.find((module) => module.id !== step.moduleId && filesOf(module).has(edge.to))
        ?? pack.modules.find((module) => filesOf(module).has(edge.to))
      const graph = pack.graph.edges.find((item) => step.relationEdgeIds.includes(item.id)
        && item.from === step.moduleId && item.to === target?.id)
      return { edge, target, graph, direction: 'out' }
    }).filter((item) => item.target)
    const incoming = pack.depEdges.filter((edge) => paths.has(edge.to) && evidenced(edge)).flatMap((edge) => {
      const graph = pack.graph.edges.find((item) => step.relationEdgeIds.includes(item.id) && item.to === step.moduleId
        && filesOf(pack.modules.find((module) => module.id === item.from)).has(edge.from))
      return graph ? [{ edge, target: pack.modules.find((module) => module.id === graph.from), graph, direction: 'in' }] : []
    }).slice(0, 4)
    return [...outgoing, ...incoming]
  }
  const mappedEdgesAt = (index) => ({
    active: new Set(pack.graph.edges.filter((edge) => steps[index].relationEdgeIds.includes(edge.id)
      && (edge.from === steps[index].moduleId || edge.to === steps[index].moduleId)).map((edge) => edge.id)).size,
    pulse: new Set(dependenciesAt(index).flatMap((item) => item.graph ? [item.graph.id] : [])).size,
  })
  const { page, errors } = await newPage(browser, 1440, 900)
  await gotoApp(page)
  await clickTab(page, '动态演示')
  await waitDemo(page, 0)

  let state = await demoState(page)
  r.ok('独立演示视图挂载且单层 opacity 落定', await page.evaluate(() => {
    const wraps = [...document.querySelectorAll('.app-body > .view')]
    return wraps.length === 1 && getComputedStyle(wraps[0]).opacity === '1' && !!document.querySelector('.demo-view svg')
  }))
  r.ok(`SVG 模块节点 = pack.modules(${pack.modules.length})`, await page.$$eval('.demo-node', (els) => els.length) === pack.modules.length)
  r.ok(`时间轴步骤 = learningPath(${steps.length})`, await page.$$eval('.demo-step', (els) => els.length) === steps.length)
  r.ok('首步标题与真实 learningPath 一致', state.title === steps[0].title, state.title)
  r.ok('首步模块高亮唯一且正确', state.activeNodes === 1 && state.moduleId === steps[0].moduleId, JSON.stringify(state))
  r.ok(`首步 J4 亮边 = relationEdgeIds ∩ graph 双向关联边(${mappedEdgesAt(0).active})`, state.activeEdges === mappedEdgesAt(0).active, `got ${state.activeEdges}`)
  r.ok(`首步 J5e pulse = 双向取证成功集（入边独立 cap 4，共 ${mappedEdgesAt(0).pulse}）`, state.pulses === mappedEdgesAt(0).pulse, `got ${state.pulses}`)
  r.ok('初始暂停且 SVG 动画同步暂停', !state.playing && state.animationsPaused === true)
  await shot(page, 'demo-desktop-overview')

  await page.click('.demo-next')
  await waitDemo(page, 1)
  state = await demoState(page)
  r.ok('下一步进入 learningPath 第 2 步', state.title === steps[1].title && state.moduleId === steps[1].moduleId)
  r.ok('手动逐步后保持暂停', !state.playing && state.animationsPaused === true)
  await page.click('.demo-prev')
  await waitDemo(page, 0)
  r.ok('上一步返回首步', (await demoState(page)).stepId === steps[0].id)

  await page.keyboard.press('ArrowRight')
  await waitDemo(page, 1)
  r.ok('键盘 → 推进一步', (await demoState(page)).stepId === steps[1].id)
  await page.keyboard.press('ArrowLeft')
  await waitDemo(page, 0)
  r.ok('键盘 ← 返回一步', (await demoState(page)).stepId === steps[0].id)

  const jumpIndex = Math.min(2, steps.length - 1)
  await jumpTimeline(page, jumpIndex)
  state = await demoState(page)
  r.ok(`时间轴跳转到第 ${jumpIndex + 1} 步`, state.stepId === steps[jumpIndex].id && state.title === steps[jumpIndex].title)
  r.ok('跳步后高亮模块与学习路径一致', state.moduleId === steps[jumpIndex].moduleId && state.activeNodes === 1)
  r.ok('跳步后 J4 亮边与 graph 双向关联边一致', state.activeEdges === mappedEdgesAt(jumpIndex).active)
  r.ok('旁白依赖列表与双向取证 flow（入边独立 cap 4）一致', state.relations === dependenciesAt(jumpIndex).length)
  const expectedProgress = ((jumpIndex + 1) / steps.length) * 100
  r.ok('进度条按真实步骤比例推进', Math.abs(Number.parseFloat(state.progress) - expectedProgress) < 0.001, `${state.progress} ≈ ${expectedProgress}%`)
  await shot(page, 'demo-desktop-step')

  // 自动播放：完整条件为 stepIndex 真正前进；上限覆盖客户端推导的最大单步时长。
  await page.click('.demo-play')
  await page.waitForFunction(() => document.querySelector('.demo-view')?.dataset.playing === 'true', { timeout: 5000, polling: 100 })
  r.ok('播放状态与 SVG 动画同步启动', await page.evaluate(() => {
    const demo = document.querySelector('.demo-view')
    return demo?.dataset.playing === 'true' && document.querySelector('.demo-canvas')?.animationsPaused() === false
  }))
  const autoTarget = Math.min(jumpIndex + 1, steps.length - 1)
  await waitDemo(page, autoTarget)
  r.ok('自动播放按推导时长推进到下一步', autoTarget !== jumpIndex && (await demoState(page)).stepId === steps[autoTarget].id)
  await page.click('.demo-play')
  await page.waitForFunction(() => {
    const demo = document.querySelector('.demo-view')
    return demo?.dataset.playing === 'false' && document.querySelector('.demo-canvas')?.animationsPaused() === true
  }, { timeout: 5000, polling: 100 })
  r.ok('暂停冻结播放与 SVG 动画', await page.evaluate(() => {
    const demo = document.querySelector('.demo-view')
    return demo?.dataset.playing === 'false' && document.querySelector('.demo-canvas')?.animationsPaused() === true
  }))
  state = await demoState(page)
  const currentStep = steps[state.index]
  r.ok('当前步证据 chip 数与 learningPath.evidence 一致', state.evidence === currentStep.evidence.length)
  r.ok('当前步双向亮边在跳步后按 relationEdgeIds 重算', state.activeEdges === mappedEdgesAt(state.index).active)

  const cite = currentStep.evidence[0]
  await page.click('.demo-evidence .cite-chip')
  await page.waitForFunction((path, start, end) => {
    const wraps = [...document.querySelectorAll('.app-body > .view')]
    const highlighted = document.querySelectorAll('.code-line.hl').length
    return wraps.length === 1 && getComputedStyle(wraps[0]).opacity === '1'
      && document.querySelector('.source-path')?.textContent.includes(path)
      && highlighted === end - start + 1
  }, { timeout: 12000, polling: 100 }, cite.path, cite.startLine, cite.endLine)
  r.ok('evidence chip 打开真实路径', await page.$eval('.source-path', (el) => el.textContent.trim()).then((text) => text.includes(cite.path)))
  r.ok(`源码高亮行区间 = ${cite.startLine}–${cite.endLine}`, await page.$$eval('.code-line.hl', (els) => els.map((el) => Number(el.dataset.line))).then((lines) => lines.length === cite.endLine - cite.startLine + 1 && lines[0] === cite.startLine && lines.at(-1) === cite.endLine))
  r.ok('源码定位标签保留演示步骤语义', await page.$eval('.source-target-label', (el) => el.textContent).then((text) => text.includes(`演示第 ${state.index + 1} 步`) && text.includes(moduleOf(state.index).name)))
  await page.waitForFunction((line) => {
    const container = document.querySelector('.code-scroll')?.getBoundingClientRect()
    const target = document.querySelector(`.code-line[data-line="${line}"]`)?.getBoundingClientRect()
    return container && target && target.top >= container.top && target.bottom <= container.bottom
  }, { timeout: 8000, polling: 100 }, cite.startLine)
  r.ok('目标源码行实际滚动进入可视区', await page.evaluate((line) => {
    const container = document.querySelector('.code-scroll')?.getBoundingClientRect()
    const target = document.querySelector(`.code-line[data-line="${line}"]`)?.getBoundingClientRect()
    return !!container && !!target && target.top >= container.top && target.bottom <= container.bottom
  }, cite.startLine))
  await shot(page, 'demo-desktop-source')

  // 从地图学习路径进入演示，再退出：应回到自由探索，而非遗留 guided 面板。
  await clickTab(page, '学习地图')
  await waitMap(page, pack.modules.length)
  await enterTour(page)
  await clickTab(page, '动态演示')
  await waitDemo(page, 0)
  await page.click('.demo-exit')
  await waitMap(page, pack.modules.length)
  r.ok('退出演示回地图且无导览面板', await page.$('.tour-panel') === null)
  r.ok('退出后恢复自由探索模式', await page.$eval('.mode-btn', (el) => el.textContent.includes('学习路径')))
  r.ok('桌面无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '))

  const mobile = await newPage(browser, 390, 844)
  await gotoApp(mobile.page)
  await clickTab(mobile.page, '动态演示')
  await waitDemo(mobile.page, 0)
  const mobileLayout = await mobile.page.evaluate(() => {
    const demo = document.querySelector('.demo-view')
    const stage = document.querySelector('.demo-stage')
    return {
      inner: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      bodyWidth: document.body.scrollWidth,
      demoRight: demo.getBoundingClientRect().right,
      stageRight: stage.getBoundingClientRect().right,
      steps: document.querySelectorAll('.demo-step').length,
      controls: document.querySelectorAll('.demo-control-btn').length,
    }
  })
  r.ok('移动端文档无横向溢出', mobileLayout.documentWidth <= mobileLayout.inner && mobileLayout.bodyWidth <= mobileLayout.inner, JSON.stringify(mobileLayout))
  r.ok('移动端画布与控制区收束在视口内', mobileLayout.demoRight <= mobileLayout.inner && mobileLayout.stageRight <= mobileLayout.inner)
  r.ok('移动端保留全部时间轴步骤', mobileLayout.steps === steps.length)
  r.ok('移动端播放/逐步/退出控件完整', mobileLayout.controls === 4)
  await jumpTimeline(mobile.page, 1)
  await mobile.page.waitForFunction(() => {
    const canvas = document.querySelector('.demo-canvas-wrap').getBoundingClientRect()
    const active = document.querySelector('.demo-node[data-active="true"]').getBoundingClientRect()
    return active.left >= canvas.left && active.right <= canvas.right
  }, { timeout: 5000, polling: 100 })
  r.ok('移动端时间轴跳步可用且当前模块进入可视区', (await demoState(mobile.page)).stepId === steps[1].id)
  await shot(mobile.page, 'demo-mobile')
  r.ok('移动端无控制台错误', mobile.errors.length === 0, mobile.errors.slice(0, 3).join(' | '))
} finally {
  await browser.close()
  await server.stop()
}
r.finish()
