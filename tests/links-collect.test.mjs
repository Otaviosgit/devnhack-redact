import assert from 'node:assert/strict'
import {test} from 'node:test'
import {collectLinks} from '../links/collect.mjs'
import {linkSeed} from '../public/assets/links/seed.js'
import {linkFeeds,listedHost,openLinkIndex} from '../public/core/link-feeds.js'

const minute=60000,hour=60*minute
const start=Math.max(...linkSeed.map(s=>s.at))+minute
const ids=linkFeeds.map(s=>s.id)
const seed=id=>linkSeed.find(item=>item.id===id)
const marker='conteudo-externo-ficticio-8293'
const previous=linkFeeds.map(({id},i)=>{
  const {count,br,digest}=seed(id)
  return Object.freeze({id,count,br,digest,at:start,serial:10+i,signature:'assinatura-ficticia'})
})
function fixture(source,size=Math.max(source.min,Math.ceil(seed(source.id).count*.6))){
  const names=Array.from({length:size},(_,i)=>'ficticio-'+source.id+'-'+i+'.com.br')
  if(source.json)return JSON.stringify({value:names.map(DOMINIO=>({DOMINIO,TIPO_DE_DOMINIO:'Domínio próprio'}))})
  if(source.id==='phishunt')return names.map(name=>'https://'+name+'/caminho?codigo='+marker).join('\n')
  return names.join('\n')
}

test('Inicialização das quatro fontes com transporte fixo simulado e nenhuma publicação',async t=>{
  const calls=[]
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    const source=linkFeeds.find(item=>item.url===url)
    calls.push({url,options})
    return new Response(fixture(source),{headers:{'content-type':source.json?'application/json':'text/plain'}})
  })
  const {entries,failed,skipped}=await collectLinks({now:start})
  assert.deepEqual(failed,[])
  assert.deepEqual(skipped,[])
  assert.deepEqual(entries.map(e=>e.id),ids)
  assert.deepEqual(calls.map(c=>c.url),linkFeeds.map(f=>f.url))
  for(const [i,entry] of entries.entries()){
    const {options}=calls[i]
    assert.equal(options.method,'GET')
    assert.equal(options.credentials,'omit')
    assert.equal(options.referrerPolicy,'no-referrer')
    assert.equal(options.redirect,'error')
    assert.equal(options.body,undefined)
    assert.deepEqual(Object.keys(entry).sort(),['at','br','count','data','digest','id','serial'])
    assert.equal(entry.serial,1)
    assert.equal(entry.at,start)
    const opened=openLinkIndex(linkFeeds[i],entry,start)
    const name='ficticio-'+entry.id+'-0.com.br'
    if(entry.id==='bcb')assert.ok(opened.domains.includes(name))
    else assert.ok(listedHost(opened,name))
  }
})

test('Cada prazo tolera até dez minutos de adiantamento e recupera coletas perdidas',async()=>{
  for(const [age,expected] of [
    [6*hour-10*minute-1,[]],[6*hour-10*minute,['phishunt']],
    [12*hour-10*minute-1,['phishunt']],[12*hour-10*minute,['content','phishunt']],
    [24*hour-10*minute-1,['content','phishunt']],[24*hour-10*minute,ids],[96*hour,ids]
  ]){
    const calls=[]
    const read=async source=>{calls.push(source.id);throw Error(marker)}
    const result=await collectLinks({previous,now:start+age,read})
    assert.deepEqual(calls,expected)
    assert.deepEqual(result,{entries:[],failed:expected,skipped:ids.filter(id=>!expected.includes(id))})
  }
})

test('Falhas independentes não avançam datas nem seriais e não expõem respostas ou erros externos',async()=>{
  const now=start+24*hour
  const snapshot=structuredClone(previous)
  const result=await collectLinks({previous,now,read:async source=>{
    if(source.id==='live')throw Error(marker)
    if(source.id==='bcb')return '{'+marker
    return fixture(source)
  }})
  assert.deepEqual(previous,snapshot)
  assert.deepEqual(result.failed,['live','bcb'])
  assert.deepEqual(result.skipped,[])
  assert.deepEqual(result.entries.map(e=>[e.id,e.serial,e.at]),[['content',12,now],['phishunt',13,now]])
  assert.ok(!JSON.stringify(result).includes(marker))
  const merged=previous.map(h=>result.entries.find(e=>e.id===h.id)??h)
  const retry=await collectLinks({previous:merged,now:now+hour,read:async source=>{
    if(source.id==='live')throw Error()
    return fixture(source)
  }})
  assert.deepEqual(retry.failed,['live'])
  assert.deepEqual(retry.skipped,['content','phishunt'])
  assert.deepEqual(retry.entries.map(e=>[e.id,e.serial]),[['bcb',14]])
})

test('Os limites de volume usam o índice incorporado e depois o último cabeçalho assinado',async()=>{
  const source=linkFeeds.find(f=>f.id==='content')
  const count=source.min
  const read=async f=>fixture(f,count)
  const others=previous.filter(h=>h.id!==source.id)
  const first=await collectLinks({previous:others,now:start+minute,read})
  assert.deepEqual(first.failed,['content'])
  assert.deepEqual(first.entries,[])
  const last=previous.find(h=>h.id===source.id)
  const second=await collectLinks({previous:[...others,{...last,count,br:count,at:start-12*hour}],now:start+minute,read})
  assert.deepEqual(second.failed,[])
  assert.deepEqual(second.entries.map(e=>[e.id,e.count,e.serial]),[['content',count,last.serial+1]])
})

