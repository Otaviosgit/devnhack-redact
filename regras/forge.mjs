// Coleta defensiva local. Usada pelo mantenedor, fora do navegador dos usuários.
import {randomUUID} from 'node:crypto'
import {existsSync,lstatSync,mkdirSync,readFileSync,realpathSync,renameSync,unlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {crc32,gunzipSync,inflateRawSync} from 'node:zlib'
import {runtime,engineGzip} from '../public/assets/yara-x/engine.js'
import {check,curate,policies,sha256,termsDigest,validDate} from './forge-curadoria.mjs'

const pinned={revision:'20261227',size:1739624,digest:'9c94e3ef2c8308a09574737f51d1a8bb372d52424cb8b9f34a97f57a02b6b72c'}
const asset='yara-forge-rules-core.zip',repo='YARAHQ/yara-forge'
const maxZip=6*1024*1024,maxRaw=24*1024*1024
const local=join(realpathSync(fileURLToPath(new URL('../',import.meta.url))),'.local'),cache=join(local,'forge')
const decode=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes)
function cachePath(name){
  check(/^(?:\d{8}\.zip|catalogo\.json)$/.test(name),'Nome de cache inválido.')
  for(const path of [local,cache]){
    if(!existsSync(path))mkdirSync(path,{mode:0o700})
    check(lstatSync(path).isDirectory()&&realpathSync(path)===path,'Cache inválido ou redirecionado.')
  }
  const path=join(cache,name),stat=lstatSync(path,{throwIfNoEntry:false})
  check(!stat||stat.isFile()&&stat.nlink===1&&realpathSync(path)===path,'Entrada de cache não regular.')
  return path
}
function write(name,data){
  const path=cachePath(name),tmp=join(cache,randomUUID()+'.tmp')
  writeFileSync(tmp,data,{flag:'wx',mode:0o600})
  try{renameSync(tmp,path)}finally{if(existsSync(tmp))unlinkSync(tmp)}
}

async function get(url,limit,assetRedirect=false){
  const options={credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(30000)}
  let response=await fetch(url,options)
  if(assetRedirect&&[301,302,303,307,308].includes(response.status)){
    const target=new URL(response.headers.get('location'))
    await response.body?.cancel()
    check(target.origin==='https://release-assets.githubusercontent.com'&&!target.username&&!target.password,
      'Redirecionamento da distribuição não permitido.')
    response=await fetch(target,options)
  }
  check(response.status===200&&response.body,'Falha na fonte pública. HTTP '+response.status+'.')
  const chunks=[]
  let total=0
  for await(const chunk of response.body){
    total+=chunk.byteLength
    check(total<=limit,'Resposta acima do limite.')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks,total)
}
function assetUrl(tag){
  return 'https://github.com/'+repo+'/releases/download/'+tag+'/'+asset
}
export function releaseInfo(json){
  const tag=json?.tag_name,publication=json?.published_at
  const date=typeof tag==='string'?tag.slice(0,4)+'-'+tag.slice(4,6)+'-'+tag.slice(6):''
  check(json?.draft===false&&json.prerelease===false&&/^\d{8}$/.test(tag)&&validDate(date)&&tag>=pinned.revision&&
    typeof publication==='string'&&publication.slice(0,10)===date&&Number.isFinite(Date.parse(publication))&&
    Date.parse(publication)<=Date.now()+300000&&Array.isArray(json.assets),'Data ou edição oficial inválida.')
  const matches=json.assets.filter(a=>a.name===asset),a=matches[0]
  check(matches.length===1&&a.state==='uploaded'&&a.browser_download_url===assetUrl(tag)&&
    Number.isSafeInteger(a.size)&&a.size>0&&a.size<=maxZip&&/^sha256:[a-f0-9]{64}$/.test(a.digest),'Manifesto de distribuição incompleto.')
  const digest=a.digest.slice(7)
  check(tag!==pinned.revision||a.size===pinned.size&&digest===pinned.digest,'A edição de referência foi substituída.')
  return {revision:tag,size:a.size,digest}
}

