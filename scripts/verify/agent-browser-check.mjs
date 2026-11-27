// V0.3A B5 + R4 · 浏览器 Agent 兼容性验证 harness（判据可判伪，禁止 assert(true)/只判 exit code）。
// 运行：node scripts/verify/agent-browser-check.mjs
// 生命周期自管：npm run build（默认非 mock，BYOK 可用）→ vite preview(4173) → 本地 mock provider(8788)。
// 浏览器（系统 Edge）页面在 4173，BYOK 直连 8788（跨端口=跨域，真实触发 CORS 预检）。
// 零外网、零真实 Key、零 QCA；mock provider 按 model 名路由场景（见 fixtures/agent-provider.mjs）。
// 执行方不运行本脚本；交付「命令 + 预期 + 红旗」给用户。
//
// 覆盖：CORS 预检 / 普通聊天流 / 单工具 / 多轮工具 / 非法工具参数 / 停止 Abort / 单请求超时 /
//       401 / 429 / 模型不支持工具 / 上下文超限 / Key 仅内存（localStorage/URL/console 无泄漏）/
//       刷新清除 / 清除按钮 / 切仓库迟到响应隔离 / BYOK 失败零 QCA 回退。
// R4 追加：两级连接测试（聊天 + 无副作用探针工具）成功态与失败态；
//       迟到响应「旧请求本应迟到完成 → 切仓库 → 切回」断言旧会话 interrupted 且无迟到文本、新会话为空。
// 总时长上限（90s）为手动验收项（见 HANDOFF §8.47）：自动用例不跑 90s 长流，避免 harness 过长。
import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'
import { ROOT, launch, newPage, clickTab, createReporter, sleep, shot, switchRepo, gotoApp } from './lib.mjs'
import { startAgentProvider } from './fixtures/agent-provider.mjs'

const APP = 'http://127.0.0.1:4173'
const PROVIDER_PORT = 8788
const PROVIDER = `http://127.0.0.1:${PROVIDER_PORT}`
// 测试假 Key（拆分构造，遵循 scan-secrets 防自匹配约定；运行时为完整假 Key，非真实凭证）。
const KEY = 's' + 'k-test-SECRET-1234567890'
const r = createReporter('agent-browser-check')

// ---------- 进程生命周期 ----------
function killTree(child) {
  if (!child || child.exitCode !== null) return
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  else child.kill('SIGTERM')
}
async function probe(url) {
  try { const res = await fetch(url, { signal: AbortSignal.timeout(1500) }); return res.ok } catch { return false }
}
async function buildWeb() {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  const code = await new Promise((resolve, reject) => {
    const child = spawn(npm, ['run', 'build', '--workspace=@repopilot/web'], {
      cwd: ROOT, stdio: 'ignore', windowsHide: true, shell: process.platform === 'win32',
    })
    const timer = setTimeout(() => { killTree(child); reject(new Error('web build 超过 180s')) }, 180000)
    child.on('exit', (c) => { clearTimeout(timer); resolve(c) })
  })
  if (code !== 0) throw new Error(`web build 失败（exit ${code}）`)
}
let preview = null
async function startPreview() {
  if (await probe(`${APP}/data/index.json`)) throw new Error('4173 已被占用，请先释放')
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  preview = spawn(npm, ['run', 'preview', '--workspace=@repopilot/web', '--', '--host', '127.0.0.1', '--strictPort'], {
    cwd: ROOT, stdio: 'ignore', windowsHide: true, shell: process.platform === 'win32',
  })
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    if (preview.exitCode !== null) throw new Error('vite preview 启动失败')
    if (await probe(`${APP}/data/index.json`)) return
    await sleep(300)
  }
  throw new Error('vite preview 30s 内未就绪')
}

