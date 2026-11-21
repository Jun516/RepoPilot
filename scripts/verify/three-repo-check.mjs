// 三仓库全量回归：每仓库 14 项（桌面 11 + 移动 3），基准 docs/PROGRESS.md V0.2 §9（42/42）。
// 用法：node scripts/verify/three-repo-check.mjs [repo...]（缺省 zustand httpie fastify）
import { launch, newPage, gotoApp, createReporter, fetchPack, fetchKey, fetchIndex, switchRepo, enterTour, exitTour, clickTab, answerCorrectly, ensureServer, sleep, shot } from './lib.mjs'

const server = await ensureServer()
const browser = await launch()
const r = createReporter('three-repo-check')
try {
  const index = await fetchIndex()
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : index.repos.map((x) => x.id)
  for (const id of ids) {
    const meta = index.repos.find((x) => x.id === id)
    const pack = await fetchPack(id)
    const key = await fetchKey(id)
    const ok = (n, c, extra = '') => r.ok(`[${id}] ${n}`, c, extra)

    // ---- 桌面 1440×900 ----
    const { page, errors } = await newPage(browser, 1440, 900)
    await gotoApp(page)
    if (id !== index.repos[0].id) await switchRepo(page, id, meta.github)

    ok('QCA 徽标', (await page.$eval('.fixture-badge', (e) => e.textContent)).includes('QCA 生成'))
    const nodes = await page.$$eval('.module-node', (els) => els.length)
    ok(`地图模块节点 = ${pack.modules.length}`, nodes === pack.modules.length, `got ${nodes}`)

    await enterTour(page)
    const steps = await page.$$eval('.step-item', (els) => els.length)
    ok(`导览步数 = learningPath(${pack.learningPath?.steps?.length})`, steps === pack.learningPath?.steps?.length, `got ${steps}`)
    const firstTitle = await page.$eval('.tour-panel h2, .tour-panel .panel-title', (e) => e.textContent.trim()).catch(() => '')
    const firstModule = pack.modules.find((m) => m.id === pack.learningPath.steps[0].moduleId)
    ok('首步 = learningPath 首模块', firstTitle === firstModule.name, `${firstTitle} vs ${firstModule.name}`)
    const relRows = await page.$$eval('.relation-row', (els) => els.length).catch(() => 0)
    ok('协作关系行 = 首步关系边数', relRows === pack.learningPath.steps[0].relationEdgeIds.length, `${relRows}`)
    await exitTour(page)

    await clickTab(page, '学习挑战')
    await page.waitForSelector('.challenge-card', { timeout: 10000 })
    const cards = await page.$$eval('.challenge-card', (els) => els.length)
    ok(`挑战题数 = ${pack.challenges.length} (≥8)`, cards === pack.challenges.length && cards >= 8, `got ${cards}`)
    ok('公开工件不含答案', !('answer' in pack.challenges[0]))
    const first = pack.challenges[0]
    await answerCorrectly(page, first, key[first.id])
    await sleep(500)
    const ring = await page.$eval('.progress-ring-label', (e) => e.textContent.trim())
    ok('判分后进度 1/N', ring === `1/${cards}`, ring)
    ok('正确判定 + 证据区', !!(await page.$('.challenge-card.correct .verdict.good')))
    await page.click('.challenge-card.correct .verdict .cite-chip')
    await sleep(900)
    const srcVisible = await page.evaluate(() => !!document.querySelector('.source-view, [class*=source-]'))
    ok('证据跳转源码视图', srcVisible)
    ok('无控制台错误', errors.length === 0, errors.slice(0, 2).join(' | '))
    await shot(page, `three-repo-${id}`)
    await page.close()

    // ---- 移动 390×844 ----
    const m = await newPage(browser, 390, 844)
    await gotoApp(m.page)
    if (id !== index.repos[0].id) await switchRepo(m.page, id, meta.github)
    await enterTour(m.page)
    const overflow = await m.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    ok('移动端无横向溢出', overflow <= 1, `${overflow}px`)
    const tlVisible = await m.page.$eval('.step-timeline', (e) => e.getBoundingClientRect().height > 0).catch(() => false)
    ok('移动端时间轴可见', tlVisible)
    ok('移动端无控制台错误', m.errors.length === 0, m.errors.slice(0, 2).join(' | '))
    await shot(m.page, `three-repo-${id}-mobile`)
    await m.page.close()
  }
} finally {
  await browser.close()
  await server.stop()
}
r.finish()