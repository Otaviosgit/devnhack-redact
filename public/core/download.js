// Triagem de bytes em memória. Nenhum carregador de imagens, parser DOM,
// interpretador de documentos ou aplicativo associado participa desta leitura.
import {inspectZip} from './zip-review.js'
import {hashFile} from './large.js'
import {sha256,bytesToHex} from '../assets/sha256/noble.js'

const unit=1024*1024
export const fileLimit = 256 * unit
export function deviceLimit({mobile=false,memory=0}={}){
  if(memory&&memory<=2)return 64*unit
  if(mobile)return (memory&&memory>=6?128:64)*unit
  return memory&&memory<=4?128*unit:fileLimit
}
export const listLimit = 4 * 1024 * 1024
const markerLimit = 8 * 1024 * 1024
const digestPattern = /^[a-f0-9]{64}$/i
const active = new Set(('exe dll scr com pif cpl sys bat cmd msi msp mst ps1 psm1 psd1 vbs vbe wsf wsh js jse mjs cjs hta lnk url chm reg inf scf application appref-ms appx msix jar apk dex app pkg dmg sh bash run command desktop deb rpm py php iso img vhd vhdx').split(' '))
const documents = new Set('pdf doc docm docx xls xlsm xlsx ppt pptm pptx csv txt jpg jpeg gif png webp mp3 mp4 rtf zip gz 7z rar svg html htm'.split(' '))
const office = ['docx','xlsx','pptx','docm','xlsm','pptm']
const zipTypes = [...office,'jar','apk','zip','epub','odt','odp','ods','xpi','vsix']
const rawText = ['txt','log','csv','tsv','md','json','xml','yaml','yml','ini','conf','css','mobileconfig']
const legacy = ['doc','xls','ppt','msi','msp','msg','dot','xlt']
const invisibles = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/
const types = {
  pdf:'Documento PDF',png:'Imagem PNG',jpg:'Imagem JPEG',gif:'Imagem GIF',bmp:'Imagem BMP',webp:'Imagem WebP',
  zip:'Contêiner ZIP',jar:'Pacote Java (JAR)',apk:'Pacote Android (APK)',rar:'Arquivo RAR','7z':'Arquivo 7z',gz:'Arquivo gzip',
  pe:'Binário do Windows (PE)',mz:'Cabeçalho MZ',elf:'Binário ELF',mach:'Binário Mach-O',lnk:'Atalho do Windows',ole:'Contêiner OLE',
  html:'Documento HTML',svg:'Imagem vetorial SVG',rtf:'Documento RTF',text:'Texto aparente',script:'Script de sistema',
  iso:'Imagem de disco ISO',url:'Atalho de internet',unknown:'Não identificado'
}
const signatures = [
  ['png','89504e470d0a1a0a'],['jpg','ffd8ff'],['gif','474946383761'],['gif','474946383961'],
  ['bmp','424d'],['zip','504b0304'],['zip','504b0506'],['zip','504b0708'],['rar','526172211a07'],
  ['7z','377abcaf271c'],['gz','1f8b08'],['elf','7f454c46'],['ole','d0cf11e0a1b11ae1'],
  ['lnk','4c0000000114020000000000c000000000000046'],['mach','feedface'],['mach','feedfacf'],
  ['mach','cefaedfe'],['mach','cffaedfe']
]
const chars = (bytes,start,count)=>String.fromCharCode(...bytes.subarray(start,start+count))
const hex = bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('')
// A cobertura descreve quais verificações puderam ser feitas, separada do
// risco. Uma ressalva geral sobre o método não é uma falha nesta leitura.
const finding = (level,code,title,detail,partial=level==='limit')=>
  partial?{level,code,title,detail,partial:true}:{level,code,title,detail}
const hexHeader = data=>hex(data.subarray(0,24))