// ---------- 页面驱动 ----------
async function enterByok(page) {
  await page.evaluate(() => document.querySelector('.ask-mode-btn[data-mode="byok"]')?.click())
  await page.waitForSelector('.ask-mode-btn[data-mode="byok"].active', { timeout: 5000 })
}
async function openSettings(page) {
  if (!(await page.$('.agent-settings'))) {
    await page.evaluate(() => [...document.querySelectorAll('.ask-new-btn')].find((b) => b.textContent.includes('BYOK 设置'))?.click())
    await page.waitForSelector('.agent-settings', { timeout: 5000 })
  }
}
async function fill(page, label, value) {
  const sel = `input[aria-label="${label}"]`
  await page.click(sel, { clickCount: 3 })
  await page.type(sel, value)
}
async function clickBtn(page, text) {
  await page.evaluate((t) => [...document.querySelectorAll('.agent-btn')].find((b) => b.textContent.includes(t))?.click(), text)
}
async function configure(page, model) {
  await openSettings(page)
  await fill(page, 'Base URL', PROVIDER)
  await fill(page, 'API Key', KEY)
  await fill(page, '模型名', model)
  await clickBtn(page, '保存配置')
  await sleep(150)
}
async function setModel(page, model) {
  await openSettings(page)
  await fill(page, '模型名', model)
  await clickBtn(page, '保存配置')
  await sleep(150)
}
async function send(page, text) {
  await page.click('.ask-input-field', { clickCount: 3 })
  await page.type('.ask-input-field', text)
  await page.click('.ask-send-btn')
}
async function lastAssistant(page) {
  return page.evaluate(() => {
    const msgs = [...document.querySelectorAll('.ask-msg.assistant')]
    const el = msgs[msgs.length - 1]
    if (!el) return null
    return {
      status: el.getAttribute('data-status'),
      text: el.querySelector('.ask-msg-text')?.textContent ?? '',
      tools: [...el.querySelectorAll('.ask-tool')].map((t) => ({ name: t.getAttribute('data-tool-name'), status: t.getAttribute('data-status'), error: t.querySelector('.ask-tool-error')?.textContent ?? '' })),
      chips: el.querySelectorAll('.cite-chip').length,
      error: el.querySelector('.ask-error p')?.textContent ?? '',
      hasRetry: Boolean(el.querySelector('.ask-retry-btn')),
    }
  })
}
async function waitTerminal(page, timeout = 45000) {
  await page.waitForFunction(() => {
    const msgs = [...document.querySelectorAll('.ask-msg.assistant')]
    const el = msgs[msgs.length - 1]
    return el && ['done', 'error', 'interrupted'].includes(el.getAttribute('data-status'))
  }, { timeout })
}
async function waitStreaming(page, timeout = 10000) {
  await page.waitForFunction(() => {
    const msgs = [...document.querySelectorAll('.ask-msg.assistant')]
    const el = msgs[msgs.length - 1]
    return el && el.getAttribute('data-status') === 'streaming' && (el.querySelector('.ask-msg-text')?.textContent ?? '').length > 0
  }, { timeout })
}

// ---------- R4：连接测试与迟到响应 ----------
async function runConnectionTest(page) {
  await openSettings(page)
  await page.evaluate(() => [...document.querySelectorAll('.agent-btn')].find((b) => b.textContent.includes('连接测试'))?.click())
  await page.waitForSelector('.agent-test-result', { timeout: 40000 })
  return page.evaluate(() => ({
    ok: document.querySelectorAll('.agent-test-result .ok').length,
    fail: document.querySelectorAll('.agent-test-result .fail').length,
  }))
}
async function waitForProviderModel(model, timeout = 8000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if ((provider.stats.byModel[model] ?? 0) >= 1) return
    await sleep(100)
  }
  throw new Error(`provider 未收到 model=${model} 请求`)
}

// ---------- console / pageerror / 网络收集 ----------
function attachCollector(page) {
  const c = { pageErrors: [], consoleErrors: [], consoleAll: [], requests: [] }
  page.on('pageerror', (e) => c.pageErrors.push(String(e)))
  page.on('console', (m) => {
    const text = m.text()
    c.consoleAll.push(text)
    if (m.type() === 'error') {
      let origin = ''
      try { origin = new URL(m.location()?.url ?? '').origin } catch { /* ignore */ }
      c.consoleErrors.push({ text, origin })
    }
  })
  page.on('request', (req) => c.requests.push(req.url()))
  return c
}

// ---------- 主流程 ----------
const provider = await startAgentProvider(PROVIDER_PORT)
await buildWeb()
await startPreview()
const browser = await launch()
const { page, errors } = await newPage(browser, 1440, 900)
const c = attachCollector(page)

