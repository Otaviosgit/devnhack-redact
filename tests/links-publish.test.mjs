import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {linkFormat,linkLimits} from '../public/core/link-channel.js'
import {readChannel,publishChannel} from '../links/publish.mjs'

const token='token-ficticio'
const base='https://api.github.com/repos/Otaviosgit/devnhack-redact/git/'
const branch='refs/heads/redact-links'
const ref='ref/heads/redact-links'
const other='3'.repeat(40)
const response=(data,status=200)=>new Response(JSON.stringify(data),{status})
const reference=sha=>({ref:branch,object:{type:'commit',sha}})
const filesFor=(ids=['live'],serial=1)=>({
  'SOURCES.txt':'Fontes sintéticas\n','LICENSE.txt':'Licença de teste\n',
  'manifest.json':JSON.stringify({
    format:linkFormat,entries:ids.map(id=>({id,serial})),signature:'simulação'
  }),
  ...Object.fromEntries(ids.map(id=>[id+'.json',JSON.stringify({
    data:Buffer.from(id).toString('base64')
  })+'\n']))
})

// Simulador isolado. Não consulta o ambiente, a rede ou o Git do projeto.
function github(){
  const calls=[],blobs=new Map(),commits=new Map(),trees=new Map()
  const id=n=>n.toString(16).padStart(40,'0')
  const repo={head:null,calls,blobs,commits,trees}
  repo.request=async(url,options)=>{
    const {method,headers}=options
    const path=url.slice(base.length)
    const body=options.body&&JSON.parse(options.body)
    calls.push({url,options,method,path,body})
    if(method==='GET'){
      if(path===ref)return repo.head?response(reference(repo.head)):response({},404)
      const [type,sha]=path.split('/')
      if(type==='commits'&&commits.has(sha))return response(commits.get(sha))
      if(type==='trees'&&trees.has(sha))return response(trees.get(sha))
      if(type==='blobs'&&blobs.has(sha)&&headers.Accept==='application/vnd.github.raw+json')
        return new Response(blobs.get(sha))
    }
    if(method==='POST'&&path==='blobs'){
      const bytes=Buffer.from(body.content,body.encoding)
      const sha=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')
      blobs.set(sha,bytes)
      return response({sha},201)
    }
    if(method==='POST'&&path==='trees'){
      const sha=id(100+trees.size)
      const tree=body.tree.map(item=>({...item,size:blobs.get(item.sha).length}))
      trees.set(sha,{sha,truncated:false,tree})
      return response(trees.get(sha),201)
    }
    if(method==='POST'&&path==='commits'){
      const sha=id(200+commits.size)
      commits.set(sha,{sha,tree:{sha:body.tree},parents:body.parents.map(sha=>({sha}))})
      return response(commits.get(sha),201)
    }
    if(method==='POST'&&path==='refs'&&body.ref===branch){
      if(repo.head!==null)return response({},422)
      repo.head=body.sha
      return response(reference(repo.head),201)
    }
    if(method==='PATCH'&&path===branch){
      if(commits.get(body.sha).parents[0]?.sha!==repo.head)return response({},409)
      repo.head=body.sha
      return response(reference(repo.head))
    }
    return response({},400)
  }
  return repo
}
async function initialized(files=filesFor()){
  const repo=github()
  await publishChannel(token,null,files,repo.request)
  repo.calls.length=0
  return repo
}

test('Canal ausente começa em um commit órfão, com identidade do bot e coleta parcial',async()=>{
  const {calls,request}=github()
  const files=filesFor()
  assert.deepEqual(await readChannel(token,request),{head:null,files:{}})
  const head=await publishChannel(token,null,files,request)
  const commit=calls.find(call=>call.path==='commits').body
  assert.deepEqual(commit.parents,[])
  assert.deepEqual(commit.author,{name:'github-actions[bot]',
    email:'41898282+github-actions[bot]@users.noreply.github.com'})
  assert.deepEqual(commit.committer,commit.author)
  assert.deepEqual(calls.at(-1).body,{ref:branch,sha:head})
  assert.deepEqual(await readChannel(token,request),{head,files})
  for(const {url,options} of calls){
    assert.ok(url.startsWith(base))
    assert.equal(options.redirect,'error')
    assert.equal(options.credentials,'omit')
    assert.equal(options.referrerPolicy,'no-referrer')
    assert.equal(options.cache,'no-store')
    assert.equal(options.headers.Authorization,'Bearer '+token)
    assert.ok(options.signal instanceof AbortSignal)
  }
})

