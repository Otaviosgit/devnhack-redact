// Geração determinística em manutenção. Não recebe nem consulta arquivos pessoais.
import {createHash} from 'node:crypto'
import {ownRules,notices} from '../public/core/catalog.js'

const digest=value=>createHash('sha256').update(value).digest('hex')
const order=(a,b)=>a<b?-1:a>b?1:0
const day=86400000

export function reversingLabs(data){
  const {revision,sourceDate,url,license}=data
  const [preamble,...blocks]=data.source.split(/(?=^rule )/m)
  const imports=[...preamble.matchAll(/^import "(\w+)"/gm)].map(m=>m[1])
  if(blocks.length!==data.rules.length)throw Error('Estrutura inesperada da ReversingLabs.')
  return {revision,sourceDate,sources:[{origin:'ReversingLabs',revision,sourceDate,url,license,licenseName:'MIT'}],
    rules:data.rules.map((item,i)=>({...item,source:blocks[i].trim(),imports,author:item.origin,modified:'',priority:100}))}
}

// Ignora nomes, tags e metadados. Mantém literais, regexes e operadores intactos.
// É uma comparação conservadora, sem presumir equivalência lógica.
export function bodyHash(source){
  const start=source.search(/^\s*(?:strings|condition)\s*:/m)
  if(start<0)throw Error('Bloco YARA sem corpo reconhecível.')
  return digest(source.slice(start).split('\n').map(line=>line.trim()).filter(Boolean).join('\n'))
}

function rank(item,reference){
  const age=item.modified?Math.max(0,(reference-Date.parse(item.modified))/day):3650
  const freshness=20*Math.max(0,1-age/1095)
  const size=Math.min(18,item.source.length/512)
  const expensive=item.imports.some(m=>['dotnet','hash','math'].includes(m))?6:0
  if(!Number.isFinite(item.priority)||item.priority<1||item.priority>100)throw Error('Prioridade inválida.')
  return item.priority+freshness-size-expensive
}
function assignModes(rules,sourceDate){
  const reference=Date.parse(sourceDate)
  const ranked=[]
  let selected=ownRules.length
  for(const item of rules){
    item.mode='deep'
    if(item.origin==='ReversingLabs'){item.mode='essential';selected++;continue}
    if(item.category!=='tool')ranked.push({item,score:rank(item,reference)})
  }
  ranked.sort((a,b)=>b.score-a.score||order(b.item.modified,a.item.modified)||order(a.item.id,b.item.id))
  for(const [mode,budget] of [['essential',1600],['advanced',3600]]){
    // Reserva espaço para origens menores, depois completa por prioridade.
    const remaining=ranked.filter(({item})=>item.mode==='deep')
    const names=new Set(remaining.map(({item})=>item.origin))
    const quota=Math.max(1,Math.floor((budget-selected)/(names.size||1)/3))
    // Evita concentrar a faixa em uma única coleção. É um teto flexível
    // para não perder espaço quando sobrarem poucas origens elegíveis.
    const cap=Math.ceil((budget-selected)/3)
    const taken=new Map()
    for(const limit of [quota,cap,Infinity]){
      for(const {item} of remaining){
        if(selected>=budget)break
        const n=taken.get(item.origin)||0
        if(item.mode!=='deep'||n>=limit)continue
        item.mode=mode
        selected++
        taken.set(item.origin,n+1)
      }
    }
  }
}

export function mergeCatalogs(rl,bart,forge){
  const sources=[],rules=[],ids=new Set(ownRules.map(r=>r.id)),bodies=new Set()
  for(const [part,channel] of [[reversingLabs(rl),'ReversingLabs'],[bart,'Bartblaze'],[forge,'YARA Forge']]){
    for(const source of part.sources){
      sources.push({...source,channel,release:part.revision})
    }
    for(const item of part.rules){
      const hash=bodyHash(item.source)
      if(ids.has(item.id)||bodies.has(hash))continue
      ids.add(item.id)
      bodies.add(hash)
      rules.push({...item})
    }
  }
  const sourceDate=sources.map(s=>s.sourceDate).sort().at(-1)
  assignModes(rules,sourceDate)
  const revision=digest(JSON.stringify(sources.map(s=>[s.origin,s.revision,s.release]))).slice(0,40)
  return {revision,sourceDate,sources,rules,license:notices(sources)}
}

export async function assemble({refresh=false}={}){
  const {buildCatalog}=await import('./fontes.mjs')
  const {buildBart}=await import('./bart.mjs')
  const {buildForge}=await import('./forge.mjs')
  // Ordem deliberada para limitar o uso de memória durante a compilação.
  const rl=await buildCatalog({refresh})
  const bart=await buildBart({refresh})
  const forge=await buildForge({refresh})
  return mergeCatalogs(rl,bart,forge)
}
