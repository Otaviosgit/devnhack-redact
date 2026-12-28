import {rulesSource,ruleFindings} from './yara-rules.js'

// Formato 1. A chave que ancora a verificação acompanha o aplicativo, nunca
// é aceita por uma mensagem de atualização. Os bytes assinados são estáveis.
export function signedBytes(pack){
  return new TextEncoder().encode(JSON.stringify([
    'devnhack-redact/rules/v1',pack.serial,pack.issued,pack.revision,pack.count,pack.sha256,
    ...(pack.appVersion===undefined?[]:[pack.appVersion])
  ]))
}
export const categories={
  certificate:'Certificados sinalizados',backdoor:'Acesso oculto',downloader:'Downloads maliciosos',
  exploit:'Exploração de falhas',infostealer:'Roubo de informações',pua:'Aplicativos indesejados',
  ransomware:'Sequestro de dados',rootkit:'Ocultação no sistema',trojan:'Cavalos de Troia',virus:'Vírus',
  malware:'Código malicioso',tool:'Ferramentas de uso duplo',redact:'Sinais de risco'
}
export const modes={essential:'Essencial',advanced:'Avançada',deep:'Profunda'}
export const ownRules=Object.keys(ruleFindings).map(id=>({
  id,title:ruleFindings[id].title,category:'redact',origin:'DevnHack',mode:'essential'
}))
function decode(s,max){
  if(typeof s!=='string'||s.length>max||s.length===0)throw Error('Tamanho de pacote inválido.')
  const bin=atob(s)
  const bytes=new Uint8Array(bin.length)
  for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i)
  return bytes
}
export async function verifyHeader(pack,key){
  if(!pack||typeof pack!=='object'||Array.isArray(pack)||
    Object.keys(pack).some(k=>!['serial','issued','revision','count','sha256','signature','payload','appVersion'].includes(k))||
    (pack.appVersion!==undefined&&(typeof pack.appVersion!=='string'||!/^(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){2}$/.test(pack.appVersion)))||
    typeof pack.revision!=='string'||typeof pack.sha256!=='string'||
    !Number.isSafeInteger(pack.serial)||pack.serial<1||!Number.isInteger(pack.count)||pack.count<1001||
    pack.count>12000||!/^[a-f0-9]{40}$/.test(pack.revision)||!/^[a-f0-9]{64}$/.test(pack.sha256)||
    typeof pack.issued!=='string'||new Date(pack.issued).toISOString()!==pack.issued)throw Error('Metadados inválidos.')
  const publicKey=await crypto.subtle.importKey('spki',decode(key,512),{name:'ECDSA',namedCurve:'P-256'},false,['verify'])
  const valid=await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},publicKey,decode(pack.signature,160),signedBytes(pack))
  if(!valid)throw Error('Assinatura inválida.')
}
export async function openCatalog(pack,key){
  await verifyHeader(pack,key)
  const gzip=decode(pack.payload,6*1024*1024)
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',gzip))
  if(Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('')!==pack.sha256)throw Error('Integridade inválida.')
  const stream=new Response(gzip).body.pipeThrough(new DecompressionStream('gzip'))
  const reader=stream.getReader()
  let size=0
  const parts=[]
  try{
    while(true){
      const {done,value}=await reader.read()
      if(done)break
      size+=value.byteLength
      if(size>24*1024*1024){await reader.cancel();throw Error('Pacote excessivo.')}
      parts.push(value)
    }
  }finally{reader.releaseLock()}
  const bytes=new Uint8Array(size)
  let offset=0
  for(const part of parts){bytes.set(part,offset);offset+=part.length}
  const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
  if(data.revision!==pack.revision||!Array.isArray(data.rules)||data.rules.length!==pack.count||
    !Array.isArray(data.sources)||data.sources.length<2||data.sources.length>32||
    !date(data.sourceDate)||data.license!==notices(data.sources))throw Error('Catálogo incompleto.')
  const origins=new Map()
  for(const source of data.sources){
    const {origin,sourceDate,revision,url,licenseName,license,channel,release}=source
    if(!label(origin,100)||origins.has(origin)||origin==='DevnHack'||!label(licenseName,100)||
      !['YARA Forge','Bartblaze','ReversingLabs'].includes(channel)||!label(release,128)||
      (channel==='YARA Forge'&&!/^\d{8}$/.test(release))||!date(sourceDate)||sourceDate>data.sourceDate||!label(revision,128)||!label(url,512)||
      !url.startsWith('https://github.com/')||typeof license!=='string'||!license.trim()||license.length>131072)
      throw Error('Fonte incompleta.')
    origins.set(origin,0)
  }
  const entries=new Map(ownRules.map(item=>[item.id,item]))
  for(const item of data.rules){
    const {id,title,origin,author,path,modified,category,mode,source,imports}=item
    if(!origins.has(origin)||!label(id,256)||entries.has(id)||!label(title,512)||!label(author,2048)||
      !label(path,2048)||(modified!==''&&(!date(modified)||modified>data.sourceDate))||!Object.hasOwn(modes,mode)||
      !Object.hasOwn(categories,category)||category==='redact'||typeof source!=='string'||
      source.length>512*1024||/^\s*rule\s+(\w+)\b/.exec(source)?.[1]!==id||
      /^\s*(?:include|import|(?:global|private)\s+rule)\b/m.test(source)||source.match(/^\s*rule\s+\w+/gm)?.length!==1||
      !Array.isArray(imports)||imports.some(mod=>!['pe','elf','dotnet','hash'].includes(mod)))
      throw Error('Descrição de regra inválida.')
    origins.set(origin,origins.get(origin)+1)
    entries.set(id,item)
  }
  if(!origins.get('ReversingLabs')||[...origins.values()].includes(0))throw Error('Origem sem regras.')
  return {pack,entries,base:rulesSource,sources:data.sources,license:data.license,sourceDate:data.sourceDate}
}
function label(text,max){
  return typeof text==='string'&&text.trim().length>0&&text.length<=max&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(text)
}
function date(text){
  return typeof text==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(text)&&new Date(text).toISOString().slice(0,10)===text
}
export function notices(sources){
  const header=[
    'DevnHack Redact | Regras de terceiros',
    'Créditos individuais, revisões e caminhos acompanham cada regra na base assinada.',
    'A seleção inclui regras normalizadas pelo YARA Forge (https://github.com/YARAHQ/yara-forge).',
    'O Redact seleciona regras, organiza metadados e adapta a sintaxe para YARA-X.',
    'Cada conjunto conserva sua própria licença. As adaptações das regras da Malpedia Signator',
    'permanecem sob CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).'
  ].join('\n')
  return [header,...sources.map(s=>'=== '+s.origin+' · '+s.licenseName+' ===\n\n'+s.license.trim())].join('\n\n')+'\n'
}

