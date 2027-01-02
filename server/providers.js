import { UpstreamError, chatBody, parseJson, pingBody, scanBody, searchBody, searchHeaders, searchPiece, searchUrl, tail } from './requests.js'
export { UpstreamError, parseJson }

const defaults = {
  qwen: { url: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen4-max', label: '通义千问', spare: ['qwen3.7-plus'] },
  doubao: { url: 'https://ark.cn-beijing.volces.com/api/v3', model: 'doubao-seed-2-1-pro-260915', label: '豆包', spare: ['doubao-seed-2-2-turbo-261215', 'doubao-seed-2-1-lite-260915', 'doubao-seed-evolving'] },
  anthropic: { url: 'https://api.anthropic.com/v1', model: 'claude-opus-5-6', label: 'Claude' },
  openai: { url: '', model: '', label: '自定义模型' },
}

// People paste the API Host in many shapes (bare host, /api/v1, full path). For Alibaba
// hosts only the host name matters; anything else falls back to the public address.
const address = (kind, u) => {
  u = u.trim().replace(/\/+$/, '')
  if (kind === 'doubao') return /^https?:\/\/(127\.0\.0\.1|localhost)[:/]|volces\.com/.test(u) ? u : ''   // ignore a leftover Alibaba address
  if (kind !== 'qwen' || !u || /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u)) return u
  const host = u.match(/([a-z0-9-]+\.)+(aliyuncs|qianwenaiapi)\.com/i)?.[0]
  return host ? `https://${host}/compatible-mode/v1` : defaults.qwen.url
}

