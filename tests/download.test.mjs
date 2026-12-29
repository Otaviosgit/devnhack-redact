import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import test from 'node:test'
import {zipOutputs} from '../public/core/batch.js'
import {inspectDownload, compareDigest, readBlocklist, fileLimit, listLimit} from '../public/core/download.js'

// Assinaturas isoladas, documentos fictícios e texto inerte, sempre em memória.
// Nenhum programa, conteúdo remoto, macro ou amostra de malware é necessário.
const file = (data, name='ficticio.txt', type='application/octet-stream') => new File([data],name,{type})
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const titles = report => report.findings.map(f => f.title).join('\n')
const hasLevel = (report, level) => report.findings.some(f => f.level === level)
const hex = data => Buffer.from(data, 'hex')

test('O SHA-256 cobre todos os bytes e independe de nome e MIME',async()=>{
  const bytes = Buffer.from('Conteúdo fictício com acentuação e fim de linha.\r\n')
  const expected = digest(bytes)
  const a = file(bytes,'amostra.txt','image/png')
  const first = await inspectDownload(a)
  const second = await inspectDownload(file(bytes,'registro.log','text/plain'))
  assert.equal(first.type,'Texto aparente')
  assert.equal(first.size,bytes.length)
  assert.equal(first.hash,expected)
  assert.match(first.checks.join(' '),/SHA-256/)
  assert.equal(second.hash,expected)
  assert.deepEqual(Buffer.from(await a.arrayBuffer()),bytes)
  assert.equal(compareDigest(first.hash, ' '+expected.toUpperCase()+'\n'),true)
  assert.notEqual(RegExp.input,first.hash)
  assert.equal(compareDigest(first.hash,digest('outra entrada')),false)
  for (const value of ['',expected.slice(1),expected+'a',expected+' arquivo.txt','z'.repeat(64)]) {
    assert.throws(()=>compareDigest(expected,value),/64 caracteres/)
  }
  assert.throws(()=>compareDigest(null,expected),/64 caracteres/)
})

test('A lista local ignora comentários e duplicatas, mas rejeita qualquer linha inválida',async()=>{
  const bytes = Buffer.from('Sintético para correspondência local')
  const expected = digest(bytes)
  const elsewhere = digest('Outro exemplo')
  const blocklist = await readBlocklist(file('\ufeff# Exemplo\r\n\r\n'+expected.toUpperCase()+'\r\n '+expected+' \r\n'+elsewhere))
  assert.ok(blocklist instanceof Set)
  assert.equal(blocklist.size,2)
  assert.ok(blocklist.has((await inspectDownload(file(bytes))).hash))
  assert.equal(blocklist.has((await inspectDownload(file('conteúdo diferente'))).hash),false)
  for (const data of ['  \n# Apenas comentário',expected+'\ninválida',expected+'\n'+expected+' arquivo.txt',Buffer.from([0xf0,0x9f])]) {
    await assert.rejects(readBlocklist(file(data)),/Nenhuma entrada/)
  }
  const fresh = await readBlocklist(file(elsewhere))
  assert.deepEqual([...fresh],[elsewhere])
  const boundary='#'.padEnd(listLimit-65,' ')+'\n'+expected
  assert.deepEqual([...(await readBlocklist(file(boundary)))],[expected])
  await assert.rejects(readBlocklist(file(boundary+'\n')),/4 MiB/)
})

test('Entradas vazias, leituras incompletas e limites são recusados sem ler arquivo excessivo',async()=>{
  assert.equal(fileLimit,256*1024*1024)
  assert.equal(listLimit,4*1024*1024)
  let reads=0
  class Large extends Blob {
    get size(){return fileLimit+1}
    async arrayBuffer(){reads++;return super.arrayBuffer()}
  }
  class Short extends Blob {
    get size(){return 45}
  }
  for (const value of [null,{},new Blob()]) {
    await assert.rejects(inspectDownload(value),/vazio|ilegível/)
    await assert.rejects(readBlocklist(value),/4 MiB/)
  }
  await assert.rejects(inspectDownload(new Large()),/256 MiB/)
  await assert.rejects(readBlocklist(new Large()),/4 MiB/)
  assert.equal(reads,0)
  await assert.rejects(inspectDownload(new Short(['fictício'])),/incompleta/)
})