// Cada bloco é independente. As importações ficam restritas à seleção em uso.
// Nenhuma identificação do arquivo participa da escolha ou da consulta à base.
export function selectCatalog(active,mode,disabled=[]){
  if(!active)return
  if(!Object.hasOwn(modes,mode))throw Error('Modo de análise desconhecido.')
  const off=new Set(active.sources.map(s=>s.origin).filter(name=>disabled.includes(name)))
  const levels=Object.keys(modes)
  const rank=levels.indexOf(mode)
  const entries=new Map(),modules=new Set(),blocks=[],used=new Set()
  for(const [id,item] of active.entries){
    if(off.has(item.origin)||levels.indexOf(item.mode)>rank)continue
    entries.set(id,item)
    used.add(item.origin)
    if(item.origin==='DevnHack')continue
    for(const mod of item.imports)modules.add(mod)
    blocks.push(item.source)
  }
  const imports=[...modules].sort().map(name=>'import "'+name+'"')
  return {...active,entries,mode,disabled:[...off],used:[...used],extra:[...imports,...blocks].join('\n\n')}
}

export function describeMatch(entry){
  if(entry.category==='redact')return ruleFindings[entry.id]
  const cert=entry.category==='certificate'
  const tool=entry.category==='tool'
  const level=cert||tool||entry.category==='pua'?'warning':'danger'
  const guidance=cert?'Há um sinal de certificado comprometido. Isso não equivale a validar a assinatura digital. Confira o fornecedor e a procedência.':
    tool?'Uma ferramenta de uso legítimo também pode ser usada indevidamente. Confira se esperava encontrá-la.':
    'Evite abrir ou executar. Confirme a origem com o fornecedor e use um antivírus atualizado. Pode haver falso positivo.'
  return {level,title:cert?entry.title:categories[entry.category]+' · '+entry.title,
    detail:guidance+' '+entry.origin+' · '+entry.id+' · Autoria de '+entry.author}
}
