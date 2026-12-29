// Temporary: reachability from the real server runtime. Sends no data.
import { dial } from '../server/dial.js'
import { connect } from 'node:net'
const id = Math.random().toString(36).slice(2, 7)
const tcp = h => new Promise(ok => { const t = Date.now(), s = connect({ host: h, port: 443, timeout: 3000 }); const end = v => { ok(v); s.destroy() }; s.on('connect', () => end(Date.now() - t)); s.on('timeout', () => end('timeout')); s.on('error', e => end(e.code)) })
const app = async u => { const t = Date.now(); try { const r = await dial(u, { signal: AbortSignal.timeout(25_000) }); await r.body.cancel(); return r.status + ' ' + (Date.now() - t) } catch (e) { return (e.cause?.code || e.name) + ' ' + (Date.now() - t) } }
export const GET = async () => {
  const many = h => Promise.all(Array.from({ length: 12 }, () => tcp(h)))
  const [ali, doubao] = await Promise.all([many('dashscope.aliyuncs.com'), many('ark.cn-beijing.volces.com')])
  return new Response(JSON.stringify({ id, region: process.env.VERCEL_REGION, ali, doubao, appAli: await app('https://dashscope.aliyuncs.com/compatible-mode/v1/models'), appDoubao: await app('https://ark.cn-beijing.volces.com/api/v3/models') }), { headers: { 'cache-control': 'no-store', 'content-type': 'application/json' } })
}
