import {createHash} from 'node:crypto'
import {exactFields,linkFormat,linkLimits} from '../public/core/link-channel.js'

const root='https://api.github.com/repos/Otaviosgit/devnhack-redact/git/'
const branch='heads/redact-links'
const ref='refs/'+branch
const bot={name:'github-actions[bot]',email:'41898282+github-actions[bot]@users.noreply.github.com'}
const required=['manifest.json','SOURCES.txt','LICENSE.txt']
const limits=new Map([
  ['manifest.json',linkLimits.manifest],['SOURCES.txt',65536],['LICENSE.txt',65536],
  ...['live','content','phishunt','bcb'].map(id=>[id+'.json',linkLimits[id]+64])
])
function check(ok){
  if(!ok)throw Error('Estrutura inválida no canal de links.')
}
function sha(value){
  check(typeof value==='string'&&/^[a-f0-9]{40}$/.test(value))
  return value
}
// Identificador de objeto Git para comparar bytes e reutilizar blobs.
// O emissor valida as assinaturas dos índices separadamente.
function blobId(bytes){
  return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')
}
async function bounded(response,limit){
  const size=response.headers.get('content-length')
  if(size!==null&&Number(size)>limit){
    await response.body?.cancel()
    throw Error()
  }
  let length=0
  const chunks=[]
  for await(const chunk of response.body){
    length+=chunk.byteLength
    check(length<=limit)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks,length)
}
function parse(text){
  try{return JSON.parse(text)}catch{throw Error('JSON inválido no canal de links.')}
}
function transport(token,request){
  check(typeof token==='string'&&/^[!-~]+$/.test(token))
  return async (path,body,{method=body?'POST':'GET',rawSize=0}={})=>{
    const headers={
      Accept:rawSize?'application/vnd.github.raw+json':'application/vnd.github+json',
      Authorization:'Bearer '+token,'X-GitHub-Api-Version':'2026-03-10'
    }
    if(body)headers['Content-Type']='application/json'
    const signal=AbortSignal.timeout(30000)
    try{
      const response=await request(root+path,{
        method,headers,signal,redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',
        cache:'no-store',body:body?JSON.stringify(body):undefined
      })
      check(!response.redirected)
      if(response.status!==(method==='POST'?201:200)){
        await response.body?.cancel()
        if(response.status===404&&path==='ref/'+branch)return undefined
        throw Error()
      }
      const bytes=await bounded(response,rawSize||65536)
      return rawSize?bytes:parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
    }catch{
      // Nunca reproduzir corpo, URLs de resposta, cabeçalhos ou erros do transporte.
      throw Error('Falha na comunicação com o canal de links.')
    }
  }
}
function target(value){
  check(value?.ref===ref&&value.object?.type==='commit')
  return sha(value.object.sha)
}
async function current(api){
  const value=await api('ref/'+branch)
  return value===undefined?null:target(value)
}
async function unchanged(api,head){
  if(await current(api)!==head)throw Error('O canal mudou durante a coleta. Refaça a leitura.')
}
function checkNames(names){
  check(names.length>required.length&&names.length<=limits.size&&
    new Set(names).size===names.length&&names.every(name=>limits.has(name))&&
    required.every(name=>names.includes(name)))
}
async function inventory(api,head){
  const commit=await api('commits/'+head)
  check(commit?.sha===head&&Array.isArray(commit.parents)&&commit.parents.length<=1)
  const tree=sha(commit.tree?.sha)
  const result=await api('trees/'+tree)
  check(result?.sha===tree&&result.truncated===false&&Array.isArray(result.tree))
  checkNames(result.tree.map(entry=>entry?.path))
  for(const entry of result.tree){
    check(entry.type==='blob'&&entry.mode==='100644'&&Number.isSafeInteger(entry.size)&&
      entry.size>0&&entry.size<=limits.get(entry.path))
    sha(entry.sha)
  }
  return result.tree
}
function validate(files){
  const names=Object.keys(files)
  checkNames(names)
  for(const name of names){
    const text=files[name]
    check(typeof text==='string'&&Buffer.byteLength(text)<=limits.get(name)&&
      text.trim()&&!text.includes('\0')&&text.isWellFormed())
    if(required.includes(name))continue
    // JSON.parse sozinho aceitaria duas chaves "data" e descartaria a primeira.
    const packet=parse(text)
    check(exactFields(packet,['data'])&&typeof packet.data==='string'&&packet.data.length>0&&
      packet.data.length<=linkLimits[name.slice(0,-5)]&&
      Buffer.from(packet.data,'base64').toString('base64')===packet.data&&
      text.replace(/\s+/g,'')===JSON.stringify(packet))
  }
  const manifest=parse(files['manifest.json'])
  check(exactFields(manifest,['format','entries','signature'])&&manifest.format===linkFormat&&
    Array.isArray(manifest.entries)&&manifest.entries.length===names.length-required.length)
  const ids=new Set(manifest.entries.map(entry=>entry?.id))
  check(ids.size===manifest.entries.length&&
    names.filter(name=>!required.includes(name)).every(name=>ids.has(name.slice(0,-5))))
}

export async function readChannel(token,request=fetch){
  const api=transport(token,request)
  const head=await current(api)
  const files={}
  if(head!==null){
    // Toda a leitura usa objetos imutáveis do mesmo commit.
    for(const entry of await inventory(api,head)){
      const bytes=await api('blobs/'+entry.sha,undefined,{rawSize:entry.size})
      check(bytes.length===entry.size&&blobId(bytes)===entry.sha)
      try{
        files[entry.path]=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)
      }catch{throw Error('Texto inválido no canal de links.')}
    }
    validate(files)
  }
  return {head,files}
}

export async function publishChannel(token,head,files,request=fetch){
  const api=transport(token,request)
  if(head!==null)sha(head)
  const snapshot={...files}
  validate(snapshot)
  await unchanged(api,head)
  const previous=head===null?[]:await inventory(api,head)
  check(previous.every(entry=>Object.hasOwn(snapshot,entry.path)))
  const known=new Set(previous.map(entry=>entry.sha))
  const tree=Object.entries(snapshot).map(([path,text])=>({
    path,mode:'100644',type:'blob',sha:blobId(Buffer.from(text))
  }))
  if(previous.length===tree.length&&tree.every(item=>
    previous.some(old=>old.path===item.path&&old.sha===item.sha))){
    await unchanged(api,head)
    return head
  }
  for(const item of tree){
    if(known.has(item.sha))continue
    const blob=await api('blobs',{content:snapshot[item.path],encoding:'utf-8'})
    check(blob?.sha===item.sha)
    known.add(item.sha)
  }
  // Sem base_tree, a árvore contém exclusivamente os arquivos validados.
  const created=await api('trees',{tree})
  const commit=await api('commits',{
    message:'Atualizar bases assinadas do Redact',tree:sha(created?.sha),
    parents:head===null?[]:[head],author:bot,committer:bot
  })
  const next=sha(commit?.sha)
  await unchanged(api,head)
  const updated=head===null
    ?await api('refs',{ref,sha:next})
    :await api(ref,{sha:next,force:false},{method:'PATCH'})
  check(target(updated)===next)
  return next
}
