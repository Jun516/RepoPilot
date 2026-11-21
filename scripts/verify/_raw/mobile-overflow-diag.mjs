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
await new Promise((r) => setTimeout(r, 1200))
const info = await page.evaluate(() => {
  const out = []
  const w = window.innerWidth
  for (const el of document.querySelectorAll('*')) {
    const r = el.getBoundingClientRect()
    if (r.width === 0) continue
    if (r.right > w + 1 || r.left < -1) {
      out.push({ tag: el.tagName, cls: String(el.className).slice(0, 80), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) })
    }
  }
  return { scrollW: document.documentElement.scrollWidth, innerW: w, bodyScrollW: document.body.scrollWidth, out: out.slice(0, 40) }
})
console.log(JSON.stringify(info, null, 1))
await page.screenshot({ path: 'C:/Users/28894/AppData/Local/Temp/rp-verify/mobile-overflow.png' })
await browser.close()