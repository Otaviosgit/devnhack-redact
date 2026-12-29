import assert from 'node:assert/strict'
import test from 'node:test'
import {crc32,deflateRawSync,gzipSync} from 'node:zlib'
import {documentFields} from '../public/core/document-fields.js'

const read=(data,extension='')=>documentFields(data,data.length,extension)
const field=(report,code)=>report.fields.find(x=>x.code===code)
const text=(report,code)=>field(report,code)?.value
const status=(report,code)=>field(report,code)?.state
const noValue=(report,code)=>assert.equal(field(report,code),undefined)
const privateValue=(report,code,value)=>{
  const item=field(report,code)
  assert.equal(item.private,true)
  assert.equal(item.origin,'declared')
  assert.equal(item.value,value)
}
const omitted=/dados-sensiveis|metadado-falso|\bhttps?:|\.test|\.txt|\.xml|\.bin|\.xml\.rels|\.docx|\/privado/
const safeSummary=r=>assert.doesNotMatch(JSON.stringify(r),omitted)
const fake='https://oculto.test/privado?token=dados-sensiveis'
const pdf=(dictionary,before='',after='')=>Buffer.from(
  '%PDF-1.7\n'+before+'\n2 0 obj\n<< '+dictionary+' >>\nendobj\n'+after+
  '\ntrailer\n<< /Size 3 /Root 1 0 R /Info 2 0 R /ID [<1ade><deadbeef>] >>\nstartxref\n10\n%%EOF\n'
)
const xmp=(body,extra='')=>'5 0 obj\n<< /Length '+Buffer.byteLength(body)+' /Type /Metadata /Subtype /XML '+extra+' >>\nstream\n'+body+'\nendstream\nendobj'
const metadata='<?xpacket begin=""?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description pdf:Producer="Estúdio" xmp:CreateDate="2026-12-29T09:22:21-03:00"><dc:creator><rdf:Seq><rdf:li>Pessoa Fictícia</rdf:li></rdf:Seq></dc:creator></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>'

test('PDF · lê apenas propriedades do objeto indicado e distingue XMP, ações, anexos e datas',async()=>{
  const data=pdf(String.raw`/Author (Pessoa \(A\)) /Producer <FEFF00430061006600E9> /Creator (Editor\040A) /CreationDate (D:20261229) /ModDate (D:20261229091011Z) /Title (dados-sensiveis)`,
    '1 0 obj << /Author (metadado-falso) /OpenAction /EmbeddedFiles /URI ('+fake+') /AcroForm >> endobj',xmp(metadata))
  const copy=Buffer.from(data)
  const report=await read(data,'docx')
  assert.deepEqual(data,copy)
  assert.equal(report.format,'PDF')
  assert.deepEqual(report.extensions,['pdf'])
  assert.equal(text(report,'pdf.version'),'1.7')
  privateValue(report,'pdf.author','Pessoa (A)')
  privateValue(report,'pdf.creator','Editor A')
  privateValue(report,'pdf.producer','Café')
  privateValue(report,'pdf.created','D:20261229')
  privateValue(report,'pdf.modified','D:20261229091011Z')
  privateValue(report,'xmp.author','Pessoa Fictícia')
  privateValue(report,'xmp.created','2026-12-29T09:22:21-03:00')
  privateValue(report,'xmp.producer','Estúdio')
  for(const id of ['pdf.actions','pdf.external','pdf.embedded'])assert.equal(field(report,id)?.risk,'warning')
  assert.match(report.limits.join(' '),/sem fuso/)
  safeSummary(report)
})

