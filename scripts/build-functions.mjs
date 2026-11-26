// F1 · 把 functions/app.ts 打成自包含 ES module（zod + workspace 运行时内联），
// index.ts 原样拷入 functions/dist/。_qoder/ 由平台注入，不落盘、不打包。
import { build } from 'esbuild'
import { copyFile, mkdir, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(root, 'functions', 'dist')

await rm(dist, { recursive: true, force: true })
await mkdir(dist, { recursive: true })

await build({
  entryPoints: [path.join(root, 'functions', 'app.ts')],
  outfile: path.join(dist, 'app.mjs'),
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  mainFields: ['module', 'main'],
  conditions: ['import', 'default'],
  external: ['./_qoder/*'],
  logLevel: 'info',
})

await copyFile(path.join(root, 'functions', 'index.ts'), path.join(dist, 'index.ts'))

const bundle = await stat(path.join(dist, 'app.mjs'))
console.log(`functions/dist/app.mjs ${(bundle.size / 1024).toFixed(1)} KiB`)
console.log('functions/dist/index.ts copied')