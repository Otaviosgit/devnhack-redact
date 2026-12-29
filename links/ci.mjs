// O coletor, o assinante e a publicação têm pontos de entrada distintos.
// Nenhum parâmetro de linha de comando escolhe destino, origem ou chave.
import {createPrivateKey,randomBytes,sign,verify} from 'node:crypto'
import {readFileSync,writeFileSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {linkPublicKey,linkPreview} from '../public/core/link-trust.js'
import {pinnedKey} from '../public/assets/rules/initial.js'
import {linkSeed} from '../public/assets/links/seed.js'
import {linkFeeds} from '../public/core/link-feeds.js'
import {collectLinks} from './collect.mjs'
import {disposable,parseChannel,signChannel,spki} from './sign.mjs'
import {readChannel,publishChannel} from './publish.mjs'

const unavailable=()=>Error('Etapa indisponível.')
export function checkKey(text,pin){
  if(!pin||pin===pinnedKey||typeof text!=='string'||!text.length||text.length>512)throw unavailable()
  const der=Buffer.from(text,'base64')
  if(der.toString('base64')!==text)throw unavailable()
  const key=createPrivateKey({format:'der',type:'pkcs8',key:der})
  if(spki(key)!==pin||!key.export({format:'der',type:'pkcs8'}).equals(der))throw unavailable()
  const proof=randomBytes(32)
  if(!verify('sha256',proof,key,sign('sha256',proof,key)))throw unavailable()
  return key
}
export function guard(env,mode,pin=linkPublicKey){
  if(!pin||pin===pinnedKey||linkPreview||env.GITHUB_ACTIONS!=='true'||
    env.GITHUB_REPOSITORY!=='Otaviosgit/devnhack-redact'||env.GITHUB_REF!=='refs/heads/main'||
    env.REDACT_PUBLIC!=='true'||!['workflow_dispatch','schedule'].includes(env.GITHUB_EVENT_NAME))throw unavailable()
  const manual=env.GITHUB_EVENT_NAME==='workflow_dispatch'
  const diagnostic=env.REDACT_DIAGNOSTIC==='true'
  if(mode==='--diagnostico'){
    if(!manual||!diagnostic)throw unavailable()
  }else if(!['--ler','--coletar','--assinar','--publicar'].includes(mode)||diagnostic||
    (manual?env.REDACT_PUBLISH!=='true':env.REDACT_ENABLED!=='true'))throw unavailable()
}
export async function prepare(snapshot,pin,{bootstrap=false,scheduled=false,now=Date.now(),read,diagnose}={}){
  const {head,files}=snapshot
  if(head===null&&(!bootstrap||Object.keys(files).length))throw unavailable()
  const previous=head===null?[]:await parseChannel(files,pin,now)
  // A primeira execução agendada reconfirma a coleta inicial, inclusive
  // quando o intervalo normal ainda não transcorreu desde a ativação manual.
  const force=scheduled&&previous.length>0&&previous.every(p=>p.serial===1)
  const {entries,failed,skipped}=await collectLinks({previous,read,now,force,diagnose})
  if(!entries.length&&failed.length)throw unavailable()
  return {head,previous,entries,failed,skipped}
}
export async function approve(stage,key,pin,now=Date.now()){
  if(spki(key)!==pin||!Array.isArray(stage.entries))throw unavailable()
  const {head,entries,previous}=stage
  if(head===null?previous.length!==0:!previous.length||!/^[0-9a-f]{40}$/.test(head))throw unavailable()
  if(!entries.length)return {head,files:null}
  if(entries.some(e=>now-e.at>30*60000))throw unavailable()
  const {files}=await signChannel({previous,entries,privateKey:key,now})
  return {head,files}
}
export async function deliver({head,files},pin,token,request=fetch,now=Date.now()){
  if(!files)return false
  const packets=await parseChannel(files,pin,now)
  for(const name of ['SOURCES.txt','LICENSE.txt']){
    const legal=readFileSync(new URL('../public/assets/links/'+name,import.meta.url),'utf8').replaceAll('\r\n','\n')
    if(files[name]!==legal)throw unavailable()
  }
  const prior=await readChannel(token,request)
  if(prior.head!==head)throw unavailable()
  const previous=head===null?[]:await parseChannel(prior.files,pin,now)
  let newer=false
  for(const source of linkFeeds){
    const old=previous.find(p=>p.id===source.id),next=packets.find(p=>p.id===source.id)
    if(!old&&!next)continue
    if(!next)throw unavailable()
    if(old&&old.signature===next.signature)continue
    if(next.serial!==(old?.serial||0)+1||next.at<=(old?.at||0)||now-next.at>30*60000)throw unavailable()
    newer=true
  }
  if(!newer)throw unavailable()
  const sha=await publishChannel(token,head,files,request)
  const stored=await readChannel(token,request)
  if(stored.head!==sha||Object.keys(files).some(k=>stored.files[k]!==files[k]))throw unavailable()
  await parseChannel(stored.files,pin,now)
  return true
}
function diagnose({id,code}){
  console.log('::warning::'+id+' ['+code+'] · coleta recusada. A data anterior não avança.')
}
async function main(mode,env){
  if(mode==='--ensaio'){
    const {privateKey}=disposable()
    const now=Math.max(...linkSeed.map(item=>item.at))
    const {files}=await signChannel({entries:linkSeed.map(e=>({...e,serial:1})),privateKey,now})
    console.log('Ensaio sem rede no instante da coleta original. Quatro índices conferidos. Catálogo de '+Buffer.byteLength(files['manifest.json'])+' bytes.')
    return
  }
  if(mode==='--validar'){
    const {privateKey}=disposable()
    const {entries,failed}=await collectLinks({diagnose})
    if(failed.length||entries.length!==linkFeeds.length)throw unavailable()
    await signChannel({entries,privateKey})
    console.log('Quatro fontes públicas conferidas. Ensaio com chave descartável, sem gravar.')
    return
  }
  guard(env,mode)
  const path=name=>join(env.RUNNER_TEMP,'redact-links-'+name+'.json')
  const save=(name,data)=>writeFileSync(path(name),JSON.stringify(data),{flag:'wx',mode:0o600})
  const load=name=>{
    if(statSync(path(name)).size>32*1024*1024)throw unavailable()
    return JSON.parse(readFileSync(path(name),'utf8'))
  }
  switch(mode){
    case '--diagnostico':
      checkKey(env.REDACT_LINKS_KEY,linkPublicKey)
      console.log('Desafio local concluído. A chave corresponde à desta edição. Nenhuma publicação.')
      break
    case '--ler':
      save('origem',await readChannel(env.GITHUB_TOKEN))
      break
    case '--coletar':{
      const stage=await prepare(load('origem'),linkPublicKey,{diagnose,bootstrap:env.GITHUB_EVENT_NAME==='workflow_dispatch',scheduled:env.GITHUB_EVENT_NAME==='schedule'})
      save('proposta',stage)
      console.log(stage.entries.length+' coleta(s) válidas. '+stage.skipped.length+' em dia.')
      if(stage.failed.length)console.log('::warning::Renovação parcial · '+stage.failed.join(', ')+'. Confira o prazo da edição anterior.')
      break
    }
    case '--assinar':{
      const key=checkKey(env.REDACT_LINKS_KEY,linkPublicKey)
      save('assinado',await approve(load('proposta'),key,linkPublicKey))
      break
    }
    case '--publicar':{
      const sent=await deliver(load('assinado'),linkPublicKey,env.GITHUB_TOKEN)
      console.log(sent?'Canal publicado e relido com verificação.':'Sem coleta nova. Nenhuma gravação.')
      if(sent){
        const entries=JSON.parse(load('assinado').files['manifest.json']).entries
        for(const {id,serial,count,at} of entries)console.log((Date.now()-at>2*linkFeeds.find(f=>f.id===id).interval?'::warning::FORA DO PRAZO · ':'')+id+' · edição '+serial+' · '+count+' registros · '+new Date(at).toISOString())
      }
      break
    }
  }
}
if(import.meta.main){
  try{
    if(process.argv.length!==3)throw unavailable()
    await main(process.argv[2],process.env)
  }catch{
    console.error('Falha no canal de links. Confira a etapa, a chave pública, a autorização e a disponibilidade das fontes.')
    process.exitCode=1
  }
}
