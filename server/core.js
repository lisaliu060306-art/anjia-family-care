import { chat, config, health, ping, scan, UpstreamError } from './providers.js'

// Nothing here writes to disk or logs a request body. Reports pass through memory only.
const MAX = 3_950_000
const json = (o, status = 200) => new Response(JSON.stringify(o), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
})
const digest = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s))))
const same = async (a, b) => { const [x, y] = [await digest(a), await digest(b)]; let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i]; return !d }
const decode = s => { try { return decodeURIComponent(s || '') } catch { return '' } }
const fails = new Map()
let checked

async function guard(req, env) {
  const want = env.AI_ACCESS_CODE || ''
  if (want.length < 12) return json({ error: '服务器还没有设置访问码（AI_ACCESS_CODE，至少 12 位）。' }, 503)
  const origin = req.headers.get('origin')
  if (origin && URL.parse(origin)?.host !== (req.headers.get('x-forwarded-host') || req.headers.get('host') || new URL(req.url).host))
    return json({ error: '来源不正确。' }, 403)
  const ip = (req.headers.get('x-real-ip') || 'local'), now = Date.now()
  const f = fails.get(ip)
  if (f && f.n >= 10 && now - f.at < 600_000) return json({ error: '尝试次数过多，请 10 分钟后再试。' }, 429)
  if (!await same(decode(req.headers.get('x-anjia-code')), want)) {
    if (fails.size > 5000) fails.clear()
    fails.set(ip, { n: f && now - f.at < 600_000 ? f.n + 1 : 1, at: now })
    return json({ error: '访问码不正确。' }, 401)
  }
  fails.delete(ip)
}

function explain(e) {
  if (e.name === 'TimeoutError') return json({ error: 'AI 响应超时。' }, 504)
  if (e instanceof UpstreamError) {
    const tag = `（代码 ${e.status}${e.code ? ' ' + e.code : ''}）`
    if (e.code === 'key-characters') return json({ error: 'Vercel 里的 AI_API_KEY 含有中文或特殊字符，不是完整的密钥。请重新粘贴完整的密钥，再重新部署。' }, 502)
    if (e.code === 'key-masked') return json({ error: 'Vercel 里的 AI_API_KEY 是打了星号的隐藏版本，不能使用。请在控制台重新复制完整的密钥，再重新部署。' }, 502)
    if (e.status === 0) return json({ error: '网站服务器暂时连不上 AI，请过一会儿再试。' + tag }, 502)
    if (/arrear/i.test(e.code) || e.status === 402) return json({ error: 'AI 账户欠费或余额不足，请充值。' + tag }, 502)
    if (/quota|FreeTier/i.test(e.code)) return json({ error: 'AI 免费额度已用完或未开通，请到模型控制台查看。' + tag }, 503)
    if (e.status === 401) return json({ error: 'AI 密钥不正确，请重新复制 AI_API_KEY。' + tag }, 502)
    if (e.status === 403) return json({ error: 'AI 密钥没有使用该模型的权限。' + tag }, 502)
    if (/NotOpen|NotActivat|ServiceNotOpen/i.test(e.code)) return json({ error: '豆包模型还没有开通。请到火山方舟控制台「开通管理」开通 Doubao-Seed-2.1-pro。' + tag }, 502)
    if (/Overdue|Balance/i.test(e.code)) return json({ error: 'AI 账户欠费或余额不足，请充值。' + tag }, 502)
    if (e.status === 404) return json({ error: 'AI 地址或模型名称不正确。' + tag }, 502)
    if (e.status === 429) return json({ error: 'AI 服务繁忙或额度用完，请稍后再试。' + tag }, 503)
    return json({ error: (e.status === 400 ? 'AI 服务没有接受这次请求。' : 'AI 服务暂时不可用。') + tag }, 502)
  }
  if (e.message === 'format') return json({ error: 'AI 返回的内容格式不对，请再试一次。' }, 502)
  if (e.message === 'truncated') return json({ error: '这一页内容太多，未能完整识别。' }, 502)
  return json({ error: 'AI 服务暂时不可用。' }, 502)
}

/** Edge servers must start answering within seconds; spaces keep the line open while the model reads. */
function patient(work) {
  const en = new TextEncoder()
  let beat
  return new Response(new ReadableStream({
    async start(ctl) {
      ctl.enqueue(en.encode(' '))
      beat = setInterval(() => ctl.enqueue(en.encode(' ')), 4000)
      const r = await work().then(json, explain)
      clearInterval(beat)
      try { ctl.enqueue(en.encode(await r.text())); ctl.close() } catch {}   // the visitor may have left
    },
    cancel() { clearInterval(beat) },
  }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } })
}
const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : ''

export async function handle(req, env = process.env) {
  const path = new URL(req.url).pathname
  let c
  try { c = config(env) } catch { return json({ error: 'AI_PROVIDER 设置不正确。' }, 503) }
  if (path === '/api/status' && req.method === 'GET') {
    if (!checked || Date.now() - checked.at > 60_000 || checked.c !== c.key + c.url) checked = { at: Date.now(), c: c.key + c.url, r: await health(c) }
    return json({ ...checked.r, ready: c.ok && (env.AI_ACCESS_CODE || '').length >= 12, label: c.label, scan: c.scan, chat: c.chat })
  }
  if (req.method !== 'POST' || !['/api/check', '/api/scan', '/api/chat'].includes(path)) return json({ error: 'Not found' }, 404)
  const bad = await guard(req, env)
  if (bad) return bad
  if (!c.ok) return json({ error: '服务器还没有设置 AI 密钥（AI_API_KEY）。' }, 503)
  if (path === '/api/check') {
    return patient(async () => ({ ok: true, label: c.label, model: await ping(c, AbortSignal.timeout(60_000)) }))
  }
  if (+req.headers.get('content-length') > MAX) return json({ error: '图片过大。' }, 413)
  let b
  try {
    const raw = await req.text()
    if (raw.length > MAX) return json({ error: '图片过大。' }, 413)
    b = JSON.parse(raw)
  } catch { return json({ error: '请求格式错误。' }, 400) }

  const signal = AbortSignal.timeout(170_000)
  if (path === '/api/scan') {
    if (!/^image\/(jpeg|png|webp)$/.test(b.mime) || typeof b.image !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(b.image)) return json({ error: '图片格式错误。' }, 400)
    return patient(() => scan(c, b, signal))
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
