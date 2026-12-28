// O canal assinado tem um banco próprio. O selo local do formato anterior
// não substitui a autenticação do emissor. Só persistimos os dois pacotes.
const ids=new Set(['live','content','phishunt','bcb'])
const fields=['id','serial','at','count','br','digest','signature','data']
const failure=()=>Error('Não foi possível acessar as bases assinadas.')
const invalid=()=>Error('Pacote de links inválido.')
const conflict=()=>Error('Pacotes de links em conflito.')

function connect(scope){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('redact-link-archive-v1:'+scope,1)
    let expired=false
    const stop=()=>{
      expired=true
      clearTimeout(timer)
      reject(failure())
    }
    const timer=setTimeout(stop,4000)
    request.onerror=request.onblocked=stop
    request.onupgradeneeded=()=>{
      if(expired)request.transaction.abort()
      else request.result.createObjectStore('packets')
    }
    request.onsuccess=()=>{
      clearTimeout(timer)
      const db=request.result
      db.onversionchange=()=>db.close()
      if(expired)db.close()
      else resolve(db)
    }
  })
}

// Cópia fechada e imutável antes de qualquer operação assíncrona. O verificador
// do canal confere assinatura, resumo, formato e limites específicos da fonte.
function snapshot(value,expected){
  if(!value||typeof value!=='object'||Reflect.ownKeys(value).length!==fields.length||
    !fields.every(key=>{
      const field=Object.getOwnPropertyDescriptor(value,key)
      return field?.enumerable&&Object.hasOwn(field,'value')
    }))return null
  const {id,serial,at,count,br,digest,signature,data}=value
  if(!ids.has(id)||expected!==undefined&&id!==expected||
    ![serial,at,count,br].every(Number.isSafeInteger)||serial<=0||at<=0||at>8640000000000000||
    count<1||br<0||br>count||Object.is(br,-0)||
    typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest)||
    typeof signature!=='string'||!signature||signature.length>512||
    typeof data!=='string'||!data||data.length>8*1024*1024)return null
  return Object.freeze({id,serial,at,count,br,digest,signature,data})
}

const same=(a,b)=>a===b||!!(a&&b&&fields.every(key=>a[key]===b[key]))
const unchanged=(a,b)=>a===b||!!(a&&b&&same(a.current,b.current)&&same(a.previous,b.previous))
const sameRelease=(a,b)=>fields.every(key=>key==='signature'||a[key]===b[key])

// A verificação pode atravessar várias tarefas do navegador. Evite manter
// a transação aberta enquanto ela roda. Em uma segunda transação, só troque
// o par se ambos os exemplares ainda forem os mesmos, inclusive a assinatura.
function access(db,id,signal,change){
  signal.throwIfAborted()
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('packets',change?'readwrite':'readonly')
    const store=tx.objectStore('packets')
    const found=store.getKey(id),get=store.get(id)
    const abort=()=>{try{tx.abort()}catch{}}
    signal.addEventListener('abort',abort,{once:true})
    let result
    tx.onabort=()=>{
      signal.removeEventListener('abort',abort)
      reject(signal.reason||failure())
    }
    tx.oncomplete=()=>{
      signal.removeEventListener('abort',abort)
      resolve(result)
    }
    get.onsuccess=()=>{
      const record=get.result
      const pair=found.result===undefined?null:{
        current:snapshot(record?.current,id),previous:snapshot(record?.previous,id)
      }
      if(!change){result=pair;return}
      result=unchanged(pair,change.seen)
      if(result&&change.next){
        try{store.put(change.next,id)}catch{abort()}
      }
    }
  })
}

async function authenticate(packet,verify){
  if(!packet)return null
  try{return await verify(packet)===false?null:packet}
  catch(error){
    // Falhas operacionais do navegador não indicam adulteração do pacote.
    if(error?.constructor!==Error&&!(error instanceof SyntaxError)&&error?.name!=='InvalidCharacterError')throw error
    return null
  }
}

async function validPair(pair,verify,signal){
  if(!pair)return null
  const current=await authenticate(pair.current,verify)
  signal.throwIfAborted()
  const previous=await authenticate(pair.previous,verify)
  if(!current)return previous?{current:previous,previous:null,recovered:true}:null
  if(!previous)return {current,previous:null}
  if(current.serial===previous.serial){
    if(!sameRelease(current,previous))throw conflict()
    return {current,previous:null}
  }
  const ordered=current.serial>previous.serial?{current,previous}:{current:previous,previous:current,recovered:true}
  if(ordered.current.at<=ordered.previous.at)throw conflict()
  return ordered
}

async function limited(external,operation){
  external?.throwIfAborted()
  const controller=new AbortController(),{signal}=controller
  const abort=()=>controller.abort(external.reason)
  const timer=setTimeout(()=>controller.abort(failure()),30000)
  external?.addEventListener('abort',abort,{once:true})
  try{
    const cancelled=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))
    return await Promise.race([cancelled,operation(signal)])
  }finally{
    external?.removeEventListener('abort',abort)
    clearTimeout(timer)
  }
}

// verify deve validar o pacote independentemente de uma versão mais recente,
// inclusive na leitura da cópia de recuperação. Recusa por Error ou false.
export async function openLinkArchive(scope,verify){
  if(typeof scope!=='string'||!scope||typeof verify!=='function')throw failure()
  const db=await connect(scope)
  return {
    async read(id){
      if(!ids.has(id))throw invalid()
      return limited(null,async signal=>{
        const seen=await access(db,id,signal)
        const pair=await validPair(seen,verify,signal)
        if(seen&&!pair)throw invalid()
        return pair
      })
    },
    async write(value,external){
      const packet=snapshot(value)
      if(!packet)throw invalid()
      return limited(external,async signal=>{
        if(!await authenticate(packet,verify))throw invalid()
        for(let attempt=0;attempt<12;attempt++){
          const seen=await access(db,packet.id,signal)
          const pair=await validPair(seen,verify,signal)
          const current=pair?.current
          if(current&&(packet.serial<current.serial||packet.at<current.at||
            packet.serial>current.serial&&packet.at===current.at))
            throw Error('Já existe uma base de links mais recente.')
          const repeat=current?.serial===packet.serial
          if(repeat&&!sameRelease(packet,current))throw conflict()
          const next=repeat&&!pair.recovered?null:{current:packet,previous:repeat?pair.previous:current||null}
          if(await access(db,packet.id,signal,{seen,next}))return
        }
        throw failure()
      })
    },
    close(){db.close()}
  }
}
