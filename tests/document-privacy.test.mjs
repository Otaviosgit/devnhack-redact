import assert from 'node:assert/strict'
import test from 'node:test'
import {crc32,deflateRawSync,inflateRawSync} from 'node:zlib'
import {documentPrivacy} from '../public/core/document-privacy.js'

const read=(bytes,ext,fields)=>documentPrivacy(bytes,ext,fields)
const field=(r,key)=>r.fields.find(f=>f.code==='clean.'+key)
const removable=r=>r.fields.filter(f=>f.removable).map(f=>f.code)
const safe=result=>{
  const {output,...summary}=result
  assert.doesNotMatch(JSON.stringify(summary),/ExemploSecreto|example\.invalid/)
}
function zip(entries,comment=""){
  const bodies=[],index=[]
  let localOffset=0
  for(const e of entries){
    const name=Buffer.from(e.name)
    const raw=Buffer.from(e.data??'Inerte')
    const flags=(e.flags??0x800)|(e.descriptor?8:0)
    const compressed=e.method===8?deflateRawSync(raw):raw
    const packed=compressed.length,size=e.size??raw.length
    const crc=e.crc??crc32(raw)
    const extra=e.extra??Buffer.alloc(0)
    const central=Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50)
    central.writeUInt16LE(0x0314,4)
    central.writeUInt16LE(20,6)
    central.writeUInt16LE(flags,8)
    central.writeUInt16LE(e.method??0,10)
    central.writeUInt32LE(crc,16)
    central.writeUInt32LE(packed,20)
    central.writeUInt32LE(size,24)
    central.writeUInt16LE(name.length,28)
    central.writeUInt16LE(extra.length,30)
    if(e.link)central.writeUInt16LE(0xa1ff,40)
    central.writeUInt32LE(localOffset,42)
    const msg=Buffer.from(e.comment||"")
    central.writeUInt16LE(msg.length,32)
    index.unshift(central,name,extra,msg)
    const local=Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50)
    central.copy(local,4,6,32)
    const data=Buffer.alloc(e.descriptor?16:0)
    if(e.descriptor){
      local.fill(0,14,26)
      data.writeUInt32LE(0x08074b50)
      central.copy(data,4,16,28)
    }
    bodies.push(local,name,extra,compressed,data)
    localOffset+=local.length+name.length+extra.length+packed+data.length
  }
  const directory=Buffer.concat(index)
  const end=Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(entries.length,8)
  end.writeUInt16LE(entries.length,10)
  end.writeUInt32LE(directory.length,12)
  end.writeUInt32LE(localOffset,16)
  end.writeUInt16LE(Buffer.byteLength(comment),20)
  return Buffer.concat([...bodies,directory,end,Buffer.from(comment)])
}

