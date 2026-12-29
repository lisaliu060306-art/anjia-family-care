// Temporary: reachability from one region. Sends no data.
export const config = { runtime: 'edge', regions: ['fra1'] }
const go = async u => { const t = Date.now(); try { const r = await fetch(u, { signal: AbortSignal.timeout(6000) }); await r.body?.cancel(); return r.status + ' ' + (Date.now() - t) } catch (e) { return e.name + ' ' + (Date.now() - t) } }
export default async () => {
  const [ali, doubao, intl] = await Promise.all(['https://dashscope.aliyuncs.com/compatible-mode/v1/models', 'https://ark.cn-beijing.volces.com/api/v3/models', 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/models'].map(u => Promise.all([1, 2, 3, 4].map(() => go(u)))))
  return new Response(JSON.stringify({ region: process.env.VERCEL_REGION, ali, doubao, intl }), { headers: { 'cache-control': 'no-store', 'content-type': 'application/json' } })
}
