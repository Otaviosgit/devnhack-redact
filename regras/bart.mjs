// Curadoria local. O navegador só recebe os dados já filtrados e assinados.
import {gunzipSync} from 'node:zlib'
import {runtime,engineGzip} from '../public/assets/yara-x/engine.js'
import {digest,officialBart,saveCatalog} from './bart-origem.mjs'

const origin='Bartblaze'
const modules=['pe','hash','dotnet','math']
const fields=new Set(('id fingerprint version date modified status sharing source author description category malware malware_type reference hash '+
  'creation_date first_imported last_modified reference_a reference_b mitre_att malware_family reference_c tool').split(' '))
const categories=new Map(Object.entries({
  BACKDOOR:'backdoor',RAT:'backdoor',WEBSHELL:'backdoor',INFOSTEALER:'infostealer',BANKER:'infostealer',
  EXPLOITKIT:'exploit',LOADER:'trojan',WORM:'malware',ADWARE:'pua',BOT:'malware',DROPPER:'trojan',
  DOWNLOADER:'downloader',HACKTOOL:'tool',SCANNER:'tool',RANSOMWARE:'ransomware'
}))
const dualUse=new Set(['DefenderControl','Gmer','Gmer_Driver','RDPWrap','Hidden','HiddenVNC','ISO_exec'])
const omit=new Set(['EnigmaStub','VMProtectStub'])
// A data original destas três regras só traz o mês. Usamos a data da última
// revisão dos arquivos na árvore pública, enquanto os blocos não mudarem.
const datedByCommit=new Set([
  '59b29a89faa48b84e05e3babaca62977ef326fab62b29a3076e699dc61bff9d9',
  '7eead5c967263f2af90c7ecd42da962913ac823dc0a913a0ab38f6cba9143a25',
  '6c90db17d3f8b3b6dfece41dd61a4f1c1286f61e268e7e4a4ec86c5aa8f79f57'
])

function metadata(raw){
  const data=new Map()
  for(const line of raw.split('\n')){
    if(!line.trim())continue
    const match=/^[ \t]*([a-z_]+)[ \t]*=[ \t]*"((?:[^"\\]|\\.)+)"[ \t]*$/.exec(line)
    if(!match||!fields.has(match[1]))throw Error('Campo de metadados inesperado.')
    const [,key,value]=match
    if(data.has(key)&&!['reference','hash'].includes(key))throw Error('Campo duplicado em regra Bartblaze.')
    data.set(key,value)
  }
  const m=Object.fromEntries(data)
  if(m.source!=='BARTBLAZE'||m.status!=='RELEASED'||m.sharing!=='TLP:CLEAR'||
    !['@bartblaze','@bartblaze, @nsquar3'].includes(m.author)||!m.description||
    !/^[A-Za-z0-9]{20,25}$/.test(m.id)||!/^(?:v1_sha256_)?[a-f0-9]{64}$/.test(m.fingerprint)){
    throw Error('Origem, atribuição ou compartilhamento inesperado.')
  }
  return m
}

function classify(id,m){
  if(omit.has(id))return
  if(m.category==='INFO')return ['GrimResource','WinRAR_ADS_Traversal'].includes(id)?'exploit':undefined
  if(m.category==='TOOL'||dualUse.has(id))return 'tool'
  if(m.category!=='MALWARE')return
  if(m.malware_type)return categories.get(m.malware_type)
  return 'malware'
}

function modifiedDate(entry,m,releaseDate){
  const date=datedByCommit.has(digest(entry))?'2025-11-22':m.modified||m.last_modified||m.date||m.creation_date||m.first_imported
  if(!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||
    new Date(date).toISOString().slice(0,10)!==date||date>releaseDate)throw Error('Data da regra inválida.')
  return date
}

