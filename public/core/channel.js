// A edição file: só lê dois objetos públicos fixos, sem qualquer parâmetro.
// CSP em portable.mjs usa os mesmos destinos. Nunca use links recebidos na resposta.
import {verifyHeader} from './catalog.js'

const path='https://api.github.com/repos/Otaviosgit/devnhack-redact/contents/canal/'
export const manifestURL=path+'manifest.json'
export const packageURL=path+'regras.json'
export const packageLimit=7*1024*1024
export const appVersion='0.7.0'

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

export async function downloadPack(active,key,signal){
  const header=await readJSON(manifestURL,4096,signal)
  await verifyHeader(header,key)
  if(Object.hasOwn(header,'payload'))throw Error()
  if(header.serial<=active.pack.serial)return header
  const candidate=await readJSON(packageURL,packageLimit,signal)
  // Alteração entre as duas leituras exige nova consulta.
  if(!candidate?.payload||candidate.signature!==header.signature)throw Error()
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
