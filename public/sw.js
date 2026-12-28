// A distribuição estática e o servidor injetam VERSION e FILES. A raiz de
// cada instalação é a pasta de registro, inclusive em sites com subpastas.
const base=new URL(self.registration.scope)

// A página permanece com connect-src 'none' na edição web. Só o worker de
// cache pode ler o canal público fixo, independente do arquivo selecionado.
const feed=new URL('assets/rules/feed.json',base)
async function readFeed(){
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),15000)
  try{
    const response=await fetch(feed,{method:'GET',cache:'no-store',mode:'same-origin',
      redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal})
    const max=7*1024*1024
    if(!response.ok||Number(response.headers.get('Content-Length'))>max)throw Error()
    const reader=response.body.getReader(),chunks=[]
    let size=0
    for(;;){
      const {value,done}=await reader.read()
      if(done)break
      if((size+=value.byteLength)>max){await reader.cancel();throw Error()}
      chunks.push(value)
    }
    return JSON.parse(await new Blob(chunks).text())
  }finally{clearTimeout(timer)}
}
let pendingFeed
self.addEventListener('message',event=>{
  const port=event.ports[0]
  if(!port||event.data!=='redact:rules:v1'||!event.source?.url)return
  const client=new URL(event.source.url)
  if(client.origin!==base.origin||![base.pathname,base.pathname+'index.html'].includes(client.pathname))return
  pendingFeed??=readFeed().finally(()=>{pendingFeed=null})
  event.waitUntil(pendingFeed.then(packet=>port.postMessage(packet),()=>port.postMessage(null)))
})
const prefix='devnhack-redact-v2:'+encodeURIComponent(base.pathname)+':'
const cacheName=prefix+VERSION
const allowed=new Set(FILES.map(file=>new URL(file.replace(/^\//,''),base).href))
const index=new URL('index.html',base).href
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(cacheName)
  // addAll só grava o conjunto completo. Recuse destinos redirecionados
  // e não inclua cookies ou credenciais nos recursos do cache.
  await cache.addAll(Array.from(allowed,url=>new Request(url,{
    cache:'reload',credentials:'omit',mode:'same-origin',redirect:'error'
  })))
  await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const key of await caches.keys()){
    const oldRoot=base.pathname==='/'&&/^devnhack-redact-[a-f0-9]{20}$/.test(key)
    if(oldRoot||(key.startsWith(prefix)&&key!==cacheName))await caches.delete(key)
  }
  await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
  const req=e.request
  // A rota #downloads pode acompanhar o evento de navegação mesmo sem
  // ir ao servidor. Só o fragmento é descartado. Consultas continuam fora.
  const address=req.url.split('#',1)[0]
  const url=address===index?base.href:address
  if(req.method!=='GET'||!allowed.has(url))return
  e.respondWith(caches.open(cacheName).then(cache=>cache.match(url)).then(hit=>hit||fetch(req)))
})
