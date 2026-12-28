import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import test from 'node:test'
import {linkFeeds,linkHost,listedHost,compileList,openLinkIndex,checkLocalHost} from '../public/core/link-feeds.js'
import {readLinkList} from '../public/core/link-transport.js'
import {similarBankDomain} from '../public/core/link-br.js'

// Casos em memória. Reduzir o volume da amostra não altera as fontes reais.
const now=Date.UTC(2026,11,28,12)
const [live,content,phishunt,bcb]=linkFeeds.map(f=>({...f,min:2,max:1000}))
const one='ensaio-um-ficticio.com.br'
const two='aviso.ensaio-dois-ficticio.co.uk'
const tenant='conta-ficticia.github.io'
const idn=new URL('https://café-fictício.com.br').hostname
const hosts=[one,two,tenant,idn]
const sample=hosts.join('\n')
const bank='bancoficticioensaio.com.br'
const otherBank='cooperativaficticia.com.br'
const bankRow=(name,type='Domínio próprio')=>({DOMINIO:name,TIPO_DE_DOMINIO:type})
const registry=(...rows)=>JSON.stringify({value:[bankRow(bank),bankRow(otherBank),...rows]})
const suspect='alerta-ensaio-ficticio.com.br'
const shared='ensaio-compartilhado.github.io'
const urls='https://'+suspect+'/caminho?marcador=ficticio#fragmento\nhttp://'+shared+'/pagina'
const fixtures={live:sample,content:[one,two].join('\n'),phishunt:urls,bcb:registry()}
const series=n=>Array.from({length:n},(_,i)=>'item-'+i+'.ensaio-ficticio.com.br').join('\n')
const hash=value=>createHash('sha256').update(value).digest()
const states=result=>result.sources.map(s=>s.state)
const index=async (source,text=sample)=>openLinkIndex(source,await compileList(source,text,{now}),now)
const all=async(overrides={})=>new Map(await Promise.all([live,content,phishunt,bcb]
  .map(async source=>[source.id,await index(source,overrides[source.id]??fixtures[source.id])])))
const overlaps=()=>all({phishunt:urls+'\nhttps://'+one+'/trecho',bcb:registry(bankRow(one))})

test('BCB usa o vínculo mais específico entre domínios aninhados',async()=>{
  const nearest='portal.'+bank
  const indexes=await all({bcb:registry(bankRow(nearest))})
  const result=checkLocalHost('login.'+nearest,indexes,now)
  const ref=result.sources.find(s=>s.id==='bcb')
  assert.equal(ref.state,'subdomain')
  assert.equal(ref.reference,nearest)
})

test('Quatro fontes fixas, parâmetros públicos só no BCB e limites de produção preservados',async()=>{
  assert.deepEqual(linkFeeds.map(f=>f.id),['live','content','phishunt','bcb'])
  assert.ok(Object.isFrozen(linkFeeds))
  assert.equal(new Set(linkFeeds.map(f=>f.url)).size,4)
  assert.deepEqual(linkFeeds.map(f=>[f.min,f.max,f.interval/3600000]),[
    [10000,350000,24],[500,180000,12],[50,50000,6],[300,6000,24]
  ])
  for(const source of linkFeeds){
    assert.ok(Object.isFrozen(source))
    const target=new URL(source.url)
    assert.equal(target.protocol,'https:')
    assert.equal(target.username+target.password+target.hash,'')
    if(source.id==='bcb'){
      assert.equal(target.host,'olinda.bcb.gov.br')
      assert.match(target.pathname,/\/DominiosVerificados$/)
      assert.deepEqual([...target.searchParams],[['$select','DOMINIO,TIPO_DE_DOMINIO'],['$format','json']])
      assert.equal(source.json,true)
      assert.equal(source.limit,2*1024*1024)
    }else{
      assert.equal(target.search,'')
      assert.equal(!!source.json,false)
      if(source.id==='phishunt')assert.equal(source.limit,4*1024*1024)
    }
    await assert.rejects(()=>compileList(source,fixtures[source.id],{now}),/volume/)
  }
})

