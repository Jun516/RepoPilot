import puppeteer from 'puppeteer-core'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', args: ['--no-sandbox'] })
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })
await page.goto('https://designed-to-scale.vercel.app/', { waitUntil: 'networkidle0', timeout: 60000 })
await new Promise((r) => setTimeout(r, 2500))
await page.screenshot({ path: 'C:/Users/28894/AppData/Local/Temp/rp-verify/ref-home.png' })
// advance a couple steps to see animation/panel states
const next = await page.$('button[description], .next, button')
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')]
  const n = btns.find((b) => /下一步/.test(b.textContent))
  if (n) n.click()
})
await new Promise((r) => setTimeout(r, 1800))
await page.screenshot({ path: 'C:/Users/28894/AppData/Local/Temp/rp-verify/ref-step2.png' })
// grab computed style hints
const info = await page.evaluate(() => {
  const cs = getComputedStyle(document.body)
  return { bg: cs.backgroundColor, color: cs.color, font: cs.fontFamily }
})
console.log(JSON.stringify(info))
await browser.close()