test('PDF · senha, leitura em amostras, truncamento e valores duplicados não dão falsa certeza',async()=>{
  const encrypted=await read(pdf('/Author (metadado-falso)','/Encrypt 8 0 R',xmp(metadata)))
  assert.equal(status(encrypted,'pdf.encrypted'),'found')
  assert.equal(status(encrypted,'pdf.info'),'incomplete')
  noValue(encrypted,'pdf.author')
  noValue(encrypted,'xmp.author')
  safeSummary(encrypted)
  const truncated=await read(pdf('/Author (Teste)').subarray(0,-7))
  assert.equal(status(truncated,'pdf.end'),'incomplete')
  noValue(truncated,'pdf.author')
  const repeated=await read(pdf('/Author (Um) /Author (Dois)'))
  assert.equal(status(repeated,'pdf.author'),'incomplete')
  const hidden=await read(pdf('/Author ('+fake+') /Title (dados-sensiveis) /Producer (informe.docx)'))
  assert.ok(field(hidden,'pdf.author').private)
  safeSummary(hidden)
  const incomplete=await documentFields(Buffer.from('%PDF-1.4\n'),9000000,'pdf',Buffer.from('\n%%EOF'))
  assert.equal(status(incomplete,'pdf.info'),'incomplete')
  assert.equal(status(incomplete,'pdf.xmp'),'incomplete')
  assert.match(incomplete.limits.join(' '),/amostras/)
  const ambiguous=await read(pdf('/Creator (Um)','2 0 obj << /Creator (Dois) >> endobj'))
  assert.equal(status(ambiguous,'pdf.info'),'incomplete')
  noValue(ambiguous,'pdf.creator')
})

test('PDF · formatos fora do perfil de propriedades, XMP comprimido ou complexo',async()=>{
  for(const raw of ['/Creator 3 0 R','/Author (sem fechar','/Author <homem>','/Title ('+'('.repeat(64)+')'.repeat(65)]){
    const report=await read(pdf(raw))
    assert.equal(status(report,'pdf.info'),'incomplete')
  }
  for(const body of [xmp(metadata,'/Filter /FlateDecode'),xmp('<wrong/>'),xmp('<!DOCTYPE a SYSTEM "'+fake+'"><xmpmeta/>'),xmp('<xmpmeta><abc></xmpmeta>'),xmp(metadata).replace('/Length ','/Length 12 ')]){
    const report=await read(pdf('/Producer (Exemplo)','',body))
    assert.equal(status(report,'pdf.xmp'),'incomplete')
    noValue(report,'xmp.author')
    safeSummary(report)
  }
})

// Estruturas artificiais e texto inerte, nunca documentos do usuário.
function zip(entries){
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
    index.unshift(central,name,extra)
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
  return Buffer.concat([...bodies,directory,end])
}
const core='<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="urn:synthetic"><dc:creator>Autoria Fictícia</dc:creator><cp:lastModifiedBy>Revisão &amp; Companhia</cp:lastModifiedBy><dcterms:created>2026-12-29T01:02:03Z</dcterms:created><dc:title>dados-sensiveis</dc:title></cp:coreProperties>'
const app='<Properties><Application>Editor de Teste</Application><Company>Equipe Fictícia</Company></Properties>'
const rel='<Relationships><!-- aviso inerte --><Relationship Target="'+fake+'" TargetMode="Ext&#101;rnal" /></Relationships>'
const family=(main='word/document.xml',macro=false)=>[
  {name:'[Content_Types].xml',data:'<Types><Override ContentType="'+(macro?'application/vnd.ms-word.document.macroEnabled.main+xml':'text/plain')+'"/></Types>'},
  {name:main,data:'<dc:creator>metadado-falso</dc:creator>'}
]
const item={name:'docProps/core.xml',data:core}
const relItem={name:'word/_rels/document.xml.rels',data:rel}

