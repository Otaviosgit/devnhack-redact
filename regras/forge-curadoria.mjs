// Apenas para a manutenção local. Extração estrita do formato normalizado do Core.
// Regras e atribuições são dados. Nenhum módulo de terceiros é executado aqui.
import {createHash} from 'node:crypto'

export const sha256=data=>createHash('sha256').update(data).digest('hex')
export function check(test,message){
  if(!test)throw Error('YARA Forge · '+message)
}

const cc='CC BY-SA 4.0',bsd='BSD-2-Clause',drl='DRL-1.1'
const signatorLicense=[
  'Malpedia Signator — Felix Bilstein - yara-signator at cocacoding dot com.',
  'https://github.com/malpedia/signator-rules',
  'Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0).',
  'https://creativecommons.org/licenses/by-sa/4.0/',
  'Conjunto independente. Regras geradas por YARA-Signator, normalizadas pelo YARA Forge e selecionadas, classificadas e empacotadas pelo DevnHack Redact. As adaptações deste conjunto continuam sob CC BY-SA 4.0. Créditos e links de origem constam em cada regra. Sem garantia ou endosso.'
].join('\n')

// SHA-256 dos textos originais após trim. O README do Signator tem campos
// exclusivamente numéricos de data e métricas, normalizados em termsDigest.
// Mudança nos termos exige revisão local antes da nova montagem.
export function termsDigest(policy,text){
  const terms=text.trim()
  return sha256(policy.prefix==='MALPEDIA'
    ?terms.replace(/^(## Latest Release:|[A-Za-z ()/0-9]+:)[\t ]+[0-9.-]+$/gm,'$1 #')
    :terms)
}
export const policies=[
  ['Malpedia Signator','MALPEDIA','malpedia/signator-rules',cc,'README.md','d8df367077f04d59c331932d3027fc95d6c6ddec84bb5d13d27c8574bb1b2327'],
  ['SEKOIA','SEKOIA','SEKOIA-IO/Community',drl,'LICENSE.md','d5f4c36a0528e01cfdd9e4fc60879201d3af49b41c520200643d321fe53da5f9'],
  ['Signature Base','SIGNATURE_BASE','Neo23x0/signature-base',drl,'LICENSE','2bdfcd30c824e4a605e21c2c1b46082c8a6a40f467258bf41fbf68d2fc0564bb'],
  ['ditekSHen','DITEKSHEN','ditekshen/detection',bsd,'LICENSE.txt','d0edf2545ce80b3564023e3e4b8244e63fd9a4f0165d261e8bc151759fd352bb'],
  ['Volexity','VOLEXITY','volexity/threat-intel',bsd,'LICENSE.txt','a9d06ca801ebf8696772a3fd1aaa181de1f13727d6b81ca8011171d64f48eaf2'],
  ['WithSecure','WITHSECURELABS','WithSecureLabs/iocs',bsd,'LICENSE','811515f8723aa4007de2fbb75a364127fdec51cda534b87a7ea8f2fef2f96dd7'],
  ['Mandiant','FIREEYE_RT','mandiant/red_team_tool_countermeasures',bsd,'LICENSE.txt','dce4be0f4ba71f9c13813423c9016d4dcd635bd1bf6caa687920427be67760d4'],
  ['elceef','ELCEEF','elceef/yara-rulz','MIT','LICENSE','9046c5505f7684d975cc01d5bb4209a228dabaca028b746d04ffd536e9b21c98']
].map(([origin,prefix,repo,licenseName,licensePath,digest])=>
  ({origin,prefix,repo,licenseName,licensePath,digest}))

const signatureTerms=new Set([
  'Detection Rule License 1.1 https://github.com/Neo23x0/signature-base/blob/master/LICENSE',
  'Detection Rule License 1.1 https://github.com/SigmaHQ/Detection-Rule-License'
])
function permitted(meta,policy){
  for(const [key,value] of Object.entries(meta)){
    if(/(?:licen[cs]|copyright|rights|attribution)/i.test(key)&&
      !['license','license_url','malpedia_license'].includes(key))return false
    if(/(?:tlp|sharing|classification)/i.test(key)&&!/^(?:tlp:)?(?:white|clear)$/i.test(value))return false
  }
  if(policy.licenseName===cc)return meta.malpedia_license===cc&&meta.malpedia_sharing==='TLP:WHITE'&&
    meta.author==='Felix Bilstein - yara-signator at cocacoding dot com'&&!Object.hasOwn(meta,'license')
  if(Object.hasOwn(meta,'malpedia_license'))return false
  if(policy.prefix==='VOLEXITY')return meta.license==='See license at https://github.com/volexity/threat-intel/blob/main/LICENSE.txt'
  if(!Object.hasOwn(meta,'license'))return true
  return policy.prefix==='SIGNATURE_BASE'&&signatureTerms.has(meta.license)
}

function getCategory(id){
  if(/^(?:FIREEYE_RT_|SIGNATURE_BASE_HKTL_|SEKOIA_(?:Tool|Hacktool)_)|_(?:Hacktools?|Hktl|Tool|Builder|Pentest|Poc)_/i.test(id))return 'tool'
  if(/_(?:Infostealer|Stealer|Credtheft)(?:_|$)/i.test(id))return 'infostealer'
  if(/_(?:Backdoor|Rat|Webshell|Implant)(?:_|$)/i.test(id))return 'backdoor'
  if(/_(?:Ransom|Ransomware|Locker)(?:_|$)/i.test(id))return 'ransomware'
  if(/_(?:Exploit|Expl|Cve)(?:_|$)/i.test(id))return 'exploit'
  if(/_Rootkit(?:_|$)/i.test(id))return 'rootkit'
  if(/_Downloader(?:_|$)/i.test(id))return 'downloader'
  if(/_Trojan(?:_|$)/i.test(id))return 'trojan'
  if(/_(?:Pua|Pup)(?:_|$)/i.test(id))return 'pua'
  return 'malware'
}
function relevant(id,m){
  // Somente sinais aplicáveis a arquivos. Descartar inventário, casos de teste e caça exploratória.
  if(/^(?:DITEKSHEN_INDICATOR_|SIGNATURE_BASE_(?:LOG|EXT|VULN)_|SEKOIA_(?:Tool|Generic)_)|_(?:INFO|INFORMATIONAL|RMM|LOG|TEST|EICAR|BENIGN|HUNTING)(?:_|$)/i.test(id))return false
  if(m.disclaimer||m.category==='hunting'||m.scan_context==='memory'||m.tags==='MEMORY')return false
  return !/\b(?:hunting|informational|legitimate|common tool|signed tool|windows tool|signed software|for testing)\b/i.test(m.description)
}

function metadata(block){
  const meta=Object.create(null)
  for(const line of block.split('\n')){
    if(!line)continue
    const match=/^\t\t([a-zA-Z0-9_]+) = (?:"((?:[^"\\]|\\.)*)"|(-?\d+|false|true))$/.exec(line)
    check(match,'Sintaxe de metadados desconhecida.')
    const [,key,text,scalar]=match
    check(!Object.hasOwn(meta,key)||['hash','version'].includes(key),'Metadado ambíguo.')
    meta[key]=text??scalar
  }
  return meta
}

