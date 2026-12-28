import {createHash,randomUUID} from 'node:crypto'
import {existsSync,lstatSync,mkdirSync,readFileSync,realpathSync,renameSync,unlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const repo='bartblaze/Yara-rules'
const api='https://api.github.com/repos/'+repo
const releases='https://github.com/'+repo+'/releases'
const pinned={
  revision:'f7ef33949d1dba0c35bbf52ca45aa9ce3ddb6f72',releaseDate:'2026-12-27',tag:'rules-52169879505',
  sha256:'5b51004a4b5070cea4da3d190d3e64bc340cf642926dc8a0d4d5c578eb01d31c',size:170142
}
const licenseHash='a90123cce1ab170abaa97396f6a0b8a8c8d061f1e774f2a7eb2a421925fb5a0e'
const readmeHash='12ad3b07561dc1fcb752f67b99c8844bedd13babe8e236436e9097cc6aa05509'
const local=join(realpathSync(fileURLToPath(new URL('../',import.meta.url))),'.local')
const cache=join(local,'bart')
const maxSize=1024*1024
export const digest=data=>createHash('sha256').update(data).digest('hex')
const decode=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes)

function cachedPath(name){
  for(const dir of [local,cache]){
    mkdirSync(dir,{recursive:true,mode:0o700})
    if(!lstatSync(dir).isDirectory()||realpathSync(dir)!==dir)throw Error('Use um diretório local sem atalhos.')
  }
  const path=join(cache,name),stat=lstatSync(path,{throwIfNoEntry:false})
  if(stat&&(!stat.isFile()||stat.nlink!==1||realpathSync(path)!==path))throw Error('Entrada de cache não regular.')
  return path
}

function store(name,data){
  const file=cachedPath(name),tmp=join(cache,randomUUID()+'.tmp')
  writeFileSync(tmp,data,{flag:'wx',mode:0o600})
  try{renameSync(tmp,file)}finally{if(existsSync(tmp))unlinkSync(tmp)}
}
export function saveCatalog(data){store('catalogo.json',JSON.stringify(data))}

async function get(url,limit,asset=false){
  const options={credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(30000)}
  let response=await fetch(url,options)
  if(asset&&response.status===302){
    const target=new URL(response.headers.get('location'))
    await response.body?.cancel()
    if(target.origin!=='https://release-assets.githubusercontent.com'||target.username||target.password){
      throw Error('Destino de download não permitido.')
    }
    response=await fetch(target,options)
  }
  if(!response.ok||!response.body)throw Error('Fonte oficial indisponível. HTTP '+response.status+'.')
  const chunks=[]
  let size=0
  for await(const chunk of response.body){
    size+=chunk.length
    if(size>limit)throw Error('Download excedeu o limite local.')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks,size)
}
const json=async path=>JSON.parse(decode(await get(api+path,256*1024)))
const assetUrl=tag=>releases+'/download/'+tag+'/rules.yar'

export function releaseInfo(data){
  const {tag_name:tag,target_commitish:revision,published_at:date}=data
  if(typeof tag!=='string'||typeof revision!=='string'||typeof date!=='string'||!Array.isArray(data.assets)){
    throw Error('Metadados da publicação inválidos.')
  }
  const assets=data.assets.filter(a=>a.name==='rules.yar')
  const [a]=assets
  if(data.draft!==false||data.prerelease!==false||data.author?.login!=='github-actions[bot]'||
    data.html_url!==releases+'/tag/'+tag||!/^rules-\d{8,16}$/.test(tag)||!/^[a-f0-9]{40}$/.test(revision)||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(date)||!Number.isFinite(Date.parse(date))||
    date.slice(0,10)<pinned.releaseDate||new Date(date).toISOString().slice(0,19)!==date.slice(0,19)||
    assets.length!==1||a.state!=='uploaded'||a.uploader?.login!=='github-actions[bot]'||
    a.browser_download_url!==assetUrl(tag)||typeof a.digest!=='string'||!/^sha256:[a-f0-9]{64}$/.test(a.digest)||
    !Number.isSafeInteger(a.size)||a.size<=0||a.size>maxSize)throw Error('Metadados da publicação inválidos.')
  const sha256=a.digest.slice(7)
  if(tag===pinned.tag&&(revision!==pinned.revision||date.slice(0,10)!==pinned.releaseDate)||
    revision===pinned.revision&&(sha256!==pinned.sha256||a.size!==pinned.size))throw Error('Conteúdo de referência alterado.')
  return {revision,releaseDate:date.slice(0,10),tag,sha256,size:a.size}
}

async function latest(){
  const info=releaseInfo(await json('/releases/latest'))
  const tag=await json('/git/ref/tags/'+info.tag)
  const commit=await json('/commits/'+info.revision)
  if(tag.object?.type!=='commit'||tag.object?.sha!==info.revision||commit.sha!==info.revision||
    commit.commit?.verification?.verified!==true)throw Error('Revisão ou verificação do commit inesperada.')
  return info
}

async function checked(name,url,hash,limit,refresh){
  const file=cachedPath(name)
  let bytes
  if(!refresh&&existsSync(file)){
    if(lstatSync(file).size>limit)throw Error('Cache Bartblaze fora do limite.')
    bytes=readFileSync(file)
  }else{
    bytes=await get(url,limit,name.endsWith('.yar'))
  }
  if(digest(bytes)!==hash)throw Error('Integridade ou termos de '+name+' alterados. Exige revisão.')
  const text=decode(bytes)
  if(refresh||!existsSync(file))store(name,bytes)
  return text
}

export async function officialBart(refresh){
  const {revision,releaseDate,tag,sha256,size}=refresh?await latest():pinned
  const raw='https://raw.githubusercontent.com/'+repo+'/'+revision+'/'
  const license=await checked('LICENSE',raw+'LICENSE',licenseHash,8192,refresh)
  await checked('README.md',raw+'README.md',readmeHash,32768,refresh)
  const name=sha256===pinned.sha256?'rules.yar':sha256+'.yar'
  const text=await checked(name,assetUrl(tag),sha256,size,refresh)
  if(Buffer.byteLength(text)!==size)throw Error('Tamanho da publicação divergente.')
  return {revision,releaseDate,text,license,url:releases+'/tag/'+tag}
}
