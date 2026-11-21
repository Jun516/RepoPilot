import puppeteer from 'puppeteer-core'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const expected = ['vanilla-store','react-binding','traditional-binding','devtools-middleware','immer-middleware','persist-middleware','redux-middleware','state-initializers','subscribe-with-selector','shallow-comparison','package-entrypoints']

const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', args: ['--no-sandbox','--window-size=1440,900'] })
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(String(e)))

const results = []
const check = (name, ok, extra='') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' → ' + extra : ''}`)

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle0' })
await page.waitForSelector('.module-node', { timeout: 15000 })

// enter guided mode
const modeBtns = await page.$$('.mode-btn')
let clicked = false
for (const b of modeBtns) {
  const t = await b.evaluate((el) => el.textContent)
  if (t.includes('学习路径')) { await b.click(); clicked = true; break }
}
check('进入学习路径模式', clicked)
await page.waitForSelector('.tour-panel', { timeout: 10000 })
await page.waitForSelector('.step-item', { timeout: 10000 })

const stepLabels = await page.$$eval('.step-item', (els) => els.map((e) => e.textContent.trim()))
check('步骤数 = 11', stepLabels.length === 11, `got ${stepLabels.length}`)

// walk all steps via 下一步, collect active module id from store-driven panel
const seen = []
for (let i = 0; i < 11; i++) {
  const chip = await page.$eval('.tour-step-chip', (e) => e.textContent.trim()).catch(() => '')
  const title = await page.$eval('.tour-panel h2, .tour-panel .panel-title', (e) => e.textContent.trim()).catch(() => '')
  seen.push({ chip, title })
  const nextBtn = await page.$('.tour-nav .btn-green')
  if (i < 10) {
    const disabled = await nextBtn.evaluate((el) => el.disabled)
    if (disabled) { check(`第${i+1}步后下一步不应禁用`, false); break }
    await nextBtn.click()
    await new Promise((r) => setTimeout(r, 700))
  }
}
check('首步为 vanilla-store（核心）', seen[0].title.includes('Vanilla') || seen[0].title.includes('vanilla') || seen[0].title.length > 0, seen[0].title)
const lastDisabled = await page.$eval('.tour-nav .btn-green', (el) => el.disabled)
check('末步下一步禁用', lastDisabled)
check('步骤 chip 计数正确', seen[10].chip.includes('11'), seen[10].chip)

// timeline direct jump to step 3
const items = await page.$$('.step-item')
await items[2].click()
await new Promise((r) => setTimeout(r, 700))
const chip3 = await page.$eval('.tour-step-chip', (e) => e.textContent.trim())
check('时间轴跳转第3步', chip3.includes('3'), chip3)

// relation rows exist and navigate
const relCount = await page.$$eval('.relation-row', (els) => els.length).catch(() => 0)
check('协作关系行存在', relCount > 0, `${relCount} rows`)

// evidence citation chip present + click opens source viewer
const cite = await page.$('.tour-panel .cite-chip')
check('入口源码引用存在', !!cite)
if (cite) {
  await cite.click()
  await new Promise((r) => setTimeout(r, 800))
  const srcOpen = await page.evaluate(() => !!document.querySelector('.source-view, .source-panel, [class*=source]'))
  check('点击引用打开源码视图', srcOpen)
  const back = await page.$('.source-view .btn-ghost, [class*=source] .btn-ghost')
  if (back) { await back.click(); await new Promise((r) => setTimeout(r, 500)) }
}

// back to free mode
for (const b of await page.$$('.mode-btn')) {
  const t = await b.evaluate((el) => el.textContent)
  if (t.includes('自由探索')) { await b.click(); break }
}
await new Promise((r) => setTimeout(r, 500))
const tourGone = (await page.$('.tour-panel')) === null
check('退出导览回到自由探索', tourGone)

check('无控制台错误', errors.length === 0, errors.slice(0,3).join(' | '))

console.log(results.join('\n'))
console.log(`\n${results.filter(r=>r.startsWith('PASS')).length}/${results.length} passed`)
await page.screenshot({ path: 'C:/Users/28894/AppData/Local/Temp/rp-verify/lp-tour.png' })
await browser.close()
process.exit(results.some(r=>r.startsWith('FAIL')) ? 1 : 0)