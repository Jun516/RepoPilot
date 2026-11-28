import { copyFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = path.join(root, 'node_modules', 'tree-sitter-wasms', 'out')
const destination = path.join(root, 'web', 'public', 'wasm')
const files = [
  'tree-sitter.wasm',
  'tree-sitter-typescript.wasm',
  'tree-sitter-tsx.wasm',
  'tree-sitter-javascript.wasm',
  'tree-sitter-python.wasm',
]

await mkdir(destination, { recursive: true })
for (const file of files) {
  await copyFile(path.join(source, file), path.join(destination, file))
}
