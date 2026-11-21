import puppeteer from 'puppeteer-core'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const BASE = 'http://127.0.0.1:5173'
const REPOS = process.argv.slice(2).length ? process.argv.slice(2) : ['zustand', 'httpie', 'fastify']

const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', args: ['--no-sandbox', '--window-size=1440,900'] })
const results = []
const ok = (repo, n, c, extra = '') => results.push(`${c ? 'PASS' : 'FAIL'} [${repo}] ${n}${extra ? ' → ' + extra : ''}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function newPage(width, height) {
  const page = await browser.newPage()
  await page.setViewport({ width, height })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  return { page, errors }
}

async function switchTo(page, id) {
  await page.select('.repo-switch', id)
  await page.waitForFunction(
    (name) => document.querySelector('.repo-badge a')?.textContent.includes(name),
    { timeout: 20000 }, id === 'httpie' ? 'cli' : id,
  )
  await sleep(900)
}

for (const id of REPOS) {
  const pack = await (await fetch(`${BASE}/data/${id}/pack.json`)).json()
  const key = await (await fetch(`${BASE}/data/${id}/answer-key.json`)).json()
  const { page, errors } = await newPage(1440, 900)
  await page.goto(BASE, { waitUntil: 'networkidle0' })
  await page.waitForSelector('.module-node', { timeout: 20000 })
  if (id !== 'zustand') await switchTo(page, id)

  ok(id, 'QCA 徽标', (await page.$eval('.fixture-badge', (e) => e.textContent)).includes('QCA 生成'))
  const nodes = await page.$$eval('.module-node', (els) => els.length)
  ok(id, `地图模块节点 = ${pack.modules.length}`, nodes === pack.modules.length, `got ${nodes}`)

  // guided tour consumes learningPath
  for (const b of await page.$$('.mode-btn')) {
    if ((await b.evaluate((el) => el.textContent)).includes('学习路径')) { await b.click(); break }
  }
  await page.waitForSelector('.tour-panel', { timeout: 10000 })
  const steps = await page.$$eval('.step-item', (els) => els.length)
  ok(id, `导览步数 = learningPath(${pack.learningPath?.steps?.length})`, steps === pack.learningPath?.steps?.length, `got ${steps}`)
  const firstTitle = await page.$eval('.tour-panel h2, .tour-panel .panel-title', (e) => e.textContent.trim()).catch(() => '')
  const firstModule = pack.modules.find((m) => m.id === pack.learningPath.steps[0].moduleId)
  ok(id, '首步 = learningPath 首模块', firstTitle === firstModule.name, `${firstTitle} vs ${firstModule.name}`)
  // relation rows match step relationEdgeIds count
  const relRows = await page.$$eval('.relation-row', (els) => els.length).catch(() => 0)
  ok(id, '协作关系行 = 首步关系边数', relRows === pack.learningPath.steps[0].relationEdgeIds.length, `${relRows}`)
  // exit tour
  for (const b of await page.$$('.mode-btn')) {
    if ((await b.evaluate((el) => el.textContent)).includes('自由探索')) { await b.click(); break }
  }
  await sleep(400)

  // challenges
  await page.click('.tab:nth-child(3)')
  await page.waitForSelector('.challenge-card', { timeout: 10000 })
  const cards = await page.$$eval('.challenge-card', (els) => els.length)
  ok(id, `挑战题数 = ${pack.challenges.length} (≥8)`, cards === pack.challenges.length && cards >= 8, `got ${cards}`)
  ok(id, '公开工件不含答案', !('answer' in pack.challenges[0]))
  // answer first card correctly
  const first = pack.challenges[0]
  await page.evaluate((chId, answer, type) => {
    const card = [...document.querySelectorAll('.challenge-card')].find((c) => c.querySelector('.challenge-type.mono')?.textContent.trim() === chId.toUpperCase())
    const btn = [...card.querySelectorAll('.option')].find((b) => {
      const k = b.querySelector('.option-key').textContent.trim()
      return type === 'judge' ? k === (answer === 'true' ? '✓' : '✗') : k === answer
    })
    btn.click()
  }, first.id, key[first.id].answer, first.type)
  await sleep(500)
  const ring = await page.$eval('.progress-ring-label', (e) => e.textContent.trim())
  ok(id, '判分后进度 1/N', ring === `1/${cards}`, ring)
  const verdictGood = await page.$('.challenge-card.correct .verdict.good')
  ok(id, '正确判定 + 证据区', !!verdictGood)
  // evidence jump to source
  await page.click('.challenge-card.correct .verdict .cite-chip')
  await sleep(900)
  const srcVisible = await page.evaluate(() => !!document.querySelector('.source-view, [class*=source-]'))
  ok(id, '证据跳转源码视图', srcVisible)
  ok(id, '无控制台错误', errors.length === 0, errors.slice(0, 2).join(' | '))
  await page.screenshot({ path: `C:/Users/28894/AppData/Local/Temp/rp-verify/final-${id}.png` })
  await page.close()

  // mobile
  const m = await newPage(390, 844)
  await m.page.goto(BASE, { waitUntil: 'networkidle0' })
  await m.page.waitForSelector('.module-node', { timeout: 20000 })
  if (id !== 'zustand') await switchTo(m.page, id)
  for (const b of await m.page.$$('.mode-btn')) {
    if ((await b.evaluate((el) => el.textContent)).includes('学习路径')) { await b.click(); break }
  }
  await m.page.waitForSelector('.tour-panel', { timeout: 10000 })
  const overflow = await m.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  ok(id, '移动端无横向溢出', overflow <= 1, `${overflow}px`)
  const tlVisible = await m.page.$eval('.step-timeline', (e) => e.getBoundingClientRect().height > 0).catch(() => false)
  ok(id, '移动端时间轴可见', tlVisible)
  ok(id, '移动端无控制台错误', m.errors.length === 0, m.errors.slice(0, 2).join(' | '))
  await m.page.screenshot({ path: `C:/Users/28894/AppData/Local/Temp/rp-verify/final-${id}-mobile.png` })
  await m.page.close()
}

console.log(results.join('\n'))
const pass = results.filter((r) => r.startsWith('PASS')).length
console.log(`\n${pass}/${results.length} passed`)
await browser.close()
process.exit(pass === results.length ? 0 : 1)