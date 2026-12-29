import { defineConfig, loadEnv } from 'vite'
import { toNode } from './server/node.js'

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), 'AI_'))
  return {
    oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
    base: './',   // works at a domain root and under a GitHub Pages sub-path
    build: { target: 'es2022' },
    worker: { format: 'es' },
    plugins: [{
      name: 'anjia-api',
      configureServer(s) { s.middlewares.use((req, res, next) => req.url.startsWith('/api/') ? toNode(req, res) : next()) },
    }],
  }
})
