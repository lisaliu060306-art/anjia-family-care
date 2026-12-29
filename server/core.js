import { createHash, timingSafeEqual } from 'node:crypto'
import { chat, config, scan, UpstreamError } from './providers.js'

// Nothing here writes to disk or logs a request body. Reports pass through memory only.
const MAX = 4_400_000
const json = (o, status = 200) => new Response(JSON.stringify(o), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
})
const digest = s => createHash('sha256').update(String(s)).digest()
const decode = s => { try { return decodeURIComponent(s || '') } catch { return '' } }
const fails = new Map()

function guard(req, env) {
  const want = env.AI_ACCESS_CODE || ''
  if (want.length < 12) return json({ error: '服务器还没有设置访问码（AI_ACCESS_CODE，至少 12 位）。' }, 503)
  const origin = req.headers.get('origin')
  if (origin && URL.parse(origin)?.host !== (req.headers.get('x-forwarded-host') || req.headers.get('host') || new URL(req.url).host))
    return json({ error: '来源不正确。' }, 403)
  const ip = (req.headers.get('x-real-ip') || 'local'), now = Date.now()
  const f = fails.get(ip)
  if (f && f.n >= 10 && now - f.at < 600_000) return json({ error: '尝试次数过多，请 10 分钟后再试。' }, 429)
  if (!timingSafeEqual(digest(decode(req.headers.get('x-anjia-code'))), digest(want))) {
    if (fails.size > 5000) fails.clear()
    fails.set(ip, { n: f && now - f.at < 600_000 ? f.n + 1 : 1, at: now })
    return json({ error: '访问码不正确。' }, 401)
  }
  fails.delete(ip)
}

function explain(e) {
  if (e.name === 'TimeoutError') return json({ error: 'AI 响应超时。' }, 504)
  if (e instanceof UpstreamError) {
    if (e.status === 401 || e.status === 403) return json({ error: 'AI 服务密钥无效或没有该模型的权限。' }, 502)
    if (e.status === 402) return json({ error: 'AI 账户余额不足。' }, 502)
    if (e.status === 429) return json({ error: 'AI 服务繁忙或额度用完，请稍后再试。' }, 503)
  }
  if (e.message === 'truncated') return json({ error: '这一页内容太多，未能完整识别。' }, 502)
  return json({ error: 'AI 服务暂时不可用。' }, 502)
}

const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : ''

export async function handle(req, env = process.env) {
  const path = new URL(req.url).pathname
  let c
  try { c = config(env) } catch { return json({ error: 'AI_PROVIDER 设置不正确。' }, 503) }
  if (path === '/api/status' && req.method === 'GET')
    return json({ ready: c.ok && (env.AI_ACCESS_CODE || '').length >= 12, label: c.label, scan: c.scan, chat: c.chat })
  if (req.method !== 'POST' || !['/api/check', '/api/scan', '/api/chat'].includes(path)) return json({ error: 'Not found' }, 404)
  const bad = guard(req, env)
  if (bad) return bad
  if (!c.ok) return json({ error: '服务器还没有设置 AI 密钥（AI_API_KEY）。' }, 503)
  if (path === '/api/check') return json({ ok: true, label: c.label, scan: c.scan, chat: c.chat })
  if (+req.headers.get('content-length') > MAX) return json({ error: '图片过大。' }, 413)
  let b
  try {
    const raw = await req.text()
    if (raw.length > MAX) return json({ error: '图片过大。' }, 413)
    b = JSON.parse(raw)
  } catch { return json({ error: '请求格式错误。' }, 400) }

  const signal = AbortSignal.any([req.signal, AbortSignal.timeout(170_000)].filter(Boolean))
  if (path === '/api/scan') {
    if (!/^image\/(jpeg|png|webp)$/.test(b.mime) || typeof b.image !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(b.image)) return json({ error: '图片格式错误。' }, 400)
    try { return json(await scan(c, b, signal)) } catch (e) { return explain(e) }
  }

  const question = str(b.question, 1000).trim(), context = str(b.context, 60_000)
  if (!question || !context) return json({ error: '请输入问题。' }, 400)
  const history = (Array.isArray(b.history) ? b.history : []).slice(-8)
    .filter(m => ['user', 'assistant'].includes(m?.role) && m.content).map(m => ({ role: m.role, content: str(m.content, 2000) }))
  while (history[0]?.role === 'assistant') history.shift()
  const it = chat(c, { question, context, history, person: str(b.person, 18) || '家人', today: /^\d{4}-\d\d-\d\d$/.test(b.today) ? b.today : new Date().toISOString().slice(0, 10) }, signal)
  let first
  try { first = await it.next() } catch (e) { return explain(e) }
  if (first.done) return json({ error: 'AI 没有给出回答，请换个问法。' }, 502)
  const en = new TextEncoder()
  return new Response(new ReadableStream({
    start(ctl) { ctl.enqueue(en.encode(first.value)) },
    async pull(ctl) {
      try {
        const n = await it.next()
        n.done ? ctl.close() : ctl.enqueue(en.encode(n.value))
      } catch (e) { ctl.error(e) }   // the browser sees a broken stream, never a silently cut answer
    },
    cancel() { it.return() },
  }), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } })
}
