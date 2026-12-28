// Suíte sem rede. Execute "node regras/bart.mjs" uma vez para preparar o cache.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {digest,officialBart,releaseInfo} from './bart-origem.mjs'
import {curateBart,validateBart} from './bart.mjs'

const read=name=>readFileSync(new URL('../.local/bart/'+name,import.meta.url),'utf8')
const text=read('rules.yar')
const source='f7ef33949d1dba0c35bbf52ca45aa9ce3ddb6f72'
const date='2026-12-27'
const tag='rules-52169879505'
const base='https://github.com/bartblaze/Yara-rules/releases'
const api='https://api.github.com/repos/bartblaze/Yara-rules'
const bot={login:'github-actions[bot]'}
const release={
  tag_name:tag,target_commitish:source,published_at:date+'T20:53:03Z',draft:false,prerelease:false,
  author:bot,html_url:base+'/tag/'+tag,assets:[{
    name:'rules.yar',state:'uploaded',uploader:bot,size:Buffer.byteLength(text),
    digest:'sha256:'+digest(text),browser_download_url:base+'/download/'+tag+'/rules.yar'
  }]
}

test('Bartblaze · referência local, atribuição e validação Wasm das regras avulsas e reunidas',async t=>{
  read('LICENSE')
  read('README.md')
  t.mock.method(globalThis,'fetch',()=>{throw Error('A leitura do cache tentou usar a rede.')})
  const origin=await officialBart(false)
  assert.equal(origin.revision,source)
  assert.equal(origin.releaseDate,date)
  assert.match(origin.license,/MIT License\s+Copyright \(c\) 2020 Bart/)
  const rules=curateBart(origin.text,date)
  assert.equal(rules.length,117)
  assert.equal(new Set(rules.map(r=>r.id)).size,rules.length)
  assert.equal(rules.map(r=>r.modified).sort().at(-1),'2026-12-03')
  assert.equal(rules.filter(r=>r.category==='tool').length,28)
  assert.equal(rules.filter(r=>r.author==='@bartblaze, @nsquar3').length,3)
  assert.ok(rules.every(r=>r.source.startsWith('rule '+r.id+'\n')&&r.origin==='Bartblaze'&&
    r.source.includes(r.author)&&!/\bpe\.number_of_|^import |\bisLNK\b/m.test(r.source)))
  assert.ok(!rules.some(r=>['PyInstaller','AutoIT_Script','VMProtectStub','ShinnyShield'].includes(r.id)))
  assert.deepEqual([...new Set(rules.flatMap(r=>r.imports))].sort(),['dotnet','hash','pe'])
  validateBart(rules)
})

test('Bartblaze · rejeita redirecionamentos de origem, resumo adulterado e publicação fora da política',()=>{
  assert.equal(releaseInfo(release).revision,source)
  for(const change of [
    {draft:true},{prerelease:true},{author:{login:'desconhecido'}},{published_at:'2025-12-03T20:53:03Z'},
    {tag_name:'../invalid'},{target_commitish:'main'},{target_commitish:'1'.repeat(40)},
    {assets:[]},{assets:[release.assets[0],release.assets[0]]}
  ])assert.throws(()=>releaseInfo({...release,...change}))
  for(const change of [
    {digest:'sha256:'+'0'.repeat(64)},{size:2**25},{browser_download_url:'https://example.invalid/rules.yar'}
  ])assert.throws(()=>releaseInfo({...release,assets:[{...release.assets[0],...change}]}))
})

test('Bartblaze · interrompe antes de baixar regras se tag, verificação ou licença divergirem',async t=>{
  let step=0
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(options.redirect,'manual')
    assert.equal(options.credentials,'omit')
    if(url===api+'/releases/latest')return Response.json(release)
    if(url===api+'/git/ref/tags/'+tag)return Response.json({object:{type:'commit',sha:step?source:'0'.repeat(40)}})
    if(url===api+'/commits/'+source)return Response.json({sha:source,commit:{verification:{verified:step!==1}}})
    if(url==='https://raw.githubusercontent.com/bartblaze/Yara-rules/'+source+'/LICENSE')return new Response('Outros termos.')
    throw Error('Requisição indevida durante o ensaio.')
  })
  await assert.rejects(officialBart(true),/Revisão/)
  step=1
  await assert.rejects(officialBart(true),/Revisão/)
  step=2
  await assert.rejects(officialBart(true),/LICENSE/)
})

test('Bartblaze · rejeita termos, metadados e diretivas inesperadas',()=>{
  for(const [from,to] of [
    ['TLP:CLEAR','TLP:AMBER'],['@bartblaze','outro'],['RELEASED','DRAFT'],['BARTBLAZE','OUTRO'],
    ['meta:','meta:\n author = "@bartblaze"'],['meta:','meta:\n license = "Desconhecida"'],
    ['meta:','meta:\n terms = "restritos"'],['2025-11-18','2025-02-30'],['2025-11-18','2099-01-01'],
    ['rule Autumn_Backdoor','global rule Autumn_Backdoor'],['import "pe"','import "outro"']
  ]){
    const changed=text.replace(from,to)
    assert.ok(changed!==text)
    assert.throws(()=>curateBart(changed,date))
  }
  assert.throws(()=>curateBart('include "arquivo"\n'+text,date))
  assert.throws(()=>curateBart(text.trimEnd().slice(0,-1),date))
})

test('Bartblaze · rejeita duplicação, dependências e detecção indevida no texto benigno',()=>{
  const first=text.match(/^rule Autumn_Backdoor[^]*?^}/m)[0]
  assert.throws(()=>curateBart(text+'\n'+first,date))
  const other=first.replace('Autumn_Backdoor','Outra').replace(/id = "\w+"/,'id = "'+'Q'.repeat(22)+'"')
  assert.throws(()=>curateBart(text+'\n'+other,date),/Corpo/)
  for(const condition of ['RegraAusente','true']){
    assert.throws(()=>validateBart([{imports:[],id:'Teste',source:'rule Teste { condition: '+condition+' }'}]),/Wasm/)
  }
})
