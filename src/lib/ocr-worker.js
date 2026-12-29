import * as ort from 'onnxruntime-web/wasm'
import { read } from './ocr-core.js'

let ready
async function start(base) {
  ort.env.wasm.wasmPaths = base + 'ort/'
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) : 1
  const get = async f => { const r = await fetch(base + 'ocr/' + f); if (!r.ok) throw Error(f); return r }
  const [det, rec, chars] = await Promise.all([get('det.onnx').then(r => r.arrayBuffer()), get('rec.onnx').then(r => r.arrayBuffer()), get('chars.txt').then(r => r.text())])
  const opt = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }
  return { det: await ort.InferenceSession.create(det, opt), rec: await ort.InferenceSession.create(rec, opt), chars: chars.split('\n') }
}
self.onmessage = async ({ data: { id, base, img } }) => {
  try {
    const s = await (ready ||= start(base))
    const words = await read(ort, s, s.chars, img, p => self.postMessage({ id, progress: p }))
    self.postMessage({ id, words })
  } catch (e) { ready = null; self.postMessage({ id, error: String(e?.message || e) }) }
}
