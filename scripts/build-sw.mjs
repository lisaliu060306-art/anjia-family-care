// Fills the offline cache list into the service worker after a build.
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
const all = (await readdir('dist', { recursive: true, withFileTypes: true }))
  .filter(f => f.isFile()).map(f => (f.parentPath + '/' + f.name).replace(/^dist\//, ''))
const files = all.filter(f => f !== 'sw.js' && !/LICENSE|\.map$|quickjs|(^|\/)\./.test(f)).sort()
const hash = createHash('sha256')
for (const f of files) hash.update(f).update(await readFile('dist/' + f))
const sw = await readFile('dist/sw.js', 'utf8')
await writeFile('dist/sw.js', sw.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace("'__FILES__'", JSON.stringify(files)))
console.log('sw.js:', files.length, 'files cached for offline use')