// O contêiner aceito consiste apenas na pasta e no .yar esperados. Sem extração em disco.
export function unpack(zip,release){
  check(zip.length===release.size&&zip.length<=maxZip&&sha256(zip)===release.digest,'Tamanho ou SHA-256 divergente.')
  const end=zip.length-22
  check(end>=0&&zip.readUInt32LE(end)===0x06054b50&&zip.readUInt32LE(end+4)===0&&
    zip.readUInt16LE(end+8)===2&&zip.readUInt16LE(end+10)===2&&zip.readUInt16LE(end+20)===0,'Final do ZIP inválido.')
  let pos=zip.readUInt32LE(end+16),next=0,result
  const directory=pos
  check(directory+zip.readUInt32LE(end+12)===end,'Índice do ZIP inválido.')
  for(const [name,method,type] of [['packages/core/',0,0o040000],['packages/core/yara-rules-core.yar',8,0o100000]]){
    const n=Buffer.byteLength(name),size=zip.readUInt32LE(pos+24),compressed=zip.readUInt32LE(pos+20)
    const offset=zip.readUInt32LE(pos+42),crc=zip.readUInt32LE(pos+16)
    check(zip.readUInt32LE(pos)===0x02014b50&&zip.readUInt16LE(pos+8)===0&&zip.readUInt16LE(pos+10)===method&&
      zip.readUInt16LE(pos+28)===n&&zip.readUInt16LE(pos+34)===0&&
      (zip.readUInt32LE(pos+38)>>>16&0o170000)===type&&decode(zip.subarray(pos+46,pos+46+n))===name&&
      offset===next&&zip.readUInt32LE(offset)===0x04034b50&&zip.readUInt16LE(offset+6)===0&&
      zip.readUInt16LE(offset+8)===method&&zip.readUInt32LE(offset+14)===crc&&zip.readUInt32LE(offset+18)===compressed&&
      zip.readUInt32LE(offset+22)===size&&zip.readUInt16LE(offset+26)===n&&decode(zip.subarray(offset+30,offset+30+n))===name,
      'Entrada do ZIP inesperada.')
    const start=offset+30+n+zip.readUInt16LE(offset+28)
    next=start+compressed
    check(next<=directory&&size<=maxRaw&&(method===8||!(size||compressed||crc)),'Dimensão de entrada inválida.')
    if(method===8){
      const raw=inflateRawSync(zip.subarray(start,next),{maxOutputLength:maxRaw,info:true})
      check(raw.engine.bytesWritten===compressed&&raw.buffer.length===size&&crc32(raw.buffer)===crc,'Carga corrompida.')
      result=decode(raw.buffer)
    }
    pos+=46+n+zip.readUInt16LE(pos+30)+zip.readUInt16LE(pos+32)
  }
  check(next===directory&&pos===end,'Dados adicionais no ZIP.')
  return result
}

async function verifyTerms(sources){
  for(const {origin,revision} of sources){
    const p=policies.find(o=>o.origin===origin)
    const base='https://raw.githubusercontent.com/'+p.repo+'/'+revision+'/'
    const license=decode(await get(base+p.licensePath,128*1024)).trim()
    check(termsDigest(p,license)===p.digest,'Termos originais alterados em '+origin+'. Revisão necessária.')
    if(p.prefix==='SIGNATURE_BASE'){
      const readme=decode(await get(base+'README.md',128*1024)).trim()
      check(sha256(readme)==='2efa118be10a4a06edbe70377c85a85d00dd438aa780cf9c832b2cff5428051a',
        'Documento de exceções alterado em Signature Base. Revisão necessária.')
    }
  }
}

