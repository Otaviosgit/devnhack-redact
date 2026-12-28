// O canal de distribuição contém somente JSON. O app e o canal de loopback
// não são modificados por nenhuma etapa deste arquivo.
import {appendFileSync,lstatSync,readFileSync,realpathSync,renameSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {generateKeyPairSync,randomUUID} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {initialPack,pinnedKey} from '../public/assets/rules/initial.js'
import {openCatalog,verifyHeader} from '../public/core/catalog.js'
import {makePack,publicText,testPack} from './atualizar.mjs'
import {assemble} from './selecao.mjs'
import {checkVersion,proposal,unsigned,verifyManifest,version} from './canal-assinar.mjs'

const channel=join(realpathSync(fileURLToPath(new URL('../',import.meta.url))),'canal')
const limit=7*1024*1024
const requireOk=(condition,error)=>{if(!condition)throw Error(error)}
const text=value=>JSON.stringify(value)+'\n'
const fields=pack=>({...unsigned(pack),signature:pack.signature})

function target(dir,file){
  const path=join(dir,file)
  const info=lstatSync(path)
  requireOk(realpathSync(dir)===dir&&realpathSync(path)===path&&info.isFile()&&info.nlink===1&&
    info.size<=(file==='manifest.json'?2048:limit),'Destino ou tamanho inesperado.')
  return path
}

export async function readChannel({dir=channel,key=pinnedKey,seed=initialPack}={}){
  const header=JSON.parse(readFileSync(target(dir,'manifest.json'),'utf8'))
  await verifyManifest(header,key,seed)
  const pack=JSON.parse(readFileSync(target(dir,'regras.json'),'utf8'))
  requireOk(text(fields(pack))===text(fields(header)),'O pacote diverge do manifesto.')
  const active=await openCatalog(pack,key)
  return {active,header,key}
}

function sanity(active,catalog){
  const prior=active.sources
  requireOk(active.license===catalog.license&&catalog.sources.length===prior.length,'Origens ou licenças alteradas.')
  requireOk(catalog.rules.length>=4984&&catalog.rules.length>=active.pack.count*0.95,'Queda na contagem de regras.')
  const counts=new Map()
  for(const entry of active.entries.values())counts.set(entry.origin,(counts.get(entry.origin)||0)+1)
  for(const [i,prev] of prior.entries()){
    const next=catalog.sources[i]
    requireOk(next.origin===prev.origin&&next.channel===prev.channel&&next.sourceDate>=prev.sourceDate&&
      (next.channel!=='YARA Forge'||next.release>=prev.release),'Mudança ou regressão de origem.')
    requireOk(catalog.rules.filter(r=>r.origin===prev.origin).length>=counts.get(prev.origin)*0.9,'Perda excessiva por origem.')
  }
}

// Simula a emissão com identidade efêmera. Entre jobs só passam os metadados
// da proposta. O catálogo tem que ser reproduzível em outro ambiente limpo.
export async function prepareCandidate(current,catalog,appVersion,issued=new Date().toISOString()){
  const {active,header}=current
  sanity(active,catalog)
  const appChanged=checkVersion(header.appVersion,appVersion)
  const prior=gunzipSync(Buffer.from(active.pack.payload,'base64'),{maxOutputLength:24*1024*1024})
  if(!appChanged){
    // O Forge pode reempacotar exatamente as mesmas origens sob uma nova
    // data semanal. Ignore só a etiqueta e a revisão derivada dela.
    const sources=catalog.sources.map((s,i)=>s.channel==='YARA Forge'?{...s,release:active.sources[i].release}:s)
    const comparable={...catalog,sources,revision:header.revision}
    if(prior.equals(Buffer.from(JSON.stringify(comparable))))return null
  }
  const {privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
  const pack=makePack(catalog,privateKey,header.serial+1,{appVersion,issued})
  const candidate=proposal(unsigned(pack),header,appVersion)
  await testPack(pack,publicText(privateKey))
  return {candidate,payload:pack.payload}
}

export async function publishData(current,prepared,header,signature,appVersion,dir=channel){
  const checked=proposal(header,current.header,appVersion)
  requireOk(prepared&&text(checked)===text(prepared.candidate),'A segunda compilação divergiu. Repita o fluxo completo.')
  const manifest={...checked,signature}
  const pack={...manifest,payload:prepared.payload}
  await openCatalog(pack,current.key)
  const files=[['regras.json',pack],['manifest.json',manifest]].map(([name,data])=>{
    const path=target(dir,name)
    return {path,temp:path+'.'+randomUUID()+'.tmp',data:text(data)}
  })
  // Só o commit conjunto torna os dois arquivos visíveis aos clientes.
  for(const f of files)writeFileSync(f.temp,f.data,{flag:'wx'})
  for(const f of files)renameSync(f.temp,f.path)
}

async function main(){
  const mode=process.argv[2]
  requireOk(process.argv.length===3&&['--conferir','--validar','--montar'].includes(mode),'Use --conferir, --validar ou --montar.')
  const current=await readChannel()
  if(mode==='--conferir'){
    await testPack(current.active.pack,current.key)
    console.log('Base assinada nº '+current.header.serial+' confirmada. Nenhuma conexão.')
    return
  }
  requireOk(!!process.env.GITHUB_OUTPUT,'O preparo automático requer saídas de Actions.')
  let header,signature
  if(mode==='--montar'){
    signature=process.env.REDACT_SIGNATURE
    header=proposal(JSON.parse(process.env.REDACT_PROPOSAL),current.header,version)
    await verifyHeader({...header,signature},current.key)
  }
  const prepared=await prepareCandidate(current,await assemble({refresh:true}),version,header?.issued)
  if(mode==='--validar'){
    if(!prepared){
      console.log('O canal permanece atualizado. Nenhuma nova edição.')
      return
    }
    appendFileSync(process.env.GITHUB_OUTPUT,'proposal='+JSON.stringify(prepared.candidate)+'\n')
    console.log('Nova edição validada sem acesso à chave do canal.')
    return
  }
  await publishData(current,prepared,header,signature,version)
  console.log('Canal reproduzido e verificado para a edição nº '+header.serial+'.')
}
if(import.meta.main){
  try{await main()}
  catch(e){
    // As fontes públicas não controlam comandos de log do runner.
    const message=String(e.message||'Erro').split(/\r?\n/)[0].replace(/[^a-zA-Z0-9À-ÿ ,.()–-]/g,'').slice(0,140)
    console.error('Canal interrompido. '+message)
    process.exitCode=1
  }
}
