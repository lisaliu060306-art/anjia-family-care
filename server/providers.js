import { SCAN, chat as chatPrompt } from './prompts.js'

const defaults = {
  qwen: { url: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen4-max', label: '通义千问' },
  anthropic: { url: 'https://api.anthropic.com/v1', model: 'claude-opus-5-6', label: 'Claude' },
  openai: { url: '', model: '', label: '自定义模型' },
}

// Model Studio shows a bare "API Host"; accept that as well as the full address.
const address = (kind, u) => {
  u = u.trim().replace(/\/+$/, '')
  if (u && !/^https?:\/\//.test(u)) u = 'https://' + u
  return kind === 'qwen' && /^https:\/\/[^/]+$/.test(u) ? u + '/compatible-mode/v1' : u
}

export function config(env = process.env) {
  const kind = env.AI_PROVIDER || 'qwen', d = defaults[kind]
  if (!d) throw Error('AI_PROVIDER must be qwen, anthropic or openai')
  const c = {
    kind, label: d.label,
    key: (env.AI_API_KEY || '').trim(),
    url: address(kind, env.AI_BASE_URL || d.url),
    scan: env.AI_SCAN_MODEL || d.model,
    chat: env.AI_CHAT_MODEL || env.AI_SCAN_MODEL || d.model,
    think: env.AI_CHAT_THINKING === 'true',
  }
  c.ok = !!(c.url && c.scan && c.chat && (c.key || kind === 'openai'))
  return c
}

export class UpstreamError extends Error {
  constructor(status) { super('upstream ' + status); this.status = status }
}

async function call(c, path, body, signal) {
  const headers = { 'content-type': 'application/json' }
  if (c.kind === 'anthropic') Object.assign(headers, { 'x-api-key': c.key, 'anthropic-version': '2023-06-01' })
  else if (c.key) headers.authorization = 'Bearer ' + c.key
  const r = await fetch(c.url + path, { method: 'POST', headers, body: JSON.stringify(body), signal })
  if (!r.ok) {
    // Status only: provider error bodies can echo the request, which holds medical data.
    await r.body?.cancel()
    throw new UpstreamError(r.status)
  }
  return r
}

export function parseJson(s) {
  s = String(s || '').replace(/<think>[\s\S]*?<\/think>/g, '')
  const a = s.indexOf('{'), b = s.lastIndexOf('}')
  if (a < 0 || b <= a) throw Error('no json')
  return JSON.parse(s.slice(a, b + 1))
}

export async function scan(c, { image, mime }, signal) {
  const ask = '请转录这一页，按要求输出 JSON。'
  if (c.kind === 'anthropic') {
    const j = await (await call(c, '/messages', {
      model: c.scan, max_tokens: 24000, system: SCAN,
      messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: mime, data: image } }, { type: 'text', text: ask }] }],
    }, signal)).json()
    if (j.stop_reason === 'max_tokens') throw Error('truncated')
    return parseJson(j.content?.filter(b => b.type === 'text').map(b => b.text).join(''))
  }
  const j = await (await call(c, '/chat/completions', {
    model: c.scan, max_tokens: 8192, temperature: 0,
    response_format: { type: 'json_object' },
    ...(c.kind === 'qwen' && { enable_thinking: false }),
    messages: [
      { role: 'system', content: SCAN },
      { role: 'user', content: [{ type: 'image_url', image_url: { url: `data:${mime};base64,${image}` } }, { type: 'text', text: ask }] },
    ],
  }, signal)).json()
  const m = j.choices?.[0]
  if (m?.finish_reason === 'length') throw Error('truncated')
  return parseJson(m?.message?.content)
}

/** Yields plain text pieces whichever provider is in use. */
export async function* chat(c, { question, person, today, history, context }, signal) {
  const system = chatPrompt(person, today)
  const messages = [...history, { role: 'user', content: `<档案>\n${context}\n</档案>\n\n问题：${question}` }]
  const r = c.kind === 'anthropic'
    ? await call(c, '/messages', { model: c.chat, max_tokens: 12000, system, messages, stream: true }, signal)
    : await call(c, '/chat/completions', {
      model: c.chat, max_tokens: 4096, temperature: 0.2, stream: true,
      ...(c.kind === 'qwen' && { enable_thinking: c.think }),
      messages: [{ role: 'system', content: system }, ...messages],
    }, signal)
  let ended = false
  for await (const data of sse(r.body)) {
    if (data === '[DONE]') { ended = true; break }
    const e = JSON.parse(data)
    if (e.type === 'error' || e.error) throw new UpstreamError(502)
    if (e.type === 'message_stop' || e.choices?.[0]?.finish_reason) ended = true
    const t = c.kind === 'anthropic' ? (e.delta?.type === 'text_delta' ? e.delta.text : '') : e.choices?.[0]?.delta?.content
    if (t) yield t
  }
  if (!ended) throw new UpstreamError(502)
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