// Copying a key often brings along spaces, quotes, invisible characters or its own name.
export const tidy = k => String(k || '').replace(/[\s\u00a0\u200b-\u200f\u2028-\u202f\u2060\ufeff"'`“”‘’]/g, '').replace(/^(AI_API_KEY|DASHSCOPE_API_KEY|ARK_API_KEY)=/i, '').replace(/^Bearer(?=sk-)/i, '')

export function config(env = process.env) {
  const key = tidy(env.AI_API_KEY)
  let kind = tidy(env.AI_PROVIDER).toLowerCase() || 'qwen'
  // Volcengine keys have their own shape, so swapping only the key is enough to switch.
  if (kind === 'qwen' && /^(ark-|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.test(key)) kind = 'doubao'
  const d = defaults[kind]
  if (!d) throw Error('AI_PROVIDER must be qwen, doubao, anthropic or openai')
  const c = {
    kind, label: d.label,
    key,
    url: address(kind, env.AI_BASE_URL || '') || d.url,
    scan: env.AI_SCAN_MODEL || d.model,
    chat: env.AI_CHAT_MODEL || env.AI_SCAN_MODEL || d.model,
    think: env.AI_CHAT_THINKING === 'true',
  }
  // Used only when the owner has not pinned a model: some accounts lack access to the newest one.
  c.spare = !env.AI_SCAN_MODEL && !env.AI_CHAT_MODEL && d.spare || []
  c.ok = !!(c.url && c.scan && c.chat && (c.key || kind === 'openai'))
  return c
}

async function once(c, url, path, body, signal, extra) {
  if (/[^\x21-\x7e]/.test(c.key)) throw new UpstreamError(0, 'key-characters')
  if (/\*{3}|\.{3}/.test(c.key)) throw new UpstreamError(0, 'key-masked')
  const headers = { 'content-type': 'application/json', ...extra }
  if (c.kind === 'anthropic') Object.assign(headers, { 'x-api-key': c.key, 'anthropic-version': '2023-06-01' })
  else if (c.key) headers.authorization = 'Bearer ' + c.key
  // Everything is streamed, so a healthy service answers quickly. Silence means a stuck connection.
  const ctl = new AbortController(), stop = () => ctl.abort(signal.reason)
  signal?.addEventListener('abort', stop, { once: true })
  if (signal?.aborted) stop()
  const slow = setTimeout(() => ctl.abort(Error('slow')), c.patience || 22_000)
  let r
  try { r = await fetch(url + path, { method: 'POST', headers, body: JSON.stringify(body), signal: ctl.signal }) } catch (e) {
    if (signal?.aborted) throw signal.reason
    const why = ctl.signal.aborted ? 'slow' : e.cause?.code || ''
    throw new UpstreamError(0, /^\w{1,40}$/.test(why) ? why : 'network')
  } finally { clearTimeout(slow) }
  if (r.ok) return r
  // Keep only the short error code. Provider messages can echo the request, which holds medical data.
  const e = await r.json().catch(() => ({})), code = String(e.error?.code || e.code || e.error?.type || '')
  throw new UpstreamError(r.status, /^[\w.-]{1,60}$/.test(code) ? code : '')
}

/** Tries the configured address and model, then the known-good alternatives. */
async function call(c, path, body, signal) {
  const urls = [...new Set([c.url, ...(c.kind === 'qwen' && c.url.startsWith('https:') ? [defaults.qwen.url] : [])])]
  const models = [...new Set([body.model, ...c.spare])]
  const { thinking, response_format, ...plain } = body
  const send = async (url, model) => {
    try { return await once(c, url, path, { ...body, model }, signal) } catch (e) {
      // Optional settings differ between Doubao models; the prompt alone still asks for JSON.
      if (c.kind !== 'doubao' || e.status !== 400 || !(thinking || response_format)) throw e
      return once(c, url, path, { ...plain, model }, signal)
    }
  }
  let first, stuck = 0
  for (const model of models) for (let i = 0; i < urls.length;) {
    try { return { r: await send(urls[i], model), model } } catch (e) {
      if (!(e instanceof UpstreamError)) throw e
      // An answer from the provider says more than a failed connection.
      if (!first || (!first.status && e.status)) first = e
      if (e.code.startsWith('key-')) throw e
      if (e.status === 0) { if (++stuck >= 4) throw first; if (stuck % 2) continue; i++; continue }   // same request again, then the other address
      // Another address or model cannot fix an unpaid bill, a rate limit or an outage.
      if (/arrear/i.test(e.code) || ![400, 401, 403, 404].includes(e.status)) throw e
      i++
    }
  }
  throw first
}

/** Yields plain text pieces whichever provider is in use. */
async function* stream(c, body, signal, used = {}) {
  const ant = c.kind === 'anthropic', { r, model } = await call(c, ant ? '/messages' : '/chat/completions', { ...body, stream: true }, signal)
  used.model = model
  let end = ''
  for await (const data of sse(r.body)) {
    if (data === '[DONE]') { end ||= 'stop'; break }
    const e = JSON.parse(data)
    if (e.type === 'error' || e.error) throw new UpstreamError(502)
    if (e.type === 'message_delta') end = e.delta?.stop_reason || end
    if (e.type === 'message_stop') end ||= 'stop'
    const t = ant ? (e.delta?.type === 'text_delta' ? e.delta.text : '') : e.choices?.[0]?.delta?.content
    if (t) yield t
    if (e.choices?.[0]?.finish_reason) end = e.choices[0].finish_reason
  }
  if (!end) throw new UpstreamError(502)
  used.cut = end === 'length' || end === 'max_tokens'
}

/** What can be said about the setup without revealing the key or spending anything. */
export async function health(c) {
  const key = !c.key ? 'missing' : /[^\x21-\x7e]/.test(c.key) ? 'characters' : /\*{3}|\.{3}/.test(c.key) ? 'masked' : c.key.length < 20 ? 'short' : 'ok'
  let reach
  try { const r = await fetch(c.url + '/models', { signal: AbortSignal.timeout(8000) }); await r.body?.cancel(); reach = 'yes' } catch (e) { reach = String(e.cause?.code || e.name || 'no').slice(0, 40) }
  return { key, reach }
}

/** A tiny request with no family data, to prove that key, address and model work. */
export async function ping(c, signal) {
  const used = {}
  for await (const _ of stream(c, pingBody(c), signal, used)) ;
  return used.model
}

export async function scan(c, page, signal) {
  try { return await read(c, page, signal) } catch (e) {
    if (e.message !== 'format') throw e
    return read(c, page, signal)   // a malformed reply is usually a one-off
  }
}
async function read(c, { image, mime, ask }, signal) {
  const used = {}
  const body = scanBody(c, { image, mime, ask })
  let text = ''
  try { for await (const t of stream({ ...c, patience: 45_000 }, body, signal, used)) text += t } catch (e) {
    throw signal?.aborted && text ? Object.assign(Error('late'), { text }) : e   // the caller may still use what arrived
  }
  if (used.cut) throw Object.assign(Error('truncated'), { text })
  return parseJson(text)
}

/** Answers with web sources when asked to. If the search is not available, answers without it. */
export async function* chat(c, q, signal) {
  if (q.web && c.kind === 'qwen') {
    let said = false
    try { for await (const t of searched(c, q, signal)) { said = true; yield t } return } catch (e) {
      if (said || signal?.aborted || !(e instanceof UpstreamError) || e.code.startsWith('key-') || /arrear/i.test(e.code)) throw e
    }
  }
  yield* stream(c, chatBody(c, q), signal)
}
async function* searched(c, q, signal) {
  const r = await once({ ...c, patience: 10_000 }, searchUrl(c), '', searchBody(c, q), signal, searchHeaders)
  let end = '', sources
  for await (const data of sse(r.body)) {
    const p = searchPiece(JSON.parse(data))
    if (p.code) throw new UpstreamError(502, /^[\w.-]{1,60}$/.test(p.code) ? p.code : '')
    if (p.sources?.length) sources = p.sources
    if (p.text) yield p.text
    end = p.end || end
  }
  if (!end) throw new UpstreamError(502)
  if (sources) yield tail(sources)
}

export async function* sse(body) {
  const dec = new TextDecoder()
  let buf = ''
  for await (const chunk of body) {
    buf += dec.decode(chunk, { stream: true })
    const rows = buf.split(/\r?\n/)
    buf = rows.pop()
    for (const l of rows) if (l.startsWith('data:')) yield l.slice(5).trim()
  }
  if (buf.startsWith('data:')) yield buf.slice(5).trim()
}
