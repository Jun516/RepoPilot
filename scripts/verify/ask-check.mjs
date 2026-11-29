// L10 · 问答面板 + mock SSE 回归（J1–J6，TASKS.md L10 判据逐条断言）。
// L11 追加 J7–J10（引用零伪造 / 渲染 / 联动全等 / 切仓库降级），既有 J1–J6 断言零改动。
// 运行：node scripts/verify/ask-check.mjs
// 生命周期自管：先 npm run build（保证 dist 为当前源码），再起 vite preview（4173）与 mock（8787）。
// 为什么用 preview 而不是 dev：vite dev 的 HMR 客户端在 WebSocket 非正常关闭后会 ping→location.reload()，
// J2 的掐断必然触发该路径，把 AskView 的内存会话整页清空，判据无法成立。
// preview 无 HMR，且 http://127.0.0.1:4173 本就在 mock CORS 白名单内（契约预留）。
//
// J2 断流手段（2026-11-26 裁定①第三版）：流中途 stopMock() 杀 mock 进程 → startMock() 重启。
//   真实故障语义、纯测试侧编排、零钩子；禁止给 mock 加断流端点/参数、禁止把 EventSource 挂 window、
//   禁止手动 new 第二个 EventSource。浏览器原生重连并携带 Last-Event-ID。
//   四条判据各自单独成条：
//     1) 掐断瞬间「页面已派发帧数」K ∈ [1,11]，K 由 DOM 文本长度反推（每帧字符数固定）；
//        等式基准是页面派发数，不是 mock 写入数（内核缓冲会让写入数偏大）。
//     2) 重启后新实例记录的首个 Last-Event-ID === K。
//     3) 旧实例掐断前 promptsReceived === 1；新实例 promptsReceived === 0 且 reconnects >= 1
//        （进程重启清零 /stats，续传不得被计成新 prompt，比原版更强）。
//     4) 终态文本与 12 帧拼接全等、DOM 恰 1 user + 1 assistant、该阶段 navCount 不变（零 reload）。
//   观测来自 mock /stats 的只读扩展字段 firstReconnectLastEventId（裁定授权）。
//   若 15s 内仍观察不到 reconnects >= 1 → 打印原始输出后停下报备，不自行降级。
//   AskView 错误门控唯一条件 = 是否已派发过 ≥1 帧：已派发则不 close、让原生重连跑完（J2）；
//   从未派发则 close 并进入错误态（J4）。两者不再互斥。
//
// console 断言（2026-11-26 裁定②，闭集豁免）：
//   pageerror 全程 === 0，不豁免；
//   console error 仅豁免 location().url 的 origin 精确等于 http://127.0.0.1:8787 的浏览器网络日志，
//   且豁免只在 J4（mock 未启动）与 J2（测试主动掐断）两个故意制造失败的阶段生效；
//   其余阶段任何 mock-origin console error 一律判红；应用自身 console.error（页面 origin）永不豁免。
//
// J5 主判据 = 闭集：web/src 与 scripts/mock-sse.mjs 中所有 http(s) URL 主机名 ⊆ {127.0.0.1, localhost}。
//   提取前剔除引号包裹的 data: URI（内联 SVG 的 xmlns 命名空间常量不是网络端点）；
//   动态模板串 http://${...} 不是字面量 URL，不参与闭集；真实模型域名黑名单只作第二道。
//   R5 精确豁免：仅 web/src/components/AgentSettings.tsx 中完整等于 https://your-provider/v1 的占位符跳过（非请求目标）。
// 12 帧固定脚本与固定引用表唯一事实来源 = scripts/mock-sse.mjs 导出的 FRAMES / CITATIONS。
// 4173 / 8787 若已被外部进程占用则直接报错退出。
import { spawn, spawnSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { ROOT, launch, newPage, clickTab, createReporter, enterTour, exitTour, gotoApp, sleep, shot, switchRepo } from './lib.mjs'
import { FRAMES, CITATIONS } from '../mock-sse.mjs'
import { checkCitation } from '../../packages/evidence/src/index.ts'

const FULL_TEXT = FRAMES.join('')
const MOCK = 'http://127.0.0.1:8787'
const MOCK_ORIGIN = 'http://127.0.0.1:8787'
const APP = 'http://127.0.0.1:4173'
const r = createReporter('ask-check')

// ---------- 进程生命周期 ----------
function killTree(child) {
  if (!child || child.exitCode !== null) return
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  else child.kill('SIGTERM')
}
async function probe(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1500) })
    return res.ok
  } catch { return false }
}
const mockUp = () => probe(`${MOCK}/stats`)
const getStats = async () => (await fetch(`${MOCK}/stats`)).json()

