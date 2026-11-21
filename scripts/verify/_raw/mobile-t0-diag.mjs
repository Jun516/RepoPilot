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
const info = await page.evaluate(() => {
  const track = document.querySelector('.step-track')
  const tl = document.querySelector('.step-timeline')
  const mv = document.querySelector('.map-view')
  const cs = (el) => { const s = getComputedStyle(el); return { overflowX: s.overflowX, width: s.width, pos: s.position, left: s.left, right: s.right, transform: s.transform } }
  const w = window.innerWidth
  const wide = []
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect()
    if (r.right > w + 1 && r.width > 0) {
      let clipped = false, p = el.parentElement
      while (p) { const s = getComputedStyle(p); if (s.overflowX !== 'visible' || s.overflow !== 'visible') { clipped = true; break } p = p.parentElement }
      if (!clipped) wide.push({ tag: el.tagName, cls: String(el.className).slice(0, 70), right: Math.round(r.right) })
    }
  }
  return { scrollW: document.documentElement.scrollWidth, track: cs(track), tl: cs(tl), mv: cs(mv), unclipped: wide.slice(0, 20) }
})
console.log(JSON.stringify(info, null, 1))
await browser.close()