test('PSL, registros sob sufixo privado e IDNA canônico. Nomes locais e entradas ambíguas são inelegíveis',()=>{
  for(const name of hosts)assert.equal(linkHost(name.toUpperCase()+'.'),name)
  assert.equal(linkHost('conta.ensaio.b.ck'),'conta.ensaio.b.ck')
  assert.equal(linkHost('www.ck'),'www.ck')
  for(const name of [
    null,1,{},'','localhost','teste.local','exemplo.test','exemplo.invalid','example.org','a.example.com',
    '127.1','127.0.0.1','[::1]','2130706433','0x7f000001','192-168-0-1.sslip.io',
    'com','com.br','co.uk','b.ck','github.io','pages.dev','invalido.zzzficticio',
    'https://'+one,'usuario@'+one,one+':443',one+'/pasta',one+'?token=x',one+'#x',
    one+'..','.'+one,'a..'+one,'*.'+one,'a_.'+one,'-a.'+one,'a-.'+one,
    'café-fictício.com.br','a'.repeat(64)+'.com.br','a'.repeat(254)+'.com'
  ])assert.equal(linkHost(name),'')
})

test('Índice determinístico de 16 bytes por nome, ordem binária e conferência independente do resumo',async()=>{
  const entry=await compileList(live,sample,{now})
  const reversed=hosts.toReversed().map(name=>' '+name.toUpperCase()+'. ').join('\r\n')+'\r\n'
  assert.deepEqual(await compileList(live,reversed,{now}),entry)
  const sorted=Buffer.concat(hosts.map(name=>hash(name).subarray(0,16)).sort(Buffer.compare))
  assert.deepEqual(entry,{id:'live',at:now,br:2,count:hosts.length,
    data:sorted.toString('base64'),digest:hash(sorted).toString('hex')})
  const loaded=openLinkIndex(live,entry,now)
  assert.equal(loaded.bytes.length,hosts.length*16)
  for(const name of hosts)assert.equal(listedHost(loaded,name),true)
  assert.equal(listedHost(loaded,'outro-ficticio.com.br'),false)
})

test('Volume mínimo real do índice maior atravessa blocos de Base64 e conserva todos os registros',async()=>{
  const source=linkFeeds[0]
  const text=series(source.min)
  const loaded=await index(source,text)
  assert.equal(loaded.count,source.min)
  assert.equal(loaded.br,source.min)
  for(const name of text.split('\n'))assert.ok(listedHost(loaded,name))
  assert.equal(listedHost(loaded,'item-'+source.min+'.ensaio-ficticio.com.br'),false)
})

test('PhishDestroy distingue o host exato de pais, filhos, vizinhos e outras contas da mesma plataforma',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('Transporte inesperado')})
  const indexes=await all()
  const check=name=>checkLocalHost(name,indexes,now)
  for(const name of [one.toUpperCase()+'.',two]){
    const result=check(name)
    assert.deepEqual(states(result),['hit','hit','miss','miss'])
    assert.ok(result.eligible&&result.complete&&result.hit)
    assert.doesNotMatch(JSON.stringify(result),/ficticio|com\.br|co\.uk|https?:|digest|bytes/i)
  }
  for(const name of [tenant,idn]){
    const result=check(name)
    assert.deepEqual(states(result),['hit','miss','miss','miss'])
    assert.ok(result.eligible&&result.complete&&result.hit)
  }
  for(const name of [
    'www.'+one,'outro-'+one,'ensaio-dois-ficticio.co.uk','filho.'+two,
    'vizinho.ensaio-dois-ficticio.co.uk','filho.'+tenant,'outra-conta-ficticia.github.io'
  ]){
    const result=check(name)
    assert.deepEqual(states(result),['miss','miss','miss','miss'])
    assert.ok(result.eligible&&result.complete&&!result.hit)
  }
  for(const name of ['com.br','github.io','192.0.2.1','privado.test','https://'+one]){
    const result=check(name)
    assert.deepEqual(states(result),['skipped','skipped','skipped','skipped'])
    assert.ok(!result.eligible&&!result.complete&&!result.hit)
  }
  assert.equal(fetch.mock.callCount(),0)
})

