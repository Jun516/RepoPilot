// 学习路径导览专项（zustand）：逐步走完 learningPath、时间轴/协作关系/源码联动/退出。
// 基准 docs/PROGRESS.md V0.2 §8（11/11）。步数与每步模块名改为读真实 pack.learningPath；
// 原脚本「首步为核心」的宽松断言（title 非空即过）收紧为逐字比对模块名。
import { launch, newPage, gotoApp, createReporter, fetchPack, enterTour, exitTour, clickTab, ensureServer, sleep, shot } from './lib.mjs'

const server = await ensureServer()
const browser = await launch()
const r = createReporter('learningpath-check')
try {
  const pack = await fetchPack('zustand')
  const steps = pack.learningPath.steps
  const nameOf = (id) => pack.modules.find((m) => m.id === id).name
  const { page, errors } = await newPage(browser, 1440, 900)
  await gotoApp(page)

  await enterTour(page)
  await page.waitForSelector('.step-item', { timeout: 10000 })
  r.ok('进入学习路径模式', await page.evaluate(() => !!document.querySelector('.map-view.guided') && !!document.querySelector('.tour-panel')))
  const stepLabels = await page.$$eval('.step-item', (els) => els.map((e) => e.textContent.trim()))
  r.ok(`步骤数 = ${steps.length}`, stepLabels.length === steps.length, `got ${stepLabels.length}`)

  // 逐步走完：每步面板标题必须等于 learningPath 对应模块名
  const title = () => page.$eval('.tour-panel h2, .tour-panel .panel-title', (e) => e.textContent.trim())
  for (let i = 0; i < steps.length; i++) {
    const t = await title()
    r.ok(`第${i + 1}步 = ${nameOf(steps[i].moduleId)}`, t === nameOf(steps[i].moduleId), `got ${t}`)
    if (i < steps.length - 1) {
      const nextBtn = await page.$('.tour-nav .btn-green')
      const disabled = await nextBtn.evaluate((el) => el.disabled)
      if (disabled) { r.ok(`第${i + 1}步后下一步不应禁用`, false); break }
      await nextBtn.click()
      await sleep(700)
    }
  }
  r.ok('末步下一步禁用', await page.$eval('.tour-nav .btn-green', (el) => el.disabled))
  const lastChip = await page.$eval('.tour-step-chip', (e) => e.textContent.trim())
  r.ok(`步骤 chip 计数 = ${steps.length}`, lastChip.includes(String(steps.length)), lastChip)

  // 时间轴直跳第 3 步
  const items = await page.$$('.step-item')
  await items[2].click()
  await sleep(700)
  const chip3 = await page.$eval('.tour-step-chip', (e) => e.textContent.trim())
  r.ok('时间轴跳转第3步', chip3.includes('3'), chip3)
  r.ok('第3步面板 = learningPath 第3模块', (await title()) === nameOf(steps[2].moduleId))
  const relCount = await page.$$eval('.relation-row', (els) => els.length).catch(() => 0)
  r.ok(`协作关系行 = 第3步关系边数(${steps[2].relationEdgeIds.length})`, relCount === steps[2].relationEdgeIds.length, `got ${relCount}`)

  // 入口引用 → 源码查看器
  const cite = await page.$('.tour-panel .cite-chip')
  r.ok('入口源码引用存在', !!cite)
  if (cite) {
    await cite.click()
    await sleep(800)
    const srcOpen = await page.evaluate(() => !!document.querySelector('.source-view, .source-panel, [class*=source]'))
    r.ok('点击引用打开源码视图', srcOpen)
    await clickTab(page, '学习地图')
    await page.waitForSelector('.tour-panel')
    await sleep(400)
  }

  await exitTour(page)
  r.ok('退出导览回到自由探索', (await page.$('.tour-panel')) === null)
  r.ok('无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '))
  await shot(page, 'learningpath-tour')
} finally {
  await browser.close()
  await server.stop()
}
r.finish()