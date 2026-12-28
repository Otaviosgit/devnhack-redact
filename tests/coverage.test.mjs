import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import test from 'node:test'
import {inspectDownload} from '../public/core/download.js'
import {inspectZip} from '../public/core/zip-review.js'

// Dados inertes em memória. O retorno simulado do motor permite separar a
// cobertura da triagem de formato do resultado das regras.
const MiB=1024*1024
const complete=()=>({state:'complete',count:1,findings:[]})
const inspect=(bytes,name,scanRules=complete)=>inspectDownload(new File([bytes],name),{scanRules})
function limits(report){
  const omitted=report.findings.filter(f=>f.partial)
  assert.ok(omitted.every(f=>f.level==='limit'&&f.partial===true))
  assert.equal(report.partial,omitted.length>0)
  return omitted.map(f=>f.title).join('\n')
}

test('Cobertura e risco são independentes, inclusive com a ressalva geral do PDF',async()=>{
  const text=await inspectDownload(new File(['Texto de teste'],'exemplo.txt'))
  assert.equal(text.partial,false)
  assert.equal(text.yara,undefined)
  const pdf=await inspect('%PDF-1.7\n% Exemplo\n%%EOF\r\n','teste.pdf')
  assert.ok(pdf.findings.some(f=>f.level==='limit'&&/literal/.test(f.title)))
  assert.equal(limits(pdf),'')
  const alert=await inspect('Texto de teste','teste.pdf.js')
  assert.ok(alert.findings.some(f=>f.level==='danger'))
  assert.equal(limits(alert),'')
})

test('PDF truncado, com cabeçalho deslocado ou protegido mantém limites e alertas',async()=>{
  for(const content of ['%PDF-1.7','%PDF-1.7\n%%EOF\n% revisão incompleta','  %PDF-1.7\n%%EOF']){
    const pdf=await inspect(content,'teste.pdf')
    assert.match(limits(pdf),/Estrutura do PDF/)
    assert.ok(pdf.findings.some(f=>f.level==='warning'))
  }
  const pdf=await inspect('%PDF-1.7\n% /Encrypt /OpenAction\n%%EOF','teste.pdf')
  assert.match(limits(pdf),/protegido/)
  assert.ok(pdf.findings.some(f=>f.level==='warning'))
  assert.equal(pdf.yara.state,'complete')
})

// ZIP clássico com entradas vazias e nomes conhecidos, sem documento real.
function archive(names){
  const files=[],index=[]
  let offset=0
  for(const name of names){
    const bytes=Buffer.from(name)
    const local=Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50)
    local.writeUInt16LE(20,4)
    local.writeUInt16LE(bytes.length,26)
    const record=Buffer.alloc(46)
    record.writeUInt32LE(0x02014b50)
    record.writeUInt16LE(20,4)
    local.copy(record,6,4,30)
    record.writeUInt32LE(offset,42)
    files.push(local,bytes)
    index.push(record,bytes)
    offset+=local.length+bytes.length
  }
  const directory=Buffer.concat(index)
  const end=Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(names.length,8)
  end.writeUInt16LE(names.length,10)
  end.writeUInt32LE(directory.length,12)
  end.writeUInt32LE(offset,16)
  return Buffer.concat([...files,directory,end])
}

test('ZIP e Office com índice completo ainda têm conteúdo interno não examinado',async()=>{
  for(const [ext,names] of [
    ['zip',['exemplo-reservado.txt']],
    ['docx',['[Content_Types].xml','word/document.xml']],
    ['xlsx',['[Content_Types].xml','xl/workbook.xml']],
    ['pptx',['[Content_Types].xml','ppt/presentation.xml']]
  ]){
    const bytes=archive(names)
    const index=inspectZip(bytes)
    assert.equal(index.complete,true)
    assert.equal(index.kind,ext)
    const report=await inspect(bytes,'exemplo.'+ext)
    assert.match(limits(report),/Conteúdo interno não extraído/)
    assert.equal(report.yara.state,'complete')
    assert.doesNotMatch(JSON.stringify(report),/exemplo-reservado|Content_Types/)
  }
  const truncated=archive(['exemplo.txt']).subarray(0,-1)
  const index=inspectZip(truncated)
  assert.equal(index.complete,false)
  assert.ok(index.findings.some(f=>f.level==='limit'&&f.partial))
  assert.match(limits(await inspect(truncated,'exemplo.zip')),/Estrutura ZIP/)
})

