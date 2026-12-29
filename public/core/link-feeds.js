import {sha256,bytesToHex} from '../assets/sha256/noble.js'
import {domainInfo} from './domains.js'

// Destinos fixos. Os parâmetros do BCB limitam os campos a dados públicos
// do cadastro e são sempre idênticos para todos os usuários.
const root='https://raw.githubusercontent.com/phishdestroy/destroylist/main/dns/'
const hour=3600000
export const linkFeeds=Object.freeze([
  Object.freeze({id:'live',title:'Domínios ativos',provider:'PhishDestroy',license:'CC0 1.0',url:root+'active_domains.txt',interval:24*hour,min:10000,max:350000}),
  Object.freeze({id:'content',title:'Conteúdo sinalizado',provider:'PhishDestroy',license:'CC0 1.0',url:root+'content_active.txt',interval:12*hour,min:500,max:180000}),
  Object.freeze({id:'phishunt',title:'Suspeitas recentes',provider:'Phishunt',license:'CC0 1.0',url:'https://raw.githubusercontent.com/0xDanielLopez/phishunt-feed/main/feed.txt',interval:6*hour,min:50,max:50000,limit:4*1024*1024}),
  Object.freeze({id:'bcb',title:'Domínios bancários',provider:'Banco Central do Brasil',license:'ODbL 1.0',url:'https://olinda.bcb.gov.br/olinda/servico/Instituicoes_em_funcionamento/versao/v1/odata/DominiosVerificados?$select=DOMINIO,TIPO_DE_DOMINIO&$format=json',interval:24*hour,min:300,max:6000,limit:2*1024*1024,json:true})
])
const stride=16
const encoder=new TextEncoder()
const digest=bytes=>bytesToHex(sha256(bytes))
const fingerprint=host=>sha256(encoder.encode(host)).subarray(0,stride)
const time=()=>new Promise(done=>setTimeout(done,0))
function encode(bytes){
  let data=''
  for(let i=0;i<bytes.length;i+=12288)data+=btoa(String.fromCharCode(...bytes.subarray(i,i+12288)))
  return data
}
function same(bytes,i,target,j=0){
  for(let n=0;n<stride;n++){
    const diff=bytes[i+n]-target[j+n]
    if(diff)return diff
  }
  return 0
}

export function openLinkIndex(source,entry,now=Date.now()){
  const {id,at,count,br,data,digest:expected}=entry
  if(id!==source.id||!Number.isSafeInteger(at)||at<=0||at>now+300000||
     !Number.isSafeInteger(count)||count<source.min||count>source.max||
     !Number.isSafeInteger(br)||br<0||br>count||typeof data!=='string'||
     (id==='bcb'?data.length>2200000||br!==count:data.length!==4*Math.ceil(count*stride/3)))throw Error('Índice inválido.')
  const raw=atob(data),bytes=new Uint8Array(raw.length)
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
  if(digest(bytes)!==expected)throw Error('Índice inconsistente.')
  if(id==='bcb'){
    const domains=JSON.parse(raw)
    if(!Array.isArray(domains)||domains.length!==count||
      !domains.every((d,i)=>bankName(d)===d&&d&&(!i||domains[i-1]<d)))throw Error('Cadastro bancário inválido.')
    return {id,at,count,br,digest:expected,domains}
  }
  if(bytes.length!==count*stride)throw Error('Índice inconsistente.')
  for(let i=stride;i<bytes.length;i+=stride)if(same(bytes,i-stride,bytes,i)>=0)throw Error('Ordem inválida.')
  return {id,at,count,br,digest:expected,bytes}
}

// Recusar IPs, sufixos isolados, destinos locais, nomes malformados ou sem PSL.
// Sites em plataformas compartilhadas só podem coincidir pelo host exato.
export function linkHost(value){
  if(typeof value!=='string'||value.length>254||!/^[a-z0-9.-]+$/i.test(value))return ''
  const name=value.toLowerCase().replace(/\.$/,'')
  const info=domainInfo(name)
  // O identificador hexadecimal continua proibido para saída. Para comparação
  // local é um rótulo DNS válido, sujeito à mesma PSL e às mesmas restrições.
  return info.host===name&&info.domain&&(info.allowed||info.privateSuffix||info.localOnly)?name:''
}
export function listedHost(index,host){
  const target=fingerprint(host)
  let left=0,right=index.count
  while(left<right){
    const mid=(left+right)>>>1
    const order=same(index.bytes,mid*stride,target)
    if(!order)return true
    if(order<0)left=mid+1
    else right=mid
  }
  return false
}

