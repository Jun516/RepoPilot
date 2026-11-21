import puppeteer from 'puppeteer-core'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', args: ['--no-sandbox'] })
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
const checks = []
const ok = (n, c) => checks.push(`${c ? 'PASS' : 'FAIL'} ${n}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const count = (s) => page.$$eval(s, (e) => e.length).catch(() => 0)
const text = (s) => page.$eval(s, (el) => el.textContent.trim()).catch(() => null)

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle0' })
await page.waitForSelector('.react-flow__node-module')
await sleep(800)

// --- free mode: layered layout ---
ok('自由模式 11 模块节点', (await count('.react-flow__node-module')) === 11)
ok('4 个分层带', (await count('.react-flow__node-band')) === 4)
const ys = await page.evaluate(() => {
  const get = (name) => {
    const els = [...document.querySelectorAll('.react-flow__node-module')]
    const el = els.find((e) => e.textContent.includes(name))
    return el ? el.getBoundingClientRect().top : null
  }
  return { core: get('核心 Store'), mw: get('persist 持久化'), entry: get('包入口') }
})
ok('层级顺序 入口<中间件<核心 (top)', ys.entry < ys.mw && ys.mw < ys.core)

// hover focus dims others (hover the core node, center-bottom, not under HUD)
const coreHandle = await page.evaluateHandle(() => {
  const el = [...document.querySelectorAll('.react-flow__node-module')].find((e) => e.textContent.includes('核心 Store'))
  return el.querySelector('.module-node')
})
await coreHandle.asElement().hover()
await sleep(400)
ok('悬停产生焦点淡出', (await count('.module-node.focus-dim')) > 0)
await page.mouse.move(10, 500)
await sleep(300)

// click node -> ModulePanel + source jump
await page.evaluate(() => {
  const el = [...document.querySelectorAll('.react-flow__node-module')].find((e) => e.textContent.includes('核心 Store'))
  el.querySelector('.module-node').click()
})
await page.waitForSelector('.module-panel:not(.tour-panel)')
ok('自由模式点击出模块卡', true)
await page.click('.module-panel .panel-foot .btn-primary')
await sleep(600)
ok('模块卡查看源码离开地图', (await count('.map-view')) === 0)
await page.click('.tab:nth-child(1)')
await page.waitForSelector('.react-flow__node-module')
await sleep(400)

// --- guided tour ---
await page.click('.mode-btn')
await page.waitForSelector('.tour-panel')
await sleep(700)
ok('导览面板出现', true)
ok('步骤时间轴 11 步', (await count('.step-item')) === 11)
ok('第 1 步 active', (await text('.step-timeline-count'))?.includes('第 1 步'))
ok('当前节点高亮', (await count('.module-node.focus-active')) === 1)
ok('无关节点淡出', (await count('.module-node.focus-dim')) > 0)
ok('依赖边数据包动画', (await count('.module-edge.is-active circle')) > 0)
ok('协作关系列表非空', (await count('.relation-row')) > 0)

// next step
await page.click('.tour-nav .btn-green')
await sleep(700)
ok('下一步到第 2 步', (await text('.step-timeline-count'))?.includes('第 2 步'))
ok('步骤 1 标记 done', (await count('.step-item.done')) >= 1)
// keyboard prev
await page.keyboard.press('ArrowLeft')
await sleep(500)
ok('键盘 ← 回到第 1 步', (await text('.step-timeline-count'))?.includes('第 1 步'))
// keyboard next
await page.keyboard.press('ArrowRight')
await sleep(500)
ok('键盘 → 到第 2 步', (await text('.step-timeline-count'))?.includes('第 2 步'))
// timeline click jump
await page.click('.step-item:nth-child(5)')
await sleep(600)
ok('时间轴点击跳第 5 步', (await text('.step-timeline-count'))?.includes('第 5 步'))
// relation jump
const before = await text('.tour-step-chip')
await page.click('.relation-row')
await sleep(600)
ok('协作关系点击跳步', (await text('.tour-step-chip')) !== before)
// replay
await page.click('.map-actions .icon-btn:nth-child(2)')
await sleep(300)
ok('重播后仍有数据包', (await count('.module-edge.is-active circle')) > 0)

// source jump from tour
await page.click('.tour-actions .btn-primary')
await sleep(600)
ok('导览查看源码离开地图', (await count('.map-view')) === 0)
await page.click('.tab:nth-child(1)')
await page.waitForSelector('.tour-panel')
await sleep(400)
// challenges from tour
await page.click('.tour-actions .btn-honey')
await sleep(600)
ok('导览挑战入口生效', (await count('.challenge-card')) > 0)
await page.click('.tab:nth-child(1)')
await page.waitForSelector('.tour-panel')
await sleep(300)
// exit tour
await page.click('.mode-btn')
await sleep(400)
ok('退出导览回自由模式', (await count('.tour-panel')) === 0 && (await count('.step-timeline')) === 0)

// --- mobile ---
await page.setViewport({ width: 390, height: 844 })
await sleep(400)
await page.click('.mode-btn')
await page.waitForSelector('.tour-panel')
await sleep(600)
const tl = await page.$eval('.step-timeline', (el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, visible: getComputedStyle(el).display !== 'none' } })
const pn = await page.$eval('.tour-panel', (el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom } })
ok('移动端时间轴可见', tl.visible)
ok('移动端时间轴在面板上方', tl.bottom <= pn.top + 2)
ok('移动端面板在视口内', pn.bottom <= 844 + 1)
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
ok('移动端无横向溢出', !overflow)

console.log(checks.join('\n'))
console.log('ys:', JSON.stringify(ys), 'tl:', JSON.stringify(tl), 'pn:', JSON.stringify(pn))
console.log('errors:', JSON.stringify(errors))
await browser.close()
process.exit(checks.some((c) => c.startsWith('FAIL')) || errors.length ? 1 : 0)