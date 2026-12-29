// PP-OCRv6 pipeline in plain JavaScript: find text boxes, straighten them, read them.
// No DOM, so it runs in a worker and in Node tests. `img` is {data: RGBA, width, height}.

function sample(img, w, h, map) {
  // Bilinear sampling into a normalised BGR tensor; map(x, y) gives source coordinates.
  const { data, width: W, height: H } = img, n = w * h, out = new Float32Array(n * 3), xy = [0, 0]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    map(x, y, xy)
    const sx = Math.min(W - 1, Math.max(0, xy[0])), sy = Math.min(H - 1, Math.max(0, xy[1]))
    const x0 = sx | 0, y0 = sy | 0, x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1), fx = sx - x0, fy = sy - y0
    const a = (y0 * W + x0) * 4, b = (y0 * W + x1) * 4, c = (y1 * W + x0) * 4, d = (y1 * W + x1) * 4, i = y * w + x
    for (let k = 0; k < 3; k++) {
      const v = (data[a + k] * (1 - fx) + data[b + k] * fx) * (1 - fy) + (data[c + k] * (1 - fx) + data[d + k] * fx) * fy
      out[(2 - k) * n + i] = v / 127.5 - 1
    }
  }
  return out
}

function minRect(points) {
  // Convex hull, then the smallest rectangle resting on one of its edges.
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = ps => { const h = []; for (const p of ps) { while (h.length > 1 && cross(h.at(-2), h.at(-1), p) <= 0) h.pop(); h.push(p) } h.pop(); return h }
  const hull = [...half(points), ...half([...points].reverse())]
  let best
  for (let i = 0; i < hull.length; i++) {
    const [ax, ay] = hull[i], [bx, by] = hull[(i + 1) % hull.length], l = Math.hypot(bx - ax, by - ay)
    if (!l) continue
    const ux = (bx - ax) / l, uy = (by - ay) / l
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity
    for (const [x, y] of hull) { const u = x * ux + y * uy, v = -x * uy + y * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v) }
    const area = (u1 - u0) * (v1 - v0)
    if (!best || area < best.area) best = { area, cu: (u0 + u1) / 2, cv: (v0 + v1) / 2, w: u1 - u0, h: v1 - v0, ux, uy }
  }
  if (!best) return null
  let { cu, cv, w, h, ux, uy } = best
  const cx = cu * ux - cv * uy, cy = cu * uy + cv * ux
  let angle = Math.atan2(uy, ux)
  while (angle > Math.PI / 4) { angle -= Math.PI / 2; [w, h] = [h, w] }
  while (angle <= -Math.PI / 4) { angle += Math.PI / 2; [w, h] = [h, w] }
  return { cx, cy, w, h, angle }
}

export function boxes(prob, w, h) {
  const on = new Uint8Array(w * h), seen = new Uint8Array(w * h), out = []
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (prob[y * w + x] > .3) {
    on[y * w + x] = 1
    if (x + 1 < w) on[y * w + x + 1] = 1
    if (y + 1 < h) { on[(y + 1) * w + x] = 1; if (x + 1 < w) on[(y + 1) * w + x + 1] = 1 }
  }
  const stack = []
  for (let i = 0; i < on.length; i++) {
    if (!on[i] || seen[i]) continue
    const edge = []
    let sum = 0, n = 0
    stack.push(i); seen[i] = 1
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = (p / w) | 0
      sum += prob[p]; n++
      let inner = true
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, q = Y * w + X
        if (X < 0 || Y < 0 || X >= w || Y >= h || !on[q]) { inner = false; continue }
        if (!seen[q]) { seen[q] = 1; stack.push(q) }
      }
      if (!inner) edge.push([x, y])
    }
    if (n < 12 || sum / n < .45) continue
    const r = minRect(edge)
    if (!r || Math.min(r.w, r.h) < 3) continue
    const grow = 1.6 * r.w * r.h / (2 * (r.w + r.h))   // the model marks shrunken text cores
    r.w += 2 * grow; r.h += 2 * grow
    out.push(r)
  }
  return out
}

export async function detect(ort, session, img) {
  const k = Math.max(1, 736 / Math.min(img.width, img.height))
  const w = Math.max(32, Math.round(img.width * k / 32) * 32), h = Math.max(32, Math.round(img.height * k / 32) * 32)
  const rx = img.width / w, ry = img.height / h
  const t = new ort.Tensor('float32', sample(img, w, h, (x, y, o) => { o[0] = (x + .5) * rx - .5; o[1] = (y + .5) * ry - .5 }), [1, 3, h, w])
  const out = Object.values(await session.run({ [session.inputNames[0]]: t }))[0]
  return boxes(out.data, w, h).map(b => ({ cx: b.cx * rx, cy: b.cy * ry, w: b.w * rx, h: b.h * ry, angle: Math.atan2(Math.sin(b.angle) * ry, Math.cos(b.angle) * rx) }))
}

export async function recognize(ort, session, chars, img, b) {
  const tall = b.h > b.w * 1.5, bw = tall ? b.h : b.w, bh = tall ? b.w : b.h, a = b.angle + (tall ? Math.PI / 2 : 0)
  const w = Math.min(3200, Math.max(16, Math.ceil(48 * bw / bh))), c = Math.cos(a), s = Math.sin(a)
  const px = sample(img, w, 48, (x, y, o) => { const u = ((x + .5) / w - .5) * bw, v = ((y + .5) / 48 - .5) * bh; o[0] = b.cx + u * c - v * s - .5; o[1] = b.cy + u * s + v * c - .5 })
  const lum = []
  for (let i = 0; i < w * 48; i += 2) lum.push((px[i] * .11 + px[i + w * 48] * .59 + px[i + 2 * w * 48] * .3 + 1) * 127.5)
  lum.sort((p, q) => p - q)
  const out = Object.values(await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', px, [1, 3, 48, w]) }))[0]
  const [, T, C] = out.dims, d = out.data, got = []
  let prev = 0
  for (let t = 0; t < T; t++) {
    let m = 0, v = -Infinity
    for (let j = 0, o = t * C; j < C; j++) if (d[o + j] > v) { v = d[o + j]; m = j }
    if (m && m !== prev) got.push({ c: m - 1 < chars.length ? chars[m - 1] : ' ', p: v, u: ((t + .5) / T - .5) * bw })
    prev = m
  }
  // Ink darkness tells printed text from a pale watermark behind it.
  return { cx: b.cx, cy: b.cy, w: bw, h: bh, angle: a, chars: got, ink: lum[Math.floor(lum.length * .012)], paper: lum[Math.floor(lum.length * .8)] }
}

export async function read(ort, sessions, chars, img, onStep = () => {}) {
  const found = (await detect(ort, sessions.det, img)).filter(b => b.w > 6 && b.h > 6), out = []
  for (const [i, b] of found.entries()) {
    const r = await recognize(ort, sessions.rec, chars, img, b)
    if (r.chars.length && r.chars.reduce((s, c) => s + c.p, 0) / r.chars.length > .5) out.push(r)
    onStep((i + 1) / found.length)
  }
  return out
}
