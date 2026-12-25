// Only app assets can enter Cache Storage. Private records belong to IndexedDB.
const key = 'rink-shell-4'
async function asset(c, url) {
  const r = await fetch(url)
  if (!r.ok || r.redirected || r.type !== 'basic') throw Error('Asset unavailable')
  await c.put(url, r.clone())
  return r
}
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const c = await caches.open(key)
      const html = await (await asset(c, '/')).text()
      const files = [...html.matchAll(/(?:href|src)="(\/assets\/[\w.-]+)"/g)].map((m) => m[1])
      if (!files.length) throw Error('Missing entry assets')
      await Promise.all(['/clipboard.svg', '/manifest.webmanifest', ...files].map((s) => asset(c, s)))
      for (const file of files.filter((s) => s.endsWith('.css'))) {
        const css = await (await c.match(file, { ignoreVary: true })).text()
        const fonts = [...css.matchAll(/(\/assets\/[\w.-]+\.woff2)/g)].map((m) => m[1])
        await Promise.all([...new Set(fonts)].map((s) => asset(c, s)))
      }
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith('rink-shell-') && name !== key) await caches.delete(name)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (
    u.origin !== location.origin ||
    e.request.method !== 'GET' ||
    !(
      u.pathname.startsWith('/assets/') ||
      ['/', '/index.html', '/clipboard.svg', '/manifest.webmanifest'].includes(u.pathname)
    )
  )
    return
  e.respondWith(
    (async () => {
      const c = await caches.open(key)
      const k = e.request.mode === 'navigate' ? '/' : e.request
      const cached = await c.match(k, { ignoreVary: true })
      if (cached && u.pathname.startsWith('/assets/')) return cached
      try {
        const r = await fetch(e.request)
        if (r.ok && !r.redirected && r.type === 'basic') await c.put(k, r.clone())
        return r
      } catch {
        return cached || Response.error()
      }
    })(),
  )
})
