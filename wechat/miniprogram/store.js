// The family's records: encrypted files on this phone, in the same format as the website,
// so a .anjia backup opens in either place.
const C = require('./lib/crypto'), L = require('./lib/logic')

const fs = wx.getFileSystemManager(), DIR = wx.env.USER_DATA_PATH + '/anjia/', TMP = wx.env.USER_DATA_PATH + '/open/'
const call = (name, o) => new Promise((ok, no) => fs[name]({ ...o, success: ok, fail: e => no(Error(e.errMsg)) }))
const api = (name, o) => new Promise((ok, no) => wx[name]({ ...o, success: ok, fail: e => no(Error(e.errMsg)) }))
const buffer = u => u.byteLength === u.buffer.byteLength ? u.buffer : u.slice().buffer
const read = async (p, o) => new Uint8Array((await call('readFile', { filePath: p, ...o })).data)
const write = (p, u) => call('writeFile', { filePath: p, data: buffer(u) })
const drop = p => call('unlink', { filePath: p }).catch(() => {})
const has = p => call('access', { path: p }).then(() => true, () => false)
const hex = u => Array.from(u, b => b.toString(16).padStart(2, '0')).join('')
const unhex = s => new Uint8Array(s.match(/../g).map(x => parseInt(x, 16)))

let pool = new Uint8Array(0), key, salt, busy = false
async function refill() {
  if (pool.length > 1024) return
  if (!wx.getRandomValues) throw Error('请先更新微信到最新版本。')
  pool = new Uint8Array((await api('getRandomValues', { length: 8192 })).randomValues)
}
function rand(n) {
  if (pool.length < n) throw Error('请稍后再试。')
  const r = pool.slice(0, n)
  pool = pool.slice(n)
  if (pool.length <= 1024) refill().catch(() => {})
  return r
}
function uid() {
  const b = rand(16)
  b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128
  return hex(b).replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
}

const fresh = () => ({ version: 1, people: [{ id: 'grandpa', name: '爷爷', avatar: 0 }, { id: 'grandma', name: '奶奶', avatar: 1 }], custom: {}, records: [] })
const S = module.exports = { phase: 'loading', doc: fresh(), pid: 'grandpa', filter: '', scope: '', remembered: false, uid, api, L }

const decode = b => JSON.parse(C.text(b))
const seal = (id, u) => C.seal(id, u, key, rand(12))
async function empty(dir) {
  const { files } = await call('readdir', { dirPath: dir }).catch(() => ({ files: [] }))
  for (const f of files) await drop(dir + f)
}

S.boot = () => S.ready = (async () => {
  try {
    await C.load(() => WXWebAssembly.instantiate('/lib/crypto.wasm', {}))
    await refill()
    for (const d of [DIR, TMP]) await call('mkdir', { dirPath: d, recursive: true }).catch(() => {})
    await empty(TMP)   // originals that were opened last time
    // A save that was interrupted leaves a complete new index beside the old one.
    if (await has(DIR + 'index.new') && !await has(DIR + 'index.bin')) await call('rename', { oldPath: DIR + 'index.new', newPath: DIR + 'index.bin' })
    if (!await has(DIR + 'index.bin')) return S.phase = 'new'
    S.phase = 'locked'
    const saved = await api('getStorage', { key: 'key', encrypt: true }).then(r => r.data, () => '')
    if (saved) { await open(unhex(saved)); S.remembered = true }
  } catch (e) { if (S.phase === 'loading') { S.phase = 'error'; S.error = e.message } }
})()

async function open(k) {
  let doc, m
  for (const f of ['index.bin', 'index.new']) try {
    m = await read(DIR + f); doc = decode(C.open('index', m.subarray(16), k)); break
  } catch (e) { if (f === 'index.new') throw Error('密码错误或文件已损坏。') }
  key = k; salt = m.slice(0, 16); use(doc)
}
function use(doc) { S.doc = doc; S.pid = doc.people[0].id; S.phase = 'open'; S.filter = S.scope = '' }

const strong = p => { if (!p || p.length < 8 || !p.trim()) throw Error('至少输入 8 个字符。') }
S.remember = async on => {
  if (on) await api('setStorage', { key: 'key', data: hex(key), encrypt: true })
  else await api('removeStorage', { key: 'key' })
  S.remembered = on
}
S.unlock = async (pw, remember, progress) => {
  strong(pw)
  let m = await read(DIR + 'index.bin').catch(() => null)
  if (!m || m.length < 44) m = await read(DIR + 'index.new')
  await open(await C.derive(pw, m.slice(0, 16), progress))
  await S.remember(remember)
}
/** First save: the password is chosen here, and the document that was waiting is written. */
S.create = async (pw, remember, progress) => {
  strong(pw)
  const s = rand(16), k = await C.derive(pw, s, progress)
  salt = s; key = k
  try { await commit(waiting.next, waiting.adds, []) } catch (e) { key = salt = undefined; throw e }
  S.phase = 'open'
  await S.remember(remember).catch(() => {})
  const w = waiting; waiting = null
  return w
}
S.lock = async () => { await S.remember(false); key = salt = undefined; S.phase = 'locked'; S.doc = fresh(); await empty(TMP); wx.reLaunch({ url: '/pages/password/index' }) }
S.idle = () => { if (S.phase === 'open' && !S.remembered) S.lock() }

