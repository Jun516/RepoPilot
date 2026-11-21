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
const text = (s) => page.$eval(s, (el) => el.textContent.trim()).catch(() => null)

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle0' })
await page.waitForSelector('.hud-title h2')
ok('HUD 标题 zustand', (await text('.hud-title h2')) === 'zustand 学习地图')
ok('徽标 QCA 生成', (await text('.fixture-badge'))?.includes('QCA 生成'))
const nodes = await page.$$eval('.react-flow__node', (els) => els.length)
ok('地图 11 节点', nodes === 11)

await page.click('.tab:nth-child(3)')
await page.waitForSelector('.challenge-card')
const cards = await page.$$eval('.challenge-card', (els) => els.length)
ok('挑战 12 题', cards === 12)
ok('进度环 0/12', (await text('.progress-ring-label')) === '0/12')

// 答对第一题验证判分
await page.evaluate(async () => {
  const key = await (await fetch('/data/zustand/answer-key.json')).json()
  const card = document.querySelector('.challenge-card')
  const id = card.querySelector('.challenge-type.mono').textContent.trim().toLowerCase()
  const want = key[id].answer
  const btn = [...card.querySelectorAll('.option')].find((b) => b.querySelector('.option-key').textContent.trim() === want)
  if (btn) btn.click()
})
await new Promise((r) => setTimeout(r, 400))
ok('判分后进度 1/12', (await text('.progress-ring-label')) === '1/12')

console.log(checks.join('\n'))
console.log('nodes:', nodes, 'cards:', cards)
console.log('errors:', JSON.stringify(errors))
await browser.close()
process.exit(checks.some((c) => c.startsWith('FAIL')) || errors.length ? 1 : 0)