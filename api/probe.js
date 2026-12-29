// Temporary: counts how often fresh connections hang, with and without quick retries. Sends no data.
import { Agent, fetch as get } from 'undici'
import { dial } from '../server/dial.js'
const u = 'https://dashscope.aliyuncs.com/compatible-mode/v1/models', a = 'https://ark.cn-beijing.volces.com/api/v3/models'
let last
export const GET = async () => {
  if (!last || Date.now() - last.at > 20_000) {
    const raw = async x => { const t = Date.now(), d = new Agent({ connect: { timeout: 2500, family: 4 } }); try { const r = await get(x, { dispatcher: d }); await r.body.cancel(); return Date.now() - t } catch (e) { return e.cause?.code || e.name } finally { d.destroy() } }
    const fixed = async x => { const t = Date.now(); try { const r = await dial(x, { signal: AbortSignal.timeout(20_000) }); await r.body.cancel(); return Date.now() - t } catch (e) { return e.cause?.code || e.name } }
    const run = async (f, x) => (await Promise.all(Array.from({ length: 10 }, async () => { const o = []; for (let i = 0; i < 1; i++) o.push(await f(x)); return o }))).flat()
    const sum = r => ({ ok: r.filter(Number.isFinite).length, of: r.length, slowest: Math.max(...r.filter(Number.isFinite)), errors: [...new Set(r.filter(x => !Number.isFinite(x)))] })
    last = { at: Date.now(), once: { alibaba: sum(await run(raw, u)), doubao: sum(await run(raw, a)) }, retried: { alibaba: sum(await run(fixed, u)), doubao: sum(await run(fixed, a)) } }
  }
  return new Response(JSON.stringify(last), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
}
