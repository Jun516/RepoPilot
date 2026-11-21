// 移动端横向溢出回归（390×844）：自由模式 + 导览面板滑入动画瞬时（t0/t300/t1200）。
// 由 4 个一次性诊断脚本（overflow-diag / mobile-t0-diag / mobile-transient-diag / mobile-overflow-diag）
// 整合而来，诊断输出升级为断言。基准 docs/PROGRESS.md V0.2 §9 修复（.map-view overflow-x: clip）。
import { launch, newPage, gotoApp, createReporter, enterTour, ensureServer, sleep, shot } from './lib.mjs'

const server = await ensureServer()
const browser = await launch()
const r = createReporter('mobile-overflow-check')
try {
  const { page, errors } = await newPage(browser, 390, 844)
  await gotoApp(page)

  // 页面级溢出 + 未被裁剪的越界元素（排除被 overflow 裁剪祖先包住的元素）
  const snap = () => page.evaluate(() => {
    const w = window.innerWidth
    const unclipped = []
    for (const el of document.querySelectorAll('body *')) {
      const b = el.getBoundingClientRect()
      if (b.width === 0) continue
      if (b.right > w + 1 || b.left < -1) {
        let clipped = false, p = el.parentElement
        while (p) {
          const s = getComputedStyle(p)
          if (s.overflowX !== 'visible' || s.overflow !== 'visible') { clipped = true; break }
          p = p.parentElement
        }
        if (!clipped) unclipped.push({ tag: el.tagName, cls: String(el.className).slice(0, 70), left: Math.round(b.left), right: Math.round(b.right) })
      }
    }
    return { scrollW: document.documentElement.scrollWidth, innerW: w, unclipped: unclipped.slice(0, 10) }
  })

  const free = await snap()
  r.ok('自由模式无横向溢出', free.scrollW <= free.innerW + 1, `scrollW ${free.scrollW}`)
  r.ok('自由模式无未裁剪越界元素', free.unclipped.length === 0, JSON.stringify(free.unclipped))
  await shot(page, 'mobile-overflow-free')

  // 导览面板滑入动画期间连续采样（修复前 t0 瞬时溢出 26px）
  await enterTour(page)
  for (const [label, wait] of [['t0', 0], ['t300', 300], ['t1200', 900]]) {
    await sleep(wait)
    const s = await snap()
    r.ok(`导览 ${label} 无横向溢出`, s.scrollW <= s.innerW + 1, `scrollW ${s.scrollW}`)
    r.ok(`导览 ${label} 无未裁剪越界元素`, s.unclipped.length === 0, JSON.stringify(s.unclipped))
  }

  const tl = await page.$eval('.step-timeline', (el) => { const b = el.getBoundingClientRect(); return { bottom: b.bottom, visible: getComputedStyle(el).display !== 'none' } })
  const pn = await page.$eval('.tour-panel', (el) => { const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom } })
  r.ok('时间轴可见且在面板上方', tl.visible && tl.bottom <= pn.top + 2)
  r.ok('面板在视口内', pn.bottom <= 844 + 1)
  r.ok('无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '))
  await shot(page, 'mobile-overflow-tour')
} finally {
  await browser.close()
  await server.stop()
}
r.finish()