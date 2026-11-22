// 视图切换矩阵（Fix-1 回归）：筛选 × 3 轮「挑战→地图→源码」+ 筛选下判分后往复 + 80ms 连点压力 + 移动端。
// 基准 docs/PROGRESS.md V0.1 §8（54/54）。筛选与题数改为读真实 pack（QCA 工件），结构与断言强度不变。
import { launch, newPage, gotoApp, createReporter, fetchPack, clickTab, ensureServer, sleep, shot } from './lib.mjs'

const server = await ensureServer()
const browser = await launch()
const r = createReporter('switch-matrix')
try {
  const pack = await fetchPack('zustand')
  const counts = new Map()
  for (const c of pack.challenges) counts.set(c.moduleId, (counts.get(c.moduleId) ?? 0) + 1)
  const filterModules = pack.modules.filter((m) => counts.has(m.id)).slice(0, 4)
  if (filterModules.length < 4) throw new Error('zustand 工件中带挑战题的模块不足 4 个，无法构成 5 筛选矩阵')
  const EXPECT = [['all', pack.challenges.length], ...filterModules.map((m) => [m.name, counts.get(m.id)])]

  const { page, errors } = await newPage(browser, 1440, 900)
  const clickFilter = (name) => page.evaluate((n) => {
    const pills = [...document.querySelectorAll('.filter-pill')]
    const pill = n === 'all' ? pills[0] : pills.find((b) => b.textContent.includes(n))
    if (!pill) throw new Error(`找不到筛选 pill：${n}`)
    pill.click()
  }, name)
  const state = () => page.evaluate(() => {
    const wraps = [...document.querySelectorAll('.app-body > .view')]
    return {
      wrapCount: wraps.length,
      opacity: wraps.map((w) => getComputedStyle(w).opacity),
      mapNodes: document.querySelectorAll('.module-node').length,
      codeLines: document.querySelectorAll('.code-line').length,
      cards: document.querySelectorAll('.challenge-card').length,
      verdicts: document.querySelectorAll('.verdict').length,
    }
  })
  const check = (label, s, expect) => {
    const pass = s.wrapCount === 1 && s.opacity[0] === '1' && expect(s)
    r.ok(label, pass, pass ? '' : JSON.stringify(s))
  }
  const isMap = (s) => s.mapNodes === pack.modules.length
  const isSource = (s) => s.codeLines > 50
  const isCh = (n) => (s) => s.cards === n

  await gotoApp(page)

  for (const [filter, count] of EXPECT) {
    for (let cycle = 1; cycle <= 3; cycle++) {
      await clickTab(page, '学习挑战')
      await sleep(450)
      await clickFilter(filter)
      await sleep(450)
      check(`${filter}/c${cycle}/challenges`, await state(), isCh(count))
      await clickTab(page, '学习地图')
      await sleep(450)
      check(`${filter}/c${cycle}/map`, await state(), isMap)
      await clickTab(page, '源码浏览')
      await sleep(450)
      check(`${filter}/c${cycle}/source`, await state(), isSource)
    }
  }

  // 非默认筛选下判分，然后 6 次往复切换（判定状态必须保留）
  const gradeFilter = filterModules[0]
  const gradeCount = counts.get(gradeFilter.id)
  await clickTab(page, '学习挑战')
  await sleep(450)
  await clickFilter(gradeFilter.name)
  await sleep(450)
  await page.evaluate(() => document.querySelector('.challenge-card .option').click())
  await sleep(500)
  check('graded-under-filter', await state(), (s) => s.cards === gradeCount && s.verdicts === 1)
  await shot(page, 'switch-matrix-graded-filter')
  for (const tab of ['学习地图', '源码浏览', '学习挑战', '源码浏览', '学习地图', '学习挑战']) {
    await clickTab(page, tab)
    await sleep(450)
    const expect = tab === '学习地图' ? isMap : tab === '源码浏览' ? isSource : (s) => s.cards === gradeCount && s.verdicts === 1
    check(`after-grade/${tab}`, await state(), expect)
  }
  await shot(page, 'switch-matrix-back-challenges')

  // 80ms 间隔 7 连点压力后落定
  for (const tab of ['学习地图', '学习挑战', '源码浏览', '学习挑战', '学习地图', '源码浏览', '学习地图']) {
    await clickTab(page, tab)
    await sleep(80)
  }
  // 落定判定用轮询而非固定 sleep：全量并跑时入场动画收尾会超过 900ms，固定值会假红。
  // 判定条件与 check 完全一致（单层 + opacity 归 1 + 地图节点齐），只是给足上限 4s。
  const settledNow = (s) => s.wrapCount === 1 && s.opacity[0] === '1' && isMap(s)
  let settled = await state()
  for (let waited = 0; waited < 4000 && !settledNow(settled); waited += 100) {
    await sleep(100)
    settled = await state()
  }
  check('rapid-mash-settled-map', settled, isMap)
  await shot(page, 'switch-matrix-rapid-map')

  // 移动端：筛选后切地图
  await page.setViewport({ width: 390, height: 844 })
  await gotoApp(page)
  await clickTab(page, '学习挑战')
  await sleep(450)
  await clickFilter(filterModules[2].name)
  await sleep(450)
  await clickTab(page, '学习地图')
  await sleep(600)
  check('mobile/filter-then-map', await state(), isMap)
  await shot(page, 'switch-matrix-mobile-map')

  r.ok('无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '))
} finally {
  await browser.close()
  await server.stop()
}
r.finish()