function identify(bytes) {
  const header=hexHeader(bytes)
  const prefix=new TextDecoder().decode(bytes.subarray(0,8192)).trimStart()
  const looksText=prefix&&!/[\u0000-\u0008\u000e-\u001f\ufffd]/.test(prefix)
  if(header.startsWith('4d5a')&&(!looksText||bytes.length===2)){
    const at=bytes.length>=64?new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(60,true):0
    return at>=64&&at<=bytes.length-24&&chars(bytes,at,4)==='PE\0\0'?'pe':'mz'
  }
  for(const [type,sig] of signatures)if(header.startsWith(sig)&&!(type==='bmp'&&looksText))return type
  if(chars(bytes,0,4)==='RIFF'&&chars(bytes,8,4)==='WEBP')return 'webp'
  if(chars(bytes,32769,5)==='CD001')return 'iso'
  if(prefix.startsWith('%PDF-')||(!looksText&&chars(bytes,0,1024).includes('%PDF-')))return 'pdf'
  if(prefix.startsWith('#!'))return 'script'
  if(/^\[InternetShortcut\]/i.test(prefix))return 'url'
  if(/^\{\\rtf/i.test(prefix))return 'rtf'
  if(prefix.startsWith('<')){
    const root=/<(!doctype\s+html|html|head|title|script|body|form|svg)\b/i.exec(prefix)?.[1]
    if(root)return root.toLowerCase()==='svg'?'svg':'html'
  }
  if(looksText)return 'text'
  return 'unknown'
}

function inspectName(name,kind,findings) {
  const clean=name.normalize('NFKC').toLowerCase().replace(/[ .]+$/,'')
  const pieces=clean.split('.')
  const ext=pieces.length>1?pieces.pop():''
  const previous=pieces.length>1?pieces.at(-1).trim():''
  const supported=active.has(ext)||documents.has(ext)||rawText.includes(ext)||legacy.includes(ext)||zipTypes.includes(ext)||['bmp','jpe','jfif','svgz','xhtml','tgz'].includes(ext)
  const add=(...args)=>findings.push(finding(...args))
  if(invisibles.test(name)||/[ .]$/.test(name)||/[\u2024\uff0e\ufe52]/.test(name))
    add('danger','file.bidi', 'Nome com caracteres enganosos','A ordem ou o final do nome pode aparecer diferente em outros programas.')
  if(documents.has(previous)&&(active.has(ext)||['html','htm','svg','docm','xlsm','pptm'].includes(ext)))
    add('danger','file.double', 'Extensão dupla','O nome sugere um documento, mas a última extensão permite conteúdo ativo.')
  else if(active.has(ext))add('warning','file.active', 'Extensão que exige cuidado','Este tipo pode instalar programas, executar instruções, montar um disco ou abrir outro destino.')
  else if(!ext)add('limit','file.noext', 'Sem extensão utilizável','Não foi possível comparar o nome com o tipo provável.')
  if(['docm','xlsm','pptm'].includes(ext))add('warning','file.macro', 'Formato com suporte a macros','Não habilite macros a pedido de uma mensagem ou do próprio documento.')

  const expected={
    pe:['exe','dll','scr','cpl','sys','com','ocx','pif'],mz:['exe','dll','scr','com','sys','cpl'],
    jpg:['jpg','jpeg','jpe','jfif'],zip:zipTypes,ole:legacy,html:['html','htm','xhtml','hta'],
    script:['sh','bash','py','run','command','js','mjs','php','ps1'],elf:['so','elf','run','bin'],
    mach:['app','bin','dylib'],gz:['gz','tgz','svgz'],text:rawText
  }
  const extSet=expected[kind]||[kind]
  if(kind!=='unknown'&&ext&&supported&&!extSet.includes(ext)){
    const ambiguous=kind==='text'&&(active.has(ext)||['html','htm','xhtml','svg','rtf'].includes(ext))
    if(!ambiguous)add('danger','file.mismatch', 'Tipo diferente da extensão','O início do arquivo indica outro formato. Pode haver disfarce, renomeação ou dano.')
  }else if(ext&&!supported)add('limit','file.unknownext', 'Extensão fora do catálogo','A compatibilidade do nome com este formato não foi verificada.')
  return ext?(supported?'.'+ext:'Outra'):'Ausente'
}

// Marcadores literais são apenas indícios. Não se interpretam objetos ou fluxos.
function inspectMarkers(bytes,kind,ext,findings,checks) {
  const limit=kind==='pdf'?markerLimit:1024*1024
  const size=Math.min(bytes.length,limit)
  const add=(...args)=>findings.push(finding(...args))
  const start=bytes[0]===239&&bytes[1]===187&&bytes[2]===191?3:0
  const raw=new TextDecoder('windows-1252').decode(bytes.subarray(start,size))
  if(bytes.length>limit)add('limit','file.prefix', 'Busca parcial de marcadores','Somente os primeiros '+limit/(1024*1024)+' MiB foram pesquisados. O SHA-256 cobre o arquivo inteiro quando disponível.')
  if(kind==='pdf'){
    checks.push('Marcadores de ações e anexos do PDF')
    const tail=chars(bytes,Math.max(0,bytes.length-1024),1024)
    const end=/%%EOF[ \t\r\n\f]*$/.test(tail)
    if(!chars(bytes,0,8).startsWith('%PDF-')||!end){
      add('warning','pdf.edges', 'Limites incomuns do PDF','A abertura ou o final não seguem o padrão esperado. O documento pode estar incompleto.')
      add('limit','pdf.partial', 'Estrutura do PDF não confirmada',end
        ?'O cabeçalho não está no início esperado. Só pesquisamos marcadores no conteúdo disponível.'
        :'Falta o marcador de fim no local esperado. A leitura não confirma que o documento chegou inteiro.')
    }
    if(/\/(?:JavaScript|JS|Launch)\b/.test(raw))add('danger','pdf.code', 'Possível código ou ação externa','Há um marcador de JavaScript ou de abertura de aplicativo. Não aceite solicitações de execução.')
    if(/\/(?:OpenAction|AA)\b/.test(raw))add('warning','pdf.automatic', 'Ação automática no PDF','Pode ser apenas uma opção de visualização. A ação não foi interpretada.')
    if(/\/(?:EmbeddedFiles?|Filespec|RichMedia)\b/.test(raw))add('warning','pdf.embedded', 'Possível anexo ou mídia','Não abra arquivos incorporados sem confirmar a procedência.')
    if(/\/(?:URI|GoToR|SubmitForm)\b/.test(raw))add('warning','pdf.external', 'Referência ou formulário externo','Confira o destino por um canal conhecido antes de interagir.')
    if(/\/Encrypt\b/.test(raw))add('limit','pdf.encrypted', 'Indício de PDF protegido','Partes criptografadas não podem ser avaliadas por esta leitura.')
    add('limit','pdf.literal', 'Leitura literal do PDF','Objetos comprimidos, codificados e anexos podem ocultar outros sinais. Texto comum também pode acionar alertas.',false)
  }else if(kind==='rtf'){
    checks.push('Marcadores de objetos do RTF')
    if(/\\(?:object|objdata|objautlink|objupdate)\b/i.test(raw))add('warning','rtf.object', 'Indício de objeto incorporado','O RTF pode conter outro arquivo ou carregar conteúdo externo.')
  }else{
    checks.push('Marcadores de páginas e scripts')
    if(['svg','html'].includes(kind)||['.html','.htm','.xhtml','.svg'].includes(ext))add('warning','web.interactive', 'Formato com conteúdo interativo','Uma página ou um SVG aberto diretamente pode carregar recursos externos ou executar ações.')
    if(/<script\b|\bon(?:load|error|click|mouseover|focus)\s*=|\bjavascript\s*:/i.test(raw))
      add('warning','web.script', 'Marcador de script','Há texto semelhante a instruções de uma página. Pode ser um exemplo de código ou conteúdo ativo.')
    if(/<input\b[^>]{0,512}\btype\s*=\s*["']?password\b/i.test(raw))
      add('danger','web.password', 'Possível pedido de senha','O conteúdo se parece com um formulário de acesso. Entre pelo aplicativo oficial.')
    if(['.csv','.tsv'].includes(ext)){
      checks.push('Inícios de célula com possíveis fórmulas')
      if(/(?:^|[,;\t\r\n]) *(?:" *)?(?:=|[+@-](?:[a-zA-Z(]|[=+-]))/m.test(raw))add('warning','text.formula', 'Possível fórmula de planilha','Algumas células podem ser avaliadas como fórmulas. Confira o conteúdo em um editor de texto simples.')
    }
  }
}

function inspectBytes(bytes,name) {
  let kind=identify(bytes)
  const findings=[],checks=['Nome e extensão','Assinatura de formato nos bytes iniciais']
  const add=(...args)=>findings.push(finding(...args))
  if(kind==='zip'){
    const zip=inspectZip(bytes)
    kind=zip.kind
    findings.push(...zip.findings)
    checks.push((zip.complete?'Diretório ZIP':'Diretório ZIP · leitura parcial')+(zip.count===null?'':' · '+zip.count+' entradas declaradas'))
    add('limit','zip.index', 'Conteúdo interno não extraído','A triagem do ZIP lê índice e cabeçalhos. A ficha pode ler propriedades e relações de documentos Office. Não há varredura individual de anexos e macros.')
  }
  const ext=inspectName(name,kind,findings)
  if(kind==='zip'&&office.includes(ext.slice(1)))add('limit','office.unknown', 'Estrutura Office não confirmada','Não foi possível reconhecer a estrutura esperada para esse documento Office.')
  if(['pe','elf','mach','lnk','script','url'].includes(kind)){
    const concealed=ext==='Outra'||documents.has(ext.slice(1))
    add(concealed?'danger':'warning','file.executable',kind==='lnk'||kind==='url'?'Atalho identificado':'Indício de conteúdo executável',
      'Pode iniciar instruções ou abrir outro destino. Confirme o fornecedor e verifique o arquivo com um antivírus atualizado.')
  }else if(kind==='mz'){
    add('warning','file.mz', 'Possível programa ou arquivo incompleto','Há um prefixo MZ, sem confirmação suficiente de um executável PE.')
    add('limit','file.pe', 'Formato do programa não confirmado','A leitura do cabeçalho não permitiu identificar a estrutura interna.')
  }else if(kind==='unknown')add('limit','file.unknown', 'Tipo não identificado','Os primeiros bytes não correspondem aos formatos reconhecidos. Não foi possível avaliar o conteúdo.')
  else if(kind==='ole')add('limit','file.ole', 'Contêiner de documento ou instalador','Macros, objetos e fluxos internos não foram lidos. Não habilite conteúdo ativo.')
  else if(['7z','gz','rar','iso'].includes(kind))add('limit','file.archive', 'Pacote não examinado por dentro','O conteúdo compactado ou da imagem de disco não foi lido.')
  else if(['png','jpg','webp','bmp','gif'].includes(kind)){
    checks.push('Limite externo do contêiner de imagem')
    const ok=kind==='png'?hex(bytes.subarray(-12))==='0000000049454e44ae426082':
      kind==='jpg'?hex(bytes.subarray(-2))==='ffd9':kind==='gif'?bytes.at(-1)===59:
      bytes.length>=12&&new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(kind==='bmp'?2:4,true)+(kind==='webp'?8:0)===bytes.length
    if(!ok){
      add('warning','image.trailing', 'Final ou tamanho inesperado','A imagem pode estar truncada ou conter dados extras.')
      add('limit','image.partial', 'Estrutura da imagem não confirmada','A estrutura da imagem não foi confirmada. A busca por QR não valida o restante da imagem.')
    }
  }else if(['pdf','html','svg','rtf','text'].includes(kind))inspectMarkers(bytes,kind,ext,findings,checks)
  const type=office.includes(kind)?'Office · '+kind.toUpperCase():types[kind]||'Contêiner ZIP'
  return {type,ext,findings,checks}
}

async function hashBytes(bytes,signal,progress){
  if(bytes.length<=16*unit)return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)))
  const state=sha256.create()
  try{
    for(let i=0;i<bytes.length;i+=2*unit){
      signal?.throwIfAborted()
      const end=Math.min(i+2*unit,bytes.length)
      state.update(bytes.subarray(i,end))
      progress('hash',end/bytes.length)
      if(end<bytes.length)await new Promise(resolve=>setTimeout(resolve,0))
    }
    return bytesToHex(state.digest())
  }finally{state.destroy()}
}

export async function inspectDownload(file,{signal,scanRules,limit=fileLimit,desktop=false,progress=()=>{}}={}) {
  if(!(file instanceof Blob)||!file.size)throw Error('Arquivo vazio ou ilegível. Não foi possível fazer a triagem.')
  if(![64*unit,128*unit,fileLimit].includes(limit))throw Error('Limite de leitura inválido.')
  const max=desktop?1024*unit:limit
  if(file.size>max)throw Error('Limite de '+(desktop?'1 GiB':limit/unit+' MiB')+' por arquivo. Use o antivírus do dispositivo para arquivos maiores.')
  signal?.throwIfAborted()
  let bytes
  try{
    if(file.size>limit){
      const hash=await hashFile(file,{signal,onProgress:fraction=>progress('hash',fraction)})
      const findings=[finding('limit','file.large', 'Acima do limite do navegador','O arquivo excede '+limit/unit+' MiB. Só analisamos o nome e calculamos o SHA-256. O formato e as regras YARA-X ficaram de fora.')]
      const ext=inspectName(String(file.name||''),'unknown',findings)
      return {type:'Formato não examinado',hash,size:file.size,ext,findings,partial:true,checks:['Nome e extensão','SHA-256 de todos os bytes'],yara:{state:'large',findings:[]}}
    }
    progress('read')
    try{
      bytes=new Uint8Array(await file.arrayBuffer())
    }catch{
      signal?.throwIfAborted()
      throw Error('Leitura interrompida. Não foi possível obter os bytes do arquivo.')
    }
    signal?.throwIfAborted()
    if(bytes.length!==file.size)throw Error('Leitura incompleta.')
    const report=inspectBytes(bytes,String(file.name||''))
    signal?.throwIfAborted()
    let hash=null
    try{
      progress('hash',0)
      hash=await hashBytes(bytes,signal,progress)
      report.checks.push('SHA-256 de todos os bytes')
    }catch{
      report.findings.push(finding('limit','hash.missing', 'SHA-256 indisponível','Não foi possível comparar a integridade ou consultar sua lista local.'))
    }
    signal?.throwIfAborted()
    let yara
    if(scanRules){
      // Preserve os indícios e o hash quando apenas o motor de regras falhar.
      // Mensagens internas podem conter dados do arquivo.
      try{yara=await scanRules(bytes,{signal})}catch{}
      signal?.throwIfAborted()
      if(yara?.state!=='complete'||!Number.isSafeInteger(yara.count)||yara.count<1||!Array.isArray(yara.findings)){
        const state=['timeout','unsupported'].includes(yara?.state)?yara.state:'failed'
        const reason=state==='timeout'?'A verificação por regras atingiu o limite de tempo.':
          state==='unsupported'?'Este navegador não oferece os recursos necessários para aplicar as regras.':
          'Não foi possível concluir a verificação por regras neste dispositivo.'
        yara={state,findings:[]}
        report.findings.push(finding('limit','yara.incomplete', 'YARA-X sem conclusão',reason))
      }
    }
    const partial=report.findings.some(f=>f.partial===true)
    return {...report,hash,size:file.size,partial,...(yara&&{yara})}
  }finally{
    if(bytes?.byteLength)bytes.fill(0)
    void /^$/.test('')
  }
}

export function compareDigest(actual,expected) {
  try{
    const value=expected.trim()
    if(!digestPattern.test(value)||!digestPattern.test(actual||''))throw Error('Cole apenas os 64 caracteres hexadecimais do SHA-256.')
    return actual.toLowerCase()===value.toLowerCase()
  }finally{void /^$/.test('')}
}

// Uma lista de bloqueio contém somente identificadores de arquivos inteiros.
// Rejeitar a lista inteira evita dar a impressão de que uma parte inválida foi usada.
export async function readBlocklist(file){
  if(!(file instanceof Blob)||!file.size||file.size>listLimit)throw Error('Use uma lista de texto de até 4 MiB.')
  const hashes=new Set()
  try{
    const source=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
    let start=0
    while(start<source.length){
      const end=source.indexOf('\n',start)
      const line=source.slice(start,end<0?source.length:end).trim()
      start=end<0?source.length:end+1
      if(!line||line.startsWith('#'))continue
      if(!digestPattern.test(line))throw Error()
      hashes.add(line.toLowerCase())
    }
    if(!hashes.size)throw Error()
    return hashes
  }catch{throw Error('Lista inválida. Use texto UTF-8 com um SHA-256 por linha. Nenhuma entrada foi importada.')}
  finally{ /^$/.test('') }
}
