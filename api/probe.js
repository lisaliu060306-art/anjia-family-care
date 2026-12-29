// Temporary: compares ways of connecting from one server instance. Sends no data.
import { Agent, fetch as get } from 'undici'
import { connect } from 'node:net'
const id = Math.random().toString(36).slice(2, 7), born = Date.now()
const hosts = { ali: 'https://dashscope.aliyuncs.com/compatible-mode/v1/models', doubao: 'https://ark.cn-beijing.volces.com/api/v3/models', intl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/models' }
const time = async f => { const t = Date.now(); try { const v = await f(); return v + ' ' + (Date.now() - t) } catch (e) { return (e.cause?.code || e.code || e.name) + ' ' + (Date.now() - t) } }
const via = opt => async u => { const d = new Agent({ connect: { timeout: 3000, ...opt } }); try { const r = await get(u, { dispatcher: d }); await r.body.cancel(); return r.status } finally { d.destroy() } }
const native = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(4000) }); await r.body.cancel(); return r.status }
const tcp = u => new Promise((ok, no) => { const s = connect({ host: new URL(u).host, port: 443, timeout: 3000 }); s.on('connect', () => { ok(s.remoteFamily + ' from ' + s.localFamily); s.destroy() }); s.on('timeout', () => { no({ name: 'tcp-timeout' }); s.destroy() }); s.on('error', no) })
export const GET = async () => {
  const out = { id, age: Math.round((Date.now() - born) / 1000), ip: await time(async () => (await (await fetch('https://api.ipify.org', { signal: AbortSignal.timeout(3000) })).text()).split('.').slice(0, 2).join('.')) }
  await Promise.all(Object.entries(hosts).map(async ([k, u]) => { out[k] = { native: await time(() => native(u)), any: await time(() => via({})(u)), v4: await time(() => via({ family: 4 })(u)), tcp: await time(() => tcp(u)) } }))
  return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
}