// A base bancária conserva somente os nomes públicos verificados. Mantê-la
// legível e separada para comparar grafias e exportar a derivação ODbL.
function bankName(name){
  const valid=linkHost(name)
  return valid.endsWith('.br')&&domainInfo(valid).allowed?valid:''
}
function bankData(source,text,previous,now){
  const body=JSON.parse(text)
  if(!Array.isArray(body?.value)||body.value.length>20000||
    Object.keys(body).some(k=>k!=='value'&&k!=='@odata.context'))throw Error('Cadastro incompleto.')
  const names=new Set()
  for(const row of body.value){
    if(!row||Object.keys(row).sort().join(',')!=='DOMINIO,TIPO_DE_DOMINIO')throw Error('Campos inesperados.')
    const type=row.TIPO_DE_DOMINIO
    if(type==='Sem domínio verificado'&&(row.DOMINIO==null||row.DOMINIO===''))continue
    // "intregrante" é a grafia recebida no cadastro de 28/12/2026.
    if(!['Dominio próprio','Domínio próprio','Domínio de intregrante do conglomerado','Domínio de integrante do conglomerado'].includes(type))
      throw Error('Tipo de vínculo desconhecido.')
    const name=bankName(row.DOMINIO?.trim())
    if(!name)throw Error('Domínio bancário inválido.')
    names.add(name)
  }
  const count=names.size
  checkVolume(source,count,previous,now)
  const bytes=encoder.encode(JSON.stringify([...names].sort()))
  return {id:source.id,at:now,count,br:count,data:encode(bytes),digest:digest(bytes)}
}
function suspectHost(line){
  if(!/^https?:\/\/[^/?#\s]+/i.test(line)||/[\s\\\x00-\x1f]/.test(line))return ''
  try{
    const parsed=new URL(line)
    if(parsed.username||parsed.password)return ''
    return linkHost(parsed.hostname)
  }catch{return ''}
}
export function checkVolume(source,count,previous,now){
  // Uma janela móvel de 24 h pode variar mais do que o catálogo acumulado.
  const rolling=source.id==='phishunt'
  if(count<source.min||count>source.max||
    previous&&(previous.id!==source.id||now<previous.at||
      count*100<previous.count*(rolling?20:55)||count>previous.count*(rolling?5:2)))
    throw Object.assign(Error('Mudança de volume ou estrutura recusada.'),{code:'VOLUME'})
}

// Entrada não confiável. O índice de alertas contém os primeiros 128 bits de SHA-256
// por host, em ordem, para comparação binária. Nunca executa conteúdo da fonte.
export async function compileList(source,text,{signal,previous,now=Date.now()}={}){
  if(typeof text!=='string'||text.length>12*1024*1024||!text.trim()||text.includes('\0'))throw Error('Resposta inválida.')
  signal?.throwIfAborted()
  if(source.limit&&text.length>source.limit)throw Object.assign(Error('Fonte acima do limite.'),{code:'SIZE'})
  if(source.id==='bcb')return bankData(source,text,previous,now)
  const urls=source.id==='phishunt'
  const names=new Set()
  let lines=0,bad=0,br=0
  for(let start=0;start<text.length;){
    const sep=text.indexOf('\n',start)
    const line=text.slice(start,sep<0?text.length:sep).trim()
    start=sep<0?text.length:sep+1
    if(++lines>source.max*1.1||line.length>(urls?4096:255))throw Object.assign(Error('Arquivo de alertas fora do limite.'),{code:'SIZE'})
    if(!(lines%3000)){await time();signal?.throwIfAborted()}
    if(!line)continue
    const host=urls?suspectHost(line):linkHost(line)
    if(!host){bad++;continue}
    if(names.has(host)){if(!urls)bad++;continue}
    names.add(host)
    if(host.endsWith('.br'))br++
  }
  if(bad*1000>(names.size+bad)*15)throw Object.assign(Error('Mudança de estrutura recusada.'),{code:'ROWS'})
  const count=names.size
  checkVolume(source,count,previous,now)
  const targets=new Uint8Array(count*stride)
  let i=0
  for(const name of names){
    if(!(i%3000)){await time();signal?.throwIfAborted()}
    targets.set(fingerprint(name),stride*i++)
  }
  names.clear()
  signal?.throwIfAborted()
  const positions=Uint32Array.from({length:count},(_,n)=>n*stride)
  positions.sort((a,b)=>same(targets,a,targets,b))
  const sorted=new Uint8Array(targets.length)
  for(let j=0;j<count;j++)sorted.set(targets.subarray(positions[j],positions[j]+stride),j*stride)
  return {id:source.id,at:now,count,br,data:encode(sorted),digest:digest(sorted)}
}

// O cadastro bancário só contextualiza a análise. Um vínculo nunca apaga
// suspeitas e um domínio ausente não fornece evidência contra o servidor.
export function checkLocalHost(name,indexes,now=Date.now(),selected,similar){
  const host=linkHost(name)
  const sources=linkFeeds.map(f=>{
    const item=indexes.get(f.id)
    const fresh=item&&now>=item.at-300000&&now-item.at<=f.interval*2
    let reference=''
    let state=selected&&!selected.has(f.id)?'disabled':!item?'unavailable':!fresh?'stale':!host?'skipped':'miss'
    if(state==='miss'){
      if(f.id==='bcb'){
        for(const domain of item.domains){
          if(host===domain){reference=domain;break}
          if(domain.length>reference.length&&host.endsWith('.'+domain))reference=domain
        }
        if(reference)state=host===reference?'registered':'subdomain'
        else if(similar){
          reference=similar(host,item.domains)
          if(reference)state='similar'
        }
      }else if(listedHost(item,host))state=f.id==='phishunt'?'suspect':'hit'
    }
    return {id:f.id,title:f.title,provider:f.provider,state,at:item?.at,count:item?.count,reference}
  })
  const hit=sources.some(s=>s.state==='hit')
  const suspect=sources.some(s=>s.state==='suspect')
  const complete=sources.every(s=>!['unavailable','stale','skipped','disabled'].includes(s.state))
  return {sources,eligible:!!host,hit,suspect,complete}
}
