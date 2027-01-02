// AES-256-GCM and PBKDF2-SHA256. The mini program has no Web Crypto, and plain JavaScript is too
// slow on phones. tests/wechat.test.js checks this against Node's own implementation.
const BUF: usize = memory.data(262144 + 64)
// iPhones do not pass exported constants on to the mini program, only functions and memory.
export function at(): i32 { return <i32>BUF }
const K: usize = memory.data<u32>([
0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2])
const H0: usize = memory.data<u32>([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19])
const W: usize = memory.data(256)
const INNER: usize = memory.data(32), OUTER: usize = memory.data(32), ST: usize = memory.data(32), U: usize = memory.data(64), T: usize = memory.data(32)

@inline function copy8(d: usize, s: usize): void { for (let i: usize = 0; i < 32; i += 4) store<u32>(d + i, load<u32>(s + i)) }
// Works on 32-bit words already in native order.
function compress(st: usize, block: usize): void {
  for (let i: usize = 0; i < 64; i += 4) store<u32>(W + i, load<u32>(block + i))
  for (let i: usize = 64; i < 256; i += 4) {
    const a = load<u32>(W + i - 60), b = load<u32>(W + i - 8)
    store<u32>(W + i, load<u32>(W + i - 64) + (rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)) + load<u32>(W + i - 28) + (rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10)))
  }
  let a = load<u32>(st), b = load<u32>(st, 4), c = load<u32>(st, 8), d = load<u32>(st, 12), e = load<u32>(st, 16), f = load<u32>(st, 20), g = load<u32>(st, 24), h = load<u32>(st, 28)
  for (let i: usize = 0; i < 256; i += 4) {
    const t1 = h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + load<u32>(K + i) + load<u32>(W + i)
    const t2 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))
    h = g; g = f; f = e; e = d + t1; d = c; c = b; b = a; a = t1 + t2
  }
  store<u32>(st, load<u32>(st) + a); store<u32>(st, load<u32>(st, 4) + b, 4); store<u32>(st, load<u32>(st, 8) + c, 8); store<u32>(st, load<u32>(st, 12) + d, 12)
  store<u32>(st, load<u32>(st, 16) + e, 16); store<u32>(st, load<u32>(st, 20) + f, 20); store<u32>(st, load<u32>(st, 24) + g, 24); store<u32>(st, load<u32>(st, 28) + h, 28)
}
function hmacU(): void {   // U = HMAC(U) for a 32-byte U, using the two prepared key states
  store<u32>(U, 0x80000000, 32)
  for (let i: usize = 36; i < 60; i += 4) store<u32>(U + i, 0)
  store<u32>(U, 768, 60)
  copy8(ST, INNER); compress(ST, U)
  copy8(U, ST); copy8(ST, OUTER); compress(ST, U)
  copy8(U, ST)
}
/** One SHA-256 step from the start state over 16 native words in BUF; the state replaces them. */
export function shaFirst(): void { copy8(ST, H0); compress(ST, BUF); copy8(BUF, ST) }
// BUF holds: inner state (8 words), outer state (8 words), first U (8 words), all as native words.
export function pbkStart(): void { copy8(INNER, BUF); copy8(OUTER, BUF + 32); copy8(U, BUF + 64); copy8(T, BUF + 64) }
export function pbkRun(n: i32): void {
  while (n-- > 0) { hmacU(); for (let i: usize = 0; i < 32; i += 4) store<u32>(T + i, load<u32>(T + i) ^ load<u32>(U + i)) }
  copy8(BUF, T)
}