test('OOXML · ZIP armazenado e Deflate bruto, descritores, CRC e vínculos sem copiar destinos',async()=>{
  const body=zip([...family(),{...item,method:8,descriptor:true,extra:Buffer.from([0x55,0x54,1,0,0])},
    {name:'docProps/app.xml',data:app},{...relItem,method:8},{name:'docProps/custom.xml',data:'dados-sensiveis'}])
  const padded=Buffer.concat([Buffer.alloc(13),body,Buffer.alloc(9)])
  const original=Buffer.from(padded)
  const report=await read(padded.subarray(13,-9),'zip')
  assert.deepEqual(original,padded)
  assert.equal(report.format,'DOCX')
  assert.equal(text(report,'zip.entries'),'6')
  assert.equal(text(report,'office.rels'),'1 de 1')
  assert.equal(text(report,'office.external'),'1')
  assert.equal(field(report,'office.external').risk,'warning')
  privateValue(report,'office.author','Autoria Fictícia')
  privateValue(report,'office.editor','Revisão & Companhia')
  privateValue(report,'office.created','2026-12-29T01:02:03Z')
  privateValue(report,'office.creator','Editor de Teste')
  privateValue(report,'office.company','Equipe Fictícia')
  assert.equal(field(report,'office.editor').risk,'privacy')
  safeSummary(report)
})

test('OOXML · infere a família de conteúdo pelo índice, informa macros, planilhas, conexões e objetos',async()=>{
  for(const [path,base] of [['word/document.xml','DOC'],['xl/workbook.xml','XLS'],['ppt/presentation.xml','PPT']]){
    const plain=await read(zip(family(path)))
    assert.equal(plain.format,base+'X')
    const active=await read(zip([...family(path,true),{name:'word/embeddings/inerte.bin'}]))
    assert.equal(active.format,base+'M')
    assert.equal(field(active,'office.macro').risk,'warning')
    assert.equal(text(active,'office.objects'),'1')
    safeSummary(active)
  }
  const workbook=await read(zip([...family('xl/workbook.xml'),{name:'xl/macrosheets/text.xml'},{name:'xl/connections.xml'}]))
  assert.equal(workbook.format,'XLSM')
  assert.equal(field(workbook,'office.connections').risk,'warning')
  assert.equal((await read(zip([...family(),{name:'word/vbaProject.bin'}]))).format,'DOCM')
  assert.equal((await read(zip([...family(),{name:'xl/workbook.xml'}]))).format,'ZIP')
})

test('OOXML · proteção, CRC inválido, campo de nome alternativo, volumes e compressão recusados por parte',async()=>{
  for(const spec of [
    {flags:0x801},{crc:0},{link:true},{extra:Buffer.from([117,112,0,0])},{method:99},{method:8,size:16},
    {method:8,size:129*1024},{method:8,data:'<coreProperties>'+' '.repeat(40000)+'</coreProperties>'}
  ]){
    const report=await read(zip([...family(),{...item,...spec},{name:'docProps/app.xml',data:app}]))
    noValue(report,'office.author')
    assert.equal(status(report,'office.core'),'incomplete')
    assert.equal(status(report,'office.app'),'found')
    if(spec.flags)assert.equal(text(report,'zip.encrypted'),'1')
    safeSummary(report)
  }
  const raw=zip([...family(),item])
  const split=await documentFields(raw.subarray(0,64),raw.length,'docx',raw.subarray(64))
  assert.equal(status(split,'office.headers'),'incomplete')
  noValue(split,'office.author')
})

test('OOXML · XML não confiável, codificação, vínculos parciais e limites de leitura',async()=>{
  for(const data of [
    '<!DOCTYPE x SYSTEM "'+fake+'">'+core,
    core.replace('Revisão','&naoDeclarada;'),core.replace('UTF-8','ISO-8859-1'),
    core.replace('dc:creator>','dc:creator!>'),core+'<segundo/>',
    '<coreProperties>'+'<abc>'.repeat(40)+'</abc>'.repeat(40)+'</coreProperties>',
    Buffer.from([0xff,0xff,0xfe])
  ]){
    const report=await read(zip([...family(),{...item,data}]))
    noValue(report,'office.author')
    assert.equal(status(report,'office.core'),'incomplete')
    safeSummary(report)
  }
  const unicode=Buffer.from('\ufeff'+core.replace('UTF-8','UTF-16'),'utf16le')
  privateValue(await read(zip([...family(),{...item,data:unicode}])),'office.author','Autoria Fictícia')
  const many=Array.from({length:27},(_,i)=>({name:'word/_rels/item'+i+'.xml.rels',data:rel}))
  const report=await read(zip([...family(),...many]))
  assert.equal(text(report,'office.rels'),'24 de 27')
  assert.equal(status(report,'office.rels'),'incomplete')
  assert.equal(text(report,'office.external'),'24')
  safeSummary(report)
  const large=many.slice(0,6).map(x=>({...x,data:rel+' '.repeat(110000)}))
  assert.equal(text(await read(zip([...family(),...large])),'office.rels'),'4 de 6')
  const hidden=await read(zip([...family(),{...relItem,crc:0}]))
  assert.equal(status(hidden,'office.rels'),'incomplete')
  noValue(hidden,'office.external')
})

