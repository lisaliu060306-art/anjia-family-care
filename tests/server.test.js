import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { handle } from '../server/core.js'
import { config, tidy } from '../server/providers.js'

const seen = []
const up = createServer(async (q, s) => {
  let b = ''; for await (const c of q) b += c
  if (q.method === 'GET') return s.writeHead(401).end()
  b = JSON.parse(b); seen.push({ url: q.url, headers: q.headers, body: b })
  if (q.url.startsWith('/api/v1/services')) {
    if (globalThis.nosearch) return s.writeHead(400).end('{"code":"InvalidParameter","message":"private text"}')
    for (const o of [{ search_info: { search_results: [{ index: 1, title: '头晕', site_name: '默沙东', url: 'https://www.msdmanuals.cn/x' }] }, choices: [{ finish_reason: 'null', message: { content: [] } }] }, { choices: [{ message: { content: [{ text: '先坐下' }] } }] }, { choices: [{ finish_reason: 'stop', message: { content: '休息[ref_1]' } }] }]) s.write('id:1\nevent:result\n:HTTP_STATUS/200\ndata:' + JSON.stringify({ output: o }) + '\n\n')
    return s.end()
  }
  if (b.model === 'gone' || (globalThis.block && b.model === 'qwen4-max')) return s.writeHead(404).end('{"error":{"code":"model_not_found","message":"private text"}}')
  if (globalThis.strict && (b.thinking || b.response_format)) return s.writeHead(400).end('{"error":{"code":"InvalidParameter"}}')
  if (b.model === 'closed') return s.writeHead(404).end('{"error":{"code":"ModelNotOpen"}}')
  if (b.model === 'broke') return s.writeHead(400).end('{"error":{"code":"Arrearage"}}')
  if (b.model === 'bad') return s.writeHead(401).end('secret detail')
  const ant = q.url === '/messages', out = '{"category":"blood","items":[]}'
  if (globalThis.stall > 0) { globalThis.stall--; return s.socket.destroy() }
  const say = b.messages.at(-1).content.includes?.('档案') ? '' : ant ? '```json\n' + out + '\n```' : out
  if (say) { const parts = say.match(/[\s\S]{1,9}/g); for (const t of parts) s.write('data: ' + JSON.stringify(ant ? { type: 'content_block_delta', delta: { type: 'text_delta', text: t } } : { choices: [{ delta: { content: t } }] }) + '\n\n'); return s.end('data: ' + JSON.stringify(ant ? { type: 'message_delta', delta: { stop_reason: 'end_turn' } } : { choices: [{ delta: {}, finish_reason: b.model === 'long' ? 'length' : 'stop' }] }) + '\n\n') }
  if (!b.stream) return s.end(JSON.stringify(ant ? { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '```json\n' + out + '\n```' }] } : { choices: [{ finish_reason: b.model === 'long' ? 'length' : 'stop', message: { content: out } }] }))
  const ev = ant ? [{ type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'x' } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: '血红' } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: '蛋白' } }, { type: 'message_stop' }]
    : [{ choices: [{ delta: { content: '血红' } }] }, { choices: [{ delta: { content: '蛋白' }, finish_reason: 'stop' }] }]
  const raw = Buffer.from(ev.map(e => 'data: ' + JSON.stringify(e) + '\n\n').join(''))
  for (let i = 0; i < raw.length; i += 7) s.write(raw.subarray(i, i + 7))   // splits characters across chunks
  s.end()
}).listen(0)
await new Promise(r => up.once('listening', r))
test.after(() => up.close())
const env = { AI_PROVIDER: 'qwen', AI_API_KEY: 'k', AI_ACCESS_CODE: 'family-code-1234', AI_BASE_URL: 'http://127.0.0.1:' + up.address().port }
const post = (path, body, o = {}, h = {}) => handle(new Request('http://x/api/' + path, { method: 'POST', headers: { 'x-anjia-code': env.AI_ACCESS_CODE, ...h }, body: JSON.stringify(body) }), { ...env, ...o })
const img = { mime: 'image/jpeg', image: 'aGk=' }, talk = { question: '？', context: 'c', person: '爷爷', today: '2026-01-01' }