let mock = null
async function startMock() {
  mock = spawn(process.execPath, [path.join(ROOT, 'scripts', 'mock-sse.mjs')], {
    cwd: ROOT, stdio: 'ignore', windowsHide: true,
  })
  const deadline = Date.now() + 10000
  while (Date.now() < deadline) {
    if (mock.exitCode !== null) throw new Error('mock-sse 启动失败（进程提前退出）')
    if (await mockUp()) return
    await sleep(200)
  }
  throw new Error('mock-sse 10s 内未就绪')
}
async function stopMock() {
  killTree(mock)
  mock = null
  const deadline = Date.now() + 5000
  while (Date.now() < deadline) {
    if (!(await mockUp())) return
    await sleep(200)
  }
  throw new Error('mock-sse 5s 内未退出')
}

let preview = null
async function buildWeb() {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  const code = await new Promise((resolve, reject) => {
    const child = spawn(npm, ['run', 'build', '--workspace=@repopilot/web'], {
      cwd: ROOT, stdio: 'ignore', windowsHide: true, shell: process.platform === 'win32',
      // F4：mock 改为构建期开关；本回归仍以 mock 契约跑，注入开关保持 60 断言前提不变。
      env: { ...process.env, VITE_ASK_MOCK: '1' },
    })
    const timer = setTimeout(() => { killTree(child); reject(new Error('web build 超过 180s')) }, 180000)
    child.on('exit', (c) => { clearTimeout(timer); resolve(c) })
  })
  if (code !== 0) throw new Error(`web build 失败（exit ${code}）`)
}
async function startPreview() {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  preview = spawn(npm, ['run', 'preview', '--workspace=@repopilot/web', '--', '--host', '127.0.0.1', '--strictPort'], {
    cwd: ROOT, stdio: 'ignore', windowsHide: true, shell: process.platform === 'win32',
  })
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    if (preview.exitCode !== null) throw new Error('vite preview 启动失败（进程提前退出）')
    if (await probe(`${APP}/data/index.json`)) return
    await sleep(300)
  }
  throw new Error('vite preview 30s 内未就绪')
}

// ---------- console / pageerror 收集（裁定②闭集豁免） ----------
function attachCollector(page) {
  const c = { pageErrors: [], consoleErrors: [], phase: 'init' }
  page.on('pageerror', (e) => c.pageErrors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const url = m.location()?.url ?? ''
    let origin = ''
    try { origin = new URL(url).origin } catch { /* 无 location 视为不可豁免 */ }
    c.consoleErrors.push({ text: m.text(), origin, phase: c.phase })
  })
  return c
}
function consoleViolations(c) {
  return c.consoleErrors.filter((e) => !(e.origin === MOCK_ORIGIN && (e.phase === 'J4' || e.phase === 'J2')))
}
function assertClean(label, c) {
  const v = consoleViolations(c)
  const exempt = c.consoleErrors.length - v.length
  r.ok(label, c.pageErrors.length === 0 && v.length === 0,
    `pageerror=${c.pageErrors.length} 违规console=${v.length} 豁免=${exempt}` +
    (v.length ? `：${v.slice(0, 3).map((x) => `[${x.phase}] ${x.text}`).join(' | ')}` : ''))
}