async function commit(next, adds, removed) {
  await refill()
  const written = []
  try {
    for (const f of adds) {
      const path = DIR + f.id + '.bin'
      written.push(path); await write(path, seal(f.id, await read(f.path)))
    }
    const body = seal('index', C.utf8(JSON.stringify(next))), m = new Uint8Array(16 + body.length)
    m.set(salt); m.set(body, 16)
    await write(DIR + 'index.new', m)
  } catch (e) { for (const p of written) await drop(p); await drop(DIR + 'index.new'); throw Error(/exceed|limit|space/i.test(e.message) ? '存储空间不足，请先导出备份，再删除一些附件。' : '保存失败，请再试一次。') }
  // From here on the new version is complete on disk, whatever happens next.
  await write(DIR + 'index.bin', await read(DIR + 'index.new'))
  await drop(DIR + 'index.new')
  S.doc = next
  for (const id of removed) await drop(DIR + id + '.bin')
}
let waiting = null
/** Saves, asking for a password the first time. Resolves false when the person backs out. */
S.save = async (next, adds = [], removed = []) => {
  if (busy) return false
  if (S.phase === 'new') {
    return new Promise((ok, no) => {
      waiting = { next, adds, done: ok }
      wx.navigateTo({ url: '/pages/password/index?create=1', fail: no })
    })
  }
  if (S.phase !== 'open') throw Error('请先解锁档案。')
  busy = true
  try { await commit(next, adds, removed); return true } finally { busy = false }
}
S.backOut = () => { const w = waiting; waiting = null; if (w) w.done(false) }

S.bytes = async path => (await call('getFileInfo', { filePath: path })).size
S.original = async f => f.path ? read(f.path) : C.open(f.id, await read(DIR + f.id + '.bin'), key)
/** A readable copy for WeChat's own viewers. Removed at the next start or lock. */
S.copyOut = async f => {
  if (f.path) return f.path
  const ext = (f.name.match(/\.[a-z0-9]{1,5}$/i) || ['.jpg'])[0].toLowerCase(), path = TMP + f.id + ext
  if (!await has(path)) await write(path, await S.original(f))
  return path
}

const files = doc => doc.records.flatMap(r => r.files)
S.backup = async () => {
  const m = await read(DIR + 'index.bin'), n = m.length - 16, head = new Uint8Array(27)
  head.set(C.utf8('ANJIA01')); head.set(m.subarray(0, 16), 7); new DataView(head.buffer).setUint32(23, n)
  const path = TMP + '安家档案-' + S.today() + '.anjia'
  await write(path, head)
  const add = u => call('appendFile', { filePath: path, data: buffer(u) })
  await add(m.subarray(16))
  for (const f of files(S.doc)) {
    const b = await read(DIR + f.id + '.bin').catch(() => null)
    if (!b || b.length !== f.size + 28) throw Error('附件“' + f.name + '”不完整，无法备份。')
    await add(b)
  }
  return path
}
S.restore = async (path, size, pw, remember, progress) => {
  strong(pw)
  const bad = () => Error('请选择安家备份文件。')
  if (size < 56) throw bad()
  const head = await read(path, { position: 0, length: 27 })
  if (C.text(head.subarray(0, 7)) !== 'ANJIA01') throw bad()
  const n = new DataView(head.buffer, head.byteOffset).getUint32(23)
  if (n > 1e8 || n + 27 > size) throw Error('备份格式错误。')
  const s = head.slice(7, 23), index = await read(path, { position: 27, length: n }), k = await C.derive(pw, s, progress)
  const doc = decode(C.open('index', index, k))
  if (doc.version !== 1 || !doc.people || !doc.people.length || !Array.isArray(doc.records)) throw Error('备份版本不兼容。')
  // Check every attachment before touching what is on the phone.
  const list = files(doc)
  let at = 27 + n
  const each = async go => { let p = 27 + n; for (const f of list) { await go(f, await read(path, { position: p, length: f.size + 28 })); p += f.size + 28 } }
  for (const f of list) {
    if (!Number.isSafeInteger(f.size) || f.size < 0 || f.size > 52428800 || !/^[-a-f0-9]{36}$/.test(f.id)) throw Error('附件格式错误。')
    at += f.size + 28
  }
  if (at !== size) throw Error('备份文件不完整。')
  if (size > 18e7) throw Error('这份备份太大，微信小程序最多只能存 200 MB。')
  await each((f, b) => { C.open(f.id, b, k) })
  const old = files(S.doc).map(f => f.id), added = []
  try {
    await each(async (f, b) => { if (!old.includes(f.id)) added.push(f.id); await write(DIR + f.id + '.bin', b) })
    const m = new Uint8Array(16 + index.length)
    m.set(s); m.set(index, 16)
    await write(DIR + 'index.new', m)
  } catch (e) { for (const id of added) await drop(DIR + id + '.bin'); throw Error('存储空间不足，恢复没有完成。') }
  await write(DIR + 'index.bin', await read(DIR + 'index.new')); await drop(DIR + 'index.new')
  key = k; salt = s; use(doc)
  for (const id of old) if (!list.some(f => f.id === id)) await drop(DIR + id + '.bin')
  await S.remember(remember).catch(() => {})
}