export function curateBart(text,releaseDate){
  const entries=[],ids=new Set(),metadataIds=new Set(),bodies=new Set()
  const normalized=text.replaceAll('\r\n','\n')
  if(/[^\x20-\x7e\n\t\u2011]/.test(normalized)||/SPDX|licen[cs]e\b|copyright|TLP:\s*(?!CLEAR\b)|<\/?script\b/i.test(normalized)){
    throw Error('Termos ou conteúdo inesperados no pacote Bartblaze.')
  }
  const declared=new Set()
  const rest=normalized.replace(/^(?:(private) )?rule ([a-zA-Z_]\w{0,127})\s*\{\s*meta:[^]*?^}/gm,(entry,isPrivate,id)=>{
    if(entry.length>24*1024||ids.has(id)||Object.hasOwn(Object.prototype,id)||
      entry.match(/\bcondition:/g)?.length!==1||entry.match(/\bmeta:/g)?.length!==1||
      /\b(rule|include|import|global|private)\b/.test(entry.slice(entry.indexOf('{')).replace(/"(?:[^"\\\n]|\\.)*"/g,'""'))){
      throw Error('Estrutura de regra Bartblaze inesperada.')
    }
    ids.add(id)
    const start=entry.search(/\b(?:strings|condition):/)
    const m=metadata(entry.slice(entry.indexOf('meta:')+5,start))
    if(metadataIds.has(m.id))throw Error('Identificador de origem duplicado.')
    metadataIds.add(m.id)
    const category=classify(id,m)
    if(isPrivate||!category)return ''
    const at=entry.indexOf('condition:')
    const condition=entry.slice(at)
    if(/\bisLNK\b/.test(condition))return ''
    // O YARA-X substituiu contadores obsoletos pelo tamanho das coleções.
    const source=entry.slice(0,at)+condition.replace(/\bpe\.number_of_(sections|signatures|resources)\b/g,'pe.$1.len()')
    const imports=modules.filter(module=>new RegExp('\\b'+module+'\\.').test(condition))
    const body=source.slice(start).replace(/[ \t]+$/gm,'')
    if(bodies.has(body))throw Error('Corpo de detector duplicado.')
    bodies.add(body)
    const modified=modifiedDate(entry,m,releaseDate)
    const priority=category==='tool'?35:category==='exploit'?90:category==='pua'?55:modified>='2026-01-01'?95:75
    entries.push({id,title:id.replaceAll('_',' '),category,origin,path:'rules.yar',author:m.author,modified,source,imports,priority})
    return ''
  }).replace(/^import "(pe|hash|dotnet|math)"[ \t]*$/gm,(_,name)=>{declared.add(name);return ''})
  if(rest.trim()||entries.some(r=>r.imports.some(x=>!declared.has(x))))throw Error('Diretiva ou módulo inesperado.')
  return entries
}

export function validateBart(rules){
  const {initSync,Compiler}=runtime()
  initSync({module:gunzipSync(Buffer.from(engineGzip,'base64'))})
  const sample=new TextEncoder().encode('Teste local com conteúdo sintético benigno.')
  const allowed=/^warning\[(?:text_as_hex|duplicate_pattern_value)\]:/
  function validate(group){
    const imports=[...new Set(group.flatMap(r=>r.imports))].map(module=>'import "'+module+'"')
    const compiler=new Compiler()
    let compiled,scanner
    try{
      compiler.addSource([...imports,...group.map(r=>r.source)].join('\n\n'))
      if(compiler.errors.length||compiler.warnings.some(w=>!allowed.test(w)))throw Error()
      compiled=compiler.build()
      scanner=compiled.scanner()
      scanner.setMaxMatchesPerPattern(1)
      scanner.setTimeoutMs(5000)
      const result=scanner.scan(sample)
      if(!result.valid||result.matches.length)throw Error()
    }catch{
      throw Error('Falha na validação Wasm de '+(group.length===1?group[0].id:'Bartblaze')+'.')
    }finally{
      scanner?.free()
      compiled?.free()
      compiler.free()
    }
  }
  for(const rule of rules)validate([rule])
  validate(rules)
}

export async function buildBart({refresh=false}={}){
  const {revision,releaseDate,text,license,url}=await officialBart(refresh)
  const rules=curateBart(text,releaseDate)
  if(rules.length<110||rules.length>350)throw Error('Quantidade inesperada de regras Bartblaze.')
  validateBart(rules)
  const sourceDate=rules.map(r=>r.modified).sort().at(-1)
  if(sourceDate<'2026-12-03')throw Error('Data anterior à revisão de referência do Bartblaze.')
  const catalog={revision,sourceDate,rules,sources:[{origin,revision,sourceDate,license,url,licenseName:'MIT'}]}
  saveCatalog(catalog)
  return catalog
}

if(import.meta.main){
  try{
    if(process.argv.length>3||process.argv[2]&&process.argv[2]!=='--refresh')throw Error('Uso: node regras/bart.mjs [--refresh]')
    const c=await buildBart({refresh:process.argv[2]==='--refresh'})
    console.log('Bartblaze '+c.revision+' · '+c.sourceDate+' · '+c.rules.length+' regras validadas em .local/bart/catalogo.json.')
  }catch(e){
    console.error('Coleta interrompida. '+String(e.message).split('\n')[0].slice(0,140))
    process.exitCode=1
  }
}