test('Limite da pesquisa de marcadores não altera o hash integral',async()=>{
  for(const [begin,size,suffix,name] of [['Texto',MiB,'A','teste.txt'],['%PDF-1.7',8*MiB,'%%EOF','teste.pdf']]){
    const content=Buffer.alloc(size,32)
    content.write(begin)
    content.write(suffix,size-suffix.length)
    assert.equal(limits(await inspect(content,name)),'')
    const extra=Buffer.concat([content,Buffer.from('\n')])
    const result=await inspect(extra,name)
    assert.match(limits(result),/Busca parcial/)
    assert.equal(result.hash,createHash('sha256').update(extra).digest('hex'))
  }
})

test('Formato incerto, pacote opaco e falha de hash preservam o motivo da cobertura parcial',async t=>{
  for(const [hex,name,reason] of [
    ['000102','teste.txt',/Tipo não identificado/],
    ['1f8b08','teste.gz',/Pacote não examinado/],
    ['ffd8ff','teste.jpg',/Estrutura da imagem/],
    ['4d5a','teste.exe',/Formato do programa/],
    ['4142','teste',/Sem extensão/],
    ['4142','teste.outra',/fora do catálogo/]
  ])assert.match(limits(await inspect(Buffer.from(hex,'hex'),name)),reason)
  t.mock.method(crypto.subtle,'digest',async()=>{throw Error('falha-ficticia')})
  const report=await inspect('Texto de teste','exemplo.txt')
  assert.equal(report.hash,null)
  assert.match(limits(report),/SHA-256 indisponível/)
  assert.doesNotMatch(JSON.stringify(report),/falha-ficticia/)
})

test('Sem conclusão das regras, preserva a triagem, o hash e o descarte dos bytes',async()=>{
  for(const [scan,state] of [
    [()=>({state:'unsupported'}),'unsupported'],
    [()=>({state:'timeout'}),'timeout'],
    [()=>({state:'failed'}),'failed'],
    [()=>({state:'complete',count:0,findings:[]}),'failed'],
    [()=>({state:'complete',findings:[]}),'failed'],
    [()=>({state:'complete',count:1}),'failed'],
    [()=>null,'failed'],
    [async()=>{throw Error('detalhe-ficticio')},'failed']
  ]){
    let temporary
    const report=await inspect('Exemplo','teste.pdf.js',bytes=>{temporary=bytes;return scan()})
    assert.ok(temporary.every(byte=>byte===0))
    assert.equal(report.hash,createHash('sha256').update('Exemplo').digest('hex'))
    assert.ok(report.findings.some(f=>f.level==='danger'))
    assert.match(limits(report),/YARA-X sem conclusão/)
    assert.deepEqual(report.yara,{state,findings:[]})
    assert.doesNotMatch(JSON.stringify(report),/detalhe-ficticio/)
  }
})

test('Cancelar descarta o relatório e uma leitura interrompida nunca revela o erro da origem',async()=>{
  const controller=new AbortController()
  await assert.rejects(inspectDownload(new File(['Exemplo'],'teste.txt'),{
    signal:controller.signal,scanRules(){controller.abort();throw Error('falha-ficticia')}
  }),{name:'AbortError'})
  const input=new File(['Exemplo'],'teste.txt')
  input.arrayBuffer=async()=>{throw Error('falha-ficticia')}
  await assert.rejects(inspectDownload(input),e=>/interrompida/.test(e.message)&&!/falha-ficticia/.test(e.message))
  input.arrayBuffer=async()=>new ArrayBuffer(3)
  await assert.rejects(inspectDownload(input),/incompleta/)
})

test('Acima do limite, rejeita na web e só calcula o SHA-256 em blocos na edição local',async()=>{
  const block=new Blob([Buffer.alloc(MiB,32)])
  const input=new File([...Array(64).fill(block),'x'],'teste.pdf.js.')
  input.arrayBuffer=()=>assert.fail('Leitura integral inesperada')
  let scans=0
  const options={limit:64*MiB,scanRules(){scans++;return complete()}}
  await assert.rejects(inspectDownload(input,options),/64 MiB/)
  const result=await inspectDownload(input,{...options,desktop:true})
  assert.equal(RegExp.input,'')
  assert.equal(scans,0)
  assert.equal(result.yara.state,'large')
  assert.match(result.hash,/^[a-f0-9]{64}$/)
  assert.match(limits(result),/Acima do limite/)
  assert.ok(result.findings.some(f=>f.level==='danger'))
  assert.doesNotMatch(JSON.stringify(result),/ClamAV/)
})