test('Validade por fonte, margem do relógio e ausência de base não produzem acerto vencido',async()=>{
  const indexes=await overlaps()
  const check=at=>checkLocalHost(one,indexes,at)
  const active=['hit','hit','suspect','registered']
  assert.deepEqual(states(check(now-300000)),active)
  assert.deepEqual(states(check(now+2*phishunt.interval)),active)
  assert.ok(check(now).complete&&check(now).hit&&check(now).suspect)
  const rolling=check(now+2*phishunt.interval+1)
  assert.deepEqual(states(rolling),['hit','hit','stale','registered'])
  assert.ok(!rolling.complete&&rolling.hit&&!rolling.suspect)
  assert.deepEqual(states(check(now+2*content.interval)),['hit','hit','stale','registered'])
  for(const at of [now-300001,now+2*live.interval+1,NaN]){
    const result=check(at)
    assert.deepEqual(states(result),['stale','stale','stale','stale'])
    assert.ok(!result.hit&&!result.suspect&&!result.complete)
    assert.equal(result.sources.at(-1).reference,'')
  }
  const partial=check(now+2*content.interval+1)
  assert.deepEqual(states(partial),['hit','stale','stale','registered'])
  assert.ok(partial.hit&&!partial.complete)
  assert.deepEqual(states(check(now+2*live.interval)),['hit','stale','stale','registered'])
  indexes.delete(live.id)
  const missing=check(now)
  assert.deepEqual(states(missing),['unavailable','hit','suspect','registered'])
  assert.ok(missing.hit&&!missing.complete)
  indexes.clear()
  const none=check(now)
  assert.deepEqual(states(none),Array(4).fill('unavailable'))
  assert.ok(none.eligible&&!none.hit&&!none.suspect&&!none.complete)
})

test('Cobertura completa exige as quatro fontes ativas, presentes e atuais, inclusive as duas novas',async()=>{
  const indexes=await overlaps()
  const active=['hit','hit','suspect','registered']
  for(const [i,source] of linkFeeds.entries()){
    const selected=new Set(indexes.keys())
    selected.delete(source.id)
    const absent=new Map(indexes)
    absent.delete(source.id)
    const expired=new Map(indexes)
    expired.set(source.id,{...indexes.get(source.id),at:now-source.interval*2-1})
    for(const [state,result] of [
      ['disabled',checkLocalHost(one,indexes,now,selected)],
      ['unavailable',checkLocalHost(one,absent,now)],
      ['stale',checkLocalHost(one,expired,now)]
    ]){
      assert.deepEqual(states(result),active.with(i,state))
      assert.equal(result.sources[i].reference,'')
      assert.ok(result.eligible&&result.hit&&!result.complete)
      assert.equal(result.suspect,source.id!=='phishunt')
    }
  }
  const none=checkLocalHost(one,indexes,now,new Set(),()=>assert.fail('Cadastro desativado'))
  assert.deepEqual(states(none),Array(4).fill('disabled'))
  assert.ok(!none.hit&&!none.suspect&&!none.complete)
  const old=checkLocalHost(one,indexes,now,new Set(['live','content']))
  assert.deepEqual(states(old),['hit','hit','disabled','disabled'])
  assert.ok(old.hit&&!old.suspect&&!old.complete)
  const previous=checkLocalHost(one,new Map([...indexes].slice(0,2)),now)
  assert.deepEqual(states(previous),['hit','hit','unavailable','unavailable'])
  assert.ok(previous.hit&&!previous.suspect&&!previous.complete)
})

test('BCB conserva só os domínios públicos únicos em ordem, sem vínculos nem metadados de transporte',async()=>{
  const text=JSON.stringify({'@odata.context':'contexto fictício',value:[
    bankRow(' '+otherBank.toUpperCase()+'. ','Domínio de integrante do conglomerado'),
    bankRow(bank,'Dominio próprio'),bankRow(bank),bankRow(otherBank,'Domínio de intregrante do conglomerado'),
    bankRow(null,'Sem domínio verificado'),bankRow('','Sem domínio verificado')
  ]})
  const entry=await compileList(bcb,text,{now})
  const names=[bank,otherBank].sort()
  const bytes=Buffer.from(JSON.stringify(names))
  assert.deepEqual(entry,{id:'bcb',at:now,count:2,br:2,data:bytes.toString('base64'),digest:hash(bytes).toString('hex')})
  assert.deepEqual(openLinkIndex(bcb,entry,now).domains,names)
  assert.deepEqual(await compileList(bcb,registry(),{now}),entry)
})

