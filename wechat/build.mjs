// Rebuilds everything the mini program shares with the website. The results are committed,
// so WeChat DevTools can open the project without Node. Run: npm run wechat
import { build } from 'esbuild'
import asc from 'assemblyscript/asc'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'

const root = new URL('.', import.meta.url).pathname, lib = root + 'miniprogram/lib/', img = root + 'miniprogram/img/'
const { error, stderr } = await asc.main([root + 'src/crypto.as.ts', '-o', lib + 'crypto.wasm', '--runtime', 'stub', '-O3', '--noAssert', '--disable', 'bulk-memory', '--disable', 'sign-extension', '--disable', 'nontrapping-f2i', '--baseDir', '/'])
if (error) { console.error(stderr.toString()); process.exit(1) }

const banner = { js: '// 自动生成，请勿直接修改。源文件在仓库的 src/ 和 wechat/src/，运行 npm run wechat 重新生成。' }
const common = { bundle: true, format: 'cjs', banner, charset: 'utf8', logLevel: 'warning' }
await build({ ...common, entryPoints: [root + 'src/crypto.js'], outfile: lib + 'crypto.js', target: 'es2018' })
await build({ ...common, stdin: { contents: "export * from '../src/lib/logic.js'; export { normalize } from '../src/lib/normalize.js'", resolveDir: root }, outfile: lib + 'logic.js', target: 'es2018' })
await build({ ...common, stdin: { contents: "export * from '../server/requests.js'; export { reason } from '../server/reason.js'", resolveDir: root }, outfile: lib + 'requests.js', target: 'es2018' })
await build({ ...common, entryPoints: [root + 'src/cloud.js'], outfile: root + 'cloudfunctions/anjia/index.js', platform: 'node', target: 'node14', external: ['wx-server-sdk'] })

// Artwork: one source, drawn by the website's own components.
const vite = await createServer({ root: root + '..', configFile: root + '../vite.config.js', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const { h, render } = await import('./src/svg.mjs')
const { I, Logo, Avatar, Med, Empty } = await vite.ssrLoadModule('/src/art.jsx')
mkdirSync(img + 'icons', { recursive: true })
const put = (name, el, color = '') => writeFileSync(img + name + '.svg', render(el, color))
put('logo', h(Logo)); put('empty', h(Empty))
for (let i = 0; i < 6; i++) put('avatar' + i, h(Avatar, { i, s: 64 }))
for (const id of ['ct', 'contrast', 'mri', 'blood', 'xray', 'pet', 'ultra', 'path', 'photo', 'other', 'visit']) put('med-' + id, h(Med, { id }))
const tint = { g: '#10816b', d: '#49615c', m: '#677c75', w: '#ffffff', a: '#8a5924', r: '#b1433d' }
const used = { Upload: 'w', NotebookPen: 'ga', Plus: 'dg', Pencil: 'dw', Settings: 'd', Settings2: 'm', ChevronRight: 'mg', ShieldCheck: 'gm', Search: 'm', Camera: 'gw', FileText: 'dg', X: 'd', TriangleAlert: 'ar', Info: 'g', Sparkles: 'gwd', RotateCcw: 'dg', SendHorizontal: 'w', Trash2: 'r', LockKeyhole: 'dwg', ScanText: 'g', Hospital: 'd', HardDrive: 'g', Check: 'wg', CloudUpload: 'g', Download: 'w', Eye: 'd', EyeOff: 'd' }
for (const [n, cs] of Object.entries(used)) for (const c of cs) put(`icons/${n}-${c}`, h(I, { n, s: 24 }), tint[c])
await vite.close()
copyFileSync(root + '../public/family.jpg', img + 'family.jpg')
console.log('mini program files rebuilt')
process.exit(0)