// ---------- 页面操作 ----------
const openAsk = async (page) => {
  await clickTab(page, '问答')
  await page.waitForSelector('.ask-view', { timeout: 10000 })
}
const lastAssistant = (page) => page.evaluate(() => {
  const els = [...document.querySelectorAll('.ask-msg.assistant')]
  const last = els[els.length - 1]
  return {
    text: last?.querySelector('.ask-msg-text')?.textContent ?? '',
    status: last?.getAttribute('data-status') ?? '',
    count: els.length,
  }
})
const msgCounts = (page) => page.evaluate(() => ({
  user: document.querySelectorAll('.ask-msg.user').length,
  assistant: document.querySelectorAll('.ask-msg.assistant').length,
}))
async function ask(page, text) {
  await page.waitForSelector('.ask-input-field', { timeout: 10000 })
  await page.evaluate((t) => {
    const input = document.querySelector('.ask-input-field')
    input.value = t
    document.querySelector('.ask-send-btn').click()
  }, text)
}
async function newSession(page) {
  await page.evaluate(() => document.querySelector('.ask-new-btn').click())
  await page.waitForFunction(() => !document.querySelector('.ask-msg'), { timeout: 5000 })
}
const activeSessionId = (page) => page.$eval('.ask-session-item.active', (el) => el.getAttribute('data-session-id'))
const switchSession = (page, id) => page.evaluate((sid) => {
  const btn = document.querySelector(`.ask-session-item[data-session-id="${sid}"]`)
  if (!btn) throw new Error(`找不到会话 ${sid}`)
  btn.click()
}, id)
const waitDone = (page, timeout = 20000) => page.waitForFunction(() => {
  const els = [...document.querySelectorAll('.ask-msg.assistant')]
  return els[els.length - 1]?.getAttribute('data-status') === 'done'
}, { timeout })

