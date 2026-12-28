import {initialPack,pinnedKey} from '../assets/rules/initial.js'
import {checkProgress,sameRelease,preferenceKey,localRecord,downloadPack,readPackageFile,savePackageFile,newerVersion} from './channel.js'
import {verifyHeader,openCatalog} from './catalog.js'

const day=86400000
export function compatible(before,after){
  return before.license===after.license&&after.sourceDate>=before.sourceDate&&
    before.sources.length===after.sources.length&&before.sources.every((old,i)=>{
      const src=after.sources[i]
      return src?.origin===old.origin&&src.channel===old.channel&&src.sourceDate>=old.sourceDate&&
        (old.channel!=='YARA Forge'||src.release>=old.release)
    })
}
export async function validateReplacement({active,pack,key,trial}){
  await verifyHeader(pack,key)
  checkProgress(active.pack,pack)
  if(pack.serial===active.pack.serial){
    if(pack.payload!==undefined&&pack.payload!==active.pack.payload)await openCatalog(pack,key)
    return active
  }
  const next=await openCatalog(pack,key)
  if(!compatible(active,next))throw Error('Atualização incompatível.')
  if(!await trial(next))throw Error('Falha na verificação local.')
  return next
}

function requestFeed(worker,part,signal){
  signal.throwIfAborted()
  return new Promise((resolve,reject)=>{
    const {port1,port2}=new MessageChannel()
    const finish=value=>{
      clearTimeout(timer)
      signal.removeEventListener('abort',abort)
      port1.close()
      if(!value)reject(Error('Canal indisponível.'))
      else resolve(value)
    }
    const abort=()=>{port1.postMessage('cancel');finish()}
    const timer=setTimeout(abort,18000)
    signal.addEventListener('abort',abort,{once:true})
    port1.onmessage=e=>finish(e.data)
    port1.onmessageerror=abort
    try{worker.postMessage('redact:rules:'+part+':v1',[port2])}catch{finish()}
  })
}

