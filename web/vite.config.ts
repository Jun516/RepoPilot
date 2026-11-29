import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@schema': path.resolve(here, '../packages/schema/src/index.ts'),
      '@repopilot/repository/browser': path.resolve(here, '../packages/repository/src/browser.ts'),
      '@repopilot/repository': path.resolve(here, '../packages/repository/src/index.ts'),
    },
  },
  server: { port: 5173, host: '127.0.0.1' },
  preview: { port: 4173, host: '127.0.0.1' },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
})