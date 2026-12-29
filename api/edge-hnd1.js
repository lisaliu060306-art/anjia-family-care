// Temporary: reachability from the edge network. Sends no data.
export const config = { runtime: 'edge', regions: ['hnd1'] }
const go = async u => { const t = Date.now(); try { const r = await fetch(u + '?' + Math.random(), { signal: AbortSignal.timeout(6000) }); await r.body?.cancel(); return r.status === 401 ? Date.now() - t : 'x' + r.status } catch (e) { return e.name } }
export default async () => {
  const out = { region: 'hnd1', ali: [], doubao: [] }
  for (let i = 0; i < 5; i++) { const [a, d] = await Promise.all(['https://dashscope.aliyuncs.com/compatible-mode/v1/models', 'https://ark.cn-beijing.volces.com/api/v3/models'].map(u => Promise.all([go(u), go(u), go(u), go(u)]))); out.ali.push(...a); out.doubao.push(...d) }
  return new Response(JSON.stringify(out), { headers: { 'cache-control': 'no-store', 'content-type': 'application/json' } })
}
