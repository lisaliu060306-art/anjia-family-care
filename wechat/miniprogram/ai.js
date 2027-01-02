// The only file that sends family data anywhere, and only after consent.
// Normally the cloud function hands out a key that lasts ten minutes, and the phone talks to
// Alibaba directly. Other providers go through the cloud function, which then needs a paid plan.
const S = require('./store'), L = S.L, Q = require('./lib/requests')

async function call(data) {
  if (!wx.cloud) throw Error('请先更新微信到最新版本。')
  let r
  try { r = (await wx.cloud.callFunction({ name: 'anjia', data })).result } catch (e) {
    const m = String(e.errMsg || e.message || '')
    if (/timeout|timed out|超时|-504003/i.test(m)) throw Error('AI 用时太长，请再试一次。')
    if (/not found|FunctionName|-501000|-504002/i.test(m)) throw Error('云函数 anjia 还没有上传。')
    if (/env|-501001|not init|not enabled/i.test(m)) throw Error('云开发还没有开通。')
    throw Error('连接不到 AI 服务，请检查网络。')
  }
  if (!r || r.error) throw Error(r ? r.error : 'AI 服务暂时不可用。')
  return r
}
let pass = null, coming = null
async function fresh() {
  if (pass && (pass.relay || pass.until - Date.now() > 6e4)) return pass
  const get = async () => {
    // The first call wakes the function up and may run out of time, so try again before giving up.
    for (let i = 0; ; i++) try { return await call({ action: 'pass' }) } catch (e) { if (i > 1 || !/用时太长|连不上|连接不到/.test(e.message)) throw e }
  }
  coming = coming || get().finally(() => { coming = null })
  return pass = await coming
}

const join = list => { const u = new Uint8Array(list.reduce((n, c) => n + c.length, 0)); let i = 0; for (const c of list) { u.set(c, i); i += c.length } return u }
/** One request to the AI. Returns the text, and whether it was cut off. */
function send(p, body, web) {
  return new Promise((ok, no) => {
    const chunks = []
    const finish = (status, data, late) => {
      const raw = chunks.length ? S.text(join(chunks)) : typeof data === 'string' ? data : data && data.byteLength ? S.text(new Uint8Array(data)) : JSON.stringify(data || '')
      let text = '', end = '', sources = null, bad = ''
      for (const l of raw.split(/\r?\n/)) {
        if (l.slice(0, 5) !== 'data:' || l.includes('[DONE]')) continue
        try {
          const e = JSON.parse(l.slice(5))
          if (web) { const c = Q.searchPiece(e); text += c.text; end = c.end || end; sources = c.sources || sources; bad = c.code || bad; continue }
          const c = (e.choices || [])[0]; if (c) { text += c.delta && c.delta.content || ''; end = c.finish_reason || end }
        } catch {}
      }
      if (bad) return no(new Q.UpstreamError(502, /^[\w.-]{1,60}$/.test(bad) ? bad : ''))
      if (late || (status >= 200 && status < 300)) return text ? ok({ text, sources, cut: late || end !== 'stop' }) : no(late ? Object.assign(Error('timeout'), { name: 'TimeoutError' }) : new Q.UpstreamError(502))
      let code = ''
      try { const e = JSON.parse(raw); code = String((e.error && (e.error.code || e.error.type)) || e.code || '') } catch {}
      no(new Q.UpstreamError(status, /^[\w.-]{1,60}$/.test(code) ? code : ''))
    }
    const task = wx.request({
      url: web ? Q.searchUrl(p) : p.url + '/chat/completions', method: 'POST', enableChunked: true, dataType: 'text', timeout: 120000,
      header: { 'content-type': 'application/json', authorization: 'Bearer ' + p.token, ...(web && Q.searchHeaders) }, data: web ? body : { ...body, stream: true },
      success: r => setTimeout(() => finish(r.statusCode, r.data), 0),   // the last piece can arrive just after this
      fail: e => {
        const m = String(e.errMsg || '')
        if (/domain list|合法域名/i.test(m)) return no(Error('小程序后台还没有允许连接 AI。请在「开发管理 → 服务器域名 → request 合法域名」里加上 ' + p.url.split('/').slice(0, 3).join('/')))
        if (/time ?out|超时/i.test(m)) return finish(0, '', true)
        no(new Q.UpstreamError(0, 'network'))
      },
    })
    if (task && task.onChunkReceived) task.onChunkReceived(r => chunks.push(new Uint8Array(r.data.slice(0))))
  })
}
async function direct(p, body) {
  const models = [body.model, ...(p.spare || [])].filter((m, i, a) => a.indexOf(m) === i)
  let first
  for (let i = 0, again = false; i < models.length;) try { return { ...await send(p, { ...body, model: models[i] }), model: models[i] } } catch (e) {
    if (!(e instanceof Q.UpstreamError)) throw e
    if (!first || (!first.status && e.status)) first = e
    if (e.status === 0 && !again) { again = true; continue }                    // a dropped connection: once more
    if (e.status === 401) pass = null
    if (/arrear/i.test(e.code) || ![400, 403, 404].includes(e.status)) break     // another model would not help
    i++
  }
  throw first
}
const plain = e => e instanceof Q.UpstreamError || ['TimeoutError'].includes(e.name) || ['format', 'truncated'].includes(e.message) ? Error(Q.reason(e)[0].replace('网站服务器', '手机').replace('，再重新部署', '')) : e
const guard = go => async (...a) => { try { return await go(...a) } catch (e) { throw plain(e) } }

