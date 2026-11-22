// L3 开放题（open）UI 与判分接口专项回归。
// mock 题在前端本地 web/src/lib/openChallenges.ts（fixture:true，每仓库 2 道），默认收起；
// 本脚本验证：展开/收起、作答→提交→参考答案对照→自评/待评、证据联动、筛选、视图切换与换仓库的状态语义，
// 以及 open 卡与真实 choice/judge 断言面（.challenge-card / .verdict / 进度环）完全隔离。
// 桌面 23 项 + 移动 4 项 = 27 项；控制台错误必须为 0。
import { launch, newPage, gotoApp, createReporter, fetchPack, fetchIndex, switchRepo, clickTab, ensureServer, sleep, shot } from './lib.mjs'

const OPEN_PER_REPO = 2 // 与 openChallenges.ts 的 mock 数量保持一致（每仓库 2 道）

const server = await ensureServer()
const browser = await launch()
const r = createReporter('open-challenge-check')
try {
  const index = await fetchIndex()
  const pack = await fetchPack('zustand')
  const { page, errors } = await newPage(browser, 1440, 900)
  await gotoApp(page)
  await clickTab(page, '学习挑战')
  await page.waitForSelector('.challenge-card')

  const openCount = () => page.$$eval('.open-challenge-card', (els) => els.length)
  const realCount = () => page.$$eval('.challenge-card', (els) => els.length)
  const clickToggle = () => page.click('.open-fixture-toggle')
  const clickFilter = (name) => page.evaluate((n) => {
    const pills = [...document.querySelectorAll('.filter-pill')]
    const pill = n === 'all' ? pills[0] : pills.find((b) => b.textContent.includes(n))
    if (!pill) throw new Error(`找不到筛选 pill：${n}`)
    pill.click()
  }, name)
  const firstOpen = (sel) => page.evaluate((s) => {
    const card = document.querySelector('.open-challenge-card')
    if (!card) throw new Error('找不到 open 题卡')
    const el = card.querySelector(s)
    if (!el) throw new Error(`open 题卡内找不到 ${s}`)
    el.click()
  }, sel)

  // ---- 默认收起，不污染真实题断言面 ----
  r.ok('默认收起：无 open 题卡', (await openCount()) === 0)
  r.ok('fixture 开关存在', !!(await page.$('.open-fixture-toggle')))
  r.ok(`真实题数 = ${pack.challenges.length}`, (await realCount()) === pack.challenges.length)

  // ---- 展开 ----
  await clickToggle()
  await page.waitForSelector('.open-challenge-card')
  await sleep(450)
  r.ok(`展开后 open 题卡 = ${OPEN_PER_REPO}`, (await openCount()) === OPEN_PER_REPO, `got ${await openCount()}`)
  const tags = await page.$$eval('.open-challenge-card .open-fixture-tag', (els) => els.length)
  r.ok('每张 open 卡带 fixture 标注', tags === OPEN_PER_REPO, `got ${tags}`)
  r.ok('真实题数不受展开影响', (await realCount()) === pack.challenges.length)
  r.ok('进度环不计 open 题', (await page.$eval('.progress-ring-label', (e) => e.textContent.trim())) === `0/${pack.challenges.length}`)

  // ---- 作答 → 提交 → 待评 ----
  r.ok('空输入时提交按钮禁用', await page.$eval('.open-challenge-card .open-actions .btn-primary', (b) => b.disabled))
  await page.type('.open-challenge-card .open-input', '默认浅合并让部分字段更新不必展开旧状态；改成替换会丢字段。')
  await firstOpen('.open-actions .btn-primary')
  await sleep(500)
  r.ok('提交后出现参考答案对照区', !!(await page.$('.open-challenge-card .open-reference')))
  r.ok('待评态文案', (await page.$eval('.open-challenge-card .open-status', (e) => e.textContent.trim())) === '待评')
  const noFake = await page.evaluate(() => {
    const card = document.querySelector('.open-challenge-card')
    return !card.querySelector('.verdict') && !card.textContent.includes('回答正确') && !card.textContent.includes('回答错误')
      && card.textContent.includes('不做本地自动判分') && card.querySelector('.open-input').disabled
  })
  r.ok('无自动判分伪装（无对错判定、输入锁定、明示不自动判分）', noFake)
  const assessBtns = await page.$$eval('.open-challenge-card .open-assess-btn', (els) => els.length)
  r.ok('待评态给出两个自评按钮', assessBtns === 2, `got ${assessBtns}`)

  // ---- 自评 → 重新作答 ----
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.open-challenge-card .open-assess-btn')].find((b) => b.textContent.includes('已掌握'))
    btn.click()
  })
  await sleep(350)
  const assessed = await page.evaluate(() => {
    const card = document.querySelector('.open-challenge-card')
    return card.classList.contains('assessed') && card.querySelector('.open-status').textContent.trim() === '自评 · 已掌握'
  })
  r.ok('自评后状态 = 自评 · 已掌握', assessed)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.open-challenge-card .open-actions button')].find((b) => b.textContent.includes('重新作答'))
    btn.click()
  })
  await sleep(450)
  const backToInput = await page.evaluate(() => {
    const card = document.querySelector('.open-challenge-card')
    return !card.querySelector('.open-reference') && !card.querySelector('.open-input').disabled
  })
  r.ok('重新作答回到输入态', backToInput)

  // ---- 证据联动 + 视图切换保留状态 ----
  await firstOpen('.open-actions .btn-primary') // 草稿仍在，直接再提交
  await sleep(500)
  await firstOpen('.open-reference .cite-chip')
  await sleep(900)
  r.ok('open 题证据 chip 跳转源码视图', (await page.$$eval('.code-line', (els) => els.length)) > 10)
  await clickTab(page, '学习挑战')
  await sleep(500)
  r.ok('视图切换后提交状态保留', !!(await page.$('.open-challenge-card .open-reference')))

  // ---- 模块筛选 ----
  const openModuleNames = await page.$$eval('.open-challenge-card .challenge-module', (els) => els.map((e) => e.textContent.trim()))
  await clickFilter(openModuleNames[0])
  await sleep(450)
  r.ok('筛选到 open 题所属模块：只剩该模块 open 卡', (await openCount()) === 1, `got ${await openCount()}`)
  const counts = new Map()
  for (const c of pack.challenges) counts.set(c.moduleId, (counts.get(c.moduleId) ?? 0) + 1)
  const noOpenModule = pack.modules.find((m) => counts.has(m.id) && !openModuleNames.includes(m.name))
  await clickFilter(noOpenModule.name)
  await sleep(450)
  r.ok('筛选到无 open 题模块：open 卡为 0', (await openCount()) === 0)
  await clickFilter('all')
  await sleep(450)
  r.ok('回到全部：open 卡恢复', (await openCount()) === OPEN_PER_REPO)

  // ---- 收起/展开与换仓库 ----
  await clickToggle()
  await sleep(400)
  r.ok('收起后 open 卡移除', (await openCount()) === 0)
  await clickToggle()
  await page.waitForSelector('.open-challenge-card')
  await sleep(450)
  r.ok('再展开：作答状态保留', !!(await page.$('.open-challenge-card .open-reference')))
  const httpie = index.repos.find((x) => x.id === 'httpie')
  await switchRepo(page, 'httpie', httpie.github)
  await clickTab(page, '学习挑战')
  await page.waitForSelector('.open-challenge-card')
  await sleep(450)
  const afterSwitch = await page.evaluate(() => ({
    open: document.querySelectorAll('.open-challenge-card').length,
    submitted: document.querySelectorAll('.open-challenge-card .open-reference').length,
  }))
  r.ok('换仓库：open 作答重置且新仓库 mock 就位', afterSwitch.open === OPEN_PER_REPO && afterSwitch.submitted === 0, JSON.stringify(afterSwitch))
  r.ok('无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '))
  await shot(page, 'open-challenge-desktop')
  await page.close()

  // ---- 移动 390×844 ----
  const m = await newPage(browser, 390, 844)
  await gotoApp(m.page)
  await clickTab(m.page, '学习挑战')
  await m.page.waitForSelector('.challenge-card')
  await m.page.click('.open-fixture-toggle')
  await m.page.waitForSelector('.open-challenge-card')
  await sleep(450)
  r.ok('移动端 open 卡展开', (await m.page.$$eval('.open-challenge-card', (els) => els.length)) === OPEN_PER_REPO)
  const overflow = await m.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  r.ok('移动端无横向溢出', overflow <= 1, `${overflow}px`)
  await m.page.type('.open-challenge-card .open-input', '移动端作答测试。')
  await m.page.evaluate(() => document.querySelector('.open-challenge-card .open-actions .btn-primary').click())
  await sleep(500)
  r.ok('移动端提交后出现参考答案区', !!(await m.page.$('.open-challenge-card .open-reference')))
  r.ok('移动端无控制台错误', m.errors.length === 0, m.errors.slice(0, 3).join(' | '))
  await shot(m.page, 'open-challenge-mobile')
  await m.page.close()
} finally {
  await browser.close()
  await server.stop()
}
r.finish()