// Atribui o diagnóstico pela posição original, sem editar os blocos nem seus metadados.
// Falhar em caso de mudança de formato evita aplicar uma exclusão à regra errada.
export function warningExclusions(warnings,rules,importCount){
  const rows=[]
  for(const warning of warnings){
    const code=warning.match(/^warning\[(\w+)\]/)?.[1]
    check(code,'Diagnóstico do motor desconhecido.')
    if(!['potentially_slow_loop','unintended_pattern_in_set'].includes(code))continue
    const row=Number(warning.split('\n')[1]?.match(/^\s*--> line:(\d+):\d+$/)?.[1])
    check(Number.isSafeInteger(row)&&row>importCount,'Aviso sem posição válida.')
    rows.push(row)
  }
  const blocked=new Set()
  if(!rows.length)return blocked
  let first=importCount+1
  for(const {id,source} of rules){
    const next=first+source.split('\n').length
    if(rows.some(row=>row>=first&&row<next))blocked.add(id)
    first=next
  }
  check(rows.every(row=>row<first),'Posição de diagnóstico fora da coleção.')
  return blocked
}

function validateForge(rules){
  const {initSync,Compiler}=runtime()
  initSync({module:gunzipSync(Buffer.from(engineGzip,'base64'))})
  const compiler=new Compiler()
  let compiled,scanner
  try{
    const imports=[...new Set(rules.flatMap(rule=>rule.imports))].sort()
    const source=imports.map(m=>'import "'+m+'"').concat(rules.map(r=>r.source)).join('\n')
    compiler.addSource(source)
    check(!compiler.errors.length,'Erro na compilação local em YARA-X.')
    const warnings=compiler.warnings
    const blocked=warningExclusions(warnings,rules,imports.length)
    if(blocked.size)return {blocked}
    compiled=compiler.build()
    scanner=compiled.scanner()
    scanner.setMaxMatchesPerPattern(1)
    scanner.setTimeoutMs(15000)
    for(const sample of [new TextEncoder().encode('Documento fictício de exemplo.'),new Uint8Array(4096)]){
      const result=scanner.scan(sample)
      check(result.valid&&!result.matches.length,'Resultado inesperado com controle sintético benigno.')
    }
    return {blocked,count:warnings.length}
  }finally{
    scanner?.free()
    compiled?.free()
    compiler.free()
  }
}

export async function buildForge({refresh=false}={}){
  const release=refresh?releaseInfo(JSON.parse(decode(await get('https://api.github.com/repos/'+repo+'/releases/latest',1024*1024)))):pinned
  const name=release.revision+'.zip',path=cachePath(name)
  let zip
  if(existsSync(path)){
    check(lstatSync(path).size===release.size,'Tamanho de cache divergente.')
    zip=readFileSync(path)
  }else zip=await get(assetUrl(release.revision),release.size,true)
  const catalog=curate(unpack(zip,release),release.revision)
  if(refresh)await verifyTerms(catalog.sources)
  let result=validateForge(catalog.rules)
  if(result.blocked.size){
    catalog.rules=catalog.rules.filter(r=>!result.blocked.has(r.id))
    for(const source of catalog.sources){
      source.sourceDate=catalog.rules.filter(r=>r.origin===source.origin).map(r=>r.modified).sort().at(-1)
      check(source.sourceDate,'Origem sem regras válidas.')
    }
    if(import.meta.main)console.log(result.blocked.size+' regras excluídas por diagnósticos de desempenho ou seleção de padrões.')
    result=validateForge(catalog.rules)
    check(!result.blocked.size,'O conjunto revisado apresentou novos avisos relevantes.')
  }
  if(!existsSync(path))write(name,zip)
  if(import.meta.main)console.log('Motor YARA-X validado, '+result.count+' avisos do compilador.')
  return catalog
}

if(import.meta.main){
  try{
    check(process.argv.length<=3&&(!process.argv[2]||process.argv[2]==='--refresh'),'Use node regras/forge.mjs [--refresh].')
    const data=await buildForge({refresh:process.argv[2]==='--refresh'})
    write('catalogo.json',JSON.stringify(data))
    console.log('YARA Forge Core '+data.revision+' · '+data.rules.length+' regras de '+data.sources.length+' origens.')
    console.log('Catálogo de trabalho em .local/forge/catalogo.json. Nada publicado.')
  }catch(e){
    console.error(e.message?.startsWith('YARA Forge · ')?e.message:'YARA Forge · Falha na leitura ou verificação. Preparação interrompida.')
    process.exitCode=1
  }
}
