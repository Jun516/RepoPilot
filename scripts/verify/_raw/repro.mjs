import puppeteer from 'puppeteer-core'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const URL = 'http://127.0.0.1:5173/'

const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', args: ['--no-sandbox', '--window-size=1440,900'] })
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })
const errors = []
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`) })
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))

const snap = async (label) => {
  const s = await page.evaluate(() => {
    const views = [...document.querySelectorAll('.app-body .view')].map((el) => {
      const cs = getComputedStyle(el)
      return { cls: el.className, opacity: cs.opacity, transform: cs.transform, h: el.getBoundingClientRect().height, kids: el.children.length, html: el.innerHTML.length }
    })
    return { views, mapNodes: document.querySelectorAll('.module-node').length, fileTree: !!document.querySelector('.file-tree'), cards: document.querySelectorAll('.challenge-card').length }
  })
  console.log(label, JSON.stringify(s))
  return s
}

const clickTab = async (name) => {
  await page.evaluate((n) => {
    const btn = [...document.querySelectorAll('.tab')].find((b) => b.textContent.includes(n))
    btn.click()
  }, name)
}

await page.goto(URL, { waitUntil: 'networkidle0' })
await page.waitForSelector('.module-node')

// case 1: filter then switch IMMEDIATELY (mid layout spring)
await clickTab('学习挑战')
await page.waitForSelector('.challenge-card')
await page.evaluate(() => { [...document.querySelectorAll('.filter-pill')].find((b) => b.textContent.includes('Vanilla')).click() })
await new Promise((r) => setTimeout(r, 120))
await clickTab('学习地图')
await new Promise((r) => setTimeout(r, 900))
await snap('case1-immediate-map:')
await page.screenshot({ path: 'repro-1-map.png' })
await clickTab('源码浏览')
await new Promise((r) => setTimeout(r, 900))
await snap('case1-then-source:')
await page.screenshot({ path: 'repro-2-source.png' })

// case 2: filter, let spring settle, then switch
await page.goto(URL, { waitUntil: 'networkidle0' })
await page.waitForSelector('.module-node')
await clickTab('学习挑战')
await page.waitForSelector('.challenge-card')
await page.evaluate(() => { [...document.querySelectorAll('.filter-pill')].find((b) => b.textContent.includes('persist')).click() })
await new Promise((r) => setTimeout(r, 1500))
await snap('case2-settled-challenges:')
await clickTab('学习地图')
await new Promise((r) => setTimeout(r, 900))
await snap('case2-settled-map:')
await page.screenshot({ path: 'repro-3-settled-map.png' })

// case 3: no filter change, direct switch (control)
await page.goto(URL, { waitUntil: 'networkidle0' })
await page.waitForSelector('.module-node')
await clickTab('学习挑战')
await page.waitForSelector('.challenge-card')
await new Promise((r) => setTimeout(r, 600))
await clickTab('学习地图')
await new Promise((r) => setTimeout(r, 900))
await snap('case3-control-map:')

console.log('errors:', JSON.stringify(errors, null, 2))
await browser.close()