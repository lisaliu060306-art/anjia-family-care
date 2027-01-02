// What is sent to the AI. No network code, so the WeChat mini program uses the same requests.
import { SCAN, chat as chatPrompt } from './prompts.js'

export class UpstreamError extends Error {
  constructor(status, code = '') { super('upstream ' + status); this.status = status; this.code = code }
}

export function parseJson(s) {
  s = String(s || '').replace(/<think>[\s\S]*?<\/think>/g, '')
  const a = s.indexOf('{'), b = s.lastIndexOf('}')
  if (a < 0 || b <= a) throw Error('format')
  try { return JSON.parse(s.slice(a, b + 1)) } catch { throw Error('format') }
}

// Answer straight away instead of reasoning first: transcription needs care, not thought.
const quick = c => c.kind === 'qwen' ? { enable_thinking: false } : c.kind === 'doubao' ? { thinking: { type: 'disabled' } } : {}

export const pingBody = c => ({ model: c.chat, ...(c.kind === 'anthropic' && { max_tokens: 2000 }), messages: [{ role: 'user', content: '只回答：好' }], ...quick(c) })

export function scanBody(c, { image, mime, ask = '请转录这一页，按要求输出 JSON。' }) {
  return c.kind === 'anthropic' ? {
    model: c.scan, max_tokens: 24000, system: SCAN,
    messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: mime, data: image } }, { type: 'text', text: ask }] }],
  } : {
    model: c.scan, temperature: 0, ...(c.kind !== 'qwen' && { max_tokens: c.kind === 'doubao' ? 16384 : 8192 }),
    response_format: { type: 'json_object' }, ...quick(c),
    messages: [
      { role: 'system', content: SCAN },
      { role: 'user', content: [{ type: 'image_url', image_url: { url: `data:${mime};base64,${image}` } }, { type: 'text', text: ask }] },
    ],
  }
}

export function chatBody(c, { question, person, today, history, context }) {
  const system = chatPrompt(person, today), messages = [...history, { role: 'user', content: `<档案>\n${context}\n</档案>\n\n问题：${question}` }]
  return c.kind === 'anthropic' ? { model: c.chat, max_tokens: 12000, system, messages }
    : { model: c.chat, max_tokens: 4096, temperature: 0.2, ...(c.think ? {} : quick(c)), messages: [{ role: 'system', content: system }, ...messages] }
}

// Health questions are also looked up, only on sites that doctors and health authorities stand behind.
const SITES = ['nhc.gov.cn', 'chinacdc.cn', 'nmpa.gov.cn', 'who.int', 'msdmanuals.cn', 'pumch.cn', 'cma.org.cn', 'yiigle.com', 'cnsoc.org', 'mayoclinic.org', 'nhs.uk', 'medlineplus.gov', 'cdc.gov', 'nih.gov', 'cancer.gov', 'heart.org', 'diabetes.org']
/** Alibaba lists its sources only through its own address, not the OpenAI-style one. */
export const searchUrl = c => c.url.split('/').slice(0, 3).join('/') + '/api/v1/services/aigc/multimodal-generation/generation'
export const searchHeaders = { 'X-DashScope-SSE': 'enable' }
export function searchBody(c, q) {
  const { model, messages, max_tokens, temperature, enable_thinking } = chatBody(c, q)
  return {
    model, input: { messages: messages.map(m => ({ role: m.role, content: [{ text: m.content }] })) },
    parameters: {
      incremental_output: true, max_tokens, temperature, ...(enable_thinking === false && { enable_thinking }), enable_search: true,
      search_options: { search_strategy: 'turbo', forced_search: true, enable_source: true, enable_citation: true, citation_format: '[ref_<number>]', assigned_site_list: SITES, intention_options: { prompt_intervene: '只检索与问题有关的医学科普、诊疗指南和药品说明书' } },
    },
  }
}
/** One event of a searched answer. */
export function searchPiece(e) {
  const o = e.output || {}, c = (o.choices || [])[0] || {}, t = c.message && c.message.content, end = c.finish_reason
  return {
    text: typeof t === 'string' ? t : Array.isArray(t) ? t.map(x => x.text || '').join('') : '',
    end: end && end !== 'null' ? end : '', sources: (o.search_info && o.search_info.search_results) || null, code: e.code || '',
  }
}
// Sources travel behind the answer, after a character that no answer contains.
export const MARK = '\u001e'
export const tail = list => list && list.length ? MARK + JSON.stringify(list.slice(0, 30).map(s => ({ n: s.index, title: String(s.title || '').slice(0, 120), site: String(s.site_name || '').slice(0, 40), url: String(s.url || '').slice(0, 600) }))) : ''

// The mini program reads the table and the prose as two requests, which keeps each one short.
export const parts = {
  table: '请转录这一页，按要求输出 JSON。本次只需要表格：完整输出 items、category 和 unclear，其余字段写 ""。没有表格时 items 写 []。',
  words: '请转录这一页，按要求输出 JSON。本次不需要表格：items 写 []，其余字段照常完整输出。',
}
/** Keeps the complete rows of an answer that was cut off. */
export function salvage(t) {
  const i = t.indexOf('"items"')
  if (i < 0) return null
  const rows = []
  for (const m of t.slice(i).matchAll(/\{[^{}]*\}/g)) try { rows.push(JSON.parse(m[0])) } catch {}
  return rows.length ? { category: (t.match(/"category"\s*:\s*"(\w+)"/) || [])[1], items: rows } : null
}
