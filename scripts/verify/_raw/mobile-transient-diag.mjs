import puppeteer from 'puppeteer-core'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', args: ['--no-sandbox'] })
const page = await browser.newPage()
await page.setViewport({ width: 390, height: 844 })
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle0' })
await page.waitForSelector('.module-node')
for (const b of await page.$$('.mode-btn')) {
  if ((await b.evaluate((el) => el.textContent)).includes('学习路径')) { await b.click(); break }
}
await page.waitForSelector('.tour-panel')
const snap = () => page.evaluate(() => {
  const w = window.innerWidth
  const out = []
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('.react-flow')) continue
    const r = el.getBoundingClientRect()
    if (r.width === 0) continue
    if (r.right > w + 1 || r.left < -1) out.push({ tag: el.tagName, cls: String(el.className).slice(0, 90), left: Math.round(r.left), right: Math.round(r.right) })
  }
  return { scrollW: document.documentElement.scrollWidth, out: out.slice(0, 15) }
})
console.log('t0', JSON.stringify(await snap()))
await new Promise((r) => setTimeout(r, 300))
console.log('t300', JSON.stringify(await snap()))
await new Promise((r) => setTimeout(r, 900))
console.log('t1200', JSON.stringify(await snap()))
await browser.close()