test('needs a code, and says nothing useful without one', async () => {
  assert.equal((await post('scan', img, {}, { 'x-anjia-code': 'wrong' })).status, 401)
  assert.equal((await post('scan', img, { AI_ACCESS_CODE: '' })).status, 503)
  assert.equal((await post('scan', img, {}, { origin: 'https://evil.test' })).status, 403)
})
test('locks out guessing', async () => {
  const h = { 'x-anjia-code': 'nope', 'x-real-ip': '9.9.9.9' }
  for (let i = 0; i < 10; i++) await post('check', {}, {}, h)
  assert.equal((await post('check', {}, {}, { 'x-real-ip': '9.9.9.9' })).status, 429)
})
test('scan: qwen and anthropic', async () => {
  assert.equal((await (await post('scan', img)).json()).category, 'blood')
  assert.equal(seen.at(-1).body.model, 'qwen4-max'); assert.equal(seen.at(-1).body.enable_thinking, false)
  assert.equal((await (await post('scan', img, { AI_PROVIDER: 'anthropic' })).json()).category, 'blood')
  const a = seen.at(-1); assert.equal(a.body.model, 'claude-opus-5-6'); assert.equal(a.headers['x-api-key'], 'k'); assert.ok(!('temperature' in a.body))
})
test('chat streams from both without breaking characters', async () => {
  assert.equal(await (await post('chat', talk)).text(), '血红蛋白')
  assert.equal(await (await post('chat', talk, { AI_PROVIDER: 'anthropic' })).text(), '血红蛋白')
})
test('health questions are searched, with sources behind the answer; no search still means an answer', async () => {
  const [t, src] = (await (await post('chat', { ...talk, web: true })).text()).split('\u001e')
  assert.equal(t, '先坐下休息[ref_1]'); assert.equal(JSON.parse(src)[0].url, 'https://www.msdmanuals.cn/x')
  const { body, headers, url } = seen.at(-1); assert.equal(url, '/api/v1/services/aigc/multimodal-generation/generation'); assert.equal(headers['x-dashscope-sse'], 'enable')
  assert.equal(body.parameters.search_options.forced_search, true); assert.ok(body.parameters.search_options.assigned_site_list.length <= 25); assert.equal(body.input.messages[0].role, 'system')
  globalThis.nosearch = true; assert.equal(await (await post('chat', { ...talk, web: true })).text(), '血红蛋白'); globalThis.nosearch = false
  assert.equal(await (await post('chat', { ...talk, web: true }, { AI_PROVIDER: 'anthropic' })).text(), '血红蛋白')
})
test('errors never leak provider details', async () => {
  const t = await (await post('scan', img, { AI_SCAN_MODEL: 'bad' })).text(); assert.match(t, /密钥/); assert.doesNotMatch(t, /secret/)
  assert.match(await (await post('scan', img, { AI_SCAN_MODEL: 'long' })).text(), /内容太多/)
  assert.equal((await post('scan', { mime: 'text/html', image: 'x' })).status, 400)
})
test('accepts the API host in any form', () => {
  for (const u of ['ws.cn-beijing.maas.aliyuncs.com', 'https://ws.cn-beijing.maas.aliyuncs.com/', ' https://ws.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/ ', 'https://ws.cn-beijing.maas.aliyuncs.com/api/v1'])
    assert.equal(config({ AI_BASE_URL: u }).url, 'https://ws.cn-beijing.maas.aliyuncs.com/compatible-mode/v1')
  assert.equal(config({}).url, 'https://dashscope.aliyuncs.com/compatible-mode/v1')
})
test('falls back to another model, and explains failures by code only', async () => {
  globalThis.block = true
  assert.equal((await (await post('scan', img)).json()).category, 'blood'); assert.equal(seen.at(-1).body.model, 'qwen3.7-plus')
  globalThis.block = false
  const t = await (await post('scan', img, { AI_SCAN_MODEL: 'gone' })).text(); assert.match(t, /404 model_not_found/); assert.doesNotMatch(t, /private/)
  assert.match(await (await post('scan', img, { AI_SCAN_MODEL: 'broke' })).text(), /欠费/)
  assert.match(await (await post('check', {}, { AI_BASE_URL: 'http://127.0.0.1:1' })).text(), /连不上/)
  assert.equal((await (await post('check', {})).json()).ok, true)
  assert.equal(config({ AI_BASE_URL: '没有' }).url, 'https://dashscope.aliyuncs.com/compatible-mode/v1')
})
test('bad keys are named as such; harmless clutter is cleaned', async () => {
  assert.equal(tidy(' "AI_API_KEY=sk-a\u200bb1"\n'), 'sk-ab1')
  assert.match(await (await post('check', {}, { AI_API_KEY: '你的阿里云密钥' })).text(), /中文或特殊字符/)
  assert.match(await (await post('check', {}, { AI_API_KEY: 'sk-ab****cd' })).text(), /星号/)
  assert.match(await (await post('check', {}, { AI_BASE_URL: 'http://127.0.0.1:1' })).text(), /ECONNREFUSED|bad port|network/)
})
test('doubao: chosen by name or by the shape of its key', async () => {
  const k = '0f0e0d0c-1111-2222-3333-444455556666'
  assert.equal(config({ AI_API_KEY: k }).kind, 'doubao'); assert.equal(config({ AI_API_KEY: 'sk-1' }).kind, 'qwen')
  assert.equal(config({ AI_PROVIDER: 'doubao', AI_BASE_URL: 'https://ws.cn-beijing.maas.aliyuncs.com' }).url, 'https://ark.cn-beijing.volces.com/api/v3')
  const o = { AI_PROVIDER: 'doubao', AI_API_KEY: k }
  assert.equal((await (await post('scan', img, o)).json()).category, 'blood')
  assert.equal(seen.at(-1).body.model, 'doubao-seed-2-1-pro-260915'); assert.deepEqual(seen.at(-1).body.thinking, { type: 'disabled' }); assert.ok(!('enable_thinking' in seen.at(-1).body))
  assert.equal(await (await post('chat', talk, o)).text(), '血红蛋白')
  globalThis.strict = true; assert.equal((await (await post('scan', img, o)).json()).category, 'blood'); globalThis.strict = false
  assert.match(await (await post('scan', img, { ...o, AI_SCAN_MODEL: 'closed' })).text(), /开通/)
})
test('status shows health, never the key', async () => {
  const get = async o => (await handle(new Request('http://x/api/status'), { ...env, ...o })).text()
  const t = await get({ AI_API_KEY: 'sk-abcdefghijklmnopqrstuv' }); assert.match(t, /"key":"ok","reach":"yes"/); assert.doesNotMatch(t, /abcdef/)
  assert.match(await get({ AI_API_KEY: 'sk-密钥' }), /characters/)
})
test('a dropped connection is retried; a stuck one is given up on', async () => {
  globalThis.stall = 1
  assert.equal((await (await post('scan', img)).json()).category, 'blood'); assert.equal(globalThis.stall, 0)
})