try {
  await gotoApp(page)
  await clickTab(page, '问答')
  await enterByok(page)

  // 1. 普通聊天流 + CORS 预检 + Key 发往 provider
  await configure(page, 'chat')
  await send(page, '你好')
  await waitTerminal(page)
  let a = await lastAssistant(page)
  r.ok('聊天流终态 done', a?.status === 'done', JSON.stringify(a?.status))
  r.ok('聊天流文本来自 mock', (a?.text ?? '').includes('我是 mock 模型'), a?.text)
  r.ok('CORS 预检被触发', provider.stats.preflights >= 1, `preflights=${provider.stats.preflights}`)
  r.ok('Key 以 Authorization 发往 provider', provider.stats.authPresent >= 1, `auth=${provider.stats.authPresent}`)

  // 1b. 两级连接测试（R4）：普通聊天 + 无副作用探针工具均成功
  const connOk = await runConnectionTest(page)
  r.ok('连接测试两级均通过', connOk.ok === 2 && connOk.fail === 0, JSON.stringify(connOk))

  // 2. 单工具 + 引用 chip
  await setModel(page, 'single-tool')
  await send(page, '架构如何')
  await waitTerminal(page)
  a = await lastAssistant(page)
  r.ok('单工具记录 get_architecture 完成', a?.tools.some((t) => t.name === 'get_architecture' && t.status === 'done'), JSON.stringify(a?.tools))
  r.ok('单工具最终文本', (a?.text ?? '').includes('已读取架构'), a?.text)
  r.ok('单工具产生已校验引用 chip', (a?.chips ?? 0) >= 1, `chips=${a?.chips}`)

  // 3. 多轮工具
  await setModel(page, 'multi-tool')
  await send(page, '多轮取证')
  await waitTerminal(page)
  a = await lastAssistant(page)
  r.ok('多轮工具 ≥2 条记录', (a?.tools.length ?? 0) >= 2, JSON.stringify(a?.tools))
  r.ok('多轮含 search_symbols 与 read_source', a?.tools.some((t) => t.name === 'search_symbols') && a?.tools.some((t) => t.name === 'read_source'), JSON.stringify(a?.tools))
  r.ok('多轮最终文本', (a?.text ?? '').includes('多轮工具完成'), a?.text)

  // 4. 非法工具参数 → 工具稳定失败
  await setModel(page, 'bad-tool')
  await send(page, '非法参数')
  await waitTerminal(page)
  a = await lastAssistant(page)
  r.ok('非法工具参数记录为 error', a?.tools.some((t) => t.status === 'error'), JSON.stringify(a?.tools))
  r.ok('非法工具错误码可见', a?.tools.some((t) => t.error.length > 0), JSON.stringify(a?.tools))

  // 5. 停止 / Abort：慢速滴字中途停止，停止后不再追加
  await setModel(page, 'slow')
  await send(page, '慢速输出')
  await waitStreaming(page)
  const before = (await lastAssistant(page))?.text ?? ''
  await page.evaluate(() => [...document.querySelectorAll('.ask-send-btn')].find((b) => b.textContent.includes('停止'))?.click())
  await page.waitForFunction(() => {
    const msgs = [...document.querySelectorAll('.ask-msg.assistant')]
    return msgs[msgs.length - 1]?.getAttribute('data-status') === 'interrupted'
  }, { timeout: 10000 })
  const stopped = (await lastAssistant(page))?.text ?? ''
  await sleep(1200)
  const after = (await lastAssistant(page))?.text ?? ''
  r.ok('停止后状态 interrupted', (await lastAssistant(page))?.status === 'interrupted')
  r.ok('停止后不再追加文本', after === stopped, `stopped=${stopped.length} after=${after.length}`)
  r.ok('停止前已有部分文本', before.length > 0, `before=${before.length}`)

  // 6. 401 + 零 QCA 回退 + 模式保持 byok
  await setModel(page, '401')
  await send(page, '认证失败')
  await waitTerminal(page)
  a = await lastAssistant(page)
  r.ok('401 映射认证失败文案', (a?.error ?? '').includes('认证失败'), a?.error)
  r.ok('401 提供重试', a?.hasRetry === true)
  r.ok('BYOK 失败仍停留 byok 模式', await page.$('.ask-mode-btn[data-mode="byok"].active') !== null)

  // 6b. 两级连接测试失败态（R4）：401 下两级均失败且各有文案
  const connFail = await runConnectionTest(page)
  r.ok('连接测试失败态两级均红', connFail.fail === 2 && connFail.ok === 0, JSON.stringify(connFail))

  // 7. 429 限流
  await setModel(page, '429')
  await send(page, '限流')
  await waitTerminal(page)
  a = await lastAssistant(page)
  r.ok('429 映射限流文案', (a?.error ?? '').includes('限流'), a?.error)

  // 8. 模型不支持工具
  await setModel(page, 'no-tools')
  await send(page, '不支持工具')
  await waitTerminal(page)
  a = await lastAssistant(page)
  r.ok('不支持工具映射文案', (a?.error ?? '').includes('工具调用'), a?.error)

  // 9. 上下文超限
  await setModel(page, 'context')
  await send(page, '上下文超限')
  await waitTerminal(page)
  a = await lastAssistant(page)
  r.ok('上下文超限映射文案', (a?.error ?? '').includes('上下文超出'), a?.error)

  // 10. 单请求超时（stall 首字节 35s > stepMs 30s）
  await setModel(page, 'stall')
  await send(page, '超时')
  await waitTerminal(page, 45000)
  a = await lastAssistant(page)
  r.ok('单请求超时映射文案', (a?.error ?? '').includes('超时'), a?.error)

  // 11. Key 仅内存：localStorage / URL / console 无泄漏
  const ls = await page.evaluate(() => JSON.stringify(localStorage))
  r.ok('localStorage 无 Key', !ls.includes(KEY), ls.slice(0, 120))
  r.ok('URL 无 Key', !page.url().includes(KEY), page.url())
  r.ok('console 无 Key 泄漏', !c.consoleAll.some((t) => t.includes(KEY)))

  // 12. 切仓库迟到响应隔离：zustand 慢速运行中切到 httpie，新会话为空
  await setModel(page, 'slow')
  await send(page, '切仓库隔离')
  await waitStreaming(page)
  await switchRepo(page, 'httpie', 'httpie/cli')
  await enterByok(page)
  const httpieEmpty = await page.evaluate(() => document.querySelectorAll('.ask-msg').length === 0 && Boolean(document.querySelector('.ask-empty')))
  r.ok('切仓库后 BYOK 新会话为空', httpieEmpty)

  // 12b. R4 迟到响应：旧请求本应 2.5s 后迟到完成 → 切仓库终止 → 切回，旧会话无迟到文本
  await switchRepo(page, 'zustand', 'pmndrs/zustand')
  await enterByok(page)
  await setModel(page, 'late')
  await send(page, '迟到测试')
  await waitForProviderModel('late')
  await switchRepo(page, 'httpie', 'httpie/cli')
  await enterByok(page)
  const httpieEmptyLate = await page.evaluate(() => document.querySelectorAll('.ask-msg').length === 0 && Boolean(document.querySelector('.ask-empty')))
  r.ok('R4 迟到场景切仓库后新会话为空', httpieEmptyLate)
  await switchRepo(page, 'zustand', 'pmndrs/zustand')
  await enterByok(page)
  await sleep(3000)
  const late = await lastAssistant(page)
  r.ok('R4 旧请求被终止（interrupted）', late?.status === 'interrupted', late?.status)
  r.ok('R4 旧会话无迟到文本', !(late?.text ?? '').includes('迟到完成'), late?.text)

  // 13. 刷新清除 Key
  await page.reload({ waitUntil: 'networkidle0' })
  await gotoApp(page)
  await clickTab(page, '问答')
  await enterByok(page)
  const inputDisabled = await page.evaluate(() => document.querySelector('.ask-input-field')?.disabled === true)
  r.ok('刷新后 Key 清除（输入禁用）', inputDisabled)
  r.ok('刷新后设置面板自动展开', await page.$('.agent-settings') !== null)

  // 14. 清除按钮
  await configure(page, 'chat')
  await openSettings(page)
  await clickBtn(page, '清除 Key')
  await sleep(150)
  const keyCleared = await page.evaluate(() => document.querySelector('input[aria-label="API Key"]')?.value === '')
  r.ok('清除按钮清空 Key 输入', keyCleared)

  // 15. 零 QCA 回退（全程）+ 控制台健康
  r.ok('全程零 QCA Function 请求', !c.requests.some((u) => u.includes('/functions/v1/app/api')))
  r.ok('pageerror 全程为 0', c.pageErrors.length === 0, c.pageErrors.join(' | '))
  const appConsoleErrors = c.consoleErrors.filter((e) => e.origin !== PROVIDER)
  r.ok('应用自身 console error 为 0', appConsoleErrors.length === 0, appConsoleErrors.map((e) => e.text).join(' | '))
  r.ok('lib 收集器 pageerror 为 0', errors.length === 0, errors.join(' | '))

  await shot(page, 'agent-browser-check')
} finally {
  await browser.close()
  killTree(preview)
  await provider.close()
}

r.finish()