test('Publicação incremental reutiliza blobs e só move a referência por fast-forward',async()=>{
  const previous=filesFor(['live','bcb'])
  const repo=await initialized(previous)
  const {head,calls,request}=repo
  const files=filesFor(['live','bcb','content','phishunt'],2)
  const next=await publishChannel(token,head,files,request)
  assert.notEqual(head,next)
  assert.deepEqual(calls.filter(c=>c.path==='blobs').map(c=>c.body.content).sort(),
    [files['manifest.json'],files['content.json'],files['phishunt.json']].sort())
  const body=calls.find(c=>c.path==='trees').body
  assert.deepEqual(Object.keys(body),['tree'])
  assert.deepEqual(body.tree.map(item=>item.path).sort(),Object.keys(files).sort())
  assert.ok(body.tree.every(item=>item.type==='blob'&&item.mode==='100644'))
  assert.deepEqual(calls.find(c=>c.path==='commits').body.parents,[head])
  assert.equal(calls.at(-1).method,'PATCH')
  assert.equal(calls.at(-1).path,branch)
  assert.deepEqual(calls.at(-1).body,{sha:next,force:false})
  assert.deepEqual(await readChannel(token,request),{head:next,files})
  calls.length=0
  assert.equal(await publishChannel(token,next,files,request),next)
  assert.ok(calls.every(call=>call.method==='GET'))
  await assert.rejects(publishChannel(token,next,previous,request))
  assert.ok(calls.every(call=>call.method==='GET'))
})

test('Validação de nomes, cotas em bytes, base64 e relação com manifesto antecede toda requisição',async()=>{
  const {calls,request}=github()
  const files=filesFor()
  const invalid=[
    {'main.js':'x'},{'../live.json':'x'},{'pasta/live.json':'x'},{'SOURCES.txt':' '},
    {'LICENSE.txt':'á'.repeat(32769)},{'manifest.json':' '.repeat(8192)+files['manifest.json']},
    {'manifest.json':filesFor(['bcb'])['manifest.json']},
    {'live.json':'{"data":"eA==","outro":1}'},{'live.json':'{"data":"AB=="}'},
    {'live.json':'{"data":"oculto","data":"eA=="}'},
    {'live.json':'{"data":1}'},{'live.json':'{"data":"'+('A'.repeat(linkLimits.live+4))+'"}'},
    {'live.json':' '.repeat(64)+files['live.json']+' '.repeat(linkLimits.live)}
  ]
  for(const changes of invalid)await assert.rejects(publishChannel(token,null,{...files,...changes},request))
  for(const name of Object.keys(files)){
    const missing={...files}
    delete missing[name]
    await assert.rejects(publishChannel(token,null,missing,request))
  }
  await assert.rejects(publishChannel(token,'../main',files,request))
  assert.equal(calls.length,0)
})

test('Mudança da referência é detectada no início e antes de criar ou mover a branch',async()=>{
  const repo=await initialized()
  await assert.rejects(publishChannel(token,other,filesFor(),repo.request),/mudou/)
  assert.deepEqual(repo.calls.map(c=>c.path),[ref])
  for(const state of [github(),repo]){
    let reads=0
    const racing=async(url,options)=>{
      if(url===base+ref&&++reads===2)state.head=other
      return state.request(url,options)
    }
    await assert.rejects(publishChannel(token,state.head,filesFor(['live'],2),racing),/mudou/)
    assert.equal(state.head,other)
    assert.ok(!state.calls.some(c=>c.path==='refs'||c.path===branch))
  }
})

test('Conflito após última consulta não gera nova tentativa ou atualização forçada',async()=>{
  for(const repo of [github(),await initialized()]){
    const request=(url,options)=>{
      if(url===base+branch||url===base+'refs')repo.head=other
      return repo.request(url,options)
    }
    await assert.rejects(publishChannel(token,repo.head,filesFor(['live'],2),request))
    assert.equal(repo.head,other)
    assert.equal(repo.calls.filter(c=>c.path===branch||c.path==='refs').length,1)
    assert.ok(!repo.calls.some(c=>c.body?.force))
  }
})

