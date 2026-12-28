// Ensaio opcional. Usa unicamente o cache público já obtido pelo mantenedor
// com "node regras/fontes.mjs". Não faz requisições de rede nem grava amostras.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {gunzipSync,gzipSync} from 'node:zlib'
import {checkedFiles,officialSource} from './fontes-origem.mjs'
import {curate,validateCatalog} from './fontes.mjs'

const revision='e0a0be54aa1e11ccfd6854e4f19e9476f328fd84'
const read=ext=>readFileSync(new URL('../.local/fontes/'+revision+'.'+ext,import.meta.url))
const archive=read('tgz')
const manifest=new Map(JSON.parse(read('json')).tree.filter(t=>t.type==='blob').map(t=>[t.path,t]))
const files=checkedFiles(archive,manifest,revision)
const ruleFile=[...files.keys()].find(p=>p.endsWith('.yara'))
const example=files.get(ruleFile)
const alter=(path,value)=>new Map(files).set(path,value)
const alterRule=(before,after)=>{
  const modified=example.replace(before,after)
  assert.notEqual(modified===example,true,'Faltou o marcador do ensaio.')
  return alter(ruleFile,modified)
}

test('ReversingLabs · revisão e conteúdo válidos no motor YARA-X do navegador',async()=>{
  const origin=await officialSource(false)
  assert.equal(origin.revision,revision)
  assert.equal(origin.sourceDate,'2025-11-03')
  const {source,rules}=curate(files)
  assert.equal(rules.length,1240)
  assert.equal(new Set(rules.map(r=>r.id)).size,1240)
  assert.equal(rules.filter(r=>r.category==='certificate').length,931)
  assert.equal(rules.filter(r=>r.category!=='certificate').length,309)
  assert.equal((source.match(/^rule /gm)||[]).length,1240)
  assert.equal((source.match(/pe\.signatures\.len\(\)/g)||[]).length,932)
  assert.equal(source.includes('pe.number_of_signatures'),false)
  assert.ok(rules.every(r=>r.origin==='ReversingLabs'&&files.has(r.path)))
  assert.equal(validateCatalog(source),8)
})

test('ReversingLabs · rejeita pacote truncado, arquivo ausente e revisão trocada',()=>{
  assert.throws(()=>checkedFiles(archive.subarray(0,-4),manifest,revision))
  const fewer=new Map(manifest)
  fewer.delete(ruleFile)
  assert.throws(()=>checkedFiles(archive,fewer,revision))
  assert.throws(()=>checkedFiles(archive,manifest,'a'.repeat(40)))
})

test('ReversingLabs · recusa licença divergente mesmo com manifesto adulterado em conjunto',()=>{
  const unpacked=gunzipSync(archive)
  const changed=new Map(manifest)
  const license=files.get('LICENSE')
  const start=unpacked.indexOf(license)
  assert.notEqual(start,-1)
  unpacked[start]=0x20
  const payload=unpacked.subarray(start,start+Buffer.byteLength(license))
  const sha=createHash('sha1').update('blob '+payload.length+'\0').update(payload).digest('hex')
  changed.set('LICENSE',{...manifest.get('LICENSE'),sha})
  assert.throws(()=>checkedFiles(gzipSync(unpacked),changed,revision),/Licença alterada/)
})

test('ReversingLabs · recusa permissão de compartilhamento, autoria e diretiva não reconhecidas',()=>{
  assert.throws(()=>curate(alter('README.md','')),/Termos da documentação/)
  assert.throws(()=>curate(alterRule('TLP:WHITE','TLP:RED')),/permissão/)
  assert.throws(()=>curate(alterRule('ReversingLabs','Outro fornecedor')),/Atribuição/)
  assert.throws(()=>curate(alterRule('meta:','meta:\n license = "Outra"')),/Termos/)
  assert.throws(()=>curate(alterRule('meta:','include "teste"\nmeta:')),/Diretiva/)
})

test('ReversingLabs · rejeita regras duplicadas, inclusive renomeadas',()=>{
  assert.throws(()=>curate(alter(ruleFile,example+'\n'+example)),/duplicado/)
  const renamed=example.replace(/rule\s+\w+/,'rule NomeDiferente')
  assert.throws(()=>curate(alter(ruleFile,example+'\n'+renamed)),/repetido/)
})
