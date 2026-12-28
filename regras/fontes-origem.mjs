// Coleta de manutenção. Nenhum módulo deste diretório entra na aplicação.
import {createHash,randomUUID} from 'node:crypto'
import {existsSync,lstatSync,mkdirSync,readFileSync,realpathSync,renameSync,unlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {gunzipSync} from 'node:zlib'

const repo='reversinglabs/reversinglabs-yara-rules'
export const repoUrl='https://github.com/'+repo
const api='https://api.github.com/repos/'+repo
const pinned='e0a0be54aa1e11ccfd6854e4f19e9476f328fd84'
const pinnedDate='2025-11-03'
const expectedContent='33fdbe072477e36f98dc907b673eb083a020cf11e26a280d9276651181f1d924'
const expectedLicense='8ac378a5a6716e1aef984c2ea50cbeb28d9a2f0a871846875245f71a02d023fc'
const pattern=/^yara\/(backdoor|certificate|downloader|exploit|infostealer|pua|ransomware|rootkit|trojan|virus)\/[A-Za-z0-9][A-Za-z0-9._-]{0,94}\.yara$/
const root=realpathSync(fileURLToPath(new URL('../',import.meta.url)))
const local=join(root,'.local'),cache=join(local,'fontes')
const maxTree=2*1024*1024, maxPack=5*1024*1024, maxRaw=20*1024*1024
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const decode=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes)

function prepare(){
  for(const dir of [local,cache]){
    if(!existsSync(dir))mkdirSync(dir,{mode:0o700})
    if(!lstatSync(dir).isDirectory()||realpathSync(dir)!==dir)throw Error('Use um diretório local sem atalhos.')
  }
}
function pathInCache(name){
  if(!/^(?:catalogo\.json|[\da-f]{40}\.(?:tgz|json))$/.test(name))throw Error('Nome de cache inválido.')
  const path=join(cache,name)
  const stat=lstatSync(path,{throwIfNoEntry:false})
  if(stat&&(!stat.isFile()||stat.nlink!==1||realpathSync(path)!==path))throw Error('Entrada de cache não regular.')
  return path
}
function read(name,limit){
  const path=pathInCache(name)
  if(!existsSync(path))return
  if(lstatSync(path).size>limit)throw Error('Cache excedeu o tamanho permitido.')
  return readFileSync(path)
}
function store(name,data){
  const path=pathInCache(name)
  const tmp=join(cache,randomUUID()+'.tmp')
  writeFileSync(tmp,data,{flag:'wx',mode:0o600})
  try{renameSync(tmp,path)}finally{if(existsSync(tmp))unlinkSync(tmp)}
}
export function saveCatalog(data){
  prepare()
  store('catalogo.json',JSON.stringify(data))
}

async function get(url,limit){
  const r=await fetch(url,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(45000)})
  if(!r.ok||!r.body)throw Error('Fonte oficial indisponível. HTTP '+r.status+'.')
  const chunks=[]
  let total=0
  for await(const chunk of r.body){
    total+=chunk.byteLength
    if(total>limit)throw Error('Resposta da fonte acima do limite.')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks,total)
}

// A chave da revisão é um identificador de objeto Git obtido via TLS.
// Não aceitar arquivos executáveis, atalhos, submódulos, árvores truncadas ou
// entradas imprevistas. O manifesto é validado ANTES de solicitar o pacote.
function manifest(bytes,revision){
  const data=JSON.parse(decode(bytes))
  if(data.sha!==revision||data.truncated!==false||!Array.isArray(data.tree)||data.tree.length>6000)throw Error('Árvore de arquivos incompleta ou inesperada.')
  const files=new Map()
  let size=0
  for(const item of data.tree){
    if(item.type==='tree'&&item.mode==='040000'&&/^yara(?:\/[a-z]+)?$/.test(item.path))continue
    if(item.type!=='blob'||item.mode!=='100644'||typeof item.path!=='string'||files.has(item.path)||
      !(item.path==='LICENSE'||item.path==='README.md'||pattern.test(item.path))||
      !/^[a-f0-9]{40}$/.test(item.sha)||!Number.isSafeInteger(item.size)||item.size<1||item.size>3*1024*1024){
      throw Error('A árvore da fonte mudou de formato. Revisão manual necessária.')
    }
    files.set(item.path,{size:item.size,sha:item.sha})
    size+=item.size
  }
  if(size>maxRaw||!files.has('LICENSE')||!files.has('README.md')||files.size<3)throw Error('Manifesto recusado.')
  return files
}