test('Árvores truncadas, links simbólicos, nomes, tamanhos e SHAs inválidos impedem carregar blobs',async()=>{
  const repo=await initialized()
  const tree=repo.trees.get(repo.commits.get(repo.head).tree.sha)
  const original=structuredClone(tree)
  for(const tamper of [
    t=>t.truncated=true,t=>t.tree[0].mode='120000',t=>t.tree[0].type='tree',
    t=>t.tree[0].path='README.md',t=>t.tree.push(t.tree[0]),t=>t.tree[0].size=65537,
    t=>t.tree[0].sha='../../main',t=>t.tree.pop()
  ]){
    Object.assign(tree,structuredClone(original))
    tamper(tree)
    await assert.rejects(readChannel(token,repo.request))
  }
  assert.ok(!repo.calls.some(c=>c.path.startsWith('blobs/')))
})

test('Leitura usa o commit fixado e recusa respostas truncadas, adulteradas ou excessivas',async()=>{
  const repo=await initialized()
  const {head,request}=repo
  const pinned=async(url,options)=>{
    if(url===base+'commits/'+head)repo.head=other
    return request(url,options)
  }
  assert.deepEqual(await readChannel(token,pinned),{head,files:filesFor()})
  repo.head=head
  const [id,bytes]=repo.blobs.entries().next().value
  for(const bad of [bytes.subarray(1),Buffer.alloc(bytes.length),Buffer.alloc(bytes.length+1)]){
    repo.blobs.set(id,bad)
    await assert.rejects(readChannel(token,request))
  }
  await assert.rejects(readChannel(token,async(url,options)=>
    url.includes('/blobs/')?response({},404):request(url,options)))
})

test('Quatro pacotes sintéticos no limite de cada base preservam todos os bytes',async()=>{
  const ids=['live','content','phishunt','bcb']
  const files=filesFor(ids)
  for(const id of ids)files[id+'.json']=JSON.stringify({data:'A'.repeat(linkLimits[id])})+'\n'
  const {head,request}=await initialized(files)
  const actual=await readChannel(token,request)
  assert.equal(actual.head,head)
  for(const name of Object.keys(files))assert.ok(actual.files[name]===files[name])
})

test('Só 404 na referência denota ausência, sem expor corpo, credencial ou erros brutos',async()=>{
  for(const request of [
    async()=>{throw Error(token)},async()=>response(token,401),async()=>response(token,409),
    async()=>new Response(token,{status:302}),async()=>new Response(token),
    async()=>response(null),async()=>response({ref:'refs/heads/main',object:{type:'commit',sha:other}}),
    async()=>response(reference('../main')),async()=>response(reference(other),201),
    async()=>response({excesso:'a'.repeat(65536),token})
  ]){
    await assert.rejects(readChannel(token,request),error=>
      !error.message.includes(token)&&!error.cause&&/canal de links/.test(error.message))
  }
})

// Integração das etapas do emissor. Cada cenário usa um par descartável,
// relógio simulado, dados fictícios e um repositório vazio em memória.
import {prepare,approve,deliver} from '../links/ci.mjs'
import {disposable,parseChannel} from '../links/sign.mjs'
import {linkSeed} from '../public/assets/links/seed.js'