// Leitor de teste independente, percorre somente o diretório da cópia.
function contents(bytes){
  const b=Buffer.from(bytes),end=b.lastIndexOf(Buffer.from('PK\x05\x06'))
  assert.equal(end+22+b.readUInt16LE(end+20),b.length)
  const parts=new Map()
  let p=b.readUInt32LE(end+16)
  while(p<end){
    assert.equal(b.readUInt32LE(p),0x02014b50)
    const name=b.toString('utf8',p+46,p+46+b.readUInt16LE(p+28))
    const start=b.readUInt32LE(p+42)
    assert.equal(b.readUInt32LE(start),0x04034b50)
    const data=start+30+b.readUInt16LE(start+26)+b.readUInt16LE(start+28)
    const packed=b.subarray(data,data+b.readUInt32LE(p+20))
    const body=b.readUInt16LE(p+10)===8?inflateRawSync(packed):packed
    assert.equal(body.length,b.readUInt32LE(p+24))
    assert.equal(crc32(body),b.readUInt32LE(p+16))
    parts.set(name,{body,packed})
    p+=46+b.readUInt16LE(p+28)+b.readUInt16LE(p+30)+b.readUInt16LE(p+32)
  }
  assert.equal(p,end)
  return parts
}
const office='http://schemas.openxmlformats.org/'
const ns=office+'package/2006/'
const relation=office+'officeDocument/2006/relationships'
const cp=ns+'metadata/core-properties'
const app='<Properties xmlns="'+office+'officeDocument/2006/extended-properties"><Company>Equipe fictícia</Company><AppVersion>16.0</AppVersion><HyperlinkBase>https://example.invalid</HyperlinkBase></Properties>'
const author='<dc:creator>ExemploSecreto</dc:creator>'
const core='\ufeff<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="'+cp+'" xmlns:dc="http://purl.org/dc/elements/1.1/">'+author+'<dc:title>Título &amp; exemplo</dc:title><cp:lastModifiedBy>Editor</cp:lastModifiedBy></cp:coreProperties>'
const families={
  docx:['word/document.xml','wordprocessingml.document','document','wordprocessingml','<x:body><x:del><x:delText>Revisão</x:delText></x:del></x:body>'],
  xlsx:['xl/workbook.xml','spreadsheetml.sheet','workbook','spreadsheetml','<x:sheets><x:sheet state="veryHidden"/></x:sheets>'],
  pptx:['ppt/presentation.xml','presentationml.presentation','presentation','presentationml','<x:sldIdLst/>']
}
function doc(ext,custom=core){
  const [path,type,root,group,inside]=families[ext]
  const overrides=[[path,'application/vnd.openxmlformats-officedocument.'+type+'.main+xml'],['docProps/core.xml','application/vnd.openxmlformats-package.core-properties+xml'],['docProps/app.xml','application/vnd.openxmlformats-officedocument.extended-properties+xml']]
  const types='<Types xmlns="'+ns+'content-types">'+overrides.map(([part,ct])=>'<Override PartName="/'+part+'" ContentType="'+ct+'"/>').join('')+'</Types>'
  const rels='<Relationships xmlns="'+ns+'relationships">'+[relation+'/officeDocument',ns+'relationships/metadata/core-properties',relation+'/extended-properties'].map((kind,i)=>'<Relationship Type="'+kind+'" Target="'+overrides[i][0]+'" Id="rId'+i+'"/>').join('')+'</Relationships>'
  const main='<x:'+root+' xmlns:x="'+office+group+'/2006/main">'+inside+'</x:'+root+'>'
  return [{name:'[Content_Types].xml',data:types},{name:'_rels/.rels',data:rels},{name:path,data:main,method:8},
    {name:'docProps/core.xml',data:custom,method:8,descriptor:true},{name:'docProps/app.xml',data:app},
    {name:'extra.bin',data:Buffer.from([0,1,2,255]),method:8,descriptor:true}]
}
for(const ext of Object.keys(families)){
  test(ext+' permite retirar só propriedades escolhidas e preservar o conteúdo byte por byte',async()=>{
    const entries=doc(ext)
    if(ext==='pptx')entries.push({name:'ppt/notesSlides/notesSlide1.xml',data:'<notes/>'})
    const bytes=zip(entries),original=Buffer.from(bytes)
    const report=await read(bytes,ext)
    safe(report)
    assert.equal(report.format,ext.toUpperCase())
    assert.equal(field(report,'office.creator')?.removable,true,JSON.stringify(report))
    assert.equal(field(report,'office.hyperlinkbase')?.removable,undefined)
    assert.ok(field(report,{docx:'office.revisions',xlsx:'office.hidden',pptx:'office.notes'}[ext]))
    const keys=['clean.office.creator','clean.office.company']
    const copy=await read(bytes,ext,keys)
    safe(copy)
    assert.deepEqual(bytes,original)
    assert.equal(copy.ext,ext)
    assert.equal(copy.mime,'application/vnd.openxmlformats-officedocument.'+families[ext][1])
    const before=contents(original),after=contents(copy.output)
    assert.deepEqual([...before.keys()],[...after.keys()])
    for(const [name,{packed}] of before)if(!name.startsWith('docProps/'))assert.deepEqual(after.get(name).packed,packed)
    assert.equal(after.get('docProps/core.xml').body.toString(),core.replace(author,''))
    assert.equal(after.get('docProps/app.xml').body.toString(),app.replace(/<Company>[^<]+<\/Company>/,''))
    const check=await read(copy.output,ext)
    assert.equal(field(check,'office.creator'),undefined)
    assert.equal(field(check,'office.company'),undefined)
    assert.ok(field(check,'office.title')?.removable)
    assert.ok(field(check,'office.lastmodifiedby')?.removable)
  })
}
test('ZIP com comentários gerais e por entrada conserva os demais bytes e registros',async()=>{
  const input=zip([{name:'arquivo.txt',comment:'Comentário por entrada',method:8,descriptor:true},{name:'conteudo.bin',data:'Dados fictícios'}],'ExemploSecreto')
  const report=await read(input,'zip')
  safe(report)
  assert.deepEqual(removable(report),['clean.zip.comment','clean.zip.entries'])
  for(const codes of [['clean.zip.comment'],['clean.zip.entries'],removable(report)]){
    const {output}=await read(input,'zip',codes)
    const b=Buffer.from(output)
    assert.equal(b.includes('ExemploSecreto'),!codes.includes('clean.zip.comment'))
    assert.equal(b.includes('Comentário por entrada'),!codes.includes('clean.zip.entries'))
    assert.deepEqual(contents(output),contents(input))
  }
})
test('ZIP não produz cópia de arquivos truncados, cifrados, repetidos ou inconsistentes',async()=>{
  const input=zip([{name:'a.txt'}],'ExemploSecreto')
  const mismatch=Buffer.from(input)
  mismatch.writeUInt16LE(8,8)
  const cases=[[{name:'a',flags:1}],[{name:'a',crc:12}],[{name:'a',method:99}],[{name:'a',link:true}],[{name:'a',size:999999999}],[{name:'a',method:8,size:1}],[{name:'a'},{name:'A'}],[{name:'../a'}],[{name:'META-INF/manifest.mf'}],[{name:'a.cmd'}],[{name:'a',extra:Buffer.from([1,0,0,0])}]]
  for(const bytes of [...cases.map(entries=>zip(entries,'ExemploSecreto')),input.subarray(0,-1),mismatch]){
    const report=await read(bytes,'zip')
    assert.deepEqual(removable(report),[])
    safe(report)
    await assert.rejects(read(bytes,'zip',['clean.zip.comment']),/Nenhuma cópia/)
  }
})
test('OOXML sinaliza conteúdo ativo, arquivos com possível assinatura e referências externas',async()=>{
  const entries=doc('docx')
  entries[1].data=entries[1].data.replace('</Relationships>','<Relationship Id="link" Type="link" TargetMode="Ext&#101;rnal" Target="https://example.invalid"/></Relationships>')
  for(const name of ['word/comments.xml','word/vbaProject.bin','word/embeddings/obj.bin','_xmlsignatures/sig.xml','docProps/thumbnail.jpg'])entries.push({name,data:'<item/>'})
  const report=await read(zip(entries),'docx')
  safe(report)
  for(const key of ['office.external','office.macros','office.comments','office.objects','office.thumbnail','zip.protected'])assert.ok(field(report,key),key)
  assert.deepEqual(removable(report),[])
})
test('OOXML rejeita DTD, entidades externas, propriedades duplicadas e pacotes incompletos',async()=>{
  for(const invalid of ['<!DOCTYPE a SYSTEM "https://example.invalid">'+core,core.replace(author,author+author),core.replace(author,'<dc:creator>&unknown;</dc:creator>'),core.slice(0,-2),core.replace(cp,'urn:wrong')]){
    const report=await read(zip(doc('docx',invalid)),'docx')
    safe(report)
    assert.deepEqual(removable(report),[])
    assert.equal(field(report,'structure')?.state,'incomplete')
  }
  const input=zip(doc('docx'))
  assert.deepEqual(removable(await read(input,'zip')),[])
  assert.deepEqual(removable(await read(zip(doc('docx').slice(1)),'docx')),[])
  for(const keys of [[],['clean.office.creator','clean.office.creator'],['clean.office.revisions'],['clean.office.creator','clean.unknown'],'clean.office.creator']){
    await assert.rejects(read(input,'docx',keys),/Nenhuma cópia/)
  }
})

