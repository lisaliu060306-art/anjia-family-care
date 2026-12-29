// OCR and PDF engines are served from our own origin so scanning works offline
// and no report ever touches a third-party CDN.
import { cp, mkdir, rm } from 'node:fs/promises'

const out = 'public/lib/', nm = 'node_modules/'
await rm(out, { recursive: true, force: true })
await mkdir(out, { recursive: true })
await cp('models', out + 'ocr', { recursive: true, filter: f => !/README/.test(f) })
for (const f of ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs']) await cp(nm + 'onnxruntime-web/dist/' + f, out + 'ort/' + f)
await cp(nm + 'pdfjs-dist/build/pdf.worker.min.mjs', out + 'pdf.worker.min.mjs')
for (const d of ['cmaps', 'standard_fonts', 'wasm']) await cp(nm + 'pdfjs-dist/' + d, out + d, { recursive: true })
