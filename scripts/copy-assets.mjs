// OCR and PDF engines are served from our own origin so scanning works offline
// and no report ever touches a third-party CDN.
import { cp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'

const out = 'public/lib/', nm = 'node_modules/'
await rm(out, { recursive: true, force: true })
await mkdir(out, { recursive: true })
for (const lang of ['chi_sim', 'eng']) {
  const gz = await readFile(`${nm}@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`)
  await writeFile(`${out}${lang}.traineddata`, gunzipSync(gz))
}
await cp(nm + 'tesseract.js/dist/worker.min.js', out + 'worker.min.js')
for (const f of ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'])
  await cp(nm + 'tesseract.js-core/' + f, out + 'core/' + f)
await cp(nm + 'pdfjs-dist/build/pdf.worker.min.mjs', out + 'pdf.worker.min.mjs')
for (const d of ['cmaps', 'standard_fonts', 'wasm']) await cp(nm + 'pdfjs-dist/' + d, out + d, { recursive: true })
