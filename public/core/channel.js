// O HTML portátil e a web seguem o mesmo protocolo. Só o transporte muda.
// Nunca siga links recebidos nos dados. A CSP do portátil usa os destinos abaixo.
import {verifyHeader} from './catalog.js'

const path='https://api.github.com/repos/Otaviosgit/devnhack-redact/contents/canal/'
export const manifestURL=path+'manifest.json'
export const packageURL=path+'regras.json'
export const manifestLimit=4096
export const packageLimit=7*1024*1024
export const appVersion='0.10.0'

export function newerVersion(version){
  if(!version)return ''
  const parts=version.split('.').map(Number)
  for(const [i,n] of appVersion.split('.').map(Number).entries()){
    if(parts[i]!==n)return parts[i]>n?version:''
  }
  return ''
}

async function readJSON(url,limit,signal){
  const controller=new AbortController()
  const abort=()=>controller.abort()
  signal.throwIfAborted()
  signal.addEventListener('abort',abort,{once:true})
  const timer=setTimeout(abort,20000)
  try{
    const res=await fetch(url,{method:'GET',mode:'cors',cache:'no-store',redirect:'error',
      credentials:'omit',referrerPolicy:'no-referrer',headers:{Accept:'application/vnd.github.raw+json'},signal:controller.signal})
    if(res.status!==200||res.redirected||!res.body||Number(res.headers.get('Content-Length'))>limit)throw Error()
    const reader=res.body.getReader(),chunks=[]
    let size=0
    try{
      for(;;){
        const {value,done}=await reader.read()
        if(done)break
        if((size+=value.byteLength)>limit){await reader.cancel();throw Error()}
        chunks.push(value)
      }
      return JSON.parse(await new Blob(chunks).text())
    }finally{reader.releaseLock()}
  }finally{
    clearTimeout(timer)
    signal.removeEventListener('abort',abort)
  }
}

// Assinatura e campos devem corresponder ao mesmo exemplar, mesmo se o
// servidor publicar outra edição entre as duas leituras.
export function sameRelease(a,b){
  return ['serial','issued','revision','count','sha256','appVersion','signature'].every(k=>a[k]===b[k])
}
export function checkProgress(before,after){
  if(after.serial<before.serial)throw Error('Versão anterior recusada.')
  if(after.serial===before.serial){
    if(!sameRelease(before,after))throw Error('Versão em conflito.')
    return
  }
  // A base nº 5 já circulava sem appVersion. Só as sucessoras
  // precisam carregar a versão de distribuição na assinatura.
  const rank=v=>v.split('.').reduce((n,x)=>n*1000000n+BigInt(x),0n)
  if(!after.appVersion||rank(after.appVersion)<rank(before.appVersion??'0.7.0')||
    Date.parse(after.issued)<Date.parse(before.issued))throw Error('Atualização incompatível.')
}
export async function downloadPack(active,key,signal,read){
  const header=read?await read('manifest'):await readJSON(manifestURL,manifestLimit,signal)
  signal.throwIfAborted()
  await verifyHeader(header,key)
  if(Object.hasOwn(header,'payload'))throw Error()
  checkProgress(active.pack,header)
  if(header.serial===active.pack.serial)return header
  signal.throwIfAborted()
  const candidate=read?await read('pack'):await readJSON(packageURL,packageLimit,signal)
  signal.throwIfAborted()
  if(!candidate?.payload||!sameRelease(header,candidate))throw Error()
  return candidate
}

export async function readPackageFile(file){
  if(!(file instanceof Blob)||file.size===0||file.size>packageLimit)throw Error()
  const pack=JSON.parse(await file.text())
  if(!pack?.payload)throw Error()
  return pack
}

export function savePackageFile(pack){
  const url=URL.createObjectURL(new Blob([JSON.stringify(pack)],{type:'application/json'}))
  const a=document.createElement('a')
  a.href=url
  a.download='Redact-regras-'+pack.serial+'.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}

// A localização do próprio aplicativo restringe o consentimento a essa cópia.
// Nenhum nome, caminho, conteúdo ou hash de um arquivo analisado vai ao armazenamento.
export async function preferenceKey(portable){
  if(!portable)return 'redact-rules-policy:'+new URL('./',document.baseURI).pathname
  const bytes=new TextEncoder().encode(location.pathname)
  const id=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  return 'redact-rules-policy:'+Array.from(id,n=>n.toString(16).padStart(2,'0')).join('')
}

// file: não oferece service worker. O IndexedDB é opcional. Se indisponível,
// a seleção continua apenas na aba, sem gravar dados em cookies ou na URL.
function openDatabase(name){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(name,1)
    req.onupgradeneeded=()=>req.result.createObjectStore('channel')
    req.onsuccess=()=>resolve(req.result)
    req.onerror=req.onblocked=()=>reject(Error())
  })
}
export async function localRecord(name,state,signal){
  const db=await openDatabase(name)
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('channel',state?'readwrite':'readonly')
      const store=tx.objectStore('channel')
      const req=store.get('public')
      const abort=()=>{try{tx.abort()}catch{}}
      signal?.addEventListener('abort',abort,{once:true})
      const finish=()=>signal?.removeEventListener('abort',abort)
      let newer=false
      req.onsuccess=()=>{
        if(!state)return
        // Verificação e gravação usam a mesma transação entre abas.
        if(signal?.aborted){abort();return}
        if(req.result?.pack?.serial>(state.pack?.serial||0)&&req.result.pack.serial!==state.repair){
          newer=true
          return
        }
        const {repair,...record}=state
        store.put(record,'public')
      }
      tx.oncomplete=()=>{finish();resolve(state?{newer}:req.result)}
      tx.onabort=()=>{finish();reject(Error())}
    })
  }finally{db.close()}
}
