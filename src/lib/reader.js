import { clean, parseItems, verify } from './logic.js'
import { scan } from './ai.js'
import { report, titleOf } from './table.js'

const at = p => new URL('lib/' + p, document.baseURI).href
function limit(p, ms = 9e4) {
  let timer
  return Promise.race([p, new Promise((_, no) => timer = setTimeout(() => no(Error('timeout')), ms))]).finally(() => clearTimeout(timer))
}
function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c }

async function image(file) {
  const url = URL.createObjectURL(file), i = new Image()
  try {
    i.src = url; await i.decode()
    const long = Math.max(i.width, i.height)
    // Keep small print legible, but stay within what vision models use.
    // Screenshots of reports have tiny type, so small pictures are enlarged first.
    const k = long < 1800 ? Math.min(1.6, 1800 / long) : Math.min(1, 4000 / long, Math.sqrt(6e6 / (i.width * i.height)))
    const c = canvas(i.width * k, i.height * k), x = c.getContext('2d')
    x.fillStyle = 'white'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height)
    return c
  } finally { URL.revokeObjectURL(url) }
}

/** JPEG under the size a serverless request accepts. */
async function encode(c) {
  for (let k = 1; ; k *= .85) {
    const s = k === 1 ? c : canvas(c.width * k, c.height * k)
    if (s !== c) { const x = s.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, s.width, s.height) }
    for (const q of [.92, .84]) {
      const url = s.toDataURL('image/jpeg', q)
      if (url.length < 3.7e6) return { mime: 'image/jpeg', image: url.slice(url.indexOf(',') + 1) }
    }
  }
}

export { image }
export async function pdfDoc(blob) {
  const lib = await import('pdfjs-dist')
  lib.GlobalWorkerOptions.workerSrc = at('pdf.worker.min.mjs')
  return lib.getDocument({ data: await blob.arrayBuffer(), isEvalSupported: false, cMapUrl: at('cmaps/'), cMapPacked: true, standardFontDataUrl: at('standard_fonts/'), wasmUrl: at('wasm/') }).promise
}
export async function renderPage(page) {
  const v = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: 2200 / Math.max(v.width, v.height) })
  const c = canvas(viewport.width, viewport.height)
  await page.render({ canvas: c, canvasContext: c.getContext('2d'), viewport }).promise
  return c
}
function lines(items) {
  const rows = []
  for (const it of items) {
    if (!it.str?.trim()) continue
    const x = it.transform[4], y = it.transform[5], h = it.height || 10
    // Cells of one table row often arrive out of order, so group by baseline first.
    const row = rows.findLast(r => Math.abs(r.y - y) <= Math.max(2, h * .45))
    row ? row.cells.push({ x, w: it.width, s: it.str }) : rows.push({ y, cells: [{ x, w: it.width, s: it.str }] })
  }
  return clean(rows.sort((a, b) => b.y - a.y).map(r => {
    let s = '', end = 0
    for (const c of r.cells.sort((a, b) => a.x - b.x)) { if (s && c.x - end > 1.6) s += ' '; s += c.s; end = c.x + c.w }
    return s
  }).join('\n'))
}

/** Merges page results into one record suggestion. */
export function merge(pages) {
  const cloud = pages.filter(p => p.cloud), seen = new Set(), pick = k => cloud.map(p => p.cloud[k]).find(Boolean) || ''
  const join = k => [...new Set(cloud.map(p => p.cloud[k]).filter(Boolean))].join('\n')
  const items = pages.flatMap(p => p.cloud ? p.cloud.items : p.items?.length ? p.items : parseItems(p.text, !!p.items)).filter(i => {
    const k = [i.name, i.value, i.unit, i.range].join('|')
    return !seen.has(k) && seen.add(k)
  })
  return {
    text: clean(pages.map(p => p.text).filter(Boolean).join('\n\n')).slice(0, 1e5), items,
    category: cloud.map(p => p.cloud.category).find(c => c !== 'other') || '',
    title: pick('title') || titleOf(pages.map(p => p.text).join('\n')), date: pick('date'), hospital: pick('hospital'), conclusion: join('conclusion'), advice: join('advice'), cloud: cloud.length > 0,
  }
}

