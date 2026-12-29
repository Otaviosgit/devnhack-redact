import {similarBankDomain} from './link-br.js'
import {linkSeed} from '../assets/links/seed.js'
import {linkFeeds,openLinkIndex,checkLocalHost} from './link-feeds.js'
import {openLinkArchive} from './link-archive.js'
import {linkPublicKey,linkPreview} from './link-trust.js'
import {linkRoot,linkLimits,verifyLinkPacket,verifyLinkManifest,exactFields,linkProgress,openLinkBundle,linkBundle} from './link-channel.js'
import {readLinkList} from './link-transport.js'
import {preferenceKey} from './channel.js'

// O único argumento de rede é um identificador de lista da distribuição.
// Nunca recebe o texto ou o resultado de uma verificação.
function viaWorker(worker,id,signal){
  signal.throwIfAborted()
  return new Promise((resolve,reject)=>{
    const {port1,port2}=new MessageChannel()
    const finish=data=>{
      clearTimeout(timer)
      signal.removeEventListener('abort',abort)
      port1.close()
      if(typeof data==='string')resolve(data)
      else reject(Error('Lista indisponível.'))
    }
    const abort=()=>{port1.postMessage('cancel');finish()}
    const timer=setTimeout(abort,35000)
    signal.addEventListener('abort',abort,{once:true})
    port1.onmessage=e=>finish(e.data)
    port1.onmessageerror=abort
    try{worker.postMessage('redact:links:'+id+':v2',[port2])}catch{finish()}
  })
}