// Lê USTAR diretamente em memória. Não cria nem abre caminhos do arquivo remoto.
// Não interpreta instruções de extensões PAX, atalhos ou atributos de arquivos.
export function checkedFiles(archive,tree,revision){
  const bytes=gunzipSync(archive,{maxOutputLength:maxRaw})
  const entries=new Map()
  const folder='reversinglabs-yara-rules-'+revision+'/'
  let comment=false
  for(let i=0;i<bytes.length;){
    const header=bytes.subarray(i,i+512)
    if(header.length!==512)throw Error('Cabeçalho de pacote truncado.')
    if(header.every(b=>b===0)){
      if(!bytes.subarray(i).every(b=>b===0))throw Error('Dados adicionais após o pacote.')
      break
    }
    const text=(off,n)=>decode(header.subarray(off,off+n)).replace(/\0+$/,'')
    const size=text(124,12)
    if(text(257,6)!=='ustar'||!/^[0-7]{1,11}$/.test(size))throw Error('Cabeçalho desconhecido.')
    const n=parseInt(size,8)
    const prefix=text(345,155),path=(prefix?prefix+'/':'')+text(0,100)
    const type=text(156,1)
    const content=bytes.subarray(i+512,i+512+n)
    if(content.length!==n)throw Error('Arquivo incompleto no pacote.')
    i+=512+Math.ceil(n/512)*512
    if(type==='g'&&!comment&&path==='pax_global_header'&&decode(content)==='52 comment='+revision+'\n'){
      comment=true
      continue
    }
    if(!comment||!path.startsWith(folder))throw Error('Revisão do pacote divergente.')
    const key=path.slice(folder.length)
    if(type==='5'&&!n&&(!key||/^yara\/(?:[a-z]+\/)?$/.test(key)))continue
    const item=tree.get(key)
    if(type!=='0'||!item||entries.has(key)||item.size!==n)throw Error('Pacote divergente do manifesto oficial.')
    // SHA-1 apenas para interoperar com os IDs de objeto Git publicados pela
    // origem. A edição de referência também é conferida com SHA-256.
    const id=createHash('sha1').update('blob '+n+'\0').update(content).digest('hex')
    if(id!==item.sha)throw Error('Conteúdo divergente da revisão identificada.')
    entries.set(key,content)
  }
  if(entries.size!==tree.size||digest(entries.get('LICENSE'))!==expectedLicense)throw Error('Licença alterada ou arquivos ausentes. Exige revisão.')
  const hash=createHash('sha256'),files=new Map()
  for(const key of [...entries.keys()].sort()){
    const entry=entries.get(key)
    hash.update(key+'\0'+digest(entry)+'\n')
    files.set(key,decode(entry))
  }
  if(revision===pinned&&hash.digest('hex')!==expectedContent)throw Error('Conteúdo da revisão de referência divergente.')
  return files
}

export async function officialSource(refresh){
  prepare()
  const current=refresh?JSON.parse(decode(await get(api+'/commits/develop',maxTree))):null
  const revision=refresh?current?.sha:pinned
  const timestamp=refresh?current?.commit?.committer?.date:pinnedDate+'T00:00:00Z'
  if(typeof timestamp!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(timestamp)||
    !Number.isFinite(Date.parse(timestamp))||new Date(timestamp).toISOString()!==timestamp.slice(0,-1)+'.000Z'){
    throw Error('Data de revisão ausente ou inválida.')
  }
  const sourceDate=timestamp.slice(0,10)
  if(revision===pinned&&sourceDate!==pinnedDate)throw Error('Data da revisão de referência divergente.')
  if(typeof revision!=='string'||!/^[0-9a-f]{40}$/.test(revision))throw Error('Revisão da fonte inválida.')
  const index=(!refresh&&read(revision+'.json',maxTree))||await get(api+'/git/trees/'+revision+'?recursive=1',maxTree)
  const tree=manifest(index,revision)
  const pack=read(revision+'.tgz',maxPack)||await get('https://codeload.github.com/'+repo+'/tar.gz/'+revision,maxPack)
  const files=checkedFiles(pack,tree,revision)
  if(refresh||!existsSync(pathInCache(revision+'.json')))store(revision+'.json',index)
  if(!existsSync(pathInCache(revision+'.tgz')))store(revision+'.tgz',pack)
  return {revision,sourceDate,files}
}
