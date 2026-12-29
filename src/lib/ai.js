// The only file that talks to the network with family data, and only after consent.
import { validDate, types } from './logic.js'

async function post(path, code, body, signal) {
  let r
  try {
    r = await fetch('/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-anjia-code': encodeURIComponent(code) }, body: JSON.stringify(body), signal })
  } catch (e) { if (signal?.aborted) throw e; throw Error('连接不到 AI 服务，请检查网络。') }
  if (!r.ok) throw Object.assign(Error((await r.json().catch(() => ({}))).error || 'AI 服务暂时不可用。'), { status: r.status })
  return r
}
// Long jobs answer 200 at once and put any problem in the body.
async function result(r) {
  const j = await r.json().catch(() => { throw Error('连接中断了，请再试一次。') })
  if (j.error) throw Error(j.error)
  return j
}
export async function status() {
  try {
    const r = await fetch('/api/status', { cache: 'no-store' })
    return r.ok && r.headers.get('content-type')?.includes('json') ? await r.json() : { ready: false, missing: true }
  } catch { return { ready: false, offline: true } }
}
export const check = code => post('check', code, {}).then(result)

const s = (v, n = 200) => v == null || typeof v === 'object' ? '' : String(v).trim().slice(0, n)
export function normalize(j) {
  const flag = f => /^(high|h|↑|偏高)$/i.test(f) ? 'high' : /^(low|l|↓|偏低)$/i.test(f) ? 'low' : f && !/^(normal|正常|-)$/i.test(f) ? 'abnormal' : ''
  return {
    category: types[j.category] ? j.category : 'other', title: s(j.title, 120), date: validDate(s(j.examDate)) ? s(j.examDate) : '',
    hospital: [s(j.hospital, 80), s(j.department, 38)].filter(Boolean).join(' '), text: s(j.text, 60000), conclusion: s(j.conclusion, 5000), advice: s(j.advice, 3000),
    items: (Array.isArray(j.items) ? j.items : []).slice(0, 300).map(i => ({ name: s(i?.name, 80), code: s(i?.code, 20), value: s(i?.value, 80), unit: s(i?.unit, 30), range: s(i?.range, 80), flag: flag(s(i?.flag, 20)) })).filter(i => i.name),
    unclear: (Array.isArray(j.unclear) ? j.unclear : []).map(x => s(x)).filter(Boolean).slice(0, 10),
  }
}
export const scan = async (code, image, signal) => normalize(await result(await post('scan', code, image, signal)))

export async function chat(code, body, onText, signal) {
  const r = await post('chat', code, body, signal), dec = new TextDecoder(), rd = r.body.getReader()
  let text = ''
  for (;;) {
    let n
    try { n = await rd.read() } catch (e) { if (signal?.aborted) throw e; throw Error('回答中断了，请再试一次。') }
    if (n.done) break
    onText(text += dec.decode(n.value, { stream: true }))
  }
  return text.replace(/\*\*/g, '').trim()
}
