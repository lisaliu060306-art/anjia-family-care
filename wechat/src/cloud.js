// The cloud function: the only part that holds the AI key. It stores no report text and logs none.
import https from 'node:https'
import http from 'node:http'
import cloud from 'wx-server-sdk'
import { chat, config, parseJson, ping, scan } from '../../server/providers.js'
import { reason } from '../../server/reason.js'

// WeChat may run older Node versions that lack these.
if (!globalThis.fetch) globalThis.fetch = (url, { method = 'GET', headers, body, signal } = {}) => new Promise((ok, no) => {
  const q = (url.startsWith('https:') ? https : http).request(url, { method, headers: { ...headers, ...(body && { 'content-length': Buffer.byteLength(body) }) } }, s => {
    ok({ ok: s.statusCode < 300, status: s.statusCode, body: s, async json() { let t = ''; s.setEncoding('utf8'); for await (const c of s) t += c; return JSON.parse(t) } })
  })
  signal?.addEventListener('abort', () => q.destroy(Error('aborted')))
  q.on('error', e => no(Object.assign(Error('fetch failed'), { cause: e }))); q.end(body)
})
const deadline = ms => { const c = new AbortController(); setTimeout(() => c.abort(Object.assign(Error('timeout'), { name: 'TimeoutError' })), ms).unref?.(); return c.signal }

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const day = () => new Date(Date.now() + 288e5).toISOString().slice(0, 10)   // China time
const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : ''

let noDb = false
const tally = new Map()
function rough(who, each, all) {
  const add = k => { const n = (tally.get(k) || 0) + 1; tally.set(k, n); return n }
  if (tally.size > 500) tally.clear()
  return add(`${day()}-${who}`) <= each && add(day() + '-all') <= all
}
/** Counts calls per person and in total, so that a mistake cannot run up the AI bill. */
async function spend(who, env) {
  const open = env.OPEN_TO_ALL === 'true', each = +env.DAILY_LIMIT || (open ? 30 : 200), all = +env.DAILY_TOTAL || (open ? 1000 : 400)
  let db, _
  try { db = cloud.database(); _ = db.command } catch { noDb = true }
  const bump = async (id, max) => {
    const doc = db.collection('anjia_usage').doc(id)
    const { stats } = await doc.update({ data: { n: _.inc(1) } }).catch(e => { if (/not exist|不存在|-502003|-502005|-502001/i.test(e.message || e.errMsg || '')) return { stats: { updated: 0 } }; throw e })
    if (!stats.updated) { await doc.set({ data: { n: 1, day: day() } }); return true }
    return (await doc.get()).data.n <= max
  }
  const count = async () => await bump(`${day()}-${who}`, each) && await bump(day() + '-all', all)
  const soon = p => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(Error('slow')), 3000) })]).finally(() => clearTimeout(t)) }
  let ok
  // Newer cloud environments may have no document database at all: then count in memory, which is only a rough limit.
  if (noDb) ok = !open && rough(who, each, all)
  else try { ok = await soon(count()) } catch {
    try { await soon(db.createCollection('anjia_usage')); ok = await soon(count()) } catch { noDb = true; ok = !open && rough(who, each, all) }
  }
  if (!ok) throw Object.assign(Error('今天的 AI 次数用完了，请明天再试。'), { plain: true })
}

/** Keeps the complete rows of an answer that was cut off. */
export function salvage(t) {
  const i = t.indexOf('"items"')
  if (i < 0) return null
  const rows = []
  for (const m of t.slice(i).matchAll(/\{[^{}]*\}/g)) try { rows.push(JSON.parse(m[0])) } catch {}
  return rows.length ? rows : null
}
// A cloud function may run for 60 seconds. Reading the table and the prose as two calls keeps each one short.
const parts = {
  table: '请转录这一页，按要求输出 JSON。本次只需要表格：完整输出 items、category 和 unclear，其余字段写 ""。没有表格时 items 写 []。',
  words: '请转录这一页，按要求输出 JSON。本次不需要表格：items 写 []，其余字段照常完整输出。',
}

export async function main(event, _ctx, env = process.env) {
  try {
    const { OPENID } = cloud.getWXContext()
    if (!OPENID) return { error: '请在微信小程序里使用。' }
    let c
    try { c = config(env) } catch { return { error: 'AI_PROVIDER 设置不正确。' } }
    if (!c.ok) return { error: '云函数还没有设置 AI 密钥（AI_API_KEY）。' }
    const signal = deadline(52_000)
    if (event.action === 'check') { await spend(OPENID, env); return { ok: true, label: c.label, model: await ping(c, signal) } }

    if (event.action === 'scan') {
      const file = str(event.file, 400), ask = parts[event.part]
      if (!ask || !/^cloud:\/\/[^?#]+\/scan\/[0-9a-f-]{36}\.jpg$/.test(file)) return { error: '图片格式错误。' }
      await spend(OPENID, env)
      const { fileContent } = await cloud.downloadFile({ fileID: file })
      if (fileContent.length > 6e6) return { error: '图片过大。' }
      try { return { page: await scan(c, { mime: 'image/jpeg', image: fileContent.toString('base64'), ask }, signal) } } catch (e) {
        const items = event.part === 'table' && e.text && salvage(e.text)
        if (items) return { page: { category: e.text.match(/"category"\s*:\s*"(\w+)"/)?.[1], items }, cut: true }
        throw e
      }
    }
    if (event.action === 'chat') {
      const question = str(event.question, 1000).trim(), context = str(event.context, 60_000)
      if (!question || !context) return { error: '请输入问题。' }
      const history = (Array.isArray(event.history) ? event.history : []).slice(-8)
        .filter(m => ['user', 'assistant'].includes(m?.role) && m.content).map(m => ({ role: m.role, content: str(m.content, 2000) }))
      while (history[0]?.role === 'assistant') history.shift()
      await spend(OPENID, env)
      let text = ''
      try { for await (const t of chat(c, { question, context, history, person: str(event.person, 18) || '家人', today: day() }, signal)) text += t } catch (e) {
        if (text.length < 40) throw e
        return { text: text + '\n（回答没有写完，可以再问一次。）', cut: true }
      }
      return text ? { text } : { error: 'AI 没有给出回答，请换个问法。' }
    }
    return { error: '不支持的操作。' }
  } catch (e) {
    return { error: e.plain ? e.message : reason(e)[0].replace('网站服务器', '云函数').replace('，再重新部署', '') }
  }
}
export { parseJson }