exports.check = guard(async () => {
  const p = await fresh()
  return p.relay ? call({ action: 'check' }) : { model: (await direct(p, Q.pingBody(p))).model }
})
exports.chat = guard(async q => {
  const p = await fresh()
  let r
  if (p.relay) r = await call({ action: 'chat', ...q })
  else {
    const ask = { ...q, today: S.today() }
    // Without a working search the question is still answered, just without web sources.
    if (q.web) r = await send(p, Q.searchBody(p, ask), true).catch(e => { if (!(e instanceof Q.UpstreamError) || /arrear/i.test(e.code)) throw e })
    r = r || await direct(p, Q.chatBody(p, ask))
    if (r.cut) r.text += '\n（回答没有写完，可以再问一次。）'
  }
  return L.unpack(p.relay ? r.text + (r.text.includes(Q.MARK) ? '' : Q.MARK + '[]') : r.text + (Q.tail(r.sources) || Q.MARK + '[]'))
})
async function readPart(p, part, image) {
  const go = async () => {
    const r = await direct(p, Q.scanBody(p, { mime: 'image/jpeg', image, ask: Q.parts[part] }))
    if (!r.cut) return { page: Q.parseJson(r.text) }
    const page = part === 'table' && Q.salvage(r.text)
    if (page) return { page, cut: true }
    throw Error('truncated')
  }
  try { return await go() } catch (e) { if (e.message !== 'format') throw e; return go() }   // a malformed reply is usually a one-off
}

// Report pictures pass through cloud storage for a moment. Anything left by a crash is removed next time.
const LEFT = 'uploads'
const left = () => wx.getStorageSync(LEFT) || []
async function forget(ids) {
  if (!ids.length) return
  try {
    const { fileList } = await wx.cloud.deleteFile({ fileList: ids })
    const gone = fileList.filter(f => f.status === 0 || /not exist|-503003/i.test(f.errMsg || '')).map(f => f.fileID)
    wx.setStorageSync(LEFT, left().filter(x => !gone.includes(x)))
  } catch {}
}
exports.tidy = () => forget(left())

/** JPEG, large enough for small print, small enough to send. */
async function shrink(path) {
  const { width, height } = await S.api('getImageInfo', { src: path }), long = Math.max(width, height), k = Math.min(1, 2800 / long)
  const { tempFilePath } = await S.api('compressImage', { src: path, quality: 88, ...(k < 1 && { compressedWidth: Math.round(width * k), compressedHeight: Math.round(height * k) }) })
  return tempFilePath
}
exports.shrink = shrink
const base64 = path => new Promise((ok, no) => wx.getFileSystemManager().readFile({ filePath: path, encoding: 'base64', success: r => ok(r.data), fail: () => no(Error('照片打不开，请换一张。')) }))
exports.scan = guard(async path => {
  exports.tidy()
  const p = await fresh(), small = await shrink(path)
  if (!p.relay) { const image = await base64(small); return merge(await Promise.all(['table', 'words'].map(part => readPart(p, part, image).catch(e => ({ e }))))) }
  const { fileID } = await wx.cloud.uploadFile({ cloudPath: `scan/${S.uid()}.jpg`, filePath: small }).catch(() => { throw Error('图片没有上传成功，请检查网络。') })
  wx.setStorageSync(LEFT, [...left(), fileID])
  try {
    return merge(await Promise.all(['table', 'words'].map(part => call({ action: 'scan', file: fileID, part }).catch(e => ({ e })))))
  } finally { forget([fileID]) }
})
function merge(both) {
  if (both[0].e && both[1].e) throw both[0].e
  const [t, w] = both.map(r => L.normalize(r.page || {})), warn = [...new Set([...t.unclear, ...w.unclear])]
  if (both[0].e) warn.push('化验表格没有读出来，请重新识别或手动填写。')
  if (both[1].e) warn.push('医院、日期和正文没有读出来，请重新识别或手动填写。')
  if (both[0].cut) warn.push(`表格太长，只读到前 ${t.items.length} 行，后面的请对照原件补上。`)
  const r = { ...w, items: L.verify(t.items), category: w.category === 'other' ? t.category : w.category, warn }
  if (r.category !== 'photo' && !r.text && !r.items.length && !r.conclusion) throw Error('没有读到文字，请拍清楚一些再试。')
  return r
}
