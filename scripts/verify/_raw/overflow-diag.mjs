import puppeteer from 'puppeteer-core'
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: 'new', args: ['--no-sandbox'] })
const page = await browser.newPage()
await page.setViewport({ width: 390, height: 844 })
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle0' })
await page.waitForSelector('.hud-title h2')
const info = await page.evaluate(() => {
  const wide = []
  for (const el of document.querySelectorAll('*')) {
    const r = el.getBoundingClientRect()
    if (r.right > window.innerWidth + 1 || r.left < -1) {
      wide.push({ tag: el.tagName, cls: String(el.className).slice(0, 40), left: Math.round(r.left), right: Math.round(r.right) })
    }
  }
  const tb = document.querySelector('.topbar')
  return { scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, topbarScroll: tb?.scrollWidth, topbarClient: tb?.clientWidth, wide: wide.slice(0, 12) }
})
console.log(JSON.stringify(info, null, 1))
await browser.close()
