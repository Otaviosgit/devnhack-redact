import {linkFeeds,openLinkIndex} from './link-feeds.js'

export const linkFormat='redact.links/1'
export const linkRoot='https://raw.githubusercontent.com/Otaviosgit/devnhack-redact/redact-links/'
export const linkLimits=Object.freeze({manifest:8192,live:7600000,content:3900000,phishunt:1100000,bcb:2250000})
export const transferLimit=16*1024*1024
const fields=['id','serial','at','count','br','digest','signature']
const encoder=new TextEncoder()
const error=()=>Error('Pacote de links inválido.')
export function exactFields(value,names){
  return value!==null&&typeof value==='object'&&!Array.isArray(value)&&
    Object.keys(value).length===names.length&&names.every(k=>Object.hasOwn(value,k))
}
function decode(text,max){
  if(typeof text!=='string'||!text||text.length>max)throw error()
  const raw=atob(text)
  if(btoa(raw)!==text)throw error()
  return Uint8Array.from(raw,c=>c.charCodeAt(0))
}
function values(item){return [item.id,item.serial,item.at,item.count,item.br,item.digest]}
export function publicHeader(item){
  return Object.fromEntries(fields.map(k=>[k,item[k]]))
}
export function packetBytes(item){
  return encoder.encode(JSON.stringify([linkFormat,'index',...values(item)]))
}
export function manifestBytes(m){
  return encoder.encode(JSON.stringify([linkFormat,'manifest',m.entries.map(x=>[...values(x),x.signature])]))
}
async function authenticate(bytes,signature,key){
  const sig=decode(signature,88)
  if(sig.length!==64)throw error()
  const pub=await crypto.subtle.importKey('spki',decode(key,160),{name:'ECDSA',namedCurve:'P-256'},false,['verify'])
  if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pub,sig,bytes))throw error()
}
function sourceFor(header,now){
  const source=linkFeeds.find(s=>s.id===header.id)
  const {serial,at,count,br,digest}=header
  if(!Number.isSafeInteger(now)||now<=0||now>8640000000000000||!source||!Number.isSafeInteger(serial)||serial<1||!Number.isSafeInteger(at)||at<=0||at>now+300000||
    !Number.isSafeInteger(count)||count<source.min||count>source.max||
    !Number.isSafeInteger(br)||br<0||br>count||typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest))throw error()
  return source
}
export async function verifyLinkHeader(header,key,now=Date.now()){
  if(!exactFields(header,fields))throw error()
  const source=sourceFor(header,now)
  await authenticate(packetBytes(header),header.signature,key)
  return source
}
export async function verifyLinkManifest(m,key,now=Date.now()){
  if(!exactFields(m,['format','entries','signature'])||m.format!==linkFormat||
    !Array.isArray(m.entries)||!m.entries.length||m.entries.length>linkFeeds.length)throw error()
  const seen=new Set()
  for(const header of m.entries){
    await verifyLinkHeader(header,key,now)
    if(seen.has(header.id))throw error()
    seen.add(header.id)
  }
  await authenticate(manifestBytes(m),m.signature,key)
  return m.entries
}
export async function verifyLinkPacket(packet,key,now=Date.now()){
  if(!exactFields(packet,[...fields,'data']))throw error()
  const source=await verifyLinkHeader(publicHeader(packet),key,now)
  if(typeof packet.data!=='string'||packet.data.length>linkLimits[source.id])throw error()
  const opened=openLinkIndex(source,packet,now)
  if(btoa(atob(packet.data))!==packet.data)throw error()
  return opened
}

// O relógio da consulta nunca rejuvenesce um índice. Uma coleta assinada
// que confirma o mesmo conteúdo pode reutilizar os bytes já autenticados.
export function linkProgress(previous,next,now=Date.now()){
  const source=sourceFor(next,now)
  if(now-next.at>source.interval*2)throw Error('Coleta fora do prazo.')
  if(!previous)return 'download'
  if(previous.id!==next.id||next.at<previous.at||next.serial<(previous.serial||0))throw error()
  if(previous.serial===next.serial){
    if(values(previous).some((value,i)=>value!==values(next)[i]))throw error()
    return 'same'
  }
  if(previous.serial&&next.at<=previous.at)throw error()
  if(previous.at===next.at&&previous.digest!==next.digest)throw error()
  return previous.digest===next.digest?'reuse':'download'
}
export function linkBundle(packets){
  return {format:linkFormat,packets}
}
export async function openLinkBundle(file,key,now=Date.now()){
  if(!(file instanceof Blob)||!file.size||file.size>transferLimit)throw error()
  const bundle=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()))
  if(!exactFields(bundle,['format','packets'])||bundle.format!==linkFormat||!Array.isArray(bundle.packets)||
    !bundle.packets.length||bundle.packets.length>linkFeeds.length)throw error()
  const seen=new Set()
  for(const packet of bundle.packets){
    await verifyLinkPacket(packet,key,now)
    if(seen.has(packet.id))throw error()
    seen.add(packet.id)
  }
  return bundle.packets
}