// ---- small helpers shared by the pages
S.today = () => { const d = new Date(); return new Date(+d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10) }
S.size = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB'
S.cats = () => ({ ...L.types, ...S.doc.custom, visit: '就诊笔记' })
S.person = () => S.doc.people.find(p => p.id === S.pid) || S.doc.people[0]
S.rows = () => { const p = S.person(); return S.doc.records.filter(r => r.owner === p.id).sort((a, b) => b.date.localeCompare(a.date) || b.updated - a.updated) }
S.art = cat => '/img/med-' + (L.types[cat] || cat === 'visit' ? cat : 'other') + '.svg'
S.tile = cat => ({ ct: '#e7f2ff', contrast: '#ece9fe', mri: '#def6f1', blood: '#ffebed', xray: '#e6efff', pet: '#fff0dc', ultra: '#e5f5fd', path: '#eee9ff', photo: '#e0f4e9', visit: '#dff4ed' }[cat] || '#fff2d9')
S.row = r => {
  const c = S.cats()
  return { id: r.id, title: r.title, date: r.date, art: S.art(r.cat), bg: S.tile(r.cat), flag: L.analyze(r).flags.length > 0, sub: (c[r.cat] || '其他检查') + (r.hospital ? ' · ' + r.hospital : '') + (r.files.length ? ' · ' + r.files.length + ' 个附件' : '') }
}
S.ai = () => !!(S.doc.wxai && S.doc.wxai.on)
S.confirm = content => api('showModal', { title: '请确认', content, confirmColor: '#10816b' }).then(r => r.confirm, () => false)
S.alert = content => api('showModal', { title: '提示', content, showCancel: false, confirmColor: '#10816b' }).catch(() => {})
S.show = async f => {
  try {
    if (/\.txt$/i.test(f.name)) return S.alert(C.text(await S.original(f)).slice(0, 2000))
    if (/\.dcm$/i.test(f.name)) return S.alert('DICOM 文件请用电脑上的专用软件查看。')
    wx.showLoading({ title: '正在打开…' })
    const path = await S.copyOut(f).finally(() => wx.hideLoading())
    if (/\.pdf$/i.test(f.name)) await api('openDocument', { filePath: path, fileType: 'pdf', showMenu: true })
    else await api('previewImage', { urls: [path] })
  } catch { S.alert('无法预览这个原件。') }
}
S.text = C.text

/** Shared by every page: wait for the records, send people to the lock screen, then paint. */
S.page = o => ({
  ...o,
  async onShow() {
    await S.ready
    if (S.phase === 'locked') return wx.reLaunch({ url: '/pages/password/index' })
    if (S.phase === 'error') return S.alert('无法打开本机存储：' + S.error)
    this.paint()
  },
})
S.tab = o => S.page({
  ...o,
  pick(e) { const { id } = e.currentTarget.dataset; if (id !== S.pid) { S.pid = id; S.filter = S.scope = ''; if (this.changed) this.changed(); this.paint() } },
  addPerson() { wx.navigateTo({ url: '/pages/person/index' }) },
  settings() { wx.navigateTo({ url: '/pages/settings/index' }) },
  openRecord(e) { wx.navigateTo({ url: '/pages/detail/index?id=' + e.currentTarget.dataset.id }) },
  upload() { wx.navigateTo({ url: '/pages/editor/index?cat=' + (S.filter === 'visit' ? '' : S.filter) }) },
  visit() { wx.navigateTo({ url: '/pages/editor/index?visit=1' }) },
  members() { const p = S.person(); return { people: S.doc.people, pid: p.id, p } },
})