/** Reads every page. With `code` the vision model is used first and local OCR is the fallback. */
export async function extract(files, { code, progress, signal }) {
  const warnings = [], pages = []
  let worker, cloud = !!code
  signal.addEventListener('abort', () => worker?.terminate(), { once: true })
  const stop = () => { if (signal.aborted) throw signal.reason }

  async function ocr(c, label) {
    stop()
    progress(label + (worker ? ' · 本机识别中…' : ' · 正在准备本机识别，首次较慢…'))
    worker ||= new Worker(new URL('./ocr-worker.js', import.meta.url), { type: 'module' })
    // Text finding does not need more than this, and phones have little memory to spare.
    const k = Math.min(1, 2200 / Math.max(c.width, c.height)), s = k < 1 ? canvas(c.width * k, c.height * k) : c
    if (k < 1) { const x = s.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, s.width, s.height) }
    const d = s.getContext('2d').getImageData(0, 0, s.width, s.height), id = Math.random()
    const words = await limit(new Promise((ok, no) => {
      worker.onerror = () => no(Error('worker'))
      worker.onmessage = ({ data: m }) => { if (m.id !== id) return; m.error ? no(Error(m.error)) : m.words ? ok(m.words) : progress(`${label} · 本机识别 ${Math.round(m.progress * 100)}%`) }
      worker.postMessage({ id, base: at(''), img: { data: d.data, width: d.width, height: d.height } }, [d.data.buffer])
    }), 24e4)
    const r = report(words)
    if (r.sure < .85 || !r.text) warnings.push(label + ' 部分文字不清楚，请核对或手动填写。')
    return r
  }
  async function read(getCanvas, label, layer = '') {
    if (cloud) {
      progress(label + ' · AI 精读中…')
      try {
        const r = await scan(code, await encode(await getCanvas()), signal)
        if (r.category !== 'photo' && !r.text && !r.items.length && !r.conclusion) throw Error('没有读到文字。')
        r.items = verify(r.items, layer)
        for (const u of r.unclear) warnings.push(label + '：' + u)
        return pages.push({ cloud: r, text: layer || r.text })
      } catch (e) {
        stop()
        warnings.push(`${label} 未能使用 AI 识别，已改用本机识别。${e.message}`)
        if ([401, 429, 503, 413].includes(e.status)) cloud = false
      }
    }
    pages.push(layer ? { text: layer } : await ocr(await getCanvas(), label))
  }

  try {
    for (const [i, f] of files.entries()) {
      const head = `附件 ${i + 1}/${files.length}`
      progress(head + ' · 读取中…')
      try {
        if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
          const pdf = await limit(pdfDoc(f))
          try {
            for (let n = 1; n <= Math.min(pdf.numPages, 25); n++) {
              stop()
              const label = `${head} · 第 ${n} 页`
              try {
                const page = await pdf.getPage(n), layer = lines((await page.getTextContent()).items)
                await read(() => renderPage(page), label, layer.replace(/\s/g, '').length < 15 ? '' : layer)
                page.cleanup()
              } catch (e) { stop(); warnings.push(label + ' 可能缺少文字，请核对原件。') }
            }
            if (pdf.numPages > 25) warnings.push('自动提取前 25 页，原文件完整保留。')
          } finally { await pdf.destroy() }
        } else if (/\.txt$/i.test(f.name)) {
          const bytes = await f.arrayBuffer(), s = new TextDecoder().decode(bytes)
          pages.push({ text: s.includes('\ufffd') ? new TextDecoder('gb18030').decode(bytes) : s })
        } else if (/\.dcm$/i.test(f.name)) warnings.push('DICOM 原片仅归档，可另附医院的报告。')
        else { const c = await image(f); await read(() => c, head) }
      } catch (e) { stop(); warnings.push(head + ' 无法自动识别，请核对并手动填写。') }
    }
  } finally { worker?.terminate() }
  return { ...merge(pages), warnings: [...new Set(warnings)] }
}
