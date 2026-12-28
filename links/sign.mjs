// Assinatura exclusiva das bases de links. O navegador recebe apenas o SPKI.
import {createPublicKey,generateKeyPairSync,sign} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {linkFeeds,openLinkIndex,checkVolume} from '../public/core/link-feeds.js'
import {linkSeed} from '../public/assets/links/seed.js'
import {exactFields,linkFormat,linkLimits,linkProgress,manifestBytes,packetBytes,publicHeader,verifyLinkManifest,verifyLinkPacket} from '../public/core/link-channel.js'

const legal=['SOURCES.txt','LICENSE.txt']
const invalid=()=>Error('Canal de links inconsistente.')
const json=body=>JSON.stringify(body)+'\n'
export function spki(key){
  if(key.type!=='private'||key.asymmetricKeyType!=='ec'||key.asymmetricKeyDetails.namedCurve!=='prime256v1')throw invalid()
  return createPublicKey(key).export({format:'der',type:'spki'}).toString('base64')
}
export function disposable(){
  const {privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
  return {privateKey,publicKey:spki(privateKey)}
}
const signature=(key,bytes)=>sign('sha256',bytes,{key,dsaEncoding:'ieee-p1363'}).toString('base64')
function parse(raw,limit){
  if(typeof raw!=='string'||Buffer.byteLength(raw)>limit)throw invalid()
  return JSON.parse(raw)
}
export async function parseChannel(files,key,now=Date.now()){
  const manifest=parse(files['manifest.json'],linkLimits.manifest)
  const entries=await verifyLinkManifest(manifest,key,now)
  if(!exactFields(files,[...legal,'manifest.json',...entries.map(e=>e.id+'.json')]))throw invalid()
  for(const name of legal)if(typeof files[name]!=='string'||!files[name].trim()||Buffer.byteLength(files[name])>65536)throw invalid()
  const packets=[]
  for(const header of entries){
    const body=parse(files[header.id+'.json'],linkLimits[header.id]+64)
    if(!exactFields(body,['data']))throw invalid()
    const packet={...header,...body}
    await verifyLinkPacket(packet,key,now)
    packets.push(packet)
  }
  return packets
}
export async function signChannel({previous=[],entries,privateKey,now=Date.now()}){
  const key=spki(privateKey)
  if(!Array.isArray(entries)||!entries.length||entries.length>4||!Array.isArray(previous)||previous.length>4)throw invalid()
  const map=new Map(),seen=new Set()
  for(const packet of previous){
    await verifyLinkPacket(packet,key,now)
    if(map.has(packet.id))throw invalid()
    map.set(packet.id,packet)
  }
  for(const entry of entries){
    if(!exactFields(entry,['id','serial','at','count','br','digest','data'])||seen.has(entry.id))throw invalid()
    const source=linkFeeds.find(s=>s.id===entry.id),prev=map.get(entry.id)
    if(!source||entry.serial!==(prev?.serial||0)+1)throw invalid()
    const baseline=prev||linkSeed.find(s=>s.id===entry.id)
    checkVolume(source,entry.count,baseline,entry.at)
    linkProgress(baseline,entry,now)
    openLinkIndex(source,entry,now)
    const packet={...entry,signature:signature(privateKey,packetBytes(entry))}
    await verifyLinkPacket(packet,key,now)
    map.set(packet.id,packet)
    seen.add(packet.id)
  }
  const packets=linkFeeds.map(s=>map.get(s.id)).filter(Boolean)
  const manifest={format:linkFormat,entries:packets.map(publicHeader)}
  manifest.signature=signature(privateKey,manifestBytes(manifest))
  const files={'manifest.json':json(manifest)}
  for(const {id,data} of packets)files[id+'.json']=json({data})
  for(const name of legal)files[name]=readFileSync(new URL('../public/assets/links/'+name,import.meta.url),'utf8').replaceAll('\r\n','\n')
  await parseChannel(files,key,now)
  return {manifest,packets,files}
}