test('O cancelamento antes ou durante a leitura ou o cálculo descarta a triagem',async t=>{
  const ctrl = new AbortController()
  const bytes = Buffer.from('Descartar a leitura cancelada')
  let reads=0
  class Pending extends Blob {
    async arrayBuffer(){
      reads++
      const data = await super.arrayBuffer()
      ctrl.abort()
      return data
    }
  }
  const input=new Pending([bytes])
  await assert.rejects(inspectDownload(input,{signal:ctrl.signal}),{name:'AbortError'})
  await assert.rejects(inspectDownload(input,{signal:ctrl.signal}),{name:'AbortError'})
  assert.equal(reads,1)
  assert.equal((await inspectDownload(file(bytes))).hash,digest(bytes))
  const duringHash = new AbortController()
  const native = crypto.subtle.digest.bind(crypto.subtle)
  t.mock.method(crypto.subtle,'digest',async(...args)=>{
    const result=await native(...args)
    duringHash.abort()
    return result
  })
  await assert.rejects(inspectDownload(file(bytes),{signal:duringHash.signal}),{name:'AbortError'})
})

test('Falha da API de hash mantém os indícios, avisa sobre o limite e descarta bytes temporários',async t=>{
  let temporary
  t.mock.method(crypto.subtle,'digest',async(algorithm,data)=>{
    temporary=data
    throw Error('mensagem interna fictícia')
  })
  const result=await inspectDownload(file('Dados sintéticos','recibo.pdf.lnk'))
  assert.equal(result.hash,null)
  assert.match(titles(result),/SHA-256 indisponível/)
  assert.ok(hasLevel(result,'limit'))
  assert.ok(hasLevel(result,'danger'))
  assert.doesNotMatch(JSON.stringify(result),/mensagem interna fictícia/)
  assert.ok(temporary.every(n=>n===0))
})

test('Imagens são avaliadas por assinaturas e limites externos, sem decodificar pixels',async()=>{
  const samples=[
    ['png',hex('89504e470d0a1a0a0000000049454e44ae426082'),'Imagem PNG'],
    ['jpeg',hex('ffd8ffffd9'),'Imagem JPEG'],
    ['gif',Buffer.from('GIF89a;'),'Imagem GIF'],
    ['bmp',hex('424d0c000000000000000000'),'Imagem BMP'],
    ['webp',Buffer.from('RIFF\x04\0\0\0WEBP'),'Imagem WebP']
  ]
  for(const [ext,bytes,type] of samples){
    const name='exemplo.'+ext
    const original=await inspectDownload(file(bytes,name))
    assert.equal(original.type,type)
    assert.equal(original.findings.length,0)
    const changed=await inspectDownload(file(Buffer.concat([bytes,Buffer.from('X')]),name))
    assert.match(titles(changed),/Final ou tamanho/)
    assert.notEqual(changed.hash,original.hash)
  }
})

test('Assinaturas de programas, atalhos, arquivos compactados e contêineres de tipo incerto',async()=>{
  const pe=Buffer.alloc(96)
  pe.write('MZ')
  pe.writeUInt32LE(64,60)
  pe.write('PE\0\0',64)
  const iso=Buffer.alloc(32774)
  iso.write('CD001',32769)
  for(const [data,ext,type] of [
    [pe,'exe',/Windows \(PE\)/],
    ['MZ','exe',/Cabeçalho MZ/],
    [hex('7f454c46'),'run',/ELF/],
    [hex('cffaedfe'),'app',/Mach-O/],
    [hex('4c0000000114020000000000c000000000000046'),'lnk',/Atalho do Windows/],
    ['[InternetShortcut]','url',/Atalho de internet/],
    ['#! marcador fictício','sh',/Script/],
    [iso,'iso',/ISO/],
    [hex('d0cf11e0a1b11ae1'),'doc',/OLE/],
    [hex('526172211a07'),'rar',/RAR/],
    [hex('377abcaf271c'),'7z',/7z/],
    [hex('1f8b08'),'gz',/gzip/]
  ]){
    const report=await inspectDownload(file(data,'sintetico.'+ext))
    assert.match(report.type,type)
    assert.ok(hasLevel(report,'limit')||hasLevel(report,'warning'))
  }
  const unknown=await inspectDownload(file(hex('00010203'),'sem-extensao'))
  assert.equal(unknown.ext,'Ausente')
  assert.match(titles(unknown),/Tipo não identificado/)
  assert.ok(hasLevel(unknown,'limit'))
  const renamed=await inspectDownload(file(pe,'ficticio.pdf'))
  assert.match(titles(renamed),/Tipo diferente da extensão/)
  assert.ok(renamed.findings.some(f=>f.level==='danger'&&/executável/.test(f.title)))
})

