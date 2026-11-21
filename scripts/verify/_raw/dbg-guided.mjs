import puppeteer from 'puppeteer-core'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', args: ['--no-sandbox'] })
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })
const errors = []
page.on('pageerror', (e) => errors.push('PAGEERROR ' + String(e)))
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()) })
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle0' })
await page.waitForSelector('.react-flow__node-module')
await new Promise((r) => setTimeout(r, 600))
console.log('mode-btn count', await page.$$eval('.mode-btn', (e) => e.length))
await page.click('.mode-btn')
await new Promise((r) => setTimeout(r, 1200))
console.log('after click: tour-panel', await page.$$eval('.tour-panel', (e) => e.length), 'timeline', await page.$$eval('.step-timeline', (e) => e.length), 'mode-btn-on', await page.$$eval('.mode-btn.on', (e) => e.length))
console.log('map-view class', await page.$eval('.map-view', (e) => e.className).catch(() => 'none'))
console.log('errors', JSON.stringify(errors, null, 2))
await page.screenshot({ path: 'C:/Users/28894/AppData/Local/Temp/rp-verify/dbg-guided.png' })
await browser.close()