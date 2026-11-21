import puppeteer from 'puppeteer-core'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const URL = 'http://127.0.0.1:5173/'
const EXPECT = { all: 14, 'Vanilla 核心': 3, 'persist 持久化': 2, 'React 绑定': 2, 'redux 风格': 1 }

const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', args: ['--no-sandbox', '--window-size=1440,900'] })
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))

const clickTab = (name) => page.evaluate((n) => {
  ;[...document.querySelectorAll('.tab')].find((b) => b.textContent.includes(n)).click()
}, name)
const clickFilter = (name) => page.evaluate((n) => {
  const pills = [...document.querySelectorAll('.filter-pill')]
  ;(n === 'all' ? pills[0] : pills.find((b) => b.textContent.includes(n))).click()
}, name)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const state = () => page.evaluate(() => {
  const wraps = [...document.querySelectorAll('.app-body > .view')]
  return {
    wrapCount: wraps.length,
    opacity: wraps.map((w) => getComputedStyle(w).opacity),
    mapNodes: document.querySelectorAll('.module-node').length,
    codeLines: document.querySelectorAll('.code-line').length,
    cards: document.querySelectorAll('.challenge-card').length,
    activeFilter: document.querySelector('.filter-pill.active')?.textContent.trim() ?? null,
    verdicts: document.querySelectorAll('.verdict').length,
  }
})

const results = []
const check = (label, s, expect) => {
  const ok = s.wrapCount === 1 && s.opacity[0] === '1' && expect(s)
  results.push({ label, ok, ...s })
  if (!ok) console.log('FAIL', label, JSON.stringify(s))
}
const isMap = (s) => s.mapNodes === 11
const isSource = (s) => s.codeLines > 50
const isCh = (n) => (s) => s.cards === n

await page.goto(URL, { waitUntil: 'networkidle0' })
await page.waitForSelector('.module-node')

for (const [filter, count] of Object.entries(EXPECT)) {
  for (let cycle = 1; cycle <= 3; cycle++) {
    await clickTab('学习挑战')
    await wait(450)
    await clickFilter(filter)
    await wait(450)
    check(`${filter}/c${cycle}/challenges`, await state(), isCh(count))
    await clickTab('学习地图')
    await wait(450)
    check(`${filter}/c${cycle}/map`, await state(), isMap)
    await clickTab('源码浏览')
    await wait(450)
    check(`${filter}/c${cycle}/source`, await state(), isSource)
  }
}

// grade under a non-all filter, then switch around and back
await clickTab('学习挑战')
await wait(450)
await clickFilter('Vanilla 核心')
await wait(450)
await page.evaluate(() => document.querySelector('.challenge-card .option').click())
await wait(500)
check('graded-under-filter', await state(), (s) => s.cards === 3 && s.verdicts === 1)
await page.screenshot({ path: 'fix-1-graded-filter.png' })
for (const tab of ['学习地图', '源码浏览', '学习挑战', '源码浏览', '学习地图', '学习挑战']) {
  await clickTab(tab)
  await wait(450)
  const s = await state()
  const expect = tab === '学习地图' ? isMap : tab === '源码浏览' ? isSource : (x) => x.cards === 3 && x.verdicts === 1
  check(`after-grade/${tab}`, s, expect)
}
await page.screenshot({ path: 'fix-2-back-challenges.png' })

// rapid tab mashing (80ms apart), then settle
for (const tab of ['学习地图', '学习挑战', '源码浏览', '学习挑战', '学习地图', '源码浏览', '学习地图']) {
  await clickTab(tab)
  await wait(80)
}
await wait(900)
check('rapid-mash-settled-map', await state(), isMap)
await page.screenshot({ path: 'fix-3-rapid-map.png' })

// mobile spot check: filter then switch
await page.setViewport({ width: 390, height: 844 })
await page.goto(URL, { waitUntil: 'networkidle0' })
await page.waitForSelector('.module-node')
await clickTab('学习挑战')
await wait(450)
await clickFilter('persist 持久化')
await wait(450)
await clickTab('学习地图')
await wait(600)
check('mobile/filter-then-map', await state(), isMap)
await page.screenshot({ path: 'fix-4-mobile-map.png' })

const failed = results.filter((r) => !r.ok)
console.log(`checks: ${results.length}, failed: ${failed.length}`)
console.log('errors:', JSON.stringify(errors))
await browser.close()
process.exit(failed.length || errors.length ? 1 : 0)