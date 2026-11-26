// 回归总入口：npm run verify。逐条运行 scripts/verify/ 下全部回归脚本，汇总 PASS n/n。
// dev server 由本入口统一启停（已在跑则复用）；单条脚本也可独立运行（自带 ensureServer）。
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ensureServer, ROOT } from './lib.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SCRIPTS = [
  'qca-check.mjs',
  'three-repo-check.mjs',
  'repo-switch.mjs',
  'switch-matrix.mjs',
  'learningpath-check.mjs',
  'map-redesign-check.mjs',
  'demo-mode-check.mjs',
  'demo-engine-check.mjs',
  'demo-mechanism-check.mjs',
  'layout-overlap-check.mjs',
  'mobile-overflow-check.mjs',
  'open-challenge-check.mjs',
  'ask-check.mjs',
]

const server = await ensureServer()
const results = []
try {
  for (const s of SCRIPTS) {
    const code = await new Promise((resolve) => {
      const child = spawn(process.execPath, [path.join(HERE, s)], { cwd: ROOT, stdio: 'inherit' })
      child.on('exit', resolve)
    })
    results.push({ script: s, ok: code === 0 })
  }
} finally {
  await server.stop()
}

console.log('\n== verify 汇总 ==')
for (const { script, ok } of results) console.log(`${ok ? 'PASS' : 'FAIL'} ${script}`)
const passed = results.filter((x) => x.ok).length
console.log(`PASS ${passed}/${results.length} scripts`)
process.exit(passed === results.length ? 0 : 1)