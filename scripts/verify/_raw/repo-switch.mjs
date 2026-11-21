import puppeteer from 'puppeteer-core'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', args: ['--no-sandbox'] })
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 840 })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
const checks = []
const ok = (name, cond) => checks.push(`${cond ? 'PASS' : 'FAIL'} ${name}`)
const text = (sel) => page.$eval(sel, (el) => el.textContent.trim()).catch(() => null)

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle0' })
await page.waitForSelector('.hud-title h2')
ok('初始 HUD 标题 zustand', (await text('.hud-title h2')) === 'zustand 学习地图')
ok('初始徽标 fixture', (await text('.fixture-badge'))?.includes('语义层 fixture'))
ok('切换器出现（2 仓库）', (await page.$('.repo-switch')) !== null)

// 答对一题，验证切换后进度重置
await page.click('.tab:nth-child(3)')
await page.waitForSelector('.challenge-card')
await page.evaluate(async () => {
  const key = await (await fetch('/data/zustand/answer-key.json')).json()
  const card = document.querySelector('.challenge-card')
  const id = card.querySelector('.challenge-type.mono').textContent.trim().toLowerCase()
  const want = key[id].answer
  const btn = [...card.querySelectorAll('.option')].find((b) => b.querySelector('.option-key').textContent.trim() === want)
  btn.click()
})
await new Promise((r) => setTimeout(r, 400))
const ringBefore = await text('.progress-ring-label')
ok('切换前进度 1/14', ringBefore === '1/14')

await page.select('.repo-switch', 'testrepo')
await page.waitForFunction(() => document.querySelector('.hud-title h2')?.textContent.includes('testrepo'), { timeout: 8000 })
ok('切换后 HUD 标题 testrepo', (await text('.hud-title h2')) === 'testrepo 学习地图')
ok('切换后徽标 QCA', (await text('.fixture-badge'))?.includes('QCA 生成'))
ok('切换后回到地图视图', (await page.$('.map-hud')) !== null)
ok('切换后进度重置', (await text('.progress-ring-label')) === '0/14')
ok('repo-badge 更新', (await text('.repo-badge a')) === 'test/testrepo')

await page.select('.repo-switch', 'zustand')
await page.waitForFunction(() => document.querySelector('.hud-title h2')?.textContent.includes('zustand'), { timeout: 8000 })
ok('切回 zustand 标题', (await text('.hud-title h2')) === 'zustand 学习地图')
ok('切回 fixture 徽标', (await text('.fixture-badge'))?.includes('语义层 fixture'))

// 移动端切换器可见
await page.setViewport({ width: 390, height: 844 })
await new Promise((r) => setTimeout(r, 300))
ok('移动端切换器可见', await page.$eval('.repo-switch', (el) => getComputedStyle(el).display !== 'none'))
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
ok('移动端无横向溢出', !overflow)

console.log(checks.join('\n'))
console.log('ringBefore:', ringBefore)
console.log('errors:', JSON.stringify(errors))
await browser.close()
process.exit(checks.some((c) => c.startsWith('FAIL')) || errors.length ? 1 : 0)
