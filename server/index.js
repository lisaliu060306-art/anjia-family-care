import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { toNode } from './node.js'

try { process.loadEnvFile() } catch {}
const root = fileURLToPath(new URL('../dist/', import.meta.url))
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' }
const port = +process.env.PORT || 8787

createServer(async (req, res) => {
  if (req.url.startsWith('/api/')) return toNode(req, res)
  try {
    const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))
    let f = join(root, p === '/' ? 'index.html' : p)
    if (!f.startsWith(root) || !(await stat(f)).isFile()) throw 0
    res.writeHead(200, {
      'content-type': types[extname(f)] || 'application/octet-stream', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
      'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp',   // lets OCR use several CPU cores
      'cache-control': p.startsWith('/assets/') ? 'public,max-age=31536000,immutable' : 'no-cache',
      'content-security-policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' data: blob:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'",
    })
    createReadStream(f).pipe(res)
  } catch { res.writeHead(404).end('Not found') }
}).listen(port, () => console.log('安家 → http://localhost:' + port))
