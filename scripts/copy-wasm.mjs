import { copyFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = path.join(root, 'node_modules', 'tree-sitter-wasms', 'out')
const core = path.join(root, 'node_modules', 'web-tree-sitter', 'tree-sitter.wasm')
const destination = path.join(root, 'web', 'public', 'wasm')
const grammars = [
  'tree-sitter-typescript.wasm',
  'tree-sitter-tsx.wasm',
  'tree-sitter-javascript.wasm',
  'tree-sitter-python.wasm',
]

await mkdir(destination, { recursive: true })
await copyFile(core, path.join(destination, 'tree-sitter.wasm'))
for (const file of grammars) {
  await copyFile(path.join(source, file), path.join(destination, file))
}
