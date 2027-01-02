// Same scheme as the website: PBKDF2-SHA256 (600,000 rounds) and AES-256-GCM with the id as extra data.
import { gcm } from '@noble/ciphers/aes.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { hmac } from '@noble/hashes/hmac.js'
import { pbkdf2, pbkdf2Async } from '@noble/hashes/pbkdf2.js'

const ROUNDS = 6e5
export function utf8(s) {
  const e = unescape(encodeURIComponent(s)), b = new Uint8Array(e.length)
  for (let i = 0; i < e.length; i++) b[i] = e.charCodeAt(i)
  return b
}
export function text(b) {
  let s = '', i = b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? 3 : 0
  const at = () => (b[i++] ?? 0) & 63
  while (i < b.length) {
    const c = b[i++]
    let p = c
    if (c >= 0xf0) p = (c & 7) << 18 | at() << 12 | at() << 6 | at()
    else if (c >= 0xe0) p = (c & 15) << 12 | at() << 6 | at()
    else if (c >= 0xc0) p = (c & 31) << 6 | at()
    s += String.fromCodePoint(Math.min(p, 0x10ffff))
  }
  return s
}
const same = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return !d }

let where = 0, wasm = null   // set by load(); without it everything below still works, only slower
export async function load(instantiate) {
  try { wasm = (await instantiate()).instance.exports; where = wasm.at(); if (!await works()) wasm = null } catch { wasm = null }
  return !!wasm
}
// Phones differ in how they run wasm, so it must agree with the plain version before it is trusted.
async function works() {
  const key = new Uint8Array(32).map((_, i) => i * 7), iv = key.slice(3, 15), aad = utf8('index'), data = new Uint8Array(100).map((_, i) => i * 5)
  const r = run(key, iv, aad, data, true), want = gcm(key, iv, aad).encrypt(data)
  return same(r.out.subarray(0, 100), want.subarray(0, 100)) && same(r.tag, want.subarray(100)) &&
    same(await derive('安家', iv, () => {}, 5), pbkdf2(sha256, utf8('安家'), iv, { c: 5, dkLen: 32 }))
}
const buf = n => new Uint8Array(wasm.memory.buffer, where, n)

export async function derive(pass, salt, progress = () => {}, rounds = ROUNDS) {
  const p = utf8(pass)
  if (!wasm) return pbkdf2Async(sha256, p, salt, { c: rounds, dkLen: 32, asyncTick: 30, onProgress: progress })
  // Hand the wasm loop two half-finished hash states, so that it only repeats the inner step.
  const k = new Uint8Array(64)
  k.set(p.length > 64 ? sha256(p) : p)
  const words = n => new Uint32Array(wasm.memory.buffer, where, n)
  const st = x => { const d = new DataView(k.map(b => b ^ x).buffer); words(16).set(Array.from({ length: 16 }, (_, i) => d.getUint32(i * 4))); wasm.shaFirst(); return [...words(8)] }
  const first = hmac(sha256, p, new Uint8Array([...salt, 0, 0, 0, 1])), v = new DataView(first.buffer, first.byteOffset)
  const both = [...st(0x36), ...st(0x5c)]
  words(24).set([...both, ...Array.from({ length: 8 }, (_, i) => v.getUint32(i * 4))])
  wasm.pbkStart()
  for (let left = rounds - 1; left > 0; left -= 2e4) {
    wasm.pbkRun(Math.min(left, 2e4))
    progress(1 - left / rounds)
    await new Promise(r => setTimeout(r, 0))   // keep the screen alive
  }
  const w = words(8), out = new Uint8Array(32), o = new DataView(out.buffer)
  w.forEach((x, i) => o.setUint32(i * 4, x))
  return out
}
const STEP = 262144
function run(key, iv, aad, src, enc) {
  buf(32).set(key); buf(44).set(iv, 32); wasm.gcmStart()
  buf(aad.length).set(aad); wasm.gcmAad(aad.length)
  const out = new Uint8Array(src.length + (enc ? 16 : 0))
  for (let i = 0; i < src.length; i += STEP) {
    const part = src.subarray(i, i + STEP)
    buf(part.length).set(part); wasm.gcmUpdate(part.length, enc ? 1 : 0); out.set(buf(part.length), i)
  }
  wasm.gcmEnd(aad.length, src.length)
  return { out, tag: buf(16).slice() }
}
/** iv (12) + ciphertext + tag (16) */
export function seal(id, bytes, key, iv) {
  const aad = utf8(id), out = new Uint8Array(bytes.length + 28)
  out.set(iv)
  if (wasm) { const r = run(key, iv, aad, bytes, true); r.out.set(r.tag, bytes.length); out.set(r.out, 12) } else out.set(gcm(key, iv, aad).encrypt(bytes), 12)
  return out
}
export function open(id, b, key) {
  if (!b || b.length < 28) throw Error('资料不完整')
  const iv = b.slice(0, 12), body = b.subarray(12), aad = utf8(id), wrong = () => Error('密码错误或文件已损坏。')
  if (!wasm) { try { return gcm(key, iv, aad).decrypt(body) } catch { throw wrong() } }
  const n = body.length - 16, { out, tag } = run(key, iv, aad, body.subarray(0, n), false)
  if (!same(tag, body.subarray(n))) throw wrong()
  return out
}