test('BCB recusa cadastro incompleto, campos fora da projeção, vínculo desconhecido e referências não públicas',async()=>{
  const record=bankRow(one)
  for(const text of [
    '{}','null','{',JSON.stringify({value:[record,bankRow(bank)],'@odata.nextLink':'outra página'}),
    JSON.stringify({value:Array(20001).fill(record)}),registry({DOMINIO:one}),
    registry({TIPO_DE_DOMINIO:'Sem domínio verificado'}),registry({...record,NOME:'Campo adicional'}),
    registry(bankRow(one,'Sem domínio verificado')),registry(bankRow(one,'Vínculo desconhecido')),
    registry(bankRow(null)),registry(null),registry(bankRow(two)),registry(bankRow('127.0.0.1')),
    registry(bankRow('local.test')),registry(bankRow('com.br')),registry(bankRow('https://'+one)),
    registry(bankRow(one+'/pasta')),registry(bankRow('a'.repeat(25)+'.com.br')),
    ' '.repeat(bcb.limit)+registry()
  ])await assert.rejects(()=>compileList(bcb,text,{now}))
  const entry=await compileList(bcb,registry(),{now})
  for(const patch of [{id:'live'},{count:3,br:3},{br:1},{digest:'0'.repeat(64)}]){
    assert.throws(()=>openLinkIndex(bcb,{...entry,...patch},now))
  }
  for(const names of [[otherBank,bank],[bank,bank],[bank,two],[bank,otherBank.toUpperCase()],[bank],{}]){
    const bytes=Buffer.from(JSON.stringify(names))
    const changed={...entry,data:bytes.toString('base64'),digest:hash(bytes).toString('hex')}
    assert.throws(()=>openLinkIndex(bcb,changed,now),/Cadastro/)
  }
})

test('BCB distingue registro, subdomínio e grafia semelhante. A ausência de domínio não aumenta o risco',async()=>{
  const indexes=await all()
  const similar='banc0ficticioensaio.com.br'
  for(const [host,state] of [
    [bank.toUpperCase()+'.','registered'],['app.'+bank,'subdomain'],[similar,'similar'],
    [bank+'.outra-instituicao-ficticia.com.br','similar'],['bancoficticioensaio.net','miss'],
    ['outroservicoficticio.com.br','miss'],['prefixo'+bank,'miss']
  ]){
    const result=checkLocalHost(host,indexes,now,undefined,similarBankDomain)
    assert.deepEqual(states(result),['miss','miss','miss',state])
    assert.equal(result.sources.at(-1).reference,state==='miss'?'':bank)
    assert.ok(result.eligible&&result.complete&&!result.hit&&!result.suspect)
  }
  assert.equal(checkLocalHost(similar,indexes,now).sources.at(-1).state,'miss')
  const missing=checkLocalHost(similar,indexes,now,new Set(['live','content','phishunt']),()=>assert.fail())
  assert.equal(missing.sources.at(-1).state,'disabled')
  assert.equal(missing.sources.at(-1).reference,'')
  const flagged=checkLocalHost(one,await overlaps(),now,undefined,similarBankDomain)
  assert.ok(flagged.hit&&flagged.suspect&&flagged.sources.at(-1).state==='registered')
})

test('Phishunt usa apenas o hostname exato de URLs HTTP(S) e descarta caminho, porta, parâmetros e fragmento',async()=>{
  const entry=await compileList(phishunt,urls,{now})
  const alternatives=['http://'+suspect.toUpperCase()+':8080/outro','https://'+shared+'/',
    'https://'+shared+'/repetido?x=1','https://'+suspect+'/#outro'].join('\r\n')
  assert.deepEqual(await compileList(phishunt,alternatives,{now}),entry)
  const sorted=Buffer.concat([suspect,shared].map(name=>hash(name).subarray(0,16)).sort(Buffer.compare))
  assert.deepEqual(entry,{id:'phishunt',at:now,br:1,count:2,
    data:sorted.toString('base64'),digest:hash(sorted).toString('hex')})
  const indexes=await all()
  for(const name of [suspect,shared]){
    const result=checkLocalHost(name,indexes,now)
    assert.deepEqual(states(result),['miss','miss','suspect','miss'])
    assert.ok(!result.hit&&result.suspect&&result.complete)
    assert.doesNotMatch(JSON.stringify(result),/marcador|fragmento|ficticio|github\.io|https?:|digest|bytes/i)
  }
  for(const name of ['outra-conta.github.io','filho.'+shared,'filho.'+suspect]){
    const result=checkLocalHost(name,indexes,now)
    assert.deepEqual(states(result),Array(4).fill('miss'))
    assert.ok(!result.hit&&!result.suspect&&result.complete)
  }
})

