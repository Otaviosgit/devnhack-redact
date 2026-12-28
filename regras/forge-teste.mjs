// Testes locais. O cache da edição fixada é o único pré-requisito além de Node.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {buildForge,releaseInfo,unpack,warningExclusions} from './forge.mjs'
import {curate,policies,sha256,termsDigest} from './forge-curadoria.mjs'

const revision='20261227',size=1739624,digest='9c94e3ef2c8308a09574737f51d1a8bb372d52424cb8b9f34a97f57a02b6b72c'
const release={revision,size,digest},name='yara-forge-rules-core.zip'
const bytes=readFileSync(new URL('../.local/forge/20261227.zip',import.meta.url))
const text=unpack(bytes,release)
const candidate=curate(text,revision)
const first=candidate.rules[0]
const alter=fn=>text.replace(first.source,()=>fn(first.source))

test('Manifesto de distribuição e imutabilidade da edição fixada',()=>{
  const asset={name,size,state:'uploaded',digest:'sha256:'+digest,
    browser_download_url:'https://github.com/YARAHQ/yara-forge/releases/download/'+revision+'/'+name}
  const data={tag_name:revision,published_at:'2026-12-27T05:42:39Z',draft:false,prerelease:false,assets:[asset]}
  assert.deepEqual(releaseInfo(data),release)
  for(const change of [{draft:true},{prerelease:true},{tag_name:'20261226'},{assets:[asset,asset]},
    {assets:[{...asset,size:0}]},{assets:[{...asset,digest:'sha256:'+'0'.repeat(64)}]},
    {assets:[{...asset,browser_download_url:'https://example.invalid/core.zip'}]}]){
    assert.throws(()=>releaseInfo({...data,...change}))
  }
})
test('ZIP com conteúdo adulterado, caminho inesperado ou CRC inválido',()=>{
  const changed=Buffer.from(bytes)
  changed[200]^=1
  assert.throws(()=>unpack(changed,release),/SHA-256/)
  const path=Buffer.from(bytes)
  path[30]=46
  assert.throws(()=>unpack(path,{...release,digest:sha256(path)}),/Entrada/)
  const crc=Buffer.from(bytes),end=crc.length-22,dir=crc.readUInt32LE(end+16)
  const entry=dir+46+crc.readUInt16LE(dir+28)+crc.readUInt16LE(dir+30)+crc.readUInt16LE(dir+32)
  crc[entry+16]^=1
  crc[crc.readUInt32LE(entry+42)+14]^=1
  assert.throws(()=>unpack(crc,{...release,digest:sha256(crc)}),/corrompida/)
})
test('Atribuições, URLs, licenças fixadas e permissões de compartilhamento',()=>{
  assert.equal(candidate.sources.length,8)
  for(const p of policies){
    const source=candidate.sources.find(s=>s.origin===p.origin)
    assert.equal(source.licenseName,p.licenseName)
    assert.equal(source.url,'https://github.com/'+p.repo+'/blob/'+source.revision)
    if(p.prefix==='MALPEDIA'){
      assert.match(source.license,/https:\/\/creativecommons.org\/licenses\/by-sa\/4.0\//)
      const sample='CC BY-SA 4.0\n## Latest Release: 2026-01-01\nSamples (all): 256'
      assert.equal(termsDigest(p,sample),termsDigest(p,sample.replace('2026-01-01','2026-02-01').replace('256','1024')))
      assert.notEqual(termsDigest(p,sample),termsDigest(p,sample.replace('BY-SA','BY-NC')))
    }else assert.equal(sha256(source.license),p.digest)
  }
  for(const r of candidate.rules){
    assert.ok(r.source.includes('author = "'+r.author+'"'))
    assert.ok(r.source.includes('/'+r.path+'"'))
    assert.ok(r.source.startsWith('rule '+r.id))
    if(r.origin==='Signature Base'&&r.source.includes('\t\tlicense = ')){
      assert.ok(r.source.includes('\t\tlicense = "Detection Rule License 1.1 '))
    }
    if(r.origin==='Malpedia Signator')assert.ok(r.source.includes('malpedia_license = "CC BY-SA 4.0"'))
  }
  assert.throws(()=>curate(text.replace('Copyright (c) 2023, MANDIANT','Novo aviso'),revision),/Licença alterada/)
  const change=text.replace('malpedia_sharing = "TLP:WHITE"','malpedia_sharing = "TLP:AMBER"')
  assert.equal(curate(change,revision).rules.length,candidate.rules.length-1)
})
test('Bloqueio de identificadores, lógicas duplicadas e diretivas',()=>{
  const other=candidate.rules[1]
  assert.throws(()=>curate(alter(source=>source.replace(first.id,other.id)),revision),/repetida/)
  const from=first.source.match(/\blogic_hash = "[0-9a-f]+"/)[0]
  const to=other.source.match(/\blogic_hash = "[0-9a-f]+"/)[0]
  assert.throws(()=>curate(alter(source=>source.replace(from,to)),revision),/repetida/)
  assert.throws(()=>curate(text.replace('import "pe"','import "nao_autorizado"'),revision),/Módulo/)
  const directive=alter(source=>source.replace('\n\tcondition:', '\n\tinclude "negado"\n\tcondition:'))
  assert.equal(curate(directive,revision).rules.some(r=>r.id===first.id),false)
})
test('Exclusão por posição com mais de um aviso, sem perder blocos adjacentes',()=>{
  const rules=[{id:'A',source:'a\nb'},{id:'B',source:'c\nd'}]
  const diagnosis=(code,line)=>'warning['+code+']\n   --> line:'+line+':1'
  const warnings=[diagnosis('potentially_slow_loop',5),diagnosis('unintended_pattern_in_set',6),diagnosis('text_as_hex',4)]
  assert.deepEqual([...warningExclusions(warnings,rules,2)],['B'])
  assert.throws(()=>warningExclusions([diagnosis('unintended_pattern_in_set',7)],rules,2))
  assert.throws(()=>warningExclusions(['formato novo'],rules,2))
})
test('Motor local, controles sintéticos, corte automático de avisos e reprodução offline',async()=>{
  const previous=globalThis.fetch
  try{
    globalThis.fetch=()=>{throw Error('Rede inesperada')}
    const output=await buildForge()
    assert.equal(candidate.rules.length,3916)
    assert.equal(output.rules.length,3907)
    assert.equal(new Set(output.rules.map(r=>r.id)).size,3907)
    assert.equal(sha256(JSON.stringify(output)),'3e94959e8736259f99641293bcdf4bed7c99da2302d7d1a92661c3662dcca347')
  }finally{globalThis.fetch=previous}
})
