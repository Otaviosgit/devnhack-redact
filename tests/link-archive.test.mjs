import assert from 'node:assert/strict'
import {createHash,generateKeyPairSync,sign} from 'node:crypto'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {packetBytes} from '../public/core/link-channel.js'
import {linkFeeds} from '../public/core/link-feeds.js'
import {launch,url} from './browser.mjs'

const files=['core/link-archive.js','core/link-channel.js','core/link-feeds.js',
  'core/domains.js','assets/psl/list.js','assets/sha256/noble.js']
const modules=new Map(files.map(path=>[url+path,readFileSync(new URL('../public/'+path,import.meta.url),'utf8')]))
// Apenas a chave pública descartável passa ao navegador.
const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
const spki=publicKey.export({type:'spki',format:'der'}).toString('base64')
function packet(serial,{id='phishunt',at=1700000000000+serial,variant=serial}={}){
  const count=linkFeeds.find(f=>f.id===id).min,br=id==='bcb'?count:1
  let bytes
  if(id==='bcb'){
    const names=Array.from({length:count},(_,i)=>'sintetico'+variant+'-'+String(i).padStart(5,'0')+'.com.br')
    bytes=Buffer.from(JSON.stringify(names))
  }else{
    bytes=Buffer.alloc(16*count,variant)
    for(let i=0;i<count;i++)bytes.writeUInt32BE(i,16*i)
  }
  const header={id,serial,at,count,br,digest:createHash('sha256').update(bytes).digest('hex')}
  const signature=sign('sha256',packetBytes(header),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64')
  return {...header,signature,data:bytes.toString('base64')}
}
const read=(page,id='phishunt')=>page.evaluate(id=>cache.read(id),id)
const write=(page,entry)=>page.evaluate(entry=>cache.write(entry),entry)
const inject=(page,pair)=>page.evaluate(pair=>raw(store=>store.put(pair,'phishunt')),pair)

test('Arquivo de links com P-256 e IndexedDB reais em Chromium descartável e offline',async t=>{
  const browser=await launch()
  t.after(()=>browser.close())
  const context=await browser.newContext({serviceWorkers:'block',offline:true})
  const denied=[]
  await context.route('**/*',route=>{
    const request=route.request()
    if(request.method()==='GET'){
      if(request.url()===url)return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Teste</title>'})
      if(modules.has(request.url()))return route.fulfill({contentType:'text/javascript',body:modules.get(request.url())})
    }
    denied.push(request.method())
    return route.abort()
  })
  async function tab(){
    const page=await context.newPage()
    await page.goto(url)
    await page.evaluate(async spki=>{
      const {openLinkArchive}=await import('/core/link-archive.js')
      const {verifyLinkPacket}=await import('/core/link-channel.js')
      window.openArchive=openLinkArchive
      window.use=async scope=>{
        window.cache?.close()
        window.intercept=null
        window.cache=await openLinkArchive(scope,async entry=>{
          if(!Object.isFrozen(entry))throw new TypeError('Pacote mutável')
          await window.intercept?.(entry)
          return verifyLinkPacket(entry,spki)
        })
        // Acesso direto para simular perda, troca ou corrupção dos registros.
        window.raw=fn=>new Promise((resolve,reject)=>{
          const request=indexedDB.open('redact-link-archive-v1:'+scope)
          request.onerror=()=>reject(request.error)
          request.onsuccess=()=>{
            const db=request.result,tx=db.transaction('packets','readwrite')
            const result=fn(tx.objectStore('packets'))
            tx.oncomplete=()=>{db.close();resolve(result.result)}
            tx.onabort=()=>{db.close();reject(tx.error)}
          }
        })
      }
    },spki)
    return page
  }
  const [a,b]=await Promise.all([tab(),tab()])
  const scope=name=>Promise.all([a,b].map(page=>page.evaluate(name=>use(name),name)))
  const one=packet(1),two=packet(2),three=packet(3)

  await t.test('Quatro fontes, isolamento por pasta e nenhuma chave no banco',async()=>{
    await scope('A')
    assert.equal(await read(a),null)
    const entries=linkFeeds.map(f=>packet(1,{id:f.id}))
    await Promise.all(entries.map((entry,i)=>write(i%2?a:b,entry)))
    await a.evaluate(()=>use('B'))
    assert.equal(await read(a),null)
    await a.evaluate(()=>use('A'))
    for(const entry of entries)assert.deepEqual(await read(a,entry.id),{current:entry,previous:null})
    assert.deepEqual(await b.evaluate(()=>raw(s=>s.getAllKeys())),['bcb','content','live','phishunt'])
    assert.deepEqual(await b.evaluate(async()=>(await indexedDB.databases()).map(db=>db.name).sort()),
      ['redact-link-archive-v1:A','redact-link-archive-v1:B'])
  })

  await t.test('Verificador obrigatório, esquema fechado e captura antes da primeira espera',async()=>{
    await scope('entrada')
    await assert.rejects(()=>a.evaluate(()=>openArchive('sem-verificador')),/bases assinadas/)
    await assert.rejects(()=>read(a,'keys'),/inválido/)
    for(const patch of [{id:'keys'},{serial:0},{serial:1.5},{at:NaN},{br:-0},{br:51},{digest:'0'.repeat(64)},
      {signature:two.signature},{data:two.data},{nota:'dado de teste'}]){
      await assert.rejects(()=>write(a,{...one,...patch}),/inválido/)
    }
    assert.equal(await a.evaluate(async entry=>{
      let calls=0
      window.intercept=()=>calls++
      try{await cache.write({...entry,data:'x'.repeat(8*1024*1024+1)})}catch{}
      window.intercept=null
      return calls
    },one),0)
    await assert.rejects(()=>a.evaluate(entry=>{
      Object.defineProperty(entry,'data',{get(){throw Error('Leitura executável')}})
      return cache.write(entry)
    },one),/inválido/)
    assert.equal(await read(b),null)
    await a.evaluate(entry=>{
      const pending=cache.write(entry)
      entry.serial++
      entry.data=''
      return pending
    },one)
    assert.deepEqual(await read(b),{current:one,previous:null})
  })

  await t.test('Serial, data e conteúdo não podem regredir ou divergir na mesma edição',async()=>{
    await scope('ordem')
    await write(a,one)
    await write(b,two)
    await write(a,packet(2))
    for(const entry of [one,packet(1,{at:three.at}),packet(3,{at:one.at}),packet(3,{at:two.at})]){
      await assert.rejects(()=>write(a,entry),/mais recente/)
    }
    await assert.rejects(()=>write(b,packet(2,{variant:7})),/conflito/)
    await assert.rejects(()=>write(a,packet(2,{at:three.at})),/conflito/)
    assert.deepEqual(await read(a),{current:two,previous:one})
    await write(a,three)
    assert.deepEqual(await read(b),{current:three,previous:two})
  })

  await t.test('Recupera o último exemplar autêntico e repara na próxima gravação válida',async()=>{
    await scope('recuperar')
    for(const current of [null,{...two,serial:99},{...two,signature:'!'},{...two,data:three.data},
      {...two,data:'!'+two.data.slice(1)},packet(2,{id:'content'})]){
      await inject(a,{current,previous:one})
      assert.deepEqual(await read(b),{current:one,previous:null,recovered:true})
    }
    await write(b,three)
    assert.deepEqual(await read(a),{current:three,previous:one})
    await inject(a,{current:one,previous:three})
    assert.deepEqual(await read(b),{current:three,previous:one,recovered:true})
    await assert.rejects(()=>write(a,two),/mais recente/)
    await write(b,three)
    assert.deepEqual(await read(a),{current:three,previous:one})
    await inject(a,{current:three,previous:packet(3,{variant:8})})
    await assert.rejects(()=>read(b),/conflito/)
    await inject(a,{current:{...two,data:one.data},previous:{...one,signature:two.signature}})
    await assert.rejects(()=>read(b),/inválido/)
    await write(b,three)
    assert.deepEqual(await read(a),{current:three,previous:null})
  })

  await t.test('Corrida entre abas durante a verificação da cópia persistida',async()=>{
    await scope('concorrencia')
    await write(a,one)
    await a.evaluate(async entry=>{
      const gate=new Promise(resolve=>{window.release=resolve})
      const started=new Promise(resolve=>{
        window.intercept=async p=>{if(p.serial===1){resolve();await gate}}
      })
      window.pending=cache.write(entry).then(()=>'',err=>err.message)
      await started
    },two)
    await write(b,three)
    assert.match(await a.evaluate(()=>{release();return pending}),/mais recente/)
    assert.deepEqual(await read(a),{current:three,previous:one})
    const outcomes=await Promise.allSettled([write(a,packet(4)),write(b,packet(4,{variant:10}))])
    assert.equal(outcomes.filter(o=>o.status==='fulfilled').length,1)
    assert.match(outcomes.find(o=>o.status==='rejected').reason.message,/conflito/)
    assert.deepEqual((await read(b)).previous,three)
  })

  await t.test('Cancelamento prévio, durante a autenticação e durante a transação',async()=>{
    await scope('cancelar')
    await write(a,one)
    await assert.rejects(()=>a.evaluate(entry=>cache.write(entry,AbortSignal.abort()),two),/abort/i)
    assert.equal(await a.evaluate(async entry=>{
      const control=new AbortController()
      const gate=new Promise(resolve=>{window.release=resolve})
      window.intercept=async p=>{if(p.serial===1){control.abort();await gate}}
      const failure=await cache.write(entry,control.signal).catch(err=>err.name)
      window.intercept=null
      release()
      return failure
    },two),'AbortError')
    assert.equal(await a.evaluate(async entry=>{
      const control=new AbortController(),store=IDBObjectStore.prototype,put=store.put
      store.put=function(...args){const result=put.apply(this,args);control.abort();return result}
      try{return await cache.write(entry,control.signal).catch(err=>err.name)}
      finally{store.put=put}
    },three),'AbortError')
    assert.deepEqual(await read(b),{current:one,previous:null})
  })

  await t.test('Falhas operacionais e falta de espaço preservam ambas as cópias',async()=>{
    await scope('falhas')
    await write(a,one)
    await write(b,two)
    await assert.rejects(()=>a.evaluate(entry=>{
      window.intercept=p=>{if(p.serial===2)throw new DOMException('Temporária','OperationError')}
      return cache.write(entry)
    },one),/Temporária/)
    await assert.rejects(()=>b.evaluate(async entry=>{
      const store=IDBObjectStore.prototype,put=store.put
      store.put=()=>{throw new DOMException('Cheio','QuotaExceededError')}
      try{await cache.write(entry)}finally{store.put=put}
    },three),/bases assinadas/)
    assert.deepEqual(await read(b),{current:two,previous:one})
  })
  assert.deepEqual(denied,[])
})