test('Phishunt rejeita URLs ambíguas, dados de acesso, nomes locais e alterações fora da janela de volume',async()=>{
  for(const line of [
    suspect,'ftp://'+one,'https://usuario:senha@'+one,'https://'+one+'/com espaço',
    'https://'+one+'\\pasta','https://127.0.0.1/','https://privado.test/','https://github.io/',
    'https://'+one+'/'+'x'.repeat(4096)
  ])await assert.rejects(()=>compileList(phishunt,urls+'\n'+line,{now}))
  await assert.rejects(()=>compileList(phishunt,' '.repeat(phishunt.limit)+urls,{now}),/limite/)
  const batch=n=>series(n).split('\n').map(name=>'https://'+name+'/pagina').join('\n')
  const previous=await index(phishunt,batch(100))
  for(const n of [19,501])await assert.rejects(()=>compileList(phishunt,batch(n),{previous,now:now+1}),/volume/)
  for(const n of [20,500])assert.equal((await compileList(phishunt,batch(n),{previous,now:now+1})).count,n)
})

test('Índice cortado, resumo trocado, metadados incompatíveis e ordem inválida são recusados',async()=>{
  const entry=await compileList(live,sample,{now})
  const bytes=Buffer.from(entry.data,'base64')
  const damaged=Buffer.from(bytes)
  damaged[0]^=1
  for(const change of [
    {id:content.id},{count:0},{count:entry.count-1},{br:-1},{br:entry.count+1},
    {at:0},{at:NaN},{at:now+300001},{count:2.5},{br:0.1},
    {data:null},{data:entry.data.slice(0,-4)},{data:'!'+entry.data.slice(1)},
    {digest:'0'.repeat(64)},{data:damaged.toString('base64')}
  ])assert.throws(()=>openLinkIndex(live,{...entry,...change},now))
  for(const wrong of [
    Buffer.concat([bytes.subarray(16),bytes.subarray(0,16)]),
    Buffer.concat([bytes.subarray(0,16),bytes.subarray(0,16),bytes.subarray(32)])
  ]){
    const change={data:wrong.toString('base64'),digest:hash(wrong).toString('hex')}
    assert.throws(()=>openLinkIndex(live,{...entry,...change},now),/Ordem/)
  }
  assert.equal(openLinkIndex(live,entry,now-300000).count,hosts.length)
})

test('Texto malformado, tamanho excessivo, duplicatas e proporção de rejeições',async()=>{
  for(const text of [
    null,{},'', '  \r\n',one,sample+'\0','x'.repeat(12*1024*1024+1),
    sample+'\n'+'x'.repeat(256),sample+'\n'+one.toUpperCase()+'.',
    sample+'\ncom.br',sample+'\n<script>texto fictício</script>',series(live.max+1),
    sample+'\n'.repeat(live.max*1.1+1)
  ])await assert.rejects(()=>compileList(live,text,{now}))
  // 3 de 200 nomes chegam ao limite de 1,5%. Linhas em branco não podem
  // diluir uma quarta rejeição, mesmo quando contêm espaços e tabulações.
  const boundary=series(197)+'\ncom.br\n127.0.0.1\nitem-0.ensaio-ficticio.com.br'
  for(const padding of ['','\n'.repeat(400),'\r\n \t'.repeat(400)]){
    const entry=await compileList(live,boundary+padding,{now})
    assert.equal(entry.count,197)
    assert.equal(entry.br,197)
    await assert.rejects(()=>compileList(live,boundary+padding+'\ngithub.io',{now}))
  }
})

test('Queda abrupta de volume, troca de fonte, regressão e cancelamento preservam o índice anterior',async()=>{
  const previous=await index(live,series(100))
  const before=structuredClone(previous)
  for(const [source,count,at] of [
    [live,54,now+1],[live,201,now+1],[content,100,now+1],[live,100,now-1]
  ])await assert.rejects(()=>compileList(source,series(count),{previous,now:at}))
  for(const count of [55,200]){
    const next=await compileList(live,series(count),{previous,now:now+1})
    assert.equal(next.count,count)
  }
  const controller=new AbortController()
  const pending=compileList(live,series(100),{previous,now:now+2,signal:controller.signal})
  controller.abort()
  await assert.rejects(pending,{name:'AbortError'})
  assert.deepEqual(previous,before)
})

