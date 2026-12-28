import assert from 'node:assert/strict'
import {createHash,createPublicKey,generateKeyPairSync,sign,verify} from 'node:crypto'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {disposable,parseChannel,signChannel,spki} from '../links/sign.mjs'
import {linkSeed} from '../public/assets/links/seed.js'
import {linkFeeds} from '../public/core/link-feeds.js'
import {exactFields,linkBundle,linkFormat,linkLimits,linkProgress,manifestBytes,openLinkBundle,
  packetBytes,publicHeader,transferLimit,verifyLinkHeader,verifyLinkManifest,verifyLinkPacket} from '../public/core/link-channel.js'

// Relógio determinístico, chaves descartáveis em memória, nenhuma consulta a provedores.
const now=Math.max(...linkSeed.map(s=>s.at))+72*3600000
const {privateKey,publicKey}=disposable()
const other=disposable()
const source=linkFeeds.find(s=>s.id==='phishunt')
const seed=linkSeed.find(s=>s.id===source.id)
const entry=(id=source.id,serial=1,at=now)=>({...linkSeed.find(s=>s.id===id),serial,at})
function synthetic(variant,serial=1,at=now,count=seed.count){
  const bytes=Buffer.alloc(count*16,variant)
  for(let i=0;i<count;i++)bytes.writeUInt32BE(i,16*i)
  return {...entry(source.id,serial,at),count,br:1,data:bytes.toString('base64'),digest:createHash('sha256').update(bytes).digest('hex')}
}
const issue=(entries=[synthetic(1)],previous=[],time=now)=>signChannel({entries,previous,privateKey,now:time})
const blob=value=>new Blob([JSON.stringify(value)])
const signature=bytes=>sign('sha256',bytes,{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64')
// Permite provar que o formato também é validado quando a assinatura é legítima.
const signed=item=>({...item,signature:signature(packetBytes(item))})
function signedManifest(entries){
  const m={format:linkFormat,entries}
  return {...m,signature:signature(manifestBytes(m))}
}

test('Chave exclusivamente P-256, SPKI público e interoperabilidade Node/Web Crypto',async()=>{
  assert.equal(spki(privateKey),publicKey)
  assert.notEqual(publicKey,other.publicKey)
  assert.throws(()=>spki(createPublicKey(privateKey)))
  for(const pair of [generateKeyPairSync('ed25519'),generateKeyPairSync('ec',{namedCurve:'secp384r1'})]){
    assert.throws(()=>spki(pair.privateKey))
  }
  const {manifest,packets:[packet],files}=await issue()
  const pub=createPublicKey({key:Buffer.from(publicKey,'base64'),type:'spki',format:'der'})
  const values=[packet.id,packet.serial,packet.at,packet.count,packet.br,packet.digest]
  const expectedIndex=['redact.links/1','index',...values]
  const expectedManifest=['redact.links/1','manifest',[[...values,packet.signature]]]
  for(const [bytes,expected,sig] of [[packetBytes(packet),expectedIndex,packet.signature],
    [manifestBytes(manifest),expectedManifest,manifest.signature]]){
    const raw=Buffer.from(sig,'base64')
    assert.equal(raw.length,64)
    assert.equal(Buffer.from(bytes).toString(),JSON.stringify(expected))
    assert.ok(verify('sha256',bytes,{key:pub,dsaEncoding:'ieee-p1363'},raw))
  }
  assert.equal(await verifyLinkHeader(publicHeader(packet),publicKey,now),source)
  assert.deepEqual(await verifyLinkManifest(manifest,publicKey,now),manifest.entries)
  assert.equal((await verifyLinkPacket(packet,publicKey,now)).digest,packet.digest)
  for(const key of [other.publicKey,'',publicKey.slice(0,-1),'x'.repeat(161),'!']){
    await assert.rejects(()=>verifyLinkPacket(packet,key,now))
    await assert.rejects(()=>parseChannel(files,key,now))
  }
  await assert.rejects(()=>signChannel({entries:[synthetic(2,2,now+1)],previous:[packet],privateKey:other.privateKey,now:now+1}))
})

test('Emissão das quatro fontes em ordem fixa, pares conferidos e avisos legais locais',async()=>{
  const entries=linkFeeds.map(f=>entry(f.id)).reverse()
  const {packets,manifest,files}=await issue(entries)
  assert.deepEqual(packets.map(p=>p.id),linkFeeds.map(f=>f.id))
  assert.deepEqual(manifest.entries,packets.map(publicHeader))
  assert.deepEqual(JSON.parse(files['manifest.json']),manifest)
  assert.ok(Buffer.byteLength(files['manifest.json'])<=linkLimits.manifest)
  assert.deepEqual(Object.keys(files).sort(),['LICENSE.txt','SOURCES.txt','manifest.json',...packets.map(p=>p.id+'.json')].sort())
  for(const name of ['LICENSE.txt','SOURCES.txt']){
    const expected=readFileSync(new URL('../public/assets/links/'+name,import.meta.url),'utf8').replaceAll('\r\n','\n')
    assert.equal(files[name],expected)
  }
  for(const p of packets){
    const body=files[p.id+'.json']
    assert.ok(Buffer.byteLength(body)<=linkLimits[p.id]+64)
    assert.deepEqual(JSON.parse(body),{data:p.data})
    assert.ok(!Object.hasOwn(publicHeader(p),'data'))
  }
  assert.deepEqual(await parseChannel(files,publicKey,now),packets)
  assert.deepEqual(await openLinkBundle(blob(linkBundle(packets)),publicKey,now),packets)
})

test('Coleta parcial preserva bytes, assinatura, data e serial das fontes não renovadas',async()=>{
  const first=await issue([entry('bcb'),synthetic(1)])
  const next=now+72*3600000
  const second=await issue([synthetic(2,2,next)],first.packets,next)
  const [p1,b1]=first.packets,[p2,b2]=second.packets
  assert.deepEqual(b2,b1)
  assert.equal(first.files['bcb.json'],second.files['bcb.json'])
  assert.notEqual(p2.digest,p1.digest)
  assert.equal(p2.serial,p1.serial+1)
  assert.deepEqual(await parseChannel(second.files,publicKey,next),second.packets)
  assert.throws(()=>linkProgress(b1,b2,next),/prazo/)
  const third=await issue([synthetic(2,3,next+1),entry('content',1,next+1)],second.packets,next+1)
  assert.deepEqual(third.packets.map(p=>[p.id,p.serial]),[['content',1],['phishunt',3],['bcb',1]])
  assert.equal(third.files['phishunt.json'],second.files['phishunt.json'])
  assert.notEqual(third.files['manifest.json'],second.files['manifest.json'])
  for(const files of [{...first.files,'manifest.json':second.files['manifest.json']},
    {...second.files,'phishunt.json':first.files['phishunt.json']}]){
    await assert.rejects(()=>parseChannel(files,publicKey,next))
  }
})

test('Preparação só assina a próxima edição válida e rejeita históricos adulterados',async()=>{
  const {packets:[prior]}=await issue()
  const update=synthetic(2,2,now+10)
  for(const entries of [null,[],[update,update],Array(5).fill(update),[{...update,id:'outra'}],
    [{...update,extra:true}],[{...update,signature:prior.signature}],[{...update,data:prior.data}],
    [{...update,at:now-1}],[{...update,at:now}],[{...update,at:now+300001}]]){
    await assert.rejects(()=>issue(entries,[prior]))
  }
  for(const serial of [0,1,3,1.5,Number.MAX_SAFE_INTEGER+1]){
    await assert.rejects(()=>issue([{...update,serial}],[prior]))
  }
  for(const previous of [null,[],[prior,prior],Array(5).fill(prior),[{...prior,serial:2}],[{...prior,data:update.data}]]){
    await assert.rejects(()=>issue([update],previous))
  }
  await assert.rejects(()=>issue([synthetic(1,1,seed.at-1)],[],seed.at))
  await assert.rejects(()=>issue([synthetic(1,1,now-2*source.interval-1)]),/prazo/)
  await assert.rejects(()=>issue([synthetic(1,1,seed.at)],[],seed.at))
})

test('Assinatura reaplica os limites de volume da coleta e rejeita relógio inválido',async()=>{
  const prior=signed(synthetic(1,1,now-1,500))
  for(const count of [99,2501]){
    await assert.rejects(()=>issue([synthetic(2,2,now,count)],[prior]),/volume/)
  }
  for(const count of [100,2500]){
    const {packets:[p]}=await issue([synthetic(2,2,now,count)],[prior])
    assert.equal(p.count,count)
  }
  for(const time of [null,NaN,Infinity,0,now+0.5,String(now),Number.MAX_SAFE_INTEGER]){
    await assert.rejects(()=>issue([synthetic(1)],[],time))
    await assert.rejects(()=>verifyLinkPacket(prior,publicKey,time))
    assert.throws(()=>linkProgress(null,prior,time))
  }
})

test('Progresso por fonte distingue download, reutilização e edição já instalada',()=>{
  const a=publicHeader(signed(synthetic(1)))
  const b=publicHeader(signed(synthetic(1,2,now+1)))
  const c=publicHeader(signed(synthetic(2,4,now+2)))
  assert.equal(linkProgress(null,a,now),'download')
  assert.equal(linkProgress(seed,entry(),now),'reuse')
  assert.equal(linkProgress(seed,a,now),'download')
  assert.equal(linkProgress(a,publicHeader(signed(synthetic(1))),now),'same')
  assert.equal(linkProgress(a,b,now),'reuse')
  assert.equal(linkProgress(b,c,now),'download')
  for(const next of [entry('bcb'),{...b,at:now},{...b,at:now-1},{...a,at:now+1},
    {...a,count:a.count+1},{...a,br:a.br+1},{...a,digest:c.digest}]){
    assert.throws(()=>linkProgress(a,next,now))
  }
  assert.throws(()=>linkProgress(c,{...b,at:c.at+1},now))
  for(const feed of linkFeeds){
    const current=entry(feed.id)
    assert.equal(linkProgress(null,current,now-300000),'download')
    assert.throws(()=>linkProgress(null,current,now-300001))
    assert.equal(linkProgress(null,current,now+feed.interval*2),'download')
    assert.throws(()=>linkProgress(null,current,now+feed.interval*2+1),/prazo/)
  }
})

test('Cabeçalhos autenticam todos os campos e rejeitam limites inválidos mesmo assinados',async()=>{
  const header=publicHeader(signed(synthetic(1)))
  for(const patch of [{id:'content'},{serial:2},{at:now-1},{count:header.count+1},{br:header.br+1},
    {digest:'f'.repeat(64)},{signature:header.signature.slice(0,-2)},{signature:'x'.repeat(89)},{extra:true}]){
    await assert.rejects(()=>verifyLinkHeader({...header,...patch},publicKey,now))
  }
  for(const patch of [{id:'desconhecida'},{serial:0},{serial:1.5},{serial:Number.MAX_SAFE_INTEGER+1},
    {at:0},{at:now+300001},{count:source.min-1},{count:source.max+1},{count:1.2},{br:-1},{br:header.count+1},
    {digest:'A'.repeat(64)},{digest:'0'.repeat(63)}]){
    await assert.rejects(()=>verifyLinkHeader(signed({...header,...patch}),publicKey,now))
  }
  assert.equal(await verifyLinkHeader(signed({...header,at:now+300000}),publicKey,now),source)
  assert.equal(exactFields(null,['id']),false)
  assert.equal(exactFields([],[]),false)
  assert.equal(exactFields(Object.create({id:'live'}),['id']),false)
})

test('Manifesto autentica composição, ordem e assinaturas, sem duplicatas ou campos livres',async()=>{
  const a=publicHeader(signed(synthetic(1))),b=publicHeader(signed(entry('bcb')))
  const m=signedManifest([a,b])
  assert.deepEqual(await verifyLinkManifest(m,publicKey,now),[a,b])
  for(const candidate of [null,{...m,format:'redact.links/2'},{...m,extra:1},{...m,entries:null},
    {...m,entries:[b,a]},{...m,entries:[a]},{...m,signature:a.signature},
    {...m,entries:[publicHeader(signed(synthetic(1))),b]},signedManifest([]),signedManifest([a,a]),
    signedManifest(Array(5).fill(a)),signedManifest([{...a,signature:b.signature}])]){
    await assert.rejects(()=>verifyLinkManifest(candidate,publicKey,now))
  }
})

test('Pacotes exigem carga canônica, resumo exato, ordem e limites de cada fonte',async()=>{
  const a=signed(synthetic(1)),b=signed(entry('bcb'))
  const duplicate=Buffer.alloc(a.count*16)
  const repeated=signed({...a,data:duplicate.toString('base64'),digest:createHash('sha256').update(duplicate).digest('hex')})
  for(const p of [null,publicHeader(a),{...a,extra:true},{...a,data:synthetic(2).data},{...a,data:null},
    {...a,data:'X'.repeat(linkLimits[a.id]+1)},{...b,data:b.data+'\n'},signed({...b,br:b.count-1}),repeated]){
    await assert.rejects(()=>verifyLinkPacket(p,publicKey,now))
  }
})

test('Leitura exige conjunto exato de arquivos, tamanho em bytes e somente dados no corpo',async()=>{
  const {files,packets:[a]}=await issue()
  const name=a.id+'.json'
  for(const key of Object.keys(files)){
    const incomplete={...files}
    delete incomplete[key]
    await assert.rejects(()=>parseChannel(incomplete,publicKey,now))
  }
  for(const patch of [{'extra.json':'{}'},{'LICENSE.txt':'   '},{'SOURCES.txt':'ç'.repeat(32769)},
    {'manifest.json':files['manifest.json'].padEnd(linkLimits.manifest+1)},
    {[name]:files[name].padEnd(linkLimits[a.id]+65)},{[name]:JSON.stringify({data:a.data,id:a.id})},
    {[name]:Buffer.from(files[name])},{[name]:'{'},{[name]:'{}'}]){
    await assert.rejects(()=>parseChannel({...files,...patch},publicKey,now))
  }
})

test('Transferência offline confere todos os pacotes antes de retornar e limita o arquivo bruto',async()=>{
  const a=signed(synthetic(1)),b=signed(entry('bcb'))
  const bundle=linkBundle([a,b])
  assert.deepEqual(await openLinkBundle(blob(bundle),publicKey,now),[a,b])
  await assert.rejects(()=>openLinkBundle(blob(bundle),other.publicKey,now))
  for(const file of [null,new Blob(),new Blob([Uint8Array.of(255)]),new Blob(['{']),blob({...bundle,extra:1}),
    blob({...bundle,format:'outra'}),blob(linkBundle(null)),blob(linkBundle([])),blob(linkBundle([a,a])),
    blob(linkBundle(Array(5).fill(a))),blob(linkBundle([a,{...b,data:a.data}]))]){
    await assert.rejects(()=>openLinkBundle(file,publicKey,now))
  }
  const large=new Blob([new Uint8Array(transferLimit+1)])
  large.arrayBuffer=()=>assert.fail('Não deve carregar um arquivo acima do limite.')
  await assert.rejects(()=>openLinkBundle(large,publicKey,now),/Pacote de links inválido/)
})