export function createProtection({render,trial,busy}){
  const web=['http:','https:'].includes(location.protocol)
  const portable=location.protocol==='file:'
  const served=web&&'serviceWorker' in navigator&&'caches' in globalThis
  const isolated=portable&&!!document.querySelector('meta[name="redact-isolated"]')
  const updatable=!isolated&&(portable||served)
  const root=new URL('./',document.baseURI)
  const feed=new URL('assets/rules/feed.json',root).href
  const cacheName='redact-rules-v1:'+encodeURIComponent(root.pathname)
  let active,seed,cache,working=false,checked=0,attempt=0,worker,notice='',degraded=false
  let testing,automatic=served,decided=!portable,persistent=true,policy,repair
  let saved={checked:0,pack:null,previous:null}
  let history=[{serial:initialPack.serial,at:Date.parse(initialPack.issued),kind:'initial'}]
  const paint=()=>{
    if(busy())testing?.abort()
    render({active,checked,working,updatable,connected:portable||!!worker,notice,degraded,
      automatic,portable,decided,persistent,history,newVersion:newerVersion(active?.pack.appVersion)})
  }
  const timestamp=t=>Number.isSafeInteger(t)&&t>0&&t<=Date.now()
  function remember(){
    if(!policy)return
    try{
      localStorage.setItem(policy,automatic?'auto':'strict')
    }catch{persistent=false}
  }
  function setAutomatic(enabled){
    if(!active||!updatable||enabled===automatic&&decided)return
    automatic=enabled
    decided=true
    remember()
    if(!enabled&&testing)testing.abort()
    notice=enabled?'Consultas automáticas ativadas.':'Offline estrito. Nenhuma consulta automática.'
    paint()
    if(enabled)sync()
  }
  async function restore(){
    try{
      active=await openCatalog(initialPack,pinnedKey)
      seed={pack:initialPack,sources:active.sources,sourceDate:active.sourceDate,license:active.license}
      let choice
      try{
        policy=await preferenceKey(portable)
        choice=localStorage.getItem(policy)
        if(portable)automatic=!isolated&&choice==='auto'
        else if(choice==='strict')automatic=false
        decided=isolated||!portable||choice==='auto'||choice==='strict'
      }catch{persistent=false}
      try{
        let record
        if(portable&&policy&&decided){
          record=await localRecord(policy)
          const last=Number(localStorage.getItem(policy+':attempt'))
          if(timestamp(last))attempt=last
        }else if(served&&await caches.has(cacheName)){
          cache=await caches.open(cacheName)
          record=await (await cache.match(feed))?.json()
        }
        if(record){
          let revived=false
          for(const pack of [record.pack,record.previous]){
            if(!pack||pack.serial<=initialPack.serial)continue
            try{
              const candidate=await openCatalog(pack,pinnedKey)
              checkProgress(active.pack,pack)
              if(!compatible(active,candidate))throw Error()
              active=candidate
              saved.pack=pack
              saved.previous=pack===record.pack?record.previous:null
              revived=true
              break
            }catch{
              degraded=true
              repair=record.pack?.serial
              notice='Base em cache inválida. Recuperamos a última cópia verificada.'
            }
          }
          if(!degraded&&(revived||!record.pack)&&timestamp(record.checked))checked=saved.checked=record.checked
          if(Array.isArray(record.history)){
            const events=record.history.filter(e=>e&&timestamp(e.at)&&Number.isSafeInteger(e.serial)&&
              e.serial>0&&e.serial<=active.pack.serial&&['import','update','check','recovery'].includes(e.kind))
            history=[...events.slice(0,5).map(({kind,serial,at})=>({kind,serial,at})),...history]
          }else if(checked)history.unshift({kind:'check',at:checked,serial:active.pack.serial})
          if(degraded)history.unshift({kind:'recovery',at:Date.now(),serial:active.pack.serial})
        }
      }catch{persistent=false;notice='Não foi possível conferir o armazenamento. Usando a base incluída.'}
    }catch{degraded=true;notice='A base assinada não pôde ser validada neste navegador.'}
    paint()
  }
  const startup=restore()

  async function persist(state,signal,next){
    if(portable&&policy){
      if(!decided){decided=true;remember()}
      return localRecord(policy,{...state,repair},signal)
    }
    if(!served){persistent=false;return}
    // CacheStorage não oferece uma transação de leitura e escrita. Serialize
    // por instalação para uma aba atrasada não substituir a edição mais nova.
    const write=()=>persistWeb(state,signal,next)
    return navigator.locks?navigator.locks.request(cacheName,{signal},write):write()
  }
  async function persistWeb(state,signal,next){
    cache??=await caches.open(cacheName)
    const current=await (await cache.match(feed))?.json().catch(()=>null)
    const pack=current?.pack
    if(pack&&(!sameRelease(pack,active.pack)||pack.payload!==active.pack.payload)){
      let stored
      try{
        stored=await openCatalog(pack,pinnedKey)
        checkProgress(seed.pack,pack)
      }catch{stored=null}
      if(stored&&compatible(seed,stored)){
        if(pack.serial>=next.pack.serial)return {newer:true}
        // Outra aba pode ter instalado uma edição intermediária durante o
        // ensaio. Ela passa a ser a cópia de recuperação, se for mais recente.
        if(pack.serial>active.pack.serial){
          checkProgress(pack,next.pack)
          if(!compatible(stored,next))throw Error('Atualização incompatível.')
          state.previous=pack
        }
      }
    }
    signal.throwIfAborted()
    await cache.put(feed,new Response(JSON.stringify(state),{headers:{'Content-Type':'application/json'}}))
  }
  async function sync(force=false,file){
    await startup
    if(!active||working||busy())return
    if(!file){
      if(!automatic||!portable&&!worker)return
      if(!force&&(document.hidden||!navigator.onLine||Date.now()-checked<day||
        Date.now()-attempt<(portable?day:60000)))return
      attempt=Date.now()
      if(portable&&policy){
        try{localStorage.setItem(policy+':attempt',String(attempt))}catch{persistent=false}
      }
    }
    working=true
    testing=new AbortController()
    const {signal}=testing
    notice=file?'Conferindo pacote local…':'Conferindo a base publicada…'
    paint()
    try{
      const before=active
      const read=portable?undefined:part=>requestFeed(worker,part,signal)
      const pack=file?await readPackageFile(file):await downloadPack(active,pinnedKey,signal,read)
      signal.throwIfAborted()
      if(pack.serial>before.pack.serial)notice='Verificando a assinatura e testando as regras neste dispositivo…'
      paint()
      const next=await validateReplacement({active,pack,key:pinnedKey,trial:candidate=>{
        signal.throwIfAborted()
        return trial(candidate,{signal})
      }})
      signal.throwIfAborted()
      const changed=next!==before
      const now=Date.now()
      const events=[{at:now,serial:next.pack.serial,kind:file?'import':changed?'update':'check'},...history].slice(0,6)
      const state={checked:file?checked:now,pack:changed?pack:saved.pack,previous:changed?saved.pack:saved.previous}
      if(portable||state.pack||file)state.history=events
      try{
        const result=await persist(state,signal,next)
        if(result?.newer){
          notice='Outra aba atualizou as regras. Reabra o Redact para usar a nova base.'
          return
        }
      }catch(e){
        if(!portable||signal.aborted)throw e
        // Alguns navegadores recusam IndexedDB no protocolo file:.
        persistent=false
      }
      signal.throwIfAborted()
      saved=state
      checked=state.checked
      history=events
      active=next
      repair=undefined
      degraded=false
      notice=changed?'Nova base verificada. Será usada na próxima análise.':file?'O pacote verificado já está em uso.':'Nenhuma atualização disponível.'
    }catch{
      if(signal.aborted){
        notice=busy()?'Atualização adiada durante a análise. A base anterior continua ativa.':'Consulta cancelada. A base local continua em uso.'
      }else{
        degraded=true
        notice=(file?'Importação recusada.':'Atualização recusada ou canal indisponível.')+' A última base verificada foi mantida.'
      }
    }finally{testing=null;working=false;paint()}
  }
  if(served){
    function connect(registration){
      if(registration?.scope!==root.href||!registration.active)return
      worker=registration.active
      paint()
      sync()
    }
    navigator.serviceWorker.ready.then(connect).catch(()=>{})
    navigator.serviceWorker.addEventListener('controllerchange',()=>{
      navigator.serviceWorker.getRegistration(root.href).then(connect).catch(()=>{})
    })
  }
  if(updatable){
    if(portable)startup.then(()=>sync())
    window.addEventListener('storage',e=>{
      if(!policy)return
      if(e.key===policy+':attempt'&&timestamp(Number(e.newValue)))attempt=Number(e.newValue)
      if((e.key===null||e.key===policy)&&e.newValue!=='auto'){
        automatic=false
        testing?.abort()
        notice='Consultas automáticas desativadas.'
        paint()
      }
    })
    window.addEventListener('online',()=>sync())
    document.addEventListener('visibilitychange',()=>sync())
    setInterval(()=>sync(),15*60*1000)
  }
  return {ready:async()=>{await startup;return active},refresh:()=>sync(true),paint,setAutomatic,
    importFile:file=>sync(false,file),
    exportFile:()=>{if(active&&!working&&!busy())savePackageFile(active.pack)}}
}
