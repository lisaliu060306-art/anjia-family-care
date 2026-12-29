// Temporary: measures how reliably this server reaches fixed AI addresses. Sends no data.
import { lookup } from 'node:dns/promises'
import { config } from '../server/providers.js'
let last
const hosts = ['https://dashscope.aliyuncs.com/compatible-mode/v1/models', 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/models', 'https://ark.cn-beijing.volces.com/api/v3/models', 'https://api.anthropic.com/v1/models']
export const GET = async () => {
  if (!last || Date.now() - last.at > 20_000) {
    const one = async u => { const t = Date.now(); try { const r = await fetch(u, { signal: AbortSignal.timeout(12_000), headers: { connection: 'close' } }); await r.body?.cancel(); return `${r.status} ${Date.now() - t}ms` } catch (e) { return `${e.cause?.code || e.name} ${Date.now() - t}ms` } }
    const res = await Promise.all(hosts.map(async u => [new URL(u).host, await Promise.all([1, 2, 3, 4].map(() => one(u)))]))
    const u = new URL(config().url), std = u.host === 'dashscope.aliyuncs.com'
    const ip = await lookup(u.host, { all: true }).then(a => a.map(x => x.family + ':' + x.address.split('.').slice(0, 2).join('.')), e => e.code)
    const mine = { standard: std, shape: u.host.replace(/^[^.]+/, m => '*'.repeat(Math.min(3, m.length))), ip, tries: [await one(u + '/models'), await one(u + '/models')] }
    last = { mine, at: Date.now(), region: process.env.VERCEL_REGION, ...Object.fromEntries(res) }
  }
  return new Response(JSON.stringify(last, null, 1), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
}