const hour=3600000
const start=Math.max(...linkSeed.map(item=>item.at))+hour
function scenario(t){
  const network=t.mock.method(globalThis,'fetch',async()=>{throw Error('Rede proibida no teste')})
  t.after(()=>assert.equal(network.mock.callCount(),0))
  const {privateKey,publicKey}=disposable()
  const repo=github()
  const snapshot=()=>readChannel(token,repo.request)
  const stage=(origin,now,available=['phishunt'],edition=1)=>prepare(origin,publicKey,{
    bootstrap:origin.head===null,now,
    read:async source=>{
      if(!available.includes(source.id))throw Error('Falha simulada.')
      const baseline=linkSeed.find(item=>item.id===source.id)
      const count=Math.max(source.min,Math.ceil(baseline.count*.6))
      const names=Array.from({length:count},(_,i)=>'ficticio-'+edition+'-'+source.id+'-'+i+'.com.br')
      if(source.json)return JSON.stringify({value:names.map(DOMINIO=>({DOMINIO,TIPO_DE_DOMINIO:'Domínio próprio'}))})
      return names.map(name=>source.id==='phishunt'?'https://'+name+'/caminho-ficticio':name).join('\n')
    }
  })
  const sign=(proposal,now)=>approve(proposal,privateKey,publicKey,now)
  const send=(signed,now,request=repo.request)=>deliver(signed,publicKey,token,request,now)
  const packets=async now=>parseChannel((await snapshot()).files,publicKey,now)
  return {repo,publicKey,snapshot,stage,sign,send,packets}
}

test('Emissor renova por fonte, mantém a última edição válida e recupera a fonte atrasada',async t=>{
  const {repo,snapshot,stage,sign,send,packets}=scenario(t)
  const ids=['live','content','phishunt','bcb']
  const first=await stage(await snapshot(),start,ids)
  assert.deepEqual(first.failed,[])
  assert.deepEqual(first.entries.map(e=>e.id),ids)
  assert.equal(await send(await sign(first,start),start),true)
  const write=repo.calls.findIndex(c=>c.path==='refs')
  assert.ok(write>=0)
  const reread=repo.calls.slice(write+1)
  assert.equal(reread[0].path,ref)
  assert.equal(reread[1].path,'commits/'+repo.head)
  assert.equal(reread.filter(c=>c.path.startsWith('blobs/')).length,7)
  const initial=await packets(start)
  assert.ok(initial.every(item=>item.serial===1&&item.at===start))

  const idle=await stage(await snapshot(),start+hour,[])
  assert.deepEqual(idle.skipped,ids)
  const before=repo.calls.length
  assert.equal(await send(await sign(idle,start+hour),start+hour),false)
  assert.equal(repo.calls.length,before)

  const later=start+12*hour
  const second=await stage(await snapshot(),later,['phishunt'],2)
  assert.deepEqual(second.failed,['content'])
  assert.deepEqual(second.skipped,['live','bcb'])
  assert.equal(await send(await sign(second,later),later),true)
  const updated=await packets(later)
  for(const old of initial){
    const next=updated.find(e=>e.id===old.id)
    if(old.id!=='phishunt')assert.deepEqual(next,old)
    else{
      assert.equal(next.serial,2)
      assert.equal(next.at,later)
      assert.notEqual(next.digest,old.digest)
    }
  }

  const retry=later+hour
  const third=await stage(await snapshot(),retry,['content'],3)
  assert.deepEqual(third.failed,[])
  assert.deepEqual(third.entries.map(e=>e.id),['content'])
  assert.equal(await send(await sign(third,retry),retry),true)
  assert.deepEqual((await packets(retry)).map(e=>[e.id,e.serial,e.at]),[
    ['live',1,start],['content',2,retry],['phishunt',2,later],['bcb',1,start]
  ])
  assert.equal(repo.commits.size,3)
})

test('Emissor recusa início automático sem canal e falha total das fontes devidas',async t=>{
  const {repo,publicKey,snapshot,stage,sign,send}=scenario(t)
  const empty=await snapshot()
  let reads=0
  await assert.rejects(prepare(empty,publicKey,{now:start,read:async()=>{reads++;return ''}}))
  assert.equal(reads,0)
  await assert.rejects(stage(empty,start,[]))
  const first=await stage(empty,start)
  assert.deepEqual(first.failed,['live','content','bcb'])
  assert.equal(await send(await sign(first,start),start),true)
  const saved=await snapshot()
  await assert.rejects(stage(saved,start+6*hour,[]))
  assert.deepEqual(await snapshot(),saved)
  assert.equal(repo.commits.size,1)
})

