// Curadoria local de assinaturas públicas. Nenhum programa remoto é executado.
import {gunzipSync} from 'node:zlib'
import {runtime,engineGzip} from '../public/assets/yara-x/engine.js'
import {repoUrl,officialSource,saveCatalog} from './fontes-origem.mjs'

function metadata(meta,field){
  const found=[...meta.matchAll(new RegExp('^\\s*'+field+'\\s*=\\s*"([^"\\n]+)"\\s*$','gm'))]
  if(found.length!==1)throw Error('Metadado ausente ou duplicado. Revisão manual necessária.')
  return found[0][1]
}

// A edição de referência só tem regras públicas, sem dependências entre
// identificadores. Uma mudança de formato, atribuição ou permissão interrompe
// a preparação. Nenhum texto de fornecedor é interpretado como HTML ou JS.
export function curate(files){
  const statements=[],rules=[],ids=new Set(),bodies=new Set()
  const imports=new Set()
  if(!files.get('README.md')?.includes('This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.')){
    throw Error('Termos da documentação alterados. Exige revisão.')
  }
  for(const [path,raw] of files){
    if(!path.endsWith('.yara'))continue
    const category=path.split('/')[1]
    const certificate=category==='certificate'
    let text=raw.replaceAll('\r\n','\n')
    if(/[^\x20-\x7e\n\t]/.test(text)||/SPDX|copyright|licen[cs]e\b|<(?:\/)?script\b/i.test(text)){
      throw Error('Termos ou conteúdo inesperados no arquivo de regras. Exige revisão.')
    }
    text=text.replace(/^import "(pe|elf)"[ \t]*$/gm,(_,name)=>{imports.add(name);return ''}).trim()
    if(certificate&&text.startsWith('/*')){
      const end=text.indexOf('*/')
      if(end<0)throw Error('Comentário de origem truncado.')
      statements.push(text.slice(0,end+2))
      text=text.slice(end+2).trim()
    }
    const syntax=text.replace(/"(?:[^"\\\n]|\\.)*"/g,'""')
    if(!text.startsWith('rule ')||/\b(?:include|import|global|private)\b|\/\*/.test(syntax)){
      throw Error('Diretiva inesperada. Revisar a fonte antes de distribuir.')
    }
    for(const block of text.split(/(?=^rule\s+)/m)){
      const entry=block.trim()
      const head=/^rule\s+([A-Za-z_][A-Za-z0-9_]{0,127})\b(?:\s*:\s*tc_detection\s+malicious)?\s*\{\s*meta:\s*/.exec(entry)
      if(!head||!entry.endsWith('\n}')||entry.match(/^}/gm)?.length!==1||entry.match(/\bcondition:/g)?.length!==1){
        throw Error('Estrutura de regra inesperada.')
      }
      const id=head[1]
      const start=entry.indexOf(certificate?'condition:':'strings:')
      if(start<head[0].length||ids.has(id)||Object.hasOwn(Object.prototype,id))throw Error('Regra inconsistente ou nome duplicado.')
      const meta=entry.slice(head[0].length,start)
      if(metadata(meta,'author')!=='ReversingLabs'||metadata(meta,'source')!=='ReversingLabs'||
        metadata(meta,'status')!=='RELEASED'||metadata(meta,'sharing')!=='TLP:WHITE'||
        metadata(meta,'category')!==(certificate?'INFO':category==='exploit'?'EXPLOIT':'MALWARE')){
        throw Error('Atribuição, categoria ou permissão de compartilhamento alterada.')
      }
      const title=certificate?'Certificado de assinatura sinalizado':metadata(meta,'tc_detection_name')
      if(!/^[A-Za-z0-9._ -]{1,80}$/.test(title))throw Error('Nome de classificação inválido.')
      const condition=entry.slice(entry.indexOf('condition:'))
      if(!/^condition:\s*(?:uint16\(0\) == 0x5A4D|uint32\(0\) == 0x464C457F) and\b/.test(condition)){
        throw Error('Novo formato de arquivo alvo. Verifique os filtros antes de distribuir.')
      }
      // Migração recomendada pelo YARA-X 1.25.0. Somente nas expressões de
      // contagem do módulo PE, sem alterar os padrões ou as comparações.
      const migrated=condition
        .replaceAll('(0..pe.number_of_signatures)','(0..pe.signatures.len())')
        .replaceAll('pe.number_of_signatures > 0','pe.signatures.len() > 0')
      const source=entry.slice(0,-condition.length)+migrated
      const body=source.slice(start).replace(/[ \t]+$/gm,'')
      if(bodies.has(body))throw Error('Detectores com corpo repetido. Revisar antes de publicar.')
      ids.add(id)
      bodies.add(body)
      statements.push(source)
      rules.push({id,title,category,origin:'ReversingLabs',path})
    }
  }
  if(rules.length<1001||rules.length>3000)throw Error('Contagem fora do intervalo de revisão.')
  const declarations=[...imports].sort().map(name=>'import "'+name+'"')
  return {source:[...declarations,...statements].join('\n\n')+'\n',rules}
}

