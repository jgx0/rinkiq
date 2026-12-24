const key='rink-shell-1'
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(key)
 await c.addAll(['/','/mark.svg','/manifest.webmanifest'])
 await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url)
 if(u.origin!==location.origin||e.request.method!=='GET'||!(u.pathname.startsWith('/assets/')||['/','/index.html','/mark.svg','/manifest.webmanifest'].includes(u.pathname)))return
 e.respondWith((async()=>{
 const c=await caches.open(key)
 const k=e.request.mode==='navigate'?'/':e.request
 const cached=await c.match(k)
 if(cached&&u.pathname.startsWith('/assets/'))return cached
 try{const r=await fetch(e.request)
 if(r.ok&&!r.redirected&&r.type==='basic')await c.put(k,r.clone())
 return r}catch{return cached||Response.error()}
 })())
})