export function validDate(s){
  return /^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
}
const acceptedModules=['dotnet','hash','pe']
function rule(source,policy,base,date,identities){
  const header=/^rule ([A-Za-z][A-Za-z0-9_]{1,255})(?: : [a-zA-Z0-9_ ]+)?\n\{\n\tmeta:\n/.exec(source)
  check(header&&header[1].startsWith(policy.prefix+'_'),'Identificador incompatível com a origem.')
  const id=header[1],end=source.search(/\n\t(?:strings|condition):\n/)
  check(end>header[0].length&&source.length<=128*1024,'Bloco incompleto ou excessivo.')
  const m=metadata(source.slice(header[0].length,end))
  check(/^[a-f0-9]{64}$/.test(m.logic_hash)&&/^[a-f0-9-]{32,36}$/.test(m.id),'Identidade original ausente.')
  check(!identities.names.has(id)&&!identities.logic.has(m.logic_hash),'Regra ou lógica repetida.')
  identities.names.add(id)
  identities.logic.add(m.logic_hash)
  check(m.source_url?.startsWith(base+'/')&&m.license_url===(policy.licenseName===cc?'N/A':base+'/'+policy.licensePath),'Origem ou licença incoerente.')
  const path=m.source_url.slice(base.length+1)
  check(/^[\w ,()./-]{1,512}\.yara?#L\d+-L\d+$/.test(path)&&!path.split('/').some(p=>!p||p==='.'||p==='..'),'Caminho de origem inválido.')
  if(!permitted(m,policy)||!relevant(id,m)||identities.uuids.has(m.id))return
  const body=source.slice(end)
  // Conservador inclusive para palavras reservadas em literais. Não unir regras,
  // includes, importações, auxiliares private ou condicionantes global.
  if(/\b(?:include|import|private|global|rule)\b|\b[A-Za-z]\w*_PRIVATE\b/.test(body))return
  const digest=sha256(body)
  check(!identities.bodies.has(digest),'Conteúdo repetido.')
  identities.bodies.add(digest)
  const parts=body.split('\n\tcondition:\n')
  check(parts.length===2&&parts[1].endsWith('\n}')&&!/[{}]/.test(parts[1].slice(0,-2)),'Condição inesperada.')
  const imports=acceptedModules.filter(module=>new RegExp('\\b'+module+'\\s*\\.').test(parts[1]))
  const {author,modified}=m,score=Number(m.score),quality=Number(m.quality)
  check(author?.trim()&&author.length<=2048&&!/[\u0000-\u001f\u007f\\]/.test(author)&&validDate(modified)&&modified<=date,'Atribuição ou data inválida.')
  check(Number.isInteger(score)&&score>=0&&score<=100&&Number.isInteger(quality)&&quality>=0&&quality<=100,'Pontuação inválida.')
  if(score<65||quality<70)return
  const category=getCategory(id)
  const priority=Math.max(1,Math.min(100,Math.round((score+quality)/2)
    -Math.min(12,Math.floor((Date.parse(date)-Date.parse(modified))/31557600000)*2)
    -(category==='tool'?25:0)-(/_(?:SUSP|GENERIC)_/i.test(id)?10:0)))
  const title=id.slice(policy.prefix.length+1).replace(/_Auto$/,'').replace(/_+/g,' ').trim()
  check(title,'Nome de regra vazio.')
  identities.uuids.add(m.id)
  return {id,title,category,origin:policy.origin,path,author,modified,source,imports,priority}
}

export function curate(text,revision){
  const sourceDate=revision.slice(0,4)+'-'+revision.slice(4,6)+'-'+revision.slice(6)
  const [preamble,...sections]=text.split('/*\n * YARA Rule Set\n')
  check(validDate(sourceDate)&&preamble.startsWith('/*\n * YARA-Forge YARA Rule Package\n')&&
    preamble.includes('\n * Name: core ')&&preamble.includes('\n * Creation Date: '+sourceDate+'\n')&&
    !/[\u0000\r\u202a-\u202e\u2066-\u2069]/u.test(text),'Cabeçalho, codificação ou data de geração inválida.')
  const imports=preamble.slice(preamble.indexOf('*/')+2).trim().split('\n')
  check(imports.every(line=>acceptedModules.some(name=>line==='import "'+name+'"')),'Módulo desconhecido.')
  const rules=[],sources=[],identities={names:new Set(),logic:new Set(),uuids:new Set(),bodies:new Set()}
  let count=0
  for(const section of sections){
    const end=section.indexOf('\n */\n')
    check(end>0,'Seção truncada.')
    const head=section.slice(0,end)
    const blocks=section.slice(end+5).split('\n}\n')
    check(!blocks.pop().trim()&&Number(head.match(/^\s*\* Number of Rules: (\d+)$/m)?.[1])===blocks.length,'Contagem de seção incompatível.')
    count+=blocks.length
    const repo=head.match(/^ \* Repository: https:\/\/github\.com\/([\w.-]+\/[\w.-]+)(\/?)$/m)
    const policy=policies.find(p=>p.repo===repo?.[1])
    if(!policy)continue
    const commit=head.match(/^ \* Git Commit: ([a-f0-9]{40})$/m)?.[1]
    check(commit&&head.includes('\n * Retrieval Date: '+sourceDate+'\n')&&!sources.some(s=>s.origin===policy.origin),'Revisão ou seção incompatível.')
    const lic=head.split('\n * LICENSE\n * \n * ')
    check(lic.length===2&&(policy.licenseName===cc?lic[1].trim()==='NO LICENSE SET':sha256(lic[1].trim())===policy.digest),'Licença alterada em '+policy.origin+'. Revisão necessária.')
    const url='https://github.com/'+policy.repo+'/blob/'+commit
    const base='https://github.com/'+policy.repo+repo[2]+'/blob/'+commit
    const items=[]
    for(const block of blocks){
      const item=rule(block.trimStart()+'\n}',policy,base,sourceDate,identities)
      if(item)items.push(item)
    }
    check(items.length,'Origem sem regras elegíveis.')
    sources.push({origin:policy.origin,revision:commit,sourceDate:items.map(r=>r.modified).sort().at(-1),
      license:policy.licenseName===cc?signatorLicense:lic[1].trim(),url,licenseName:policy.licenseName})
    rules.push(...items)
  }
  check(Number(preamble.match(/^\s*\* Number of Rules: (\d+)$/m)?.[1])===count&&sources.length===policies.length,'Pacote incompleto.')
  for(const {source} of rules){
    const condition=source.split('\n\tcondition:\n')[1]
    check(!condition.match(/[a-zA-Z_]\w*/g)?.some(token=>identities.names.has(token)),'Referência entre regras.')
  }
  return {revision,sourceDate,rules,sources}
}