test('Nomes enganosos ou com extensões duplas e versões comuns de arquivos de texto',async()=>{
  for (const name of ['extrato.PDF.EXE','anexo.pdf.LnK','pacote.zip.js','sintetico.txt．exe','tabela.xlsx.xlsm']){
    const report=await inspectDownload(file('Exemplo',name))
    assert.match(titles(report),/Extensão dupla/)
    assert.ok(hasLevel(report,'danger'))
  }
  for(const name of ['nome\u202eficticio.txt','relatorio.txt.','texto.txt ','nome\u200b.txt']){
    assert.match(titles(await inspectDownload(file('Exemplo',name))),/caracteres enganosos/)
  }
  for(const name of ['relatorio.2026.12.txt','exemplo.json','listagem.log','medidas.tsv']){
    const report=await inspectDownload(file('valor,quantidade\nTeste,-123', name))
    assert.deepEqual(report.findings,[])
  }
})

test('Indicadores de PDF distinguem mecanismos ativos, anexos e limites da inspeção literal',async()=>{
  const clean=await inspectDownload(file('%PDF-1.7\n% documento fictício\n%%EOF','exemplo.pdf'))
  assert.equal(clean.type,'Documento PDF')
  assert.ok(hasLevel(clean,'limit'))
  assert.ok(!hasLevel(clean,'warning')&&!hasLevel(clean,'danger'))
  const markers='%PDF-1.7\n% /JavaScript /OpenAction /Filespec /URI /Encrypt\n%%EOF'
  const report=await inspectDownload(file(markers,'exemplo.pdf'))
  for(const pattern of [/código ou ação/,/automática/,/anexo/,/externo/,/protegido/,/literal/]) {
    assert.match(titles(report),pattern)
  }
  assert.ok(hasLevel(report,'danger'))
  const truncated=await inspectDownload(file('%PDF-1.4','exemplo.pdf'))
  assert.match(titles(truncated),/Limites incomuns/)
})

test('Buscas limitadas a 1 MiB e 8 MiB avisam da cobertura parcial, com hash integral',async()=>{
  for(const [name,prefix,n,end] of [
    ['exemplo.txt','Texto',1,'<script>'],
    ['exemplo.pdf','%PDF-1.7',8,'/JavaScript\n%%EOF']
  ]){
    const bytes=Buffer.alloc(n*1024*1024,32)
    bytes.write(prefix)
    const long=Buffer.concat([bytes,Buffer.from(end)])
    const report=await inspectDownload(file(long,name))
    assert.match(titles(report),/Busca parcial/)
    assert.ok(hasLevel(report,'limit'))
    assert.equal(report.hash,digest(long))
    assert.ok(!hasLevel(report,'danger')&&!hasLevel(report,'warning'))
    assert.notEqual(report.hash,digest(bytes))
  }
})

test('Sinais textuais em HTML, SVG, RTF e planilhas usam somente marcadores inertes',async()=>{
  const page=await inspectDownload(file('<!DOCTYPE html><input type="password"><script type="application/json"></script>','exemplo.html'))
  assert.match(titles(page),/pedido de senha/)
  assert.match(titles(page),/Marcador de script/)
  assert.ok(hasLevel(page,'danger'))
  const vector=await inspectDownload(file('<?xml version="1.0"?><svg xmlns="urn:exemplo"></svg>','exemplo.svg'))
  assert.match(vector.type,/SVG/)
  assert.match(titles(vector),/interativo/)
  const rich=await inspectDownload(file('{\\rtf1\\object }','exemplo.rtf'))
  assert.match(titles(rich),/objeto incorporado/)
  for(const name of ['valores.csv','valores.tsv']){
    for(const cell of ['=SOMA(A1:A2)','=1+1','"=1+1"']){
      const sheet=await inspectDownload(file('exemplo;valor\nlinha;'+cell,name))
      assert.match(titles(sheet),/fórmula/)
    }
  }
})

