// Selo da cópia local, sem vínculo com a assinatura das regras ou com o
// provedor. Não protege contra código da mesma origem com acesso ao IndexedDB.
const algorithm={name:'ECDSA',hash:'SHA-256'}
const encoder=new TextEncoder()
const sources=new Set(['live','content','bcb','phishunt'])
const fields=['id','at','count','br','data','digest']
const failure=()=>Error('Não foi possível acessar o cache de alertas.')
class InvalidSeal extends Error {
  constructor(){super('O selo da cópia local de alertas é inválido.')}
}

function connect(scope){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('redact-links-v1:'+scope,1)
    let expired=false
    const stop=()=>{
      expired=true
      clearTimeout(timer)
      reject(failure())
    }
    const timer=setTimeout(stop,4000)
    request.onblocked=request.onerror=stop
    request.onupgradeneeded=()=>{
      if(expired)request.transaction.abort()
      else request.result.createObjectStore('indexes')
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

function checkId(id){
  if(!sources.has(id))throw new InvalidSeal()
}

// A ordem e o escopo fazem parte do selo v1, inclusive para as duas fontes
// originais. O leitor de cada fonte interpreta o base64 e confere o resumo.
function snapshot(value,id){
  if(!value||typeof value!=='object'||Reflect.ownKeys(value).length!==fields.length||
    !fields.every(key=>{
      const field=Object.getOwnPropertyDescriptor(value,key)
      return field?.enumerable&&Object.hasOwn(field,'value')
    }))throw new InvalidSeal()
  const {id:key,at,count,br,data,digest}=value
  checkId(key)
  if((id!==undefined&&key!==id)||![at,count,br].every(Number.isSafeInteger)||at<=0||count<1||
    br<0||br>count||Object.is(br,-0)||typeof data!=='string'||data.length>8*1024*1024||
    data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(data)||
    typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest))throw new InvalidSeal()
  return {id:key,at,count,br,data,digest}
}

function payload(scope,entry){
  return encoder.encode(JSON.stringify(['redact-links-v1',scope,entry]))
}

function usable(pair){
  const valid=(key,type,usage)=>key instanceof CryptoKey&&key.type===type&&key.usages.includes(usage)&&
    key.algorithm.name==='ECDSA'&&key.algorithm.namedCurve==='P-256'
  return valid(pair?.privateKey,'private','sign')&&!pair.privateKey.extractable&&valid(pair.publicKey,'public','verify')
}

async function unseal(scope,id,pair,record){
  if(!usable(pair)||!(record?.seal instanceof ArrayBuffer)||record.seal.byteLength!==64||
    Object.keys(record).length!==2)throw new InvalidSeal()
  const entry=snapshot(record.entry,id)
  if(!await crypto.subtle.verify(algorithm,pair.publicKey,record.seal,payload(scope,entry)))throw new InvalidSeal()
  return entry
}

async function prepare(scope,entry,pair,current){
  // Se uma data foi adulterada, ela não pode impedir o reparo da cópia.
  if(Number.isSafeInteger(current?.entry?.at)&&current.entry.at>=entry.at){
    const prior=await unseal(scope,entry.id,pair,current).catch(error=>{
      // Uma falha do navegador não constitui evidência de corrupção.
      if(!(error instanceof InvalidSeal))throw error
      return null
    })
    if(prior){
      if(prior.at>entry.at)throw Error('Já existe uma cópia de alertas mais recente.')
      if(Object.keys(entry).some(k=>entry[k]!==prior[k]))throw Error('Cópias de alertas em conflito.')
      return {}
    }
  }
  const bytes=payload(scope,entry)
  if(usable(pair)){
    const seal=await crypto.subtle.sign(algorithm,pair.privateKey,bytes)
    if(await crypto.subtle.verify(algorithm,pair.publicKey,seal,bytes))return {record:{entry,seal}}
  }
  // Primeira gravação após consentimento ou recuperação de um par danificado.
  const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify'])
  const seal=await crypto.subtle.sign(algorithm,keys.privateKey,bytes)
  if(!await crypto.subtle.verify(algorithm,keys.publicKey,seal,bytes))throw failure()
  return {keys,record:{entry,seal}}
}

function access(db,scope,id,entry){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('indexes',entry?'readwrite':'readonly')
    const store=tx.objectStore('indexes')
    const pair=store.get('keys'),record=store.get(id)
    // Uma linha gravada com valor undefined é corrupção, não uma ausência.
    const found=!entry&&store.getKey(id)
    let error,change
    const timer=setTimeout(()=>{try{tx.abort()}catch{}},12000)
    tx.onabort=()=>{clearTimeout(timer);reject(error||failure())}
    tx.oncomplete=()=>{
      clearTimeout(timer)
      if(entry){
        if(change)resolve()
        else reject(failure())
      }else if(found.result===undefined)resolve(null)
      else resolve(unseal(scope,id,pair.result,record.result))
    }
    if(!entry)return
    record.onsuccess=()=>{
      // O IndexedDB encerra a transação entre tarefas. Uma leitura leve da
      // chave (sem o valor) a mantém ativa durante a operação do WebCrypto.
      // A comparação e os dois puts ficam sob a mesma trava entre abas.
      prepare(scope,entry,pair.result,record.result).then(result=>{change=result},err=>{error=err||failure()})
      function commit(){
        if(error){tx.abort();return}
        if(!change){store.getKey('keys').onsuccess=commit;return}
        try{
          if(change.keys)store.put(change.keys,'keys')
          if(change.record)store.put(change.record,id)
        }catch{tx.abort()}
      }
      commit()
    }
  })
}

// O chamador só abre o banco após optar pelas atualizações. Nenhuma consulta
// individual, conteúdo analisado ou URL faz parte do esquema persistente.
export async function openLinkStore(scope){
  if(!globalThis.crypto?.subtle||typeof scope!=='string'||!scope)throw failure()
  const db=await connect(scope)
  return {
    async read(id){checkId(id);return access(db,scope,id)},
    async write(value){
      const entry=snapshot(value)
      return access(db,scope,entry.id,entry)
    },
    close(){db.close()}
  }
}