test('Coleta forçada respeita monotonicidade, idempotência e limites de serial',async()=>{
  const records=previous.map(h=>h.id==='live'?{...h,at:start+hour}:
    h.id==='content'?{...h,serial:Number.MAX_SAFE_INTEGER}:
    h.id==='bcb'?{...h,at:start-minute}:h)
  const calls=[]
  const result=await collectLinks({previous:records,force:true,now:start,read:async f=>{
    calls.push(f.id)
    return fixture(f)
  }})
  assert.deepEqual(calls,['bcb'])
  assert.deepEqual(result.failed,['live','content'])
  assert.deepEqual(result.skipped,['phishunt'])
  assert.deepEqual(result.entries.map(e=>[e.id,e.at,e.serial]),[['bcb',start,14]])
})

test('Cancelar interrompe a sequência sem propagar o motivo externo',async()=>{
  const controller=new AbortController()
  const calls=[]
  const read=async(source,signal)=>{
    assert.equal(signal,controller.signal)
    calls.push(source.id)
    controller.abort(Error(marker))
    throw Error(marker)
  }
  for(let i=0;i<2;i++){
    await assert.rejects(collectLinks({now:start,signal:controller.signal,read}),error=>
      error.name==='AbortError'&&!error.message.includes(marker))
  }
  assert.deepEqual(calls,['live'])
})

test('Parâmetros inconsistentes e histórico ambíguo falham antes do transporte',async()=>{
  let calls=0
  const read=async()=>{calls++;throw Error()}
  for(const bad of [
    {now:NaN},{now:0},{force:'false'},{previous:{}},{previous:[null]},
    {previous:[previous[0],previous[0]]},{previous:[{...previous[1],id:marker}]},
    {previous:[{...previous[0],count:0}]},{previous:[{...previous[1],serial:0}]}
  ])await assert.rejects(collectLinks({read,...bad}),e=>!e.message.includes(marker))
  assert.equal(calls,0)
})

test('Phishunt · 18 rótulos hexadecimais são comparáveis sem liberar a consulta externa',async()=>{
  const {domainInfo}=await import('../public/core/domains.js')
  const now=start+6*hour
  const names=Array.from({length:18},(_,i)=>i.toString(16).padStart(32,'a')+'.com')
  const urls=names.map(host=>'https://'+host+'/ficticio').join('\n')
  const report=[]
  const input=fixture(linkFeeds[2],784)+'\n'+urls+'\nhttps://com/'
  const run=read=>collectLinks({now,previous,diagnose:e=>report.push(e),read})
  const res=await run(async()=>input)
  assert.equal(res.entries[0].count,802)
  const index=openLinkIndex(linkFeeds[2],res.entries[0],now)
  for(const host of names){
    assert.equal(domainInfo(host).allowed,false)
    assert.equal(listedHost(index,host),true)
  }
  assert.equal(listedHost(index,'com'),false)
  assert.deepEqual(report,[])
  for(const [read,code] of [[async()=>input+'\nhttps://invalido.test/'.repeat(18),'ROWS'],
    [async()=>fixture(linkFeeds[2],52),'VOLUME'],[async()=>{throw Object.assign(Error(marker),{code:marker})},'NETWORK']]){
    assert.deepEqual((await run(read)).failed,['phishunt'])
    assert.deepEqual(report.pop(),{id:'phishunt',code})
  }
})
test('Uma edição incorporada mais recente exige nova coleta e só antecipa as fontes defasadas',async()=>{
  const now=start+minute
  const older=previous.map(row=>({...row,at:seed(row.id).at-1000}))
  const calls=[]
  const round=(history,time,omit=null)=>collectLinks({previous:history,now:time,read:async f=>{
    calls.push(f.id)
    if(f.id===omit)throw Error(marker)
    return fixture(f)
  }})
  const first=await round(older,now,'phishunt')
  assert.deepEqual(calls,ids)
  assert.deepEqual(first.failed,['phishunt'])
  assert.equal(first.entries.length,3)
  for(const e of first.entries){
    assert.equal(e.at,now)
    assert.notEqual(e.digest,seed(e.id).digest)
    assert.equal(e.serial,older.find(x=>x.id===e.id).serial+1)
  }
  const merged=older.map(h=>first.entries.find(e=>e.id===h.id)??h)
  calls.length=0
  const retry=await round(merged,now+minute)
  assert.deepEqual(calls,['phishunt'])
  assert.equal(retry.entries[0].at,now+minute)
  assert.equal(retry.entries[0].serial,13)
  const complete=merged.map(h=>h.id==='phishunt'?retry.entries[0]:h)
  calls.length=0
  assert.deepEqual((await round(complete,now+2*minute)).skipped,ids)
  assert.deepEqual(calls,[])
  const equal=previous.map(row=>({...row,at:seed(row.id).at}))
  assert.deepEqual((await round(equal,now)).skipped,ids)
  assert.deepEqual(calls,[])
})