test('Duas propostas sobre a mesma revisão não podem emitir dois conteúdos para o mesmo serial',async t=>{
  const {repo,snapshot,stage,sign,send,packets}=scenario(t)
  await send(await sign(await stage(await snapshot(),start),start),start)
  const saved=await snapshot(),now=start+6*hour
  const proposals=await Promise.all([2,3].map(async edition=>
    sign(await stage(saved,now,['phishunt'],edition),now)))
  assert.equal(proposals[0].head,proposals[1].head)
  assert.notEqual(proposals[0].files['phishunt.json'],proposals[1].files['phishunt.json'])
  await send(proposals[0],now)
  const winner=await snapshot()
  repo.calls.length=0
  await assert.rejects(send(proposals[1],now))
  await assert.rejects(send({...proposals[1],head:winner.head},now))
  assert.equal((await packets(now))[0].serial,2)
  assert.deepEqual(await snapshot(),winner)
  assert.ok(repo.calls.every(c=>c.method==='GET'))
  assert.equal(repo.commits.size,2)
})

test('Alterações na proposta, no manifesto ou no pacote e prazo vencido impedem a publicação',async t=>{
  const {repo,snapshot,stage,sign,send}=scenario(t)
  const proposal=await stage(await snapshot(),start)
  const altered=structuredClone(proposal)
  altered.entries[0].digest='0'.repeat(64)
  await assert.rejects(sign(altered,start))
  await assert.rejects(sign(proposal,start+30*60000+1))
  const signed=await sign(proposal,start)
  const manifest=JSON.parse(signed.files['manifest.json'])
  manifest.entries[0].serial++
  const malformed={...signed.files,'manifest.json':JSON.stringify(manifest)}
  const packet=JSON.parse(signed.files['phishunt.json'])
  const bytes=Buffer.from(packet.data,'base64')
  bytes[0]^=1
  const damaged={...signed.files,'phishunt.json':JSON.stringify({data:bytes.toString('base64')})}
  for(const files of [malformed,damaged]){
    await assert.rejects(send({...signed,files},start))
    await assert.rejects(stage({head:other,files},start+6*hour))
  }
  await assert.rejects(send(signed,start+30*60000+1))
  assert.equal(repo.head,null)
  assert.ok(repo.calls.every(c=>c.method==='GET'))
})

test('Publicação aceita pelo servidor exige releitura íntegra antes de informar sucesso',async t=>{
  const {repo,snapshot,stage,sign,send}=scenario(t)
  const signed=await sign(await stage(await snapshot(),start),start)
  const corrupt=async(url,options)=>{
    const result=await repo.request(url,options)
    if(url===base+'refs'){
      const tree=repo.trees.get(repo.commits.get(repo.head).tree.sha)
      const packet=tree.tree.find(item=>item.path==='phishunt.json')
      repo.blobs.get(packet.sha)[0]^=1
    }
    return result
  }
  await assert.rejects(send(signed,start,corrupt))
  assert.ok(repo.head)
  assert.equal(repo.commits.size,1)
  assert.ok(repo.calls.at(-1).path.startsWith('blobs/'))
})

test('Troca da licença ou da atribuição depois da assinatura é recusada antes da gravação',async t=>{
  const {repo,snapshot,stage,sign,send}=scenario(t)
  const signed=await sign(await stage(await snapshot(),start),start)
  repo.calls.length=0
  for(const name of ['LICENSE.txt','SOURCES.txt']){
    const files={...signed.files,[name]:'Texto alterado sem autorização.\n'}
    await assert.rejects(send({...signed,files},start))
  }
  assert.equal(repo.calls.length,0)
  assert.equal(repo.head,null)
})

test('Agenda reconfirma a edição inicial uma única vez e depois respeita os prazos',async t=>{
  const {snapshot,stage,sign,send,publicKey}=scenario(t)
  await send(await sign(await stage(await snapshot(),start),start),start)
  let hits=0
  const update=async now=>prepare(await snapshot(),publicKey,{scheduled:true,now,read:async source=>{
    hits++
    if(source.id!=='phishunt')throw Error()
    return Array.from({length:500},(_,i)=>'https://fonte-'+i+'.exemplo.com.br/').join('\n')
  }})
  const next=await update(start+1000)
  assert.deepEqual(next.entries.map(e=>[e.id,e.serial]),[['phishunt',2]])
  await send(await sign(next,start+1000),start+1000)
  hits=0
  await assert.rejects(update(start+2000))
  assert.equal(hits,3,'As três fontes ausentes continuam devidas')
})
