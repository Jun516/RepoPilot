// QCA 真实工件冒烟（默认仓库 zustand）：徽标 / 节点数 / 挑战数 / 判分进度。
// 断言基准：docs/PROGRESS.md V0.2 §6（浏览器实测 6/6），数量改为读真实 pack，不写死。
import { launch, newPage, gotoApp, createReporter, fetchPack, fetchKey, answerCorrectly, clickTab, ensureServer, sleep, shot } from './lib.mjs'

const server = await ensureServer()
const browser = await launch()
const r = createReporter('qca-check')
try {
  const pack = await fetchPack('zustand')
  const key = await fetchKey('zustand')
  const { page, errors } = await newPage(browser)
  await gotoApp(page)
  const text = (s) => page.$eval(s, (el) => el.textContent.trim()).catch(() => null)

  r.ok('HUD 标题 zustand', (await text('.hud-title h2')) === `${pack.repo.name} 学习地图`)
  r.ok('徽标 QCA 生成', (await text('.fixture-badge'))?.includes('QCA 生成'))
  const nodes = await page.$$eval('.react-flow__node-module', (els) => els.length)
  r.ok(`地图模块节点 = ${pack.modules.length}`, nodes === pack.modules.length, `got ${nodes}`)

  await clickTab(page, '学习挑战')
  await page.waitForSelector('.challenge-card')
  const cards = await page.$$eval('.challenge-card', (els) => els.length)
  r.ok(`挑战题数 = ${pack.challenges.length}`, cards === pack.challenges.length, `got ${cards}`)
  r.ok(`进度环 0/${cards}`, (await text('.progress-ring-label')) === `0/${cards}`)

  const first = pack.challenges[0]
  await answerCorrectly(page, first, key[first.id])
  await sleep(400)
  r.ok(`判分后进度 1/${cards}`, (await text('.progress-ring-label')) === `1/${cards}`)
  r.ok('无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '))
  await shot(page, 'qca-check')
} finally {
  await browser.close()
  await server.stop()
}
r.finish()