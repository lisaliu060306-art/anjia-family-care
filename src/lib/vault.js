// Encrypted storage. The on-disk and backup formats match the original app (ANJIA01),
// so existing .anjia backups restore here unchanged.
const en = new TextEncoder(), de = new TextDecoder()
export const uid = () => crypto.randomUUID()
const rand = n => crypto.getRandomValues(new Uint8Array(n))
let db, key, salt, rev

const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
const read = id => req(db.transaction('data').objectStore('data').get(id))

export async function exists() {
  const r = indexedDB.open('anjia-v1', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('data')
  db = await req(r)
  return !!await read('index')
}
async function derive(pass, s) {
  if (!pass || pass.length < 8 || !pass.trim()) throw Error('至少输入 8 个字符。')
  const k = await crypto.subtle.importKey('raw', en.encode(pass), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', iterations: 6e5, salt: s }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
async function seal(id, bytes, k) {
  const iv = rand(12)
  return new Blob([iv, await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: en.encode(id) }, k, bytes)])
}
async function open(id, b, k) {
  if (!b || b.size < 28) throw Error('资料不完整')
  try {
    return await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await b.slice(0, 12).arrayBuffer(), additionalData: en.encode(id) }, k, await b.slice(12).arrayBuffer())
  } catch { throw Error('密码错误或文件已损坏。') }
}
export async function unlock(p) {
  const m = await read('index'), k = await derive(p, m.salt)
  const data = JSON.parse(de.decode(await open('index', m.b, k)))
  key = k; salt = m.salt; rev = m.rev
  return data
}
function commit(m, adds, remove, replace = false) {
  return new Promise((ok, no) => {
    const tx = db.transaction('data', 'readwrite'), s = tx.objectStore('data'), old = s.get('index')
    old.onsuccess = () => {
      if (old.result?.rev !== rev) return tx.abort()
      if (replace) s.clear()
      for (const id of remove) s.delete(id)
      for (const [id, b] of adds) s.put(b, id)
      s.put(m, 'index')
    }
    tx.oncomplete = () => ok()
    tx.onabort = () => no(tx.error || Error('其他窗口可能有修改，请重新打开档案。'))
  })
}
export async function save(doc, p, files = [], remove = []) {
  const s = salt || rand(16), k = key || await derive(p, s)
  const m = { rev: uid(), salt: s, b: await seal('index', en.encode(JSON.stringify(doc)), k) }
  const adds = []
  for (const f of files) adds.push([f.id, await seal(f.id, await f.file.arrayBuffer(), k)])
  await commit(m, adds, remove)
  key = k; salt = s; rev = m.rev
  navigator.storage?.persist?.().catch(() => {})
}
export async function original(f) { return new Blob([await open(f.id, await read(f.id), key)], { type: f.type }) }

const attachments = doc => doc.records.flatMap(r => r.files)
export async function backup(doc) {
  const m = await read('index')
  if (m.rev !== rev) throw Error('请重新打开档案后备份。')
  const size = new Uint8Array(4)
  new DataView(size.buffer).setUint32(0, m.b.size)
  const pieces = ['ANJIA01', m.salt, size, m.b]
  for (const f of attachments(doc)) {
    const blob = await read(f.id)
    if (!blob || blob.size !== f.size + 28) throw Error('附件不完整。')
    pieces.push(blob)
  }
  if ((await read('index')).rev !== rev) throw Error('记录有修改，请重新备份。')
  return new Blob(pieces, { type: 'application/octet-stream' })
}
export async function restore(file, p) {
  if (!file || file.size < 56 || await file.slice(0, 7).text() !== 'ANJIA01') throw Error('请选择安家备份文件。')
  const s = new Uint8Array(await file.slice(7, 23).arrayBuffer())
  const n = new DataView(await file.slice(23, 27).arrayBuffer()).getUint32(0)
  if (n > 1e8 || n + 27 > file.size) throw Error('备份格式错误。')
  const k = await derive(p, s), m = { rev: uid(), salt: s, b: file.slice(27, 27 + n) }
  const doc = JSON.parse(de.decode(await open('index', m.b, k)))
  if (doc.version !== 1 || !doc.people?.length || !Array.isArray(doc.records)) throw Error('备份版本不兼容。')
  let offset = n + 27
  const adds = []
  for (const f of attachments(doc)) {
    if (!Number.isSafeInteger(f.size) || f.size < 0 || f.size > 52428800 || !/^[-a-f0-9]{36}$/.test(f.id)) throw Error('附件格式错误。')
    const b = file.slice(offset, offset + f.size + 28)
    await open(f.id, b, k)
    adds.push([f.id, b]); offset += b.size
  }
  if (offset !== file.size) throw Error('备份数据不完整。')
  await commit(m, adds, [], true)
  key = k; salt = s; rev = m.rev
  return doc
}