function pdf(properties='',extra='',trailer=''){
  const stream='BT (Exemplo visual) Tj ET'
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R '+extra+' >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 4 0 R >>',
    '<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream',
    '<< /Author (ExemploSecreto \\(nome\\) (sobrenome)) /Title <FEEF> /ModDate (D:20260101) '+properties+' >>'
  ]
  let body='%PDF-1.7\n%\xc0\xc1\xc2\xc3\n',table='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'
  for(const [i,value] of objects.entries()){
    table+=String(body.length).padStart(10,'0')+' 00000 n \n'
    body+=(i+1)+' 0 obj\n'+value+'\nendobj\n'
  }
  return Buffer.from(body+table+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R /Info 5 0 R '+trailer+' >>\nstartxref\n'+body.length+'\n%%EOF\n','latin1')
}
test('PDF com índice clássico preserva páginas, fluxo, deslocamentos e propriedades não escolhidas',async()=>{
  const input=pdf(),original=Buffer.from(input)
  const report=await read(input,'pdf')
  safe(report)
  assert.deepEqual(removable(report),['clean.pdf.author','clean.pdf.title','clean.pdf.moddate'],JSON.stringify(report))
  const result=await read(input,'pdf',['clean.pdf.author'])
  assert.deepEqual(input,original)
  const before=original.toString('latin1'),after=Buffer.from(result.output).toString('latin1')
  assert.equal(before.replace(/\/Author .*?(?=\/Title)/,m=>' '.repeat(m.length)),after)
  assert.equal(result.mime,'application/pdf')
  const check=await read(result.output,'pdf')
  assert.equal(field(check,'pdf.author'),undefined)
  assert.ok(field(check,'pdf.title')?.removable)
  const all=await read(input,'pdf',removable(report))
  assert.deepEqual(removable(await read(all.output,'pdf')),[])
})
test('PDF assinado, com anexos, histórico ou proteção é somente leitura',async()=>{
  const cases=[['/Prev 100','history'],['/Encrypt 2 0 R','encrypted'],['/Sig 2 0 R','signature'],['/OpenAction 2 0 R','active'],['/JavaScript 2 0 R','script'],['/EmbeddedFiles 2 0 R','attachments'],['/Metadata 2 0 R','xmp'],['/Annots []','annotations'],['/ObjStm 2 0 R','complex']]
  for(const [mark,code] of cases){
    const bytes=pdf('',mark)
    const report=await read(bytes,'pdf')
    safe(report)
    assert.equal(field(report,'pdf.'+code)?.origin,'inferred')
    assert.deepEqual(removable(report),[])
    await assert.rejects(read(bytes,'pdf',['clean.pdf.author']),/Nenhuma cópia/)
  }
})
test('PDF rejeita índice e fluxos inválidos, referência compartilhada, nomes escapados e repetidos',async()=>{
  const original=pdf().toString('latin1')
  const variants=[pdf('/Author (duplicado)'),pdf('','/Outra 5 0 R'),pdf('','/Java#53cript 4 0 R'),pdf('/Creator 4 0 R'),Buffer.from(original.replace('/Length 25','/Length 99'),'latin1'),Buffer.from(original.replace(/startxref\n\d+/,'startxref\n0'),'latin1'),pdf().subarray(0,-8)]
  for(const bytes of variants){
    const report=await read(bytes,'pdf')
    assert.deepEqual(removable(report),[],JSON.stringify(report))
    assert.equal(field(report,'structure')?.state,'incomplete')
    await assert.rejects(read(bytes,'pdf',['clean.pdf.author']),/Nenhuma cópia/)
  }
})
test('O leitor é serializável e decide pelos bytes',async()=>{
  const worker=Function('return ('+documentPrivacy.toString()+')')()
  assert.equal(await worker(Buffer.from('conteúdo fictício'),'pdf'),null)
  const input=zip(doc('docx'))
  assert.ok((await worker(input,'docx',['clean.office.creator'])).output instanceof Uint8Array)
  assert.deepEqual(removable(await worker(pdf(),'xlsx')),[])
})
