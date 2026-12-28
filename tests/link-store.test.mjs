import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {launch,url} from './browser.mjs'

const moduleText=readFileSync(new URL('../public/core/link-store.js',import.meta.url),'utf8')
const rows=['live','content','bcb','phishunt'].map((id,i)=>{
  const bytes=id==='bcb'?Buffer.from(JSON.stringify(['um.test','dois.test'])):Buffer.alloc(32,23+i)
  if(id!=='bcb')bytes[31]++
  return {id,at:1700000000000+100*i,count:2,br:i%2,data:bytes.toString('base64'),
    digest:createHash('sha256').update(bytes).digest('hex')}
})
const [sample]=rows
const read=(page,id='live')=>page.evaluate(id=>cache.read(id),id)
const write=(page,entry=sample)=>page.evaluate(entry=>cache.write(entry),entry)

test('Cache de alertas em perfil descartável, sem servidor nem tráfego externo',async t=>{
  const browser=await launch()
  t.after(()=>browser.close())
  const context=await browser.newContext({serviceWorkers:'block',offline:true})
  const denied=[]
  await context.route('**/*',route=>{
    const request=route.request()
    if(request.method()==='GET'){
      if(request.url()===url)return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Teste</title>'})
      if(request.url()===url+'link-store.js')return route.fulfill({contentType:'text/javascript',body:moduleText})
    }
    denied.push(request.method())
    return route.abort()
  })
  async function tab(scope){
    const page=await context.newPage()
    await page.goto(url)
    await page.evaluate(async scope=>{
      const {openLinkStore}=await import('/link-store.js')
      window.openStore=openLinkStore
      window.cache=await openStore(scope)
      // Acesso direto só aos bancos fictícios desta origem descartável.
      window.raw=(fn,name=scope)=>new Promise((resolve,reject)=>{
        const request=indexedDB.open('redact-links-v1:'+name)
        request.onerror=()=>reject(request.error)
        request.onsuccess=()=>{
          const db=request.result
          const tx=db.transaction('indexes','readwrite'),store=tx.objectStore('indexes')
          const result=fn(store)
          tx.oncomplete=()=>{db.close();resolve(result?.result)}
          tx.onabort=()=>{db.close();reject(tx.error)}
        }
      })
    },scope)
    return page
  }
  const [first,second]=await Promise.all([tab('A'),tab('A')])

  await t.test('Banco vazio sem chave, duas abas iniciam fontes diferentes, uma única chave privada não exportável',async()=>{
    assert.equal(await read(first),null)
    assert.equal(await first.evaluate(()=>raw(s=>s.count())),0)
    const other={...sample,id:'content'}
    await Promise.all([write(first),write(second,other)])
    assert.deepEqual(await read(second),sample)
    assert.deepEqual(await read(first,'content'),other)
    assert.deepEqual(await first.evaluate(async()=>{
      const {privateKey:key}=await raw(s=>s.get('keys'))
      return [key.algorithm.name,key.algorithm.namedCurve,key.type,key.extractable,key.usages,await raw(s=>s.getAllKeys())]
    }),['ECDSA','P-256','private',false,['sign'],['content','keys','live']])
    await first.evaluate(async()=>{cache.close();window.cache=await openStore('A')})
    assert.deepEqual(await read(first),sample)
  })

  await t.test('Esquema fechado, ordem de campos indiferente e cópia antes da primeira espera',async()=>{
    for(const id of ['keys','constructor','BCB','','outra',null]){
      await assert.rejects(()=>read(first,id),/selo/)
      await assert.rejects(()=>write(first,{...sample,id}),/selo/)
    }
    for(const patch of [{extra:'valor fictício'},{at:NaN},{br:-0},{data:''},{data:'===='},{data:'QQ='},{digest:'x'.repeat(64)}]){
      await assert.rejects(()=>write(first,{...sample,...patch}),/selo/)
    }
    await assert.rejects(()=>first.evaluate(entry=>{
      Object.defineProperty(entry,'data',{get(){throw Error('Leitura de campo executável')}})
      return cache.write(entry)
    },sample),/selo/)
    await first.evaluate(entry=>{
      const reversed=Object.fromEntries(Object.entries(entry).reverse())
      const pending=cache.write(reversed)
      reversed.at++
      return pending
    },sample)
    assert.deepEqual(await read(first),sample)
  })

  await t.test('Base v1 de duas fontes continua legível e mantém a chave ao acrescentar BCB e Phishunt',async()=>{
    // Reproduzir a serialização antiga sem chamar o gravador em teste.
    await first.evaluate(async legacy=>{
      const db=await new Promise((resolve,reject)=>{
        const req=indexedDB.open('redact-links-v1:legado',1)
        req.onupgradeneeded=()=>req.result.createObjectStore('indexes')
        req.onsuccess=()=>resolve(req.result)
        req.onerror=()=>reject(req.error)
      })
      const algorithm={name:'ECDSA',hash:'SHA-256'}
      const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify'])
      const payload=entry=>new TextEncoder().encode(JSON.stringify(['redact-links-v1','legado',entry]))
      const records=await Promise.all(legacy.map(async entry=>({
        entry,seal:await crypto.subtle.sign(algorithm,pair.privateKey,payload(entry))
      })))
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('indexes','readwrite'),store=tx.objectStore('indexes')
        tx.oncomplete=resolve
        tx.onabort=()=>reject(tx.error)
        store.add(pair,'keys')
        for(const record of records)store.add(record,record.entry.id)
      })
      db.close()
      window.legacyCheck=async id=>{
        const {entry,seal}=await raw(s=>s.get(id),'legado')
        return crypto.subtle.verify(algorithm,pair.publicKey,seal,payload(entry))
      }
    },rows.slice(0,2))
    const page=await tab('legado')
    for(const row of rows.slice(0,2)){
      assert.deepEqual(await read(page,row.id),row)
      await assert.rejects(()=>write(page,{...row,at:row.at-1}),/mais recente/)
    }
    for(const row of rows.slice(2)){
      assert.equal(await read(page,row.id),null)
      await write(page,row)
    }
    await page.evaluate(async()=>{cache.close();window.cache=await openStore('legado')})
    for(const row of rows){
      assert.deepEqual(await read(page,row.id),row)
      assert.equal(await first.evaluate(id=>legacyCheck(id),row.id),true)
    }
    assert.deepEqual(await page.evaluate(()=>raw(s=>s.getAllKeys())),['bcb','content','keys','live','phishunt'])
    await page.close()
  })

  await t.test('Corrupção de cada campo, assinatura e troca de fontes são recusadas e reparáveis',async()=>{
    for(const patch of [{at:Number.MAX_SAFE_INTEGER},{count:3},{br:2},{data:'AAAA'},{digest:'0'.repeat(64)},{id:'content'},null]){
      await first.evaluate(patch=>raw(store=>{
        const get=store.get('live')
        get.onsuccess=()=>{
          const row=get.result
          if(patch)Object.assign(row.entry,patch)
          else new Uint8Array(row.seal)[0]^=1
          store.put(row,'live')
        }
      }),patch)
      await assert.rejects(()=>read(second),/selo/)
      await write(second)
      assert.deepEqual(await read(first),sample)
    }
    await first.evaluate(async()=>{
      const swapped=await raw(s=>s.get('content'))
      swapped.entry.id='live'
      await raw(s=>s.put(swapped,'live'))
    })
    await assert.rejects(()=>read(first),/selo/)
    await write(first)
  })

  await t.test('Quatro fontes em duas abas, sem regressão nem conflito silencioso de conteúdo',async()=>{
    const times=[10,3,12,18,6,13,17,16,9]
    const attempts=times.flatMap((offset,i)=>rows.map((row,j)=>({
      page:(i+j)%2?second:first,offset,entry:{...row,at:row.at+offset}
    })))
    const outcome=await Promise.allSettled(attempts.map(({page,entry})=>write(page,entry)))
    for(const [i,result] of outcome.entries()){
      if(attempts[i].offset===18)assert.equal(result.status,'fulfilled')
      if(result.status==='rejected')assert.match(result.reason.message,/mais recente/)
    }
    for(const row of rows){
      const latest={...row,at:row.at+18}
      await assert.rejects(()=>write(second,row),/mais recente/)
      await assert.rejects(()=>write(first,{...latest,br:2}),/conflito/)
      await write(second,latest)
      assert.deepEqual(await read(first,row.id),latest)
      assert.deepEqual(await read(second,row.id),latest)
    }
    await assert.rejects(()=>first.evaluate(async old=>{
      crypto.subtle.verify=async()=>{throw Error('Falha simulada')}
      try{await cache.write(old)}finally{delete crypto.subtle.verify}
    },sample),/Falha simulada/)
    assert.equal((await read(first)).at,sample.at+18)
  })

  await t.test('Para a mesma data e fonte, somente uma das duas cópias divergentes é aceita',async()=>{
    const winners=[]
    for(const row of rows){
      const entry={...row,at:row.at+20}
      const candidates=[entry,{...entry,br:2}]
      const outcome=await Promise.allSettled([write(first,candidates[0]),write(second,candidates[1])])
      assert.equal(outcome.filter(result=>result.status==='fulfilled').length,1)
      const winner=outcome.findIndex(result=>result.status==='fulfilled')
      assert.match(outcome[1-winner].reason.message,/conflito/)
      winners.push(candidates[winner])
    }
    // Falha ao conferir a assinatura recém-gerada não pode trocar a chave
    // compartilhada e assim tornar as outras fontes ilegíveis.
    await assert.rejects(()=>first.evaluate(async entry=>{
      crypto.subtle.verify=async()=>false
      try{await cache.write(entry)}finally{delete crypto.subtle.verify}
    },{...sample,at:sample.at+21}),/cache de alertas/)
    for(const winner of winners)assert.deepEqual(await read(second,winner.id),winner)
  })

  await t.test('Trocas de cache entre as quatro fontes são detectadas mesmo com o ID reescrito',async()=>{
    const all=await Promise.all(rows.map(row=>read(first,row.id)))
    for(const source of all)for(const destination of all){
      if(source.id===destination.id)continue
      await first.evaluate(async({from,to})=>{
        const swapped=await raw(s=>s.get(from))
        swapped.entry.id=to
        await raw(s=>s.put(swapped,to))
      },{from:source.id,to:destination.id})
      await assert.rejects(()=>read(second,destination.id),/selo/)
      await write(second,destination)
      assert.deepEqual(await read(first,destination.id),destination)
      assert.deepEqual(await read(second,source.id),source)
    }
    await first.evaluate(()=>raw(s=>s.put(undefined,'bcb')))
    await assert.rejects(()=>read(second,'bcb'),/selo/)
    await write(first,all.find(row=>row.id==='bcb'))
  })

  await t.test('Bancos por escopo, selo vinculado à instalação mesmo se o par for copiado',async()=>{
    const isolated=await tab('B')
    for(const row of rows)assert.equal(await read(isolated,row.id),null)
    await isolated.evaluate(async ids=>{
      for(const id of ids){
        const record=await raw(s=>s.get(id),'A')
        await raw(s=>s.put(record,id))
      }
    },['keys',...rows.map(row=>row.id)])
    for(const row of rows)await assert.rejects(()=>read(isolated,row.id),/selo/)
    await isolated.evaluate(()=>raw(s=>s.delete('keys')))
    for(const row of rows)await assert.rejects(()=>read(isolated,row.id),/selo/)
    await Promise.all(rows.map(row=>write(isolated,row)))
    for(const row of rows)assert.deepEqual(await read(isolated,row.id),row)
    await isolated.close()
  })

  await t.test('Uma falha na gravação do índice desfaz também a criação da chave',async()=>{
    const fresh=await tab('D')
    await assert.rejects(()=>fresh.evaluate(async entry=>{
      const original=IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put=function(data,key){
        if(key==='live')throw new DOMException('Teste','QuotaExceededError')
        return original.call(this,data,key)
      }
      try{await cache.write(entry)}finally{IDBObjectStore.prototype.put=original}
    },sample),/cache de alertas/)
    assert.equal(await fresh.evaluate(()=>raw(s=>s.count())),0)
    await write(fresh)
    assert.deepEqual(await read(fresh),sample)
    await fresh.close()
  })

  await t.test('Gravação e leitura com o volume máximo previsto de 350 mil registros de 16 bytes',async()=>{
    const length=4*Math.ceil(350000*16/3)
    const size=await first.evaluate(async({entry,length})=>{
      // Mede só o custo do selo e da persistência, sem montar uma lista de destinos.
      const data='A'.repeat(length-1)+'='
      await cache.write({...entry,data,at:entry.at+100})
      return (await cache.read(entry.id)).data.length
    },{length,entry:{...sample,count:350000,digest:createHash('sha256').update(Buffer.alloc(350000*16)).digest('hex')}})
    assert.equal(size,length)
  })

  await t.test('Abertura sem resposta expira e uma conexão tardia é fechada',async()=>{
    await second.clock.install()
    await second.evaluate(()=>{
      window.late={result:{close(){window.closedLate=true}}}
      indexedDB.open=()=>late
      window.pending=openStore('C').then(()=>false,()=>true)
    })
    await second.clock.fastForward(5000)
    assert.equal(await second.evaluate(()=>pending),true)
    assert.equal(await second.evaluate(()=>{late.onsuccess();return window.closedLate}),true)
  })
  assert.deepEqual(denied,[])
})