test('ZIP · estrutura limitada, nomes ambíguos e vários volumes sem expor dados',async()=>{
  const generic=await read(zip([{name:'dados-sensiveis.txt'},{name:'dados-sensiveis.gz'}]))
  assert.equal(text(generic,'zip.nested'),'1')
  assert.equal(text(generic,'zip.entries'),'2')
  safeSummary(generic)
  const damage=zip([...family(),item])
  damage[30]^=1
  const broken=await read(damage)
  assert.equal(status(broken,'office.headers'),'incomplete')
  noValue(broken,'office.author')
  const multivolume=zip([item])
  multivolume[multivolume.length-18]=1
  for(const file of [multivolume,zip([item,item]),zip([{name:'../privado.txt'}]),zip([item]).subarray(0,40),zip(Array.from({length:2049},(_,i)=>({name:'t'+i})))]){
    const report=await read(file)
    assert.equal(status(report,'zip.directory'),'failed')
    safeSummary(report)
  }
  assert.equal((await read(zip([{name:'classes.dex'},{name:'AndroidManifest.xml'}]))).format,'APK')
  assert.equal((await read(zip([{name:'META-INF/MANIFEST.MF'},{name:'Test.class'}]))).format,'JAR')
})

test('Contêineres · campos reais de cabeçalho, CRC e tamanho, sem abrir o conteúdo',async()=>{
  const seven=Buffer.alloc(33)
  seven.set([55,122,188,175,39,28,0,4])
  seven.writeBigUInt64LE(1n,20)
  seven.writeUInt32LE(crc32(seven.subarray(12,32)),8)
  seven[32]=23
  const sevenReport=await read(seven)
  assert.equal(sevenReport.format,'7z')
  assert.equal(status(sevenReport,'archive.encoded'),'found')
  const rar4=Buffer.alloc(20)
  rar4.set([82,97,114,33,26,7,0,0,0,0x73,128,0,13])
  rar4.writeUInt16LE(crc32(rar4.subarray(9))&65535,7)
  assert.equal(status(await read(rar4),'archive.encrypted'),'found')
  const rar5=Buffer.from([82,97,114,33,26,7,1,0,0,0,0,0,2,4,0])
  rar5.writeUInt32LE(crc32(rar5.subarray(12)),8)
  assert.equal(status(await read(rar5),'archive.encrypted'),'found')
  const gz=gzipSync('dados-sensiveis')
  gz.writeUInt32LE(1234567,4)
  gz[3]|=8
  const zipped=await read(gz)
  privateValue(zipped,'archive.modified',new Date(1234567000).toISOString())
  assert.ok(field(zipped,'archive.name').private)
  safeSummary(zipped)
  const tar=Buffer.alloc(512)
  tar.write('dados-sensiveis.txt')
  tar.write('ustar',257)
  tar.fill(32,148,156)
  const sum=tar.reduce((a,b)=>a+b,0)
  tar.write(sum.toString(8).padStart(6,'0')+'\0 ',148)
  const packed=await read(tar)
  assert.equal(status(packed,'archive.checksum'),'found')
  safeSummary(packed)
  for(const bytes of [seven,rar4,rar5,tar]){
    bytes[bytes.length-2]^=1
    assert.equal(status(await read(bytes),'archive.header'),'failed')
  }
  assert.equal(await read(Buffer.from('Arquivo desconhecido'),'pdf'),null)
  assert.equal(await read(Buffer.alloc(0)),null)
})
