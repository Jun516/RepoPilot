// RepoPilot 浏览器回归共享库（L1）
// 约定：puppeteer-core + 系统 Edge；桌面 1440×900 / 移动 390×844；控制台错误必须为 0。
// 环境变量：
//   RP_EDGE_PATH  Edge 可执行文件路径（缺省按常见安装位置探测）
//   RP_BASE_URL   前端地址（缺省 http://127.0.0.1:5173；设置后视为外部服务器，不自动启停）
// 截图统一输出 scripts/verify/.shots/（已 gitignore）。
import puppeteer from 'puppeteer-core'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const BASE = (process.env.RP_BASE_URL || 'http://127.0.0.1:5173').replace(/\/$/, '')
export const SHOTS = path.join(ROOT, 'scripts', 'verify', '.shots')
mkdirSync(SHOTS, { recursive: true })

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export function edgePath() {
  const candidates = [
    process.env.RP_EDGE_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    process.env.LOCALAPPDATA && `${process.env.LOCALAPPDATA}/Microsoft/Edge/Application/msedge.exe`,
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/microsoft-edge',
  ].filter(Boolean)
  const found = candidates.find((p) => existsSync(p))
  if (!found) throw new Error('找不到 Edge 可执行文件，请设置环境变量 RP_EDGE_PATH')
  return found
}

export async function launch() {
  return puppeteer.launch({ executablePath: edgePath(), headless: 'new', args: ['--no-sandbox'] })
}

/** 新页面 + 控制台/pageerror 收集器。errors 数组必须被断言为 0。 */
export async function newPage(browser, width = 1440, height = 900) {
  const page = await browser.newPage()
  await page.setViewport({ width, height })
  const errors = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e)}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  return { page, errors }
}

/** 统一报告器：逐条 PASS/FAIL，结尾输出 `PASS n/n`，有 FAIL 时 exit 1。 */
export function createReporter(name) {
  const lines = []
  let failed = 0
  return {
    ok(label, cond, extra = '') {
      if (!cond) failed++
      lines.push(`${cond ? 'PASS' : 'FAIL'} ${label}${extra ? ` → ${extra}` : ''}`)
    },
    finish() {
      console.log(`== ${name} ==`)
      console.log(lines.join('\n'))
      const pass = lines.length - failed
      console.log(`PASS ${pass}/${lines.length}`)
      process.exitCode = failed ? 1 : 0
      return failed === 0
    },
  }
}

export async function shot(page, name) {
  await page.screenshot({ path: path.join(SHOTS, name.endsWith('.png') ? name : `${name}.png`) })
}

// ---------- 数据（断言一律以真实工件为基准，不写死数量） ----------
const cache = new Map()
export async function fetchJson(rel) {
  if (!cache.has(rel)) {
    const res = await fetch(`${BASE}${rel}`)
    if (!res.ok) throw new Error(`fetch ${rel} → HTTP ${res.status}`)
    cache.set(rel, await res.json())
  }
  return cache.get(rel)
}
export const fetchIndex = () => fetchJson('/data/index.json')
export const fetchPack = (id) => fetchJson(`/data/${id}/pack.json`)
export const fetchKey = (id) => fetchJson(`/data/${id}/answer-key.json`)

// ---------- 页面操作 ----------
export async function gotoApp(page, base = BASE) {
  await page.goto(`${base}/`, { waitUntil: 'networkidle0' })
  // V0.3B S1A：默认视图改为首页；回归脚本统一进入学习地图，保留 .module-node 既有契约。
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.tab')].find((b) => b.textContent.includes('学习地图'))
    if (btn) btn.click()
  })
  await page.waitForSelector('.module-node', { timeout: 20000 })
}

export async function clickTab(page, name) {
  await page.evaluate((n) => {
    const btn = [...document.querySelectorAll('.tab')].find((b) => b.textContent.includes(n))
    if (!btn) throw new Error(`找不到视图 tab：${n}`)
    btn.click()
  }, name)
}

export async function clickMode(page, name) {
  const clicked = await page.evaluate((n) => {
    const btn = [...document.querySelectorAll('.mode-btn')].find((b) => b.textContent.includes(n))
    if (!btn) return false
    btn.click()
    return true
  }, name)
  if (!clicked) throw new Error(`找不到模式按钮：${name}`)
}

export const enterTour = async (page) => {
  await clickMode(page, '学习路径')
  await page.waitForSelector('.tour-panel', { timeout: 10000 })
}
export const exitTour = async (page) => {
  await clickMode(page, '自由探索')
  await sleep(400)
}

/** 切换仓库并等待 repo-badge 更新到目标 GitHub 全名。 */
export async function switchRepo(page, id, github) {
  await page.select('.repo-switch', id)
  await page.waitForFunction(
    (g) => document.querySelector('.repo-badge a')?.textContent.includes(g),
    { timeout: 20000 }, github,
  )
  await sleep(900)
}

/** 按 answer-key 答对指定题卡（choice 按选项 key，judge 按 ✓/✗）。 */
export async function answerCorrectly(page, challenge, keyEntry) {
  await page.evaluate((chId, answer, type) => {
    const card = [...document.querySelectorAll('.challenge-card')].find(
      (c) => c.querySelector('.challenge-type.mono')?.textContent.trim().toLowerCase() === chId,
    )
    if (!card) throw new Error(`找不到题卡 ${chId}`)
    const btn = [...card.querySelectorAll('.option')].find((b) => {
      const k = b.querySelector('.option-key').textContent.trim()
      return type === 'judge' ? k === (answer === 'true' ? '✓' : '✗') : k === answer
    })
    if (!btn) throw new Error(`题卡 ${chId} 找不到正确选项按钮`)
    btn.click()
  }, challenge.id, keyEntry.answer, challenge.type)
}

// ---------- dev server 生命周期 ----------
async function serverUp() {
  try {
    const res = await fetch(`${BASE}/data/index.json`, { signal: AbortSignal.timeout(2000) })
    return res.ok
  } catch { return false }
}

/**
 * 确保前端可访问：已在跑则复用（stop 为空操作）；
 * 未跑且未指定 RP_BASE_URL 时自动启动 vite dev，stop 时结束进程树。
 */
export async function ensureServer() {
  if (await serverUp()) return { stop: async () => {} }
  if (process.env.RP_BASE_URL) throw new Error(`RP_BASE_URL=${BASE} 不可达（外部服务器需自行启动）`)
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  const child = spawn(npm, ['run', 'dev', '--workspace=@repopilot/web'], {
    cwd: ROOT, stdio: 'ignore', windowsHide: true,
    shell: process.platform === 'win32',
  })
  const stop = async () => {
    if (child.exitCode !== null) return
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    else child.kill('SIGTERM')
  }
  const deadline = Date.now() + 60000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('vite dev 启动失败（进程提前退出）')
    if (await serverUp()) return { stop }
    await sleep(500)
  }
  await stop()
  throw new Error('vite dev 60s 内未就绪')
}