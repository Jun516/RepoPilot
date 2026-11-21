// 仓库切换专项：HUD/徽标/进度重置/repo-badge/移动端。基准 docs/PROGRESS.md V0.2 §3（13/13）。
// 原脚本用临时第二仓库 testrepo（验证后已清理）且 zustand 当时为 fixture；
// 现改为真实仓库对 zustand↔httpie（两者均 QCA），断言语义不变、数量不减。
import { launch, newPage, gotoApp, createReporter, fetchIndex, fetchPack, fetchKey, switchRepo, clickTab, answerCorrectly, ensureServer, sleep, shot } from './lib.mjs'

const server = await ensureServer()
const browser = await launch()
const r = createReporter('repo-switch')
try {
  const index = await fetchIndex()
  const A = index.repos[0].id            // zustand
  const B = index.repos[1].id            // httpie
  const metaA = index.repos[0], metaB = index.repos[1]
  const packA = await fetchPack(A), packB = await fetchPack(B)
  const keyA = await fetchKey(A)
  const nA = packA.challenges.length, nB = packB.challenges.length

  const { page, errors } = await newPage(browser, 1440, 900)
  const text = (s) => page.$eval(s, (el) => el.textContent.trim()).catch(() => null)
  await gotoApp(page)

  r.ok(`初始 HUD 标题 ${A}`, (await text('.hud-title h2')) === `${packA.repo.name} 学习地图`)
  r.ok('初始徽标 QCA', (await text('.fixture-badge'))?.includes('QCA 生成'))
  const optCount = await page.$$eval('.repo-switch option', (els) => els.length)
  r.ok(`切换器出现（${index.repos.length} 仓库）`, optCount === index.repos.length, `got ${optCount}`)

  // 答对一题，验证切换后进度重置
  await clickTab(page, '学习挑战')
  await page.waitForSelector('.challenge-card')
  await answerCorrectly(page, packA.challenges[0], keyA[packA.challenges[0].id])
  await sleep(400)
  r.ok(`切换前进度 1/${nA}`, (await text('.progress-ring-label')) === `1/${nA}`)

  await switchRepo(page, B, metaB.github)
  r.ok(`切换后 HUD 标题 ${B}`, (await text('.hud-title h2')) === `${packB.repo.name} 学习地图`)
  r.ok('切换后徽标 QCA', (await text('.fixture-badge'))?.includes('QCA 生成'))
  r.ok('切换后回到地图视图', (await page.$('.map-hud')) !== null)
  r.ok(`切换后进度重置 0/${nB}`, (await text('.progress-ring-label')) === `0/${nB}`)
  r.ok(`repo-badge 更新 = ${metaB.github}`, (await text('.repo-badge a')) === metaB.github)

  await switchRepo(page, A, metaA.github)
  r.ok(`切回 ${A} 标题`, (await text('.hud-title h2')) === `${packA.repo.name} 学习地图`)
  r.ok(`切回 ${A} 徽标 QCA`, (await text('.fixture-badge'))?.includes('QCA 生成'))
  r.ok(`切回 ${A} 进度重置 0/${nA}`, (await text('.progress-ring-label')) === `0/${nA}`)
  await shot(page, 'repo-switch-back')

  // 移动端切换器可见 + 无溢出
  await page.setViewport({ width: 390, height: 844 })
  await sleep(300)
  r.ok('移动端切换器可见', await page.$eval('.repo-switch', (el) => getComputedStyle(el).display !== 'none'))
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  r.ok('移动端无横向溢出', !overflow)
  r.ok('无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '))
  await shot(page, 'repo-switch-mobile')
} finally {
  await browser.close()
  await server.stop()
}
r.finish()