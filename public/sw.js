const name = 'anjia-__VERSION__', files = ['__FILES__'].flat()
const base = new URL('./', self.location)

self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(name)
  for (let i = 0; i < files.length; i += 10) await Promise.all(files.slice(i, i + 10).map(async p => {
    const url = new URL(p, base), r = await fetch(url, { cache: 'reload' })
    if (!r.ok || r.redirected) throw Error('Missing asset ' + p)
    await cache.put(url, r)
  }))
  await self.skipWaiting()
})()))
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('anjia-') && k !== name) await caches.delete(k)
  await self.clients.claim()
})()))
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (u.origin !== base.origin || e.request.method !== 'GET' || !u.pathname.startsWith(base.pathname)) return
  const p = u.pathname.slice(base.pathname.length) || 'index.html'
  if (!files.includes(p)) return   // includes /api: AI traffic is never cached
  e.respondWith((async () => {
    if (e.request.mode === 'navigate') try { const r = await fetch(e.request); if (r.ok) return r } catch {}
    return (await (await caches.open(name)).match(new URL(p, base))) || fetch(e.request)
  })())
})
