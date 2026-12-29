// Temporary: measures how reliably this server reaches fixed AI addresses. Sends no data.
let last
const hosts = ['https://dashscope.aliyuncs.com/compatible-mode/v1/models', 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/models', 'https://ark.cn-beijing.volces.com/api/v3/models', 'https://api.anthropic.com/v1/models']
export const GET = async () => {
  if (!last || Date.now() - last.at > 20_000) {
    const one = async u => { const t = Date.now(); try { const r = await fetch(u, { signal: AbortSignal.timeout(12_000), headers: { connection: 'close' } }); await r.body?.cancel(); return `${r.status} ${Date.now() - t}ms` } catch (e) { return `${e.cause?.code || e.name} ${Date.now() - t}ms` } }
    const res = await Promise.all(hosts.map(async u => [new URL(u).host, await Promise.all([1, 2, 3, 4].map(() => one(u)))]))
    last = { at: Date.now(), region: process.env.VERCEL_REGION, ...Object.fromEntries(res) }
  }
  return new Response(JSON.stringify(last, null, 1), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
}