function probePE(){
  const sample=new Uint8Array(1024)
  const view=new DataView(sample.buffer)
  const u16=(off,value)=>view.setUint16(off,value,true)
  const u32=(off,value)=>view.setUint32(off,value,true)
  // Metadados mínimos de uma imagem PE sem código, entrada ou assinatura.
  u16(0,0x5a4d)
  u32(60,128)
  u16(128,0x4550)
  u16(132,0x14c)
  u16(134,1)
  u16(148,224)
  u16(152,0x10b)
  u32(184,4096)
  u32(188,512)
  u32(208,8192)
  u32(212,512)
  u32(244,16)
  sample.set(new TextEncoder().encode('.rdata'),376)
  u32(384,512)
  u32(388,4096)
  u32(392,512)
  u32(396,512)
  u32(412,0x40000040)
  return sample
}

// O próprio módulo WebAssembly distribuído valida todas as regras em conjunto.
export function validateCatalog(source){
  const {initSync,Compiler}=runtime()
  initSync({module:gunzipSync(Buffer.from(engineGzip,'base64'))})
  const pe=probePE()
  const text=new TextEncoder().encode('Texto sintético e inerte para verificação local.')
  function verify(code,control){
    const compiler=new Compiler()
    let compiled,scanner
    try{
      compiler.addSource(code)
      if(compiler.errors.length)throw Error('Erro na compilação do catálogo.')
      const warnings=compiler.warnings
      if(warnings.some(w=>!w.startsWith('warning[duplicate_pattern_value]:'))){
        throw Error('Aviso de compilação exige revisão das assinaturas.')
      }
      compiled=compiler.build()
      scanner=compiled.scanner()
      scanner.setMaxMatchesPerPattern(1)
      scanner.setTimeoutMs(6500)
      for(const bytes of [text,pe]){
        const result=scanner.scan(bytes)
        const shouldMatch=control&&bytes===pe
        if(!result.valid||result.matches.length!==Number(shouldMatch)||
          (shouldMatch&&result.matches[0].identifier!=='SondaPE'))throw Error('Falha de validação no motor local.')
      }
      return warnings.length
    }finally{
      scanner?.free()
      compiled?.free()
      compiler.free()
    }
  }
  verify('import "pe"\nrule SondaPE { condition: pe.is_pe and pe.signatures.len() == 0 }',true)
  return verify(source,false)
}

export async function buildCatalog({refresh=false}={}){
  const {files,revision,sourceDate}=await officialSource(refresh)
  const {source,rules}=curate(files)
  const warnings=validateCatalog(source)
  if(import.meta.main)console.log('Motor Wasm validado. '+warnings+' avisos de padrões repetidos dentro de regras.')
  return {source,rules,revision,sourceDate,license:files.get('LICENSE'),url:repoUrl+'/tree/'+revision}
}

if(import.meta.main){
  try{
    if(process.argv.length>3||process.argv[2]&&process.argv[2]!=='--refresh')throw Error('Uso: node regras/fontes.mjs [--refresh]')
    const catalog=await buildCatalog({refresh:process.argv[2]==='--refresh'})
    saveCatalog(catalog)
    const count=catalog.rules.filter(r=>r.category==='certificate').length
    console.log('ReversingLabs '+catalog.revision+' · '+catalog.sourceDate+' · '+catalog.rules.length+' regras, incluindo '+count+' indicadores de certificados.')
    console.log('Catálogo de trabalho em .local/fontes/catalogo.json. Nada publicado.')
  }catch(e){
    console.error('Preparação interrompida. '+String(e.message||'Fonte recusada.').split('\n')[0].slice(0,140))
    process.exitCode=1
  }
}