// ---------- J5 静态扫描 ----------
function walkFiles(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) out.push(...walkFiles(p))
    else if (st.isFile()) out.push(p)
  }
  return out
}
function scanUrls() {
  const files = [...walkFiles(path.join(ROOT, 'web', 'src')), path.join(ROOT, 'scripts', 'mock-sse.mjs')]
  const allowed = new Set(['127.0.0.1', 'localhost'])
  const violations = []
  const blacklistHits = []
  let urlCount = 0
  const blacklist = /api\.openai\.com|api\.anthropic\.com|dashscope\.aliyuncs\.com|ark\.cn-beijing\.volces\.com|api\.deepseek\.com|generativelanguage\.googleapis\.com|api\.moonshot\.cn|open\.bigmodel\.cn/
  for (const f of files) {
    const raw = readFileSync(f, 'utf8')
    const rel = path.relative(ROOT, f).replace(/\\/g, '/')
    if (blacklist.test(raw)) blacklistHits.push(rel)
    const stripped = raw.replace(/(["'])data:(?:(?!\1).)*\1/g, '""')
    const urls = stripped.match(/https?:\/\/[a-zA-Z0-9][^\s"'`<>\\]*/g) ?? []
    for (const u of urls) {
      urlCount++
      const clean = u.replace(/[),.;\]}]+$/, '')
      // R5 精确豁免：BYOK 面板的纯占位符（非运行时请求目标）。仅限来源文件与完整 URL 同时精确匹配，
      // 不放宽 allowed 主机集合、不关闭 J5、不豁免任何其他 URL。
      if (rel === 'web/src/components/AgentSettings.tsx' && clean === 'https://your-provider/v1') continue
      let host = null
      try { host = new URL(clean).hostname } catch { /* 解析失败按违规记 */ }
      if (!host || !allowed.has(host)) violations.push(`${rel}: ${clean}`)
    }
  }
  return { urlCount, violations, blacklistHits, fileCount: files.length }
}

// ---------- 主流程 ----------
if (await mockUp()) {
  throw new Error('127.0.0.1:8787 已被占用（可能 npm run mock:sse 在跑）。ask-check 需要自管 mock 生命周期，请先停掉外部 mock。')
}
if (await probe(`${APP}/data/index.json`)) {
  throw new Error('127.0.0.1:4173 已被占用（可能 vite preview 在跑）。ask-check 需要自管 preview 生命周期，请先停掉外部 preview。')
}
await buildWeb()
await startPreview()
const browser = await launch()
try {
  const { page } = await newPage(browser, 1440, 900)
  const col = attachCollector(page)
  await gotoApp(page, APP)
  await openAsk(page)

  // ===== J4 · mock 未启动：错误态 + 重试按钮，不白屏 =====
  col.phase = 'J4'
  await ask(page, 'mock 未启动时的错误态验证')
  await page.waitForSelector('.ask-error', { timeout: 15000 })
  const errText = await page.$eval('.ask-error p', (el) => el.textContent ?? '')
  r.ok('J4 错误文案可见且指明连接失败', errText.includes('无法连接'), errText.slice(0, 40))
  r.ok('J4 重试按钮存在', await page.$('.ask-retry-btn') !== null)
  r.ok('J4 面板不白屏（输入框与消息仍在）', await page.evaluate(() =>
    !!document.querySelector('.ask-view') && !!document.querySelector('.ask-input-field') &&
    document.querySelectorAll('.ask-msg.user').length === 1))
  assertClean('J4 console/pageerror 闭集豁免后 = 0', col)
  await shot(page, 'ask-error-state')

  await startMock()
  await page.evaluate(() => document.querySelector('.ask-retry-btn').click())
  await waitDone(page)
  r.ok('J4 启动 mock 后重试恢复且终态全等', (await lastAssistant(page)).text === FULL_TEXT)

  // ===== J1 · 流式：中途快照严格递增 + 终态 12 帧全等 =====
  col.phase = 'J1'
  await newSession(page)
  await ask(page, '流式输出验证')
  const snaps = []
  let midShot = false
  {
    const deadline = Date.now() + 15000
    while (Date.now() < deadline) {
      const s = await lastAssistant(page)
      snaps.push(s.text.length)
      if (!midShot && s.text.length > 0 && s.text.length < FULL_TEXT.length) {
        await shot(page, 'ask-streaming-mid')
        midShot = true
      }
      if (s.status === 'done') break
      await sleep(80)
    }
  }
  const mids = snaps.filter((n) => n > 0 && n < FULL_TEXT.length)
  const distinct = mids.filter((n, i) => i === 0 || n !== mids[i - 1])
  const increasing = distinct.every((n, i) => i === 0 || n > distinct[i - 1])
  r.ok('J1 中途快照 ≥3 个且字符数严格递增', distinct.length >= 3 && increasing, `distinct=[${distinct.join(',')}]`)
  const j1 = await lastAssistant(page)
  r.ok('J1 终态 assistant 文本 === 12 帧拼接全等', j1.text === FULL_TEXT, `len ${j1.text.length}/${FULL_TEXT.length}`)
  r.ok('J1 终态 data-status = done', j1.status === 'done', j1.status)
  r.ok('J1 流式中途截图已取', midShot)
  await shot(page, 'ask-streaming-done')
  assertClean('J1 console/pageerror = 0（无豁免）', col)

  // ===== J2 · 断线重连不重发（CDP Fetch 掐断在途 /ask，重启 mock 取干净 /stats）=====
  col.phase = 'J2'
  await stopMock()
  await startMock()
  await newSession(page)

  // 手段（2026-11-26 裁定①第三版）：流中途 stopMock() 杀进程 → startMock() 重启。
  // 真实故障语义、纯测试侧编排、零钩子；不 new 第二个 EventSource、不把 ES 挂 window、不给 mock 加断流端点。
  // 等式基准 = 页面已派发帧数 K（DOM 文本长度反推），不是 mock 写入数（内核缓冲会偏大）。
  const cumLen = [0]
  for (const f of FRAMES) cumLen.push(cumLen[cumLen.length - 1] + f.length)
  let navCount = 0
  const navHandler = (f) => { if (f === page.mainFrame()) navCount++ }
  page.on('framenavigated', navHandler)

  await ask(page, '断线重连验证')
  // 等页面已派发 ≥2 帧，确保掐在流中间且 opened=true。
  await page.waitForFunction((n) => {
    const els = [...document.querySelectorAll('.ask-msg.assistant .ask-msg-text')]
    return (els[els.length - 1]?.textContent ?? '').length >= n
  }, { timeout: 10000 }, cumLen[2])
  const oldStats = await getStats()
  await stopMock()                 // 杀进程：真实断连（RST），浏览器原生重连
  await sleep(150)                 // 等连接彻底死亡，DOM 冻结
  const cutLen = (await lastAssistant(page)).text.length
  const K = cumLen.indexOf(cutLen) // 页面已派发帧数；非帧边界则 -1
  await startMock()                // 全新实例，/stats 清零

  let j2TimedOut = false
  try {
    await waitDone(page, 15000)
  } catch {
    j2TimedOut = true
  }
  page.off('framenavigated', navHandler)

  const newStats = await getStats()
  const j2 = await lastAssistant(page)
  const c2 = await msgCounts(page)
  // J2 四条判据各自单独成条（裁定①第三版）。
  r.ok('J2-1 掐断瞬间页面已派发帧数 K ∈ [1,11]', K >= 1 && K <= 11, `K=${K} cutLen=${cutLen}`)
  r.ok('J2-2 新实例首个 Last-Event-ID === K', newStats.firstReconnectLastEventId === K,
    `firstReconnectLastEventId=${newStats.firstReconnectLastEventId} vs K=${K}`)
  r.ok('J2-3a 旧实例 promptsReceived === 1（掐断前）', oldStats.promptsReceived === 1, JSON.stringify(oldStats))
  r.ok('J2-3b 新实例 promptsReceived === 0 且 reconnects >= 1（续传不计新 prompt）',
    newStats.promptsReceived === 0 && newStats.reconnects >= 1, JSON.stringify(newStats))
  r.ok('J2-4a 终态文本 === 12 帧拼接全等（无重复拼接）', j2.text === FULL_TEXT, `len ${j2.text.length}/${FULL_TEXT.length} status=${j2.status} timedOut=${j2TimedOut}`)
  r.ok('J2-4b DOM 恰 1 条 user + 1 条 assistant', c2.user === 1 && c2.assistant === 1, JSON.stringify(c2))
  r.ok('J2-4c navCount 不变（零 reload/零二次导航）', navCount === 0, `navCount=${navCount}`)
  assertClean('J2 console/pageerror 闭集豁免后 = 0', col)
  if (j2.text === FULL_TEXT) await shot(page, 'ask-reconnect-done')

  if (newStats.reconnects < 1) {
    r.finish()
    throw new Error('J2 杀进程方案 15s 内仍 reconnects=0：按 2026-11-26 裁定停下报备，不自行降级。' +
      `原始输出：oldStats=${JSON.stringify(oldStats)} newStats=${JSON.stringify(newStats)} K=${K} cutLen=${cutLen} ` +
      `DOM status=${j2.status} len=${j2.text.length} navCount=${navCount} timedOut=${j2TimedOut}`)
  }

  // ===== J3 · 迟到帧隔离：A 流式中切 B 并发问 =====
  col.phase = 'J3'
  await newSession(page)
  const sidA = await activeSessionId(page)
  await ask(page, 'A 会话问题')
  await page.waitForFunction(() => {
    const els = [...document.querySelectorAll('.ask-msg.assistant .ask-msg-text')]
    return (els[els.length - 1]?.textContent ?? '').length > 0
  }, { timeout: 10000 })
  await newSession(page)
  const sidB = await activeSessionId(page)
  r.ok('J3 A/B 为不同会话', sidA !== sidB, `${sidA} / ${sidB}`)
  await ask(page, 'B 会话问题')
  const bLens = []
  let bPrefixOk = true
  let bRenderOk = true
  let switchShot = false
  {
    const deadline = Date.now() + 15000
    while (Date.now() < deadline) {
      const s = await lastAssistant(page)
      bLens.push(s.text.length)
      if (s.text !== FULL_TEXT.slice(0, s.text.length)) bPrefixOk = false
      if (s.count !== 1) bRenderOk = false
      if (!switchShot && s.text.length > 0) {
        await shot(page, 'ask-session-switch')
        switchShot = true
      }
      if (s.status === 'done') break
      await sleep(70)
    }
  }
  const bMonotonic = bLens.every((n, i) => i === 0 || n >= bLens[i - 1])
  r.ok('J3 B 文本始终为固定脚本前缀（A 帧未串台）', bPrefixOk, `samples=${bLens.length}`)
  r.ok('J3 B 长度单调不减（只随 B 帧变化）', bMonotonic, `lens=[${bLens.join(',')}]`)
  r.ok('J3 B 流式期间仅渲染 B 会话消息', bRenderOk)
  r.ok('J3 B 终态 12 帧完整', (await lastAssistant(page)).text === FULL_TEXT)
  await switchSession(page, sidA)
  await waitDone(page)
  const j3a = await lastAssistant(page)
  const c3 = await msgCounts(page)
  r.ok('J3 回 A 后 12 帧完整（后台不丢帧）', j3a.text === FULL_TEXT, `len ${j3a.text.length}`)
  r.ok('J3 A 会话恰 1 条 user + 1 条 assistant', c3.user === 1 && c3.assistant === 1, JSON.stringify(c3))
  assertClean('J3 console/pageerror = 0（无豁免）', col)

  // ===== J5 · mock 标识 + 零伪造 =====
  col.phase = 'J5'
  const badge = await page.evaluate(() => {
    const el = document.querySelector('.ask-mock-badge')
    if (!el) return { visible: false, text: '' }
    const b = el.getBoundingClientRect()
    return { visible: b.width > 0 && b.height > 0, text: el.textContent ?? '' }
  })
  r.ok('J5 badge 可见', badge.visible)
  r.ok('J5 badge 含「mock」与「非真实模型」', badge.text.includes('mock') && badge.text.includes('非真实模型'), badge.text)
  const scan = scanUrls()
  r.ok('J5 闭集：全部 http(s) 主机名 ⊆ {127.0.0.1, localhost}', scan.violations.length === 0,
    `扫描 ${scan.fileCount} 文件 / ${scan.urlCount} URL；违规=[${scan.violations.slice(0, 5).join('；')}]`)
  r.ok('J5 第二道：真实模型域名黑名单 0 命中', scan.blacklistHits.length === 0, scan.blacklistHits.join('；'))

  // ===== J6 · 非回退 =====
  col.phase = 'J6'
  const pack = await (await fetch(`${APP}/data/zustand/pack.json`)).json()
  r.ok('J6 tab 总数 = 6（首页 + 既有 4 项 + 问答）', await page.$$eval('.tab', (els) => els.length) === 6)
  await clickTab(page, '首页')
  await page.waitForSelector('.home-view', { timeout: 10000 })
  r.ok('J6 首页可进入', await page.$('.home-view') !== null)
  await clickTab(page, '学习地图')
  await page.waitForSelector('.module-node', { timeout: 10000 })
  r.ok('J6 学习地图可切换', true)
  await clickTab(page, '动态演示')
  await page.waitForSelector('.demo-node', { timeout: 10000 })
  r.ok('J6 动态演示可进入且节点数 = pack', await page.$$eval('.demo-node', (els) => els.length) === pack.modules.length)
  await clickTab(page, '源码浏览')
  await page.waitForSelector('.source-main', { timeout: 10000 })
  r.ok('J6 源码浏览可切换', true)
  await clickTab(page, '学习挑战')
  await page.waitForSelector('.challenges-inner', { timeout: 10000 })
  r.ok('J6 学习挑战可切换', true)
  await clickTab(page, '学习地图')
  await page.waitForSelector('.module-node', { timeout: 10000 })
  await enterTour(page)
  r.ok('J6 地图导览（学习路径）仍能进入', true)
  await exitTour(page)
  await openAsk(page)
  r.ok('J6 问答 tab 往返切换后仍可用', await page.$('.ask-view') !== null)
  assertClean('J6 桌面全程 console/pageerror = 0（无豁免）', col)

  // ===== J7 · 引用零伪造：mock 固定引用表逐条过服务端真实 pack（非同义反复）=====
  col.phase = 'J7'
  const packs = {}
  for (const repo of ['zustand', 'httpie', 'fastify']) {
    packs[repo] = await (await fetch(`${APP}/data/${repo}/pack.json`)).json()
  }
  for (const repo of ['zustand', 'httpie', 'fastify']) {
    const pack = packs[repo]
    for (const [i, raw] of CITATIONS[repo].entries()) {
      const cite = { ...raw, repoVersion: pack.repo.commit }
      const issues = checkCitation(cite, `J7:${repo}#${i}`, pack)
      r.ok(`J7 ${repo} 引用 ${i + 1} 过服务端 pack 校验 0 issue`, issues.length === 0,
        `${cite.path}:${cite.startLine}-${cite.endLine}` + (issues.length ? ` → ${issues.map((x) => x.message).join('；')}` : ''))
    }
  }

  // ===== J8 · 渲染：chip 恰 2 个（DOM 实数）+ 文本含 path:startLine + 回答含「固定示例」=====
  col.phase = 'J8'
  await newSession(page)
  await ask(page, '引用渲染验证')
  await waitDone(page)
  const j8 = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.ask-msg.assistant')]
    const last = els[els.length - 1]
    const chips = [...(last?.querySelectorAll('.cite-chip') ?? [])]
    return {
      chipCount: chips.length,
      chipTexts: chips.map((c) => c.textContent ?? ''),
      chipsInText: last?.querySelectorAll('.ask-msg-text .cite-chip').length ?? 0,
      text: last?.querySelector('.ask-msg-text')?.textContent ?? '',
    }
  })
  const zc = CITATIONS.zustand
  r.ok('J8 助手消息内 citation chip 恰 2 个（DOM 实数）', j8.chipCount === 2, `count=${j8.chipCount}`)
  r.ok('J8 chip 文本含 path:startLine', zc.every((c, i) => (j8.chipTexts[i] ?? '').includes(`${c.path}:${c.startLine}`)), j8.chipTexts.join(' | '))
  r.ok('J8 chip 渲染在 .ask-msg-text 之外（兄弟节点）', j8.chipsInText === 0, `chipsInText=${j8.chipsInText}`)
  r.ok('J8 回答文本含「固定示例」', j8.text.includes('固定示例'))

  // ===== J9 · 联动：点第 1 条 chip → source 视图路径 + 行区间全等（DOM 属性为准），navCount 不变 =====
  col.phase = 'J9'
  let nav9 = 0
  const nav9Handler = (f) => { if (f === page.mainFrame()) nav9++ }
  page.on('framenavigated', nav9Handler)
  await page.evaluate(() => {
    const els = [...document.querySelectorAll('.ask-msg.assistant')]
    els[els.length - 1].querySelector('.cite-chip').click()
  })
  await page.waitForSelector('.source-view .code-line.hl', { timeout: 10000 })
  const j9 = await page.evaluate(() => ({
    askGone: !document.querySelector('.ask-view'),
    path: document.querySelector('.source-path')?.textContent.trim() ?? '',
    hl: [...document.querySelectorAll('.code-line.hl')].map((el) => Number(el.getAttribute('data-line'))).sort((a, b) => a - b),
  }))
  page.off('framenavigated', nav9Handler)
  const c0 = zc[0]
  const expectedLines = []
  for (let n = c0.startLine; n <= c0.endLine; n++) expectedLines.push(n)
  r.ok('J9 点第 1 条 chip 视图切到 source', j9.askGone)
  r.ok('J9 .source-path 文本 === 引用路径', j9.path === c0.path, j9.path)
  r.ok('J9 .code-line.hl data-line 集合 === [startLine..endLine]', JSON.stringify(j9.hl) === JSON.stringify(expectedLines),
    `hl=[${j9.hl}] expected=[${expectedLines}]`)
  r.ok('J9 navCount 不变（零 reload）', nav9 === 0, `navCount=${nav9}`)

  // ===== J10 · 降级：切仓库后点旧 chip 不跳转（openSource 未被调用）+ 就地提示含 issue 原文 =====
  col.phase = 'J10'
  await openAsk(page)
  const hp = packs.httpie
  await switchRepo(page, 'httpie', `${hp.repo.owner}/${hp.repo.name}`)
  await openAsk(page)
  await page.waitForSelector('.ask-msg.assistant .cite-chip', { timeout: 10000 })
  await page.evaluate(() => {
    const els = [...document.querySelectorAll('.ask-msg.assistant')]
    els[els.length - 1].querySelector('.cite-chip').click()
  })
  await page.waitForSelector('.ask-cite-degraded', { timeout: 5000 })
  const j10 = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.ask-msg.assistant')]
    const last = els[els.length - 1]
    return {
      askStill: !!document.querySelector('.ask-view'),
      sourceAbsent: !document.querySelector('.source-view'),
      degraded: [...(last?.querySelectorAll('.ask-cite-degraded') ?? [])].map((el) => el.textContent ?? ''),
    }
  })
  r.ok('J10 点旧 chip 不跳转（.ask-view 仍在、.source-view 未出现）', j10.askStill && j10.sourceAbsent,
    `askStill=${j10.askStill} sourceAbsent=${j10.sourceAbsent}`)
  r.ok('J10 降级提示含「引用路径不存在: src/middleware/persist.ts」', j10.degraded.some((t) => t.includes(`引用路径不存在: ${c0.path}`)),
    j10.degraded.join(' | '))
  assertClean('J10 console/pageerror = 0（无豁免）', col)
  await page.close()

  // ===== 390×844 · 第 5 个 tab 不引发横向溢出 =====
  const mob = await newPage(browser, 390, 844)
  const mcol = attachCollector(mob.page)
  mcol.phase = 'mobile'
  await gotoApp(mob.page, APP)
  const ovMap = await mob.page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }))
  r.ok('390 地图视图无横向溢出（6 tab）', ovMap.sw <= ovMap.iw + 1, `${ovMap.sw}/${ovMap.iw}`)
  await openAsk(mob.page)
  const badgeMob = await mob.page.evaluate(() => {
    const el = document.querySelector('.ask-mock-badge')
    if (!el) return false
    const b = el.getBoundingClientRect()
    return b.width > 0 && b.right <= window.innerWidth + 1
  })
  r.ok('390 问答 badge 仍可见且在视口内', badgeMob)
  await ask(mob.page, '移动端流式验证')
  await waitDone(mob.page)
  r.ok('390 问答流式终态全等', (await lastAssistant(mob.page)).text === FULL_TEXT)
  const ovAsk = await mob.page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }))
  r.ok('390 问答视图无横向溢出', ovAsk.sw <= ovAsk.iw + 1, `${ovAsk.sw}/${ovAsk.iw}`)
  assertClean('390 全程 console/pageerror = 0（无豁免）', mcol)
  await shot(mob.page, 'ask-mobile-390')
  await mob.page.close()
} finally {
  await browser.close()
  await stopMock().catch(() => {})
  killTree(preview)
}
r.finish()