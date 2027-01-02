import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { webcrypto as wc, randomUUID } from 'node:crypto'

const dir = new URL('../wechat/', import.meta.url), need = createRequire(import.meta.url)
// The repo is type: module, WeChat uses CommonJS, so load copies from outside it.
const tmp = mkdtempSync(tmpdir() + '/anjia-')
for (const f of ['crypto.js', 'logic.js']) copyFileSync(new URL('miniprogram/lib/' + f, dir), `${tmp}/${f}`)
const C = need(tmp + '/crypto.js'), rand = n => wc.getRandomValues(new Uint8Array(n))
const wasm = () => WebAssembly.instantiate(readFileSync(new URL('miniprogram/lib/crypto.wasm', dir)), {})
const theirs = async (key, id, iv, data) => {
  const k = await wc.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt'])
  return Buffer.concat([iv, Buffer.from(await wc.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(id) }, k, data))])
}
const cases = async () => {
  for (const n of [0, 1, 15, 16, 17, 1000, 262144, 262145, 700_001]) {
    const key = rand(32), iv = rand(12), id = n % 2 ? 'index' : randomUUID(), data = Buffer.alloc(n)
    for (let i = 0; i < n; i += 65536) wc.getRandomValues(data.subarray(i, i + 65536))
    const ours = C.seal(id, data, key, iv)
    assert.ok(Buffer.from(ours).equals(await theirs(key, id, iv, data)), 'seal ' + n)
    assert.ok(Buffer.from(C.open(id, ours, key)).equals(data), 'open ' + n)
    const bad = ours.slice(); bad[bad.length - 1 - (n > 20 ? 18 : 0)] ^= 1
    assert.throws(() => C.open(id, bad, key), /密码错误/)
    assert.throws(() => C.open(id + 'x', ours, key), /密码错误/)
  }
}
const kdf = async pw => {
  const salt = rand(16), k = await wc.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits'])
  const want = await wc.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 6e5, salt }, k, 256)
  assert.ok(Buffer.from(await C.derive(pw, salt)).equals(Buffer.from(want)))
}
test('encryption without wasm matches the website', cases)
test('key derivation without wasm matches the website', () => kdf('家庭密码 2026'))
test('encryption with wasm matches the website', async () => { assert.ok(await C.load(wasm)); await cases() })
test('key derivation with wasm matches the website', async () => { await kdf('家庭密码 2026'); await kdf('x'.repeat(90)) })
const iphone = change => async () => { const { instance } = await wasm(), e = {}; for (const k in instance.exports) if (typeof instance.exports[k] === 'function' || k === 'memory') e[k] = instance.exports[k]; change?.(e); return { instance: { exports: e } } }
test('works on iPhones, which pass on only functions and memory', async () => {
  assert.ok(await C.load(iphone())); await cases(); await kdf('家庭密码 2026')
})
test('a phone whose wasm misbehaves falls back to the plain version', async () => {
  for (const f of [e => { delete e.memory }, e => { delete e.at }, e => { e.gcmEnd = () => {} }, e => { e.pbkRun = () => {} }, e => { const m = e.memory.buffer.slice(0); e.memory = { buffer: m } }]) assert.equal(await C.load(iphone(f)), false)
  const key = rand(32), d = rand(500); assert.deepEqual(Buffer.from(C.open('index', C.seal('index', d, key, rand(12)), key)), Buffer.from(d))
  assert.ok(await C.load(wasm))
})
test('text conversion', () => { const s = '安家 é 😀\n123'; assert.deepEqual(Buffer.from(C.utf8(s)), Buffer.from(s)); assert.equal(C.text(Buffer.from(s)), s) })
test('no syntax that older phones reject', () => {
  for (const f of ['crypto.js', 'logic.js']) assert.doesNotMatch(readFileSync(`${tmp}/${f}`, 'utf8'), /\(\?<|\?\?=|\|\|=/)
})

// ---- cloud function
let asked, mode = '', bodies = [], counts = new Map(), dbDown = false
const up = createServer(async (q, s) => {
  let b = ''; for await (const c of q) b += c
  if (q.url.startsWith('/api/v1/tokens')) { asked = [q.url, q.headers.authorization]; return mode === 'key' ? s.writeHead(401).end('{"code":"InvalidApiKey","message":"secret"}') : s.end('{"token":"st-abc","expires_at":1}') }
  b = JSON.parse(b); bodies.push(b)
  const say = t => s.write('data: ' + JSON.stringify({ choices: [{ delta: { content: t } }] }) + '\n\n'), end = r => s.end(`data: {"choices":[{"delta":{},"finish_reason":"${r}"}]}\n\n`)
  if (mode === 'key') return s.writeHead(401).end('{"error":{"code":"invalid","message":"secret"}}')
  if (mode === 'cut') { say('{"category":"blood","items":[{"name":"白细胞","value":"6.1"},{"name":"红细胞","value":"4.5"},{"name":"血'); return end('length') }
  if (typeof b.messages.at(-1).content === 'string') { say('血红蛋白是 '); say('120 [R1]。'); return end('stop') }
  say('{"category":"blood","title":"血常规","items":[]}'); end('stop')
}).listen(0)
await new Promise(r => up.once('listening', r)); test.after(() => up.close())
mkdirSync(tmp + '/node_modules/wx-server-sdk', { recursive: true })
writeFileSync(tmp + '/node_modules/wx-server-sdk/index.js', 'module.exports = globalThis.fakeCloud')
copyFileSync(new URL('cloudfunctions/anjia/index.js', dir), tmp + '/index.js')
globalThis.fakeCloud = {
  init() {}, DYNAMIC_CURRENT_ENV: 1, getWXContext: () => ({ OPENID: globalThis.who }),
  downloadFile: async () => ({ fileContent: Buffer.from('jpg') }),
  database: () => ({
    command: { inc: n => n }, createCollection: async () => {},
    collection: () => ({ doc: id => ({
      update: async () => { if (dbDown) throw Error('boom'); if (!counts.has(id)) return { stats: { updated: 0 } }; counts.get(id).n++; return { stats: { updated: 1 } } },
      set: async ({ data }) => { counts.set(id, { ...data }) }, get: async () => ({ data: counts.get(id) }),
    }) }),
  }),
}
const env = { AI_API_KEY: 'k'.repeat(30), AI_BASE_URL: 'http://127.0.0.1:' + up.address().port }
const file = 'cloud://env.x/scan/' + randomUUID() + '.jpg'
globalThis.who = 'mum'
const { main } = need(tmp + '/index.js'), call = (e, o = {}) => main(e, {}, { ...env, ...o })
test('cloud: scan reads table and prose separately', async () => {
  assert.equal((await call({ action: 'scan', file, part: 'table' })).page.category, 'blood')
  assert.match(bodies.at(-1).messages[1].content[1].text, /只需要表格/)
  assert.equal((await call({ action: 'scan', file, part: 'words' })).page.title, '血常规')
  assert.match((await call({ action: 'scan', file: 'cloud://env/other/a.jpg', part: 'table' })).error, /图片/)
})
test('cloud: a cut-off table keeps its complete rows', async () => {
  mode = 'cut'; const r = await call({ action: 'scan', file, part: 'table' }); mode = ''
  assert.equal(r.cut, true); assert.deepEqual(r.page.items.map(i => i.name), ['白细胞', '红细胞'])
})
test('cloud: chat and errors', async () => {
  assert.equal((await call({ action: 'chat', question: '？', context: '[R1]' })).text, '血红蛋白是 120 [R1]。')
  mode = 'key'; const e = (await call({ action: 'check' })).error; mode = ''
  assert.match(e, /密钥不正确/); assert.doesNotMatch(e, /secret/)
  assert.match((await call({ action: 'check' }, { AI_API_KEY: '' })).error, /AI_API_KEY/)
  assert.match((await call({ action: 'nope' })).error, /不支持/)
})
test('cloud: daily limits, and no uncounted use once public', async () => {
  counts.clear(); globalThis.who = 'a'
  for (let i = 0; i < 2; i++) assert.ok((await call({ action: 'check' }, { DAILY_LIMIT: '2' })).ok)
  assert.match((await call({ action: 'check' }, { DAILY_LIMIT: '2' })).error, /次数用完/)
  globalThis.who = 'b'; assert.ok((await call({ action: 'check' }, { DAILY_LIMIT: '2' })).ok)
  dbDown = true
  assert.ok((await call({ action: 'check' })).ok); assert.match((await call({ action: 'check' }, { OPEN_TO_ALL: 'true' })).error, /次数用完/)
  dbDown = false
})
test('cloud: without a database the family still has a rough limit', async () => {
  globalThis.who = 'c'
  for (let i = 0; i < 2; i++) assert.ok((await call({ action: 'check' }, { DAILY_LIMIT: '2' })).ok)
  assert.match((await call({ action: 'check' }, { DAILY_LIMIT: '2' })).error, /次数用完/)
})

test('cloud: hands out a short-lived key, never the real one', async () => {
  globalThis.who = 'mum2'
  const r = await call({ action: 'pass' })
  assert.equal(r.token, 'st-abc'); assert.match(asked[0], /expire_in_seconds=600/); assert.equal(asked[1], 'Bearer ' + env.AI_API_KEY)
  assert.ok(!JSON.stringify(r).includes(env.AI_API_KEY)); assert.ok(r.until - Date.now() < 6e5)
  assert.deepEqual(await call({ action: 'pass' }, { OPEN_TO_ALL: 'true' }), { relay: true })
  assert.deepEqual(await call({ action: 'pass' }, { AI_PROVIDER: 'doubao' }), { relay: true })
  mode = 'key'; const e = (await call({ action: 'pass' })).error; mode = ''
  assert.match(e, /密钥不正确/); assert.doesNotMatch(e, /secret/)
})

test('cloud: called the way Tencent calls it, with a callback, it still finds the key', async () => {
  Object.assign(process.env, { AI_API_KEY: env.AI_API_KEY, AI_BASE_URL: env.AI_BASE_URL }); globalThis.who = 'mum3'
  assert.equal((await main({ action: 'pass' }, {}, () => {})).token, 'st-abc')
  delete process.env.AI_API_KEY; delete process.env.AI_BASE_URL
})
