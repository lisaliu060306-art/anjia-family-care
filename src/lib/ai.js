// The only file that talks to the network with family data, and only after consent.
import { normalize } from './normalize.js'
import { unpack } from './logic.js'
export { normalize }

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

export const scan = async (code, image, signal) => normalize(await result(await post('scan', code, image, signal)))

export async function chat(code, body, onText, signal) {
  const r = await post('chat', code, body, signal), dec = new TextDecoder(), rd = r.body.getReader()
  let text = ''
  for (;;) {
    let n
    try { n = await rd.read() } catch (e) { if (signal?.aborted) throw e; throw Error('回答中断了，请再试一次。') }
    if (n.done) break
    onText((text += dec.decode(n.value, { stream: true })).split('\u001e')[0])
  }
  return text.includes('\u001e') ? unpack(text) : unpack(text + '\u001e[]')
}