const plain={'Content-Type':'text/plain; charset=utf-8'}
const json={'Content-Type':'application/json; odata.metadata=minimal; charset=utf-8'}
const signal=()=>new AbortController().signal
test('Transporte simulado das fontes configuradas usa GET sem corpo, cookies, referenciador ou cache',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async url=>{
    const source=linkFeeds.find(f=>f.url===url)
    return new Response(fixtures[source.id],{headers:source.id==='bcb'?json:plain})
  })
  for(const source of linkFeeds){
    const text=await readLinkList(source.url,signal(),source.limit,source.json)
    assert.equal(text,fixtures[source.id])
  }
  assert.equal(fetch.mock.callCount(),linkFeeds.length)
  for(const [i,call] of fetch.mock.calls.entries()){
    const [url,options]=call.arguments
    assert.equal(url,linkFeeds[i].url)
    const {signal:internal,...rest}=options
    assert.deepEqual(rest,{cache:'no-store',method:'GET',credentials:'omit',mode:'cors',
      redirect:'error',referrerPolicy:'no-referrer'})
    assert.ok(internal instanceof AbortSignal&&internal.aborted)
  }
})

test('O transporte do BCB exige JSON e aplica limite aos bytes antes da interpretação',async t=>{
  let response
  t.mock.method(globalThis,'fetch',async()=>response)
  const text=registry()
  const length=Buffer.byteLength(text)
  assert.ok(length>text.length)
  const read=max=>readLinkList(bcb.url,signal(),max,true)
  response=new Response(text,{headers:json})
  assert.equal(await read(length),text)
  response=new Response(text,{headers:json})
  await assert.rejects(()=>read(length-1),/Limite/)
  response=new Response(text,{headers:json})
  await assert.rejects(()=>readLinkList(phishunt.url,signal(),phishunt.limit),/Resposta/)
  for(response of [
    new Response(text,{headers:plain}),new Response(text,{headers:{'Content-Type':'application/jsonp'}}),
    new Response(text,{headers:json,status:206}),new Response(Uint8Array.of(0xff),{headers:json}),
    new Response(text,{headers:{...json,'Content-Length':String(length+1)}})
  ])await assert.rejects(()=>read(length))
})

test('Transporte simulado recusa redirecionamento, resposta parcial, corpo ausente, tipo incorreto, excesso e UTF-8 inválido',async t=>{
  let response
  t.mock.method(globalThis,'fetch',async()=>response)
  const redirected=new Response(sample,{headers:plain})
  Object.defineProperty(redirected,'redirected',{value:true})
  for(response of [
    redirected,new Response(sample,{status:206,headers:plain}),
    new Response(null,{status:200,headers:plain}),new Response(null,{status:304}),
    new Response(sample,{headers:{'Content-Type':'text/html'}}),
    new Response(sample,{headers:{...plain,'Content-Length':'513'}}),
    new Response(Uint8Array.of(0xff),{headers:plain})
  ])await assert.rejects(()=>readLinkList(live.url,signal(),512))
  let cancelled=false
  response=new Response(new ReadableStream({
    start(stream){stream.enqueue(new Uint8Array(16));stream.enqueue(new Uint8Array(1))},
    cancel(){cancelled=true}
  }),{headers:plain})
  await assert.rejects(()=>readLinkList(live.url,signal(),16),/Limite/)
  assert.equal(cancelled,true)
})

test('Fluxo interrompido não devolve o prefixo recebido, mesmo se ele parecer uma lista completa',async t=>{
  const body=new ReadableStream({
    start(stream){stream.enqueue(new TextEncoder().encode(sample))},
    pull(stream){stream.error(Error('Interrupção simulada'))}
  })
  t.mock.method(globalThis,'fetch',async()=>new Response(body,{headers:plain}))
  await assert.rejects(()=>readLinkList(live.url,signal()),/Interrupção simulada/)
})

test('Cancelamento antes e durante o transporte, e limite de tempo sem espera real',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',(_,options)=>new Promise((resolve,reject)=>{
    options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true})
  }))
  const stopped=new AbortController()
  stopped.abort()
  await assert.rejects(()=>readLinkList(live.url,stopped.signal),{name:'AbortError'})
  assert.equal(fetch.mock.callCount(),0)
  const active=new AbortController()
  const pending=readLinkList(content.url,active.signal)
  active.abort()
  await assert.rejects(pending,{name:'AbortError'})
  const timer=t.mock.method(globalThis,'setTimeout',(callback,ms)=>{
    assert.equal(ms,30000)
    queueMicrotask(callback)
  })
  await assert.rejects(()=>readLinkList(content.url,signal()),{name:'AbortError'})
  assert.equal(timer.mock.callCount(),1)
  assert.equal(fetch.mock.callCount(),2)
})