// ---- AES-256-GCM
const SBOX: usize = memory.data(256), RK: usize = memory.data(240), T0: usize = memory.data(1024)
const CTR: usize = memory.data(16), KS: usize = memory.data(16), M: usize = memory.data(4096), Y: usize = memory.data(16)
let ready = false
function tables(): void {
  if (ready) return
  ready = true
  let p: u32 = 1, q: u32 = 1
  do {
    p = (p ^ (p << 1) ^ (p & 0x80 ? 0x11b : 0)) & 255
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255
    if (q & 0x80) q ^= 9
    const x = q ^ ((q << 1 | q >>> 7) & 255) ^ ((q << 2 | q >>> 6) & 255) ^ ((q << 3 | q >>> 5) & 255) ^ ((q << 4 | q >>> 4) & 255)
    store<u8>(SBOX + p, <u8>(x ^ 0x63))
  } while (p != 1)
  store<u8>(SBOX, 0x63)
  for (let i: usize = 0; i < 256; i++) {
    const s: u32 = load<u8>(SBOX + i), d: u32 = (s << 1) ^ (s & 0x80 ? 0x11b : 0)
    store<u32>(T0 + (i << 2), (d << 24) | (s << 16) | (s << 8) | (d ^ s))
  }
}
@inline function sb(x: u32): u32 { return load<u8>(SBOX + (x & 255)) }
@inline function subw(w: u32): u32 { return (sb(w >>> 24) << 24) | (sb(w >>> 16) << 16) | (sb(w >>> 8) << 8) | sb(w) }
@inline function t(x: u32): u32 { return load<u32>(T0 + ((x & 255) << 2)) }
@inline function rk(i: usize): u32 { return load<u32>(RK + (i << 2)) }
function encrypt(src: usize, dst: usize): void {
  let a = bswap(load<u32>(src)) ^ rk(0), b = bswap(load<u32>(src, 4)) ^ rk(1), c = bswap(load<u32>(src, 8)) ^ rk(2), d = bswap(load<u32>(src, 12)) ^ rk(3)
  for (let r: usize = 4; r < 56; r += 4) {
    const e = t(a >>> 24) ^ rotr(t(b >>> 16), 8) ^ rotr(t(c >>> 8), 16) ^ rotr(t(d), 24) ^ rk(r)
    const f = t(b >>> 24) ^ rotr(t(c >>> 16), 8) ^ rotr(t(d >>> 8), 16) ^ rotr(t(a), 24) ^ rk(r + 1)
    const g = t(c >>> 24) ^ rotr(t(d >>> 16), 8) ^ rotr(t(a >>> 8), 16) ^ rotr(t(b), 24) ^ rk(r + 2)
    const h = t(d >>> 24) ^ rotr(t(a >>> 16), 8) ^ rotr(t(b >>> 8), 16) ^ rotr(t(c), 24) ^ rk(r + 3)
    a = e; b = f; c = g; d = h
  }
  store<u32>(dst, bswap(((sb(a >>> 24) << 24) | (sb(b >>> 16) << 16) | (sb(c >>> 8) << 8) | sb(d)) ^ rk(56)))
  store<u32>(dst, bswap(((sb(b >>> 24) << 24) | (sb(c >>> 16) << 16) | (sb(d >>> 8) << 8) | sb(a)) ^ rk(57)), 4)
  store<u32>(dst, bswap(((sb(c >>> 24) << 24) | (sb(d >>> 16) << 16) | (sb(a >>> 8) << 8) | sb(b)) ^ rk(58)), 8)
  store<u32>(dst, bswap(((sb(d >>> 24) << 24) | (sb(a >>> 16) << 16) | (sb(b >>> 8) << 8) | sb(c)) ^ rk(59)), 12)
}
// GHASH with an 8-bit table: M[i] = i * H, and a shift that folds the last byte back in.
const R: usize = memory.data(512)
function mult(): void {
  let zh: u64 = 0, zl: u64 = 0
  for (let i: i32 = 15; i >= 0; i--) {
    if (i < 15) {
      const rem = <usize>(zl & 255)
      zl = (zl >>> 8) | (zh << 56); zh = (zh >>> 8) ^ (<u64>load<u16>(R + (rem << 1)) << 48)
    }
    const m = M + (<usize>load<u8>(Y + i) << 4)
    zh ^= load<u64>(m); zl ^= load<u64>(m, 8)
  }
  store<u64>(Y, bswap(zh)); store<u64>(Y, bswap(zl), 8)
}
/** BUF: key (32 bytes), iv (12 bytes). */
export function gcmStart(): void {
  tables()
  for (let i: usize = 0; i < 8; i++) store<u32>(RK + (i << 2), bswap(load<u32>(BUF + (i << 2))))
  let rc: u32 = 1
  for (let i: usize = 8; i < 60; i++) {
    let w = rk(i - 1)
    if (i % 8 == 0) { w = subw(rotl(w, 8)) ^ (rc << 24); rc <<= 1 } else if (i % 8 == 4) w = subw(w)
    store<u32>(RK + (i << 2), rk(i - 8) ^ w)
  }
  store<u64>(KS, 0); store<u64>(KS, 0, 8); encrypt(KS, KS)
  let h: u64 = bswap(load<u64>(KS)), l: u64 = bswap(load<u64>(KS, 8))
  store<u64>(M, 0); store<u64>(M, 0, 8)
  for (let i: usize = 128; i > 0; i >>= 1) {
    store<u64>(M + (i << 4), h); store<u64>(M + (i << 4), l, 8)
    const c = l & 1; l = (l >>> 1) | (h << 63); h = (h >>> 1) ^ (c ? 0xe100000000000000 : 0)
  }
  for (let i: usize = 2; i < 256; i <<= 1) for (let j: usize = 1; j < i; j++) {
    store<u64>(M + ((i + j) << 4), load<u64>(M + (i << 4)) ^ load<u64>(M + (j << 4)))
    store<u64>(M + ((i + j) << 4), load<u64>(M + (i << 4), 8) ^ load<u64>(M + (j << 4), 8), 8)
  }
  for (let i: u32 = 0; i < 256; i++) {
    let r: u32 = 0
    for (let b = 0; b < 8; b++) if (i & (1 << b)) r ^= 0xe100 >>> (7 - b)
    store<u16>(R + (i << 1), <u16>r)
  }
  store<u64>(CTR, load<u64>(BUF + 32)); store<u32>(CTR, load<u32>(BUF + 40), 8); store<u32>(CTR, bswap<u32>(1), 12)
  store<u64>(Y, 0); store<u64>(Y, 0, 8)
}
function absorb(p: usize, n: i32): void {
  while (n > 0) {
    const m = n < 16 ? n : 16
    for (let i: i32 = 0; i < m; i++) store<u8>(Y + i, load<u8>(Y + i) ^ load<u8>(p + i))
    mult(); p += 16; n -= 16
  }
}
export function gcmAad(n: i32): void { absorb(BUF, n) }
/** Works on BUF in place. Every piece but the last must be a multiple of 16 bytes. */
export function gcmUpdate(n: i32, enc: i32): void {
  if (!enc) absorb(BUF, n)
  let ctr = bswap(load<u32>(CTR, 12))
  for (let p: i32 = 0; p < n; p += 16) {
    store<u32>(CTR, bswap(++ctr), 12); encrypt(CTR, KS)
    const m = n - p < 16 ? n - p : 16
    for (let i: i32 = 0; i < m; i++) store<u8>(BUF + p + i, load<u8>(BUF + p + i) ^ load<u8>(KS + i))
  }
  if (enc) absorb(BUF, n)
}
/** Leaves the 16-byte tag in BUF. */
export function gcmEnd(aad: f64, len: f64): void {
  store<u64>(BUF, bswap(<u64>aad * 8)); store<u64>(BUF, bswap(<u64>len * 8), 8); absorb(BUF, 16)
  store<u32>(CTR, bswap<u32>(1), 12); encrypt(CTR, KS)
  store<u64>(BUF, load<u64>(Y) ^ load<u64>(KS)); store<u64>(BUF, load<u64>(Y, 8) ^ load<u64>(KS, 8), 8)
}
