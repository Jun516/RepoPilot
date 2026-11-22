// 学习地图改版回归（zustand）：分层布局 / 悬停聚焦 / 模块卡与源码联动 / 导览交互 / 移动端。
// 基准 docs/PROGRESS.md V0.2 §7（27/27）。节点数/步数/层序改为读真实 pack 与 band 节点，不写死层名文案。
import { launch, newPage, gotoApp, createReporter, fetchPack, enterTour, exitTour, clickTab, ensureServer, sleep, shot } from './lib.mjs'

const BAND_ORDER = ['utility', 'binding', 'middleware', 'core'] // 与 web/src/lib/mapLayout.ts 一致（自上而下）

const server = await ensureServer()
const browser = await launch()
const r = createReporter('map-redesign-check')
try {
  const pack = await fetchPack('zustand')
  const steps = pack.learningPath.steps
  const layers = BAND_ORDER.filter((l) => pack.modules.some((m) => m.layer === l))
  const coreName = pack.modules.find((m) => m.layer === 'core').name
  const { page, errors } = await newPage(browser, 1440, 900)
  const count = (s) => page.$$eval(s, (e) => e.length).catch(() => 0)
  const text = (s) => page.$eval(s, (el) => el.textContent.trim()).catch(() => null)
  const clickModule = (name) => page.evaluate((n) => {
    const el = [...document.querySelectorAll('.react-flow__node-module')].find((e) => e.textContent.includes(n))
    if (!el) throw new Error(`找不到模块节点：${n}`)
    el.querySelector('.module-node').click()
  }, name)

  await gotoApp(page)
  await sleep(800)

  // ---- 自由模式：分层布局 ----
  r.ok(`自由模式 ${pack.modules.length} 模块节点`, (await count('.react-flow__node-module')) === pack.modules.length)
  r.ok(`${layers.length} 个分层带`, (await count('.react-flow__node-band')) === layers.length)
  const bandTops = await page.evaluate(() => Object.fromEntries(
    [...document.querySelectorAll('.react-flow__node-band')].map((e) => [e.getAttribute('data-id'), e.getBoundingClientRect().top]),
  ))
  const ordered = layers.map((l) => bandTops[`band-${l}`])
  r.ok('层序 工具→绑定→中间件→核心（top 递增）', ordered.every((t, i) => t != null && (i === 0 || t > ordered[i - 1])), JSON.stringify(bandTops))

  // 悬停聚焦淡出
  const coreHandle = await page.evaluateHandle((n) => {
    const el = [...document.querySelectorAll('.react-flow__node-module')].find((e) => e.textContent.includes(n))
    return el.querySelector('.module-node')
  }, coreName)
  await coreHandle.asElement().hover()
  await sleep(400)
  r.ok('悬停产生焦点淡出', (await count('.module-node.focus-dim')) > 0)
  await page.mouse.move(10, 500)
  await sleep(300)

  // 点击节点 → 模块卡 → 源码跳转
  await clickModule(coreName)
  await page.waitForSelector('.module-panel:not(.tour-panel)')
  r.ok('自由模式点击出模块卡', await page.evaluate((name) => {
    const panels = [...document.querySelectorAll('.module-panel:not(.tour-panel)')]
    return panels.length === 1 && panels[0].querySelector('.panel-title')?.textContent.trim() === name
  }, coreName))
  await page.click('.module-panel .panel-foot .btn-primary')
  await sleep(600)
  r.ok('模块卡查看源码离开地图', (await count('.map-view')) === 0)
  await clickTab(page, '学习地图')
  await page.waitForSelector('.react-flow__node-module')
  await sleep(400)

  // ---- 导览 ----
  await enterTour(page)
  await sleep(700)
  r.ok('导览面板出现', await page.evaluate(() => !!document.querySelector('.tour-panel') && !!document.querySelector('.map-view.guided')))
  r.ok(`步骤时间轴 ${steps.length} 步`, (await count('.step-item')) === steps.length)
  r.ok('第 1 步 active', (await text('.step-timeline-count'))?.includes('第 1 步'))
  r.ok('当前节点高亮', (await count('.module-node.focus-active')) === 1)
  r.ok('无关节点淡出', (await count('.module-node.focus-dim')) > 0)
  r.ok('依赖边数据包动画', (await count('.module-edge.is-active circle')) > 0)
  r.ok('协作关系列表非空', (await count('.relation-row')) > 0)

  await page.click('.tour-nav .btn-green')
  await sleep(700)
  r.ok('下一步到第 2 步', (await text('.step-timeline-count'))?.includes('第 2 步'))
  r.ok('步骤 1 标记 done', (await count('.step-item.done')) >= 1)
  await page.keyboard.press('ArrowLeft')
  await sleep(500)
  r.ok('键盘 ← 回到第 1 步', (await text('.step-timeline-count'))?.includes('第 1 步'))
  await page.keyboard.press('ArrowRight')
  await sleep(500)
  r.ok('键盘 → 到第 2 步', (await text('.step-timeline-count'))?.includes('第 2 步'))
  await page.click('.step-item:nth-child(5)')
  await sleep(600)
  r.ok('时间轴点击跳第 5 步', (await text('.step-timeline-count'))?.includes('第 5 步'))
  const before = await text('.tour-step-chip')
  await page.click('.relation-row')
  await sleep(600)
  r.ok('协作关系点击跳步', (await text('.tour-step-chip')) !== before)
  await page.click('.map-actions .icon-btn:nth-child(2)')
  await sleep(300)
  r.ok('重播后仍有数据包', (await count('.module-edge.is-active circle')) > 0)
  await shot(page, 'map-redesign-tour')

  await page.click('.tour-actions .btn-primary')
  await sleep(600)
  r.ok('导览查看源码离开地图', (await count('.map-view')) === 0)
  await clickTab(page, '学习地图')
  await page.waitForSelector('.tour-panel')
  await sleep(400)
  await page.click('.tour-actions .btn-honey')
  await sleep(600)
  r.ok('导览挑战入口生效', (await count('.challenge-card')) > 0)
  await clickTab(page, '学习地图')
  await page.waitForSelector('.tour-panel')
  await sleep(300)
  await exitTour(page)
  r.ok('退出导览回自由模式', (await count('.tour-panel')) === 0 && (await count('.step-timeline')) === 0)

  // ---- 移动端 ----
  await page.setViewport({ width: 390, height: 844 })
  await sleep(400)
  await enterTour(page)
  await sleep(600)
  const tl = await page.$eval('.step-timeline', (el) => { const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, visible: getComputedStyle(el).display !== 'none' } })
  const pn = await page.$eval('.tour-panel', (el) => { const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom } })
  r.ok('移动端时间轴可见', tl.visible)
  r.ok('移动端时间轴在面板上方', tl.bottom <= pn.top + 2, JSON.stringify({ tl, pn }))
  r.ok('移动端面板在视口内', pn.bottom <= 844 + 1)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  r.ok('移动端无横向溢出', !overflow)
  r.ok('无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '))
  await shot(page, 'map-redesign-mobile')
} finally {
  await browser.close()
  await server.stop()
}
r.finish()