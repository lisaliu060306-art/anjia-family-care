import { Readable } from 'node:stream'
import { handle } from './core.js'

/** Adapts Node's request/response to the web-standard handler. */
export async function toNode(req, res) {
  const stop = new AbortController()
  res.on('close', () => { if (!res.writableFinished) stop.abort() })
  try {
    const headers = new Headers(Object.entries(req.headers).filter(([, v]) => typeof v === 'string'))
    // A directly exposed server must not trust a caller-supplied address.
    if (process.env.TRUST_PROXY !== 'true') { headers.set('x-real-ip', req.socket.remoteAddress || 'local'); headers.delete('x-forwarded-host') }
    const r = await handle(new Request('http://' + (req.headers.host || 'localhost') + req.url, {
      method: req.method, headers, signal: stop.signal,
      ...(req.method === 'POST' && { body: Readable.toWeb(req), duplex: 'half' }),
    }))
    res.writeHead(r.status, Object.fromEntries(r.headers))
    for await (const chunk of r.body) res.write(chunk)
    res.end()
  } catch { res.headersSent ? res.destroy() : res.writeHead(500).end() }
}
