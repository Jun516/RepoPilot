// L2 三仓库布局回归：节点互叠 / 连线标签压节点 / httpie 移动端横向溢出。
// 改动前基线：zustand 0 节点互叠、7 标签压节点；httpie 0、20；fastify 0、12。
// 截图仅受 --tag=<name> 影响（默认 after），断言不随参数变化。
import {
  launch, newPage, gotoApp, clickTab, ensureServer, fetchIndex, fetchPack,
  switchRepo, createReporter, shot,
} from './lib.mjs'

const BASELINE = {
  zustand: { nodeNode: 0, labelOnNode: 7 },
  httpie: { nodeNode: 0, labelOnNode: 20 },
  fastify: { nodeNode: 0, labelOnNode: 12 },
}
const tagArg = process.argv.slice(2).find((arg) => arg.startsWith('--tag='))
const tag = tagArg?.slice('--tag='.length).replace(/[^a-z0-9-]/gi, '-') || 'after'
const server = await ensureServer()
const browser = await launch()
const r = createReporter('layout-overlap-check')

async function selectRepo(page, id, meta, firstId) {
  if (id !== firstId) await switchRepo(page, id, meta.github)
  await clickTab(page, '学习地图')
}

async function waitForLayout(page, pack) {
  const labelCount = pack.graph.edges.filter((edge) => edge.label).length
  await page.waitForFunction(
    ({ nodes, edges, labels }) => {
      const moduleNodes = [...document.querySelectorAll('.module-node')]
      const wrappers = [...document.querySelectorAll('.react-flow__edge-textwrapper')]
      return moduleNodes.length === nodes &&
        document.querySelectorAll('.react-flow__edge').length === edges &&
        wrappers.length === labels &&
        moduleNodes.every((el) => getComputedStyle(el).opacity === '1') &&
        wrappers.every((el) => {
          const rect = el.getBoundingClientRect()
          return rect.width > 0 && rect.height > 0
        })
    },
    { timeout: 20000, polling: 'raf' },
    { nodes: pack.modules.length, edges: pack.graph.edges.length, labels: labelCount },
  )
  // 等两个连续渲染帧的 viewport 变换一致，确保 fitView 与入场动画均已落定。
  await page.evaluate(() => new Promise((resolve) => {
    let previous = ''
    requestAnimationFrame(function check() {
      const current = document.querySelector('.react-flow__viewport')?.style.transform ?? ''
      if (current && current === previous) resolve()
      else {
        previous = current
        requestAnimationFrame(check)
      }
    })
  }))
}

async function measure(page) {
  return page.evaluate(() => {
    const rects = (selector) => [...document.querySelectorAll(selector)].map((el) => {
      const rect = el.getBoundingClientRect()
      const owner = el.closest('.react-flow__node, .react-flow__edge')
      return {
        id: owner?.getAttribute('data-id') ?? '',
        x: rect.x, y: rect.y, w: rect.width, h: rect.height,
        text: (el.textContent || '').trim().slice(0, 32),
      }
    })
    return {
      nodes: rects('.module-node'),
      labels: rects('.react-flow__edge-textwrapper'),
      edges: document.querySelectorAll('.react-flow__edge').length,
    }
  })
}

function overlaps(a, b) {
  return a.w > 0 && b.w > 0 && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

try {
  const index = await fetchIndex()
  for (const id of ['zustand', 'httpie', 'fastify']) {
    const meta = index.repos.find((repo) => repo.id === id)
    if (!meta) throw new Error(`data/index.json 缺少仓库 ${id}`)
    const pack = await fetchPack(id)
    const { page, errors } = await newPage(browser, 1440, 900)
    await gotoApp(page)
    await selectRepo(page, id, meta, index.repos[0].id)
    await waitForLayout(page, pack)
    const data = await measure(page)

    let nodeNode = 0
    for (let i = 0; i < data.nodes.length; i++) {
      for (let j = i + 1; j < data.nodes.length; j++) {
        if (overlaps(data.nodes[i], data.nodes[j])) nodeNode++
      }
    }
    const labelHits = []
    for (const label of data.labels) {
      const on = data.nodes.filter((node) => overlaps(label, node))
      if (on.length) labelHits.push({ label: label.text, nodes: on.map((node) => node.id) })
    }
    const before = BASELINE[id]
    const ok = (name, condition, extra = '') => r.ok(`[${id}] ${name}`, condition, extra)
    ok(`节点数 = pack(${pack.modules.length})`, data.nodes.length === pack.modules.length, `got ${data.nodes.length}`)
    ok(`边/标签完整 = ${pack.graph.edges.length}`, data.edges === pack.graph.edges.length && data.labels.length === pack.graph.edges.filter((edge) => edge.label).length)
    ok(`节点互叠 ${before.nodeNode} → ${nodeNode}`, nodeNode === 0)
    ok(
      `标签压节点 ${before.labelOnNode} → ${labelHits.length}`,
      labelHits.length === 0,
      labelHits.slice(0, 4).map((hit) => `「${hit.label}」→ ${hit.nodes.join(',')}`).join('；'),
    )
    ok('无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '))
    await shot(page, `layout-${tag}-${id}`)
    await page.close()
  }

  const id = 'httpie'
  const meta = index.repos.find((repo) => repo.id === id)
  const pack = await fetchPack(id)
  const { page, errors } = await newPage(browser, 390, 844)
  await gotoApp(page)
  await selectRepo(page, id, meta, index.repos[0].id)
  await waitForLayout(page, pack)
  const mobile = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    nodes: document.querySelectorAll('.module-node').length,
  }))
  r.ok('[httpie] 移动端节点完整', mobile.nodes === pack.modules.length, `got ${mobile.nodes}`)
  r.ok('[httpie] 移动端无横向溢出', mobile.scrollWidth <= mobile.innerWidth + 1, `${mobile.scrollWidth}/${mobile.innerWidth}`)
  r.ok('[httpie] 移动端无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '))
  await shot(page, `layout-${tag}-httpie-mobile`)
  await page.close()
} finally {
  await browser.close()
  await server.stop()
}
r.finish()
