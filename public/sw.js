// VERSION e FILES são inseridos pelo servidor a partir dos recursos distribuídos.
const prefix='devnhack-redact-'
const cacheName=prefix+VERSION
const allowed=new Set(FILES.map(file=>new URL(file,self.location.origin).href))
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(cacheName)
  await cache.addAll(FILES.map(file=>new Request(file,{cache:'reload'})))
  await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith(prefix) && key!==cacheName) await caches.delete(key)
  await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||!allowed.has(e.request.url)) return
  e.respondWith(caches.open(cacheName).then(cache=>cache.match(e.request)).then(hit=>hit||fetch(e.request)))
})