test('Planilhas com BOM, valores negativos e siglas comuns preservam o tipo de texto',async()=>{
  for(const data of ['BMW,valor\nCarro,45','MZ,valor\nPessoa,-22','\ufeffPreço;diferença\r\n10;-123']){
    const report=await inspectDownload(file(data,'sintetico.csv'))
    assert.equal(report.type,'Texto aparente')
    assert.deepEqual(report.findings,[])
  }
  const formula=await inspectDownload(file('\ufeff=SOMA(A1:A2),subtotal','planilha.csv'))
  assert.match(titles(formula),/fórmula/)
  const markdown=await inspectDownload(file('O início de um PDF é %PDF-1.7.','guia.md'))
  assert.equal(markdown.type,'Texto aparente')
  assert.deepEqual(markdown.findings,[])
})

test('Páginas com comentário inicial, fragmentos e vetores autocontidos recebem aviso contextual',async()=>{
  for(const html of ['<!-- Exemplo --><html><body>Teste</body></html>', '<title>Título</title><p>Texto</p>', '<!doctype html><html><body><svg/></body></html>']){
    const page=await inspectDownload(file(html,'sintetico.html'))
    assert.equal(page.type,'Documento HTML')
    assert.match(titles(page),/interativo/)
    assert.ok(!hasLevel(page,'danger'))
  }
  for(const svg of ['<svg/>','<svg><title>Texto</title></svg>']){
    const vector=await inspectDownload(file(svg,'icone.svg'))
    assert.match(vector.type,/SVG/)
    assert.match(titles(vector),/interativo/)
    assert.ok(!hasLevel(vector,'danger'))
  }
  const fragment=await inspectDownload(file('<p>Teste</p>','trecho.htm'))
  assert.match(titles(fragment),/interativo/)
  assert.ok(!hasLevel(fragment,'danger'))
})

test('ZIP do próprio Redact e arquivo incompleto explicam os limites sem expor membros',async()=>{
  const data=await zipOutputs([{extension:'txt',blob:new Blob(['valor-ficticio-privado'])}])
  const result=await inspectDownload(file(data,'sintetico.zip'))
  assert.match(result.type,/ZIP/)
  assert.match(result.checks.join(' '),/Diretório ZIP/)
  assert.match(titles(result),/não extraído/)
  assert.doesNotMatch(JSON.stringify(result),/protegida-01|valor-ficticio-privado/)
  const incomplete=await inspectDownload(file('PK\x03\x04','sintetico.zip'))
  assert.match(incomplete.checks.join(' '),/parcial/)
  assert.ok(hasLevel(incomplete,'limit'))
  const renamed=await inspectDownload(file(data,'sintetico.docx'))
  assert.match(titles(renamed),/Office não confirmada/)
})

test('Relatório e erros ficam restritos a campos previstos, sem valor bruto ou nome de origem',async()=>{
  const secret='marcador-privado-ficticio'
  const data='<html><input type="password" value="'+secret+'">'
  const report=await inspectDownload(file(data,secret+'.'+secret))
  assert.deepEqual(Object.keys(report).sort(),['checks','ext','findings','hash','partial','size','type'])
  assert.equal(report.partial,true)
  for(const f of report.findings){
    assert.match(f.code,/^[a-z]+\.[a-z.]+$/i)
    assert.deepEqual(Object.keys(f).sort(),f.level==='limit'?['code','detail','level','partial','title']:['code','detail','level','title'])
    assert.ok(['limit','info','warning','danger'].includes(f.level))
  }
  assert.equal(report.ext,'Outra')
  assert.doesNotMatch(JSON.stringify(report),/marcador-privado-ficticio|<html>|<input/)
  await assert.rejects(readBlocklist(file(secret,secret+'.txt')), err=>!err.message.includes(secret))
  assert.throws(()=>compareDigest(digest(data),secret),err=>!err.message.includes(secret))
})