export function linkUpdates(control){
  const portable=location.protocol==='file:'
  const web=['https:','http:'].includes(location.protocol)&&'serviceWorker' in navigator
  const trusted=!!linkPublicKey&&!!globalThis.crypto?.subtle
  const supported=trusted&&(portable?!!document.querySelector('meta[name="redact-link-updates"]'):web)
  const worker=()=>{
    const target=web&&navigator.serviceWorker.controller
    return target?.scriptURL===new URL('sw.js',document.baseURI).href?target:null
  }
  const indexes=new Map(),packets=new Map(),history=new Map(),listeners=new Set(),failed=new Set(),expired=new Map()
  const ids=linkFeeds.map(s=>s.id)
  let selected=new Set(ids)
  let key,scope,settings={},enabled=false,ready=false,persistent=true,task,transferring=false,notice='',last=0
  const seed=id=>linkSeed.find(e=>e.id===id)
  for(const source of linkFeeds){
    try{indexes.set(source.id,openLinkIndex(source,seed(source.id)))}catch{}
  }
  function policy(value){
    const [mode,choices,...extra]=(value||'').split(':')
    const list=choices?.split(',').filter(Boolean)
    if(!list||extra.length||!['auto3','paused3','auto2','paused2'].includes(mode)||list.some(id=>!ids.includes(id)))return null
    return {auto:mode==='auto3'&&!!list.length,selected:new Set(list)}
  }
  function remember(){
    try{if(key)localStorage.setItem(key,(enabled?'auto3:':'paused3:')+ids.filter(id=>selected.has(id)).join(','))}
    catch{persistent=false}
  }
  const check=host=>checkLocalHost(host,indexes,Date.now(),selected,similarBankDomain)
  const permitted=()=>supported&&ready&&settings.automatic&&enabled
  const idle=()=>!settings.working&&!settings.busy
  const connected=()=>navigator.onLine&&(portable||!!worker())
  function paint(){
    const state={enabled,supported,ready,portable,notice,persistent,working:!!task,trusted,preview:linkPreview,
      strict:!settings.automatic,busy:!idle(),connected:connected(),
      lists:checkLocalHost('',indexes).sources.map((s,i)=>({...s,br:indexes.get(s.id)?.br,
        serial:packets.get(s.id)?.serial,previous:history.get(s.id),
        selected:selected.has(s.id),failed:failed.has(s.id),expired:expired.get(s.id),license:linkFeeds[i].license,hours:linkFeeds[i].interval/3600000}))}
    for(const notify of listeners)notify(state)
  }
  function observe(notify){
    listeners.add(notify)
    paint()
    return ()=>listeners.delete(notify)
  }
  const verify=packet=>verifyLinkPacket(packet,linkPublicKey)
  async function connect(){
    if(!scope)return
    try{return await openLinkArchive(scope,verify)}catch{persistent=false}
  }
  function display(packet,index,previous){
    if(previous)history.set(packet.id,{serial:previous.serial,at:previous.at})
    packets.set(packet.id,packet)
    indexes.set(packet.id,index)
  }
  async function restore(store){
    for(const source of linkFeeds){
      const {id}=source
      try{
        const record=await store.read(id)
        if(!record)continue
        const {current,previous,recovered}=record
        const active=packets.get(id)||seed(id)
        if(current.at<active.at||active.serial>=current.serial||
          current.at===active.at&&current.digest!==active.digest)continue
        display(current,openLinkIndex(source,current),previous)
        if(recovered)notice='Recuperamos a edição anterior de '+source.title+'. Confira a data de coleta.'
      }catch{failed.add(id);notice='Uma cópia salva não pôde ser validada. Confira as datas das fontes.'}
    }
  }
  async function request(id,signal){
    signal.throwIfAborted()
    if(!permitted()||!idle()||!connected()||document.hidden)throw Error()
    const raw=await (portable?readLinkList(linkRoot+id+'.json',signal,linkLimits[id]+(id==='manifest'?0:64),'channel'):
      viaWorker(worker(),id,signal))
    signal.throwIfAborted()
    return JSON.parse(raw)
  }
  async function apply(header,local,store,signal){
    const {id}=header
    const prior=packets.get(id),base=prior||seed(id)
    const action=linkProgress(base,header)
    if(action==='same')return false
    let data=base.data
    if(local)data=header.data
    else if(action==='download'){
      notice='Baixando e conferindo · '+linkFeeds.find(f=>f.id===id).title
      paint()
      const body=await request(id,signal)
      if(!exactFields(body,['data']))throw Error()
      data=body.data
    }
    const packet={...header,data}
    const index=await verify(packet)
    signal.throwIfAborted()
    if(store)await store.write(packet,signal)
    signal.throwIfAborted()
    display(packet,index,prior)
    return true
  }
  async function run(force=false,file=null){
    const local=file!==null,now=Date.now()
    if(!trusted||!ready||!selected.size||task||!idle())return
    if(!local){
      if(!permitted()||!connected()||document.hidden)return
      if(!force){
        if(now>=last&&now-last<3600000)return
        if(!linkFeeds.some(f=>selected.has(f.id)&&(!packets.has(f.id)||now-packets.get(f.id).at>=f.interval)))return
      }
    }
    transferring=!local
    task=new AbortController()
    const {signal}=task
    let store,errors=0,done=0,changed=0
    notice=local?'Verificando pacote neste dispositivo…':'Conferindo a assinatura do catálogo…'
    paint()
    try{
      let headers
      if(local)headers=await openLinkBundle(file,linkPublicKey)
      else{
        last=now
        try{if(key)localStorage.setItem(key+':attempt',String(last))}catch{persistent=false}
        headers=await verifyLinkManifest(await request('manifest',signal),linkPublicKey)
      }
      signal.throwIfAborted()
      store=await connect()
      if(store)await restore(store)
      for(const id of ids){
        signal.throwIfAborted()
        if(!selected.has(id))continue
        const header=headers.find(h=>h.id===id)
        if(!header&&local)continue
        expired.delete(id)
        if(header&&Date.now()-header.at>linkFeeds.find(f=>f.id===id).interval*2)expired.set(id,header.at)
        try{
          if(!header)throw Error()
          if(await apply(header,local,store,signal))changed++
          failed.delete(id)
          done++
        }catch{signal.throwIfAborted();failed.add(id);errors++}
      }
      notice=errors?(done?'Atualização parcial. ':'')+'Atualização recusada em '+errors+(errors===1?' fonte.':' fontes.')+' Apenas cópias dentro do prazo participam da análise.':
        !done?'O pacote não inclui as fontes selecionadas.':
        (local?'Pacote verificado':'Catálogo verificado')+' com sucesso. '+(changed?changed+(changed===1?' base verificada.':' bases verificadas.'):'Nenhuma edição nova.')
      if(local&&done)remember()
    }catch{
      if(signal.aborted)notice='Atualização interrompida. Confira a data de cada lista.'
      else notice=(local?'Importação':'Consulta')+' recusada. Confira a origem, a assinatura e a disponibilidade do pacote. As cópias anteriores foram preservadas.'
    }finally{store?.close();task=null;transferring=false;paint()}
  }
  function setEnabled(value){
    if(!supported||!ready||value&&(!settings.automatic||!idle()||!selected.size))return
    enabled=value
    remember()
    if(!enabled)task?.abort()
    notice=''
    paint()
    if(enabled)run(true)
  }
  function setSource(id,on){
    if(!ready||!ids.includes(id)||selected.has(id)===on)return
    if(on)selected.add(id)
    else selected.delete(id)
    task?.abort()
    const needConsent=enabled&&on
    if(!selected.size||on)enabled=false
    remember()
    notice=needConsent?'Seleção ampliada. Reative as atualizações para incluir a nova fonte.':''
    paint()
  }
  function save(payload,name){
    const href=URL.createObjectURL(new Blob([JSON.stringify(payload)],{type:'application/json'}))
    const a=document.createElement('a')
    a.href=href
    a.download=name
    a.click()
    setTimeout(()=>URL.revokeObjectURL(href),30000)
  }
  function exportBundle(){
    if(task||!idle())return
    const items=checkLocalHost('',indexes,Date.now(),selected).sources
      .filter(s=>s.state==='skipped'&&packets.has(s.id)).map(s=>packets.get(s.id))
    if(items.length)save(linkBundle(items),'Redact-bases-assinadas.json')
  }
  function exportBank(){
    const data=indexes.get('bcb')
    if(!data)return
    const payload={
      origem:'Banco Central do Brasil · Domínios de internet verificados',
      recurso:'8e8c1c4d-1061-4b96-91a3-3abee38f332a',
      licenca:'https://opendatacommons.org/licenses/odbl/1-0/',
      coleta:new Date(data.at).toISOString(),dominios:data.domains
    }
    save(payload,'Redact-dominios-BCB.json')
  }
  async function start(){
    await control.ready()
    try{
      const locationKey=await preferenceKey(portable)
      scope=locationKey+':'+linkPublicKey
      key='redact-links-v3:'+scope
      const stored=localStorage.getItem(key)
      const legacy=!stored&&localStorage.getItem('redact-links-v1:'+locationKey)
      const saved=policy(stored||legacy)
      if(saved)selected=saved.selected
      enabled=!!(supported&&stored&&saved?.auto)
      if(legacy&&legacy.startsWith('auto'))notice='O canal mudou. Confira o destino e autorize novamente a renovação.'
      if(stored&&trusted){
        const before=Number(localStorage.getItem(key+':attempt'))
        if(Number.isSafeInteger(before)&&before>0&&before<=Date.now())last=before
        const store=await connect()
        if(store)try{await restore(store)}finally{store.close()}
      }
    }catch{persistent=false}
    ready=true
    paint()
    run()
  }
  control.observePreferences(s=>{
    const changed=settings.automatic!==s.automatic||settings.working&&!s.working
    settings=s
    if(s.busy||transferring&&!s.automatic)task?.abort()
    paint()
    if(changed&&ready&&s.automatic)run()
  })
  function tick(){paint();run()}
  setInterval(tick,15*60*1000)
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&transferring)task?.abort()
    tick()
  })
  if(supported){
    if(web)navigator.serviceWorker.addEventListener('controllerchange',tick)
    window.addEventListener('online',tick)
    window.addEventListener('offline',()=>{if(transferring)task?.abort();paint()})
  }
  window.addEventListener('storage',e=>{
    if(!key)return
    if(e.key===key+':attempt')last=Number(e.newValue)||0
    if(e.key===null||e.key===key){
      selected=policy(e.newValue)?.selected||new Set(ids)
      enabled=false
      task?.abort()
      notice='Preferências alteradas em outra aba. Reabra para sincronizar.'
      paint()
    }
  })
  start()
  return {check,observe,setEnabled,setSource,exportBank,exportBundle,importBundle:file=>run(false,file),refresh:()=>run(true)}
}
