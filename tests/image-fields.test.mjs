import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { imageFields } from '../public/core/image-fields.js'
import { block, writePNG } from '../public/core/png.js'
import { png, photoPNG, tinyJPEG, tiff } from './photo-fixture.mjs'

const get=(result,code)=>result.fields.find(field=>field.code==='img.'+code)
const itxt=(key,value)=>block('iTXt',Buffer.concat([Buffer.from(key),Buffer.alloc(5),Buffer.from(value)]))
const copied=(name,value)=>itxt('Redact img.'+name,value)
const sample=Buffer.from('<x:xmpmeta xmlns:x="adobe:ns:meta/"><r:RDF xmlns:r="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'+
  '<r:Description xmlns:g="http://purl.org/dc/elements/1.1/" xmlns:t="http://ns.adobe.com/xap/1.0/" '+
  'xmlns:m="http://ns.adobe.com/xap/1.0/mm/" xmlns:e="http://ns.adobe.com/xap/1.0/sType/ResourceEvent#" '+
  'm:DocumentID="ID-exemplo" t:CreatorTool="Editor 2">'+
  '<g:creator><r:Seq><r:li>Artista Fictício</r:li><r:li>Outro nome</r:li></r:Seq></g:creator>'+
  '<g:title><r:Alt><r:li xml:lang="x-default">Um &amp; Dois</r:li></r:Alt></g:title>'+
  '<m:History><r:Seq><r:li r:parseType="Resource" e:action="saved" e:softwareAgent="Editor 1" '+
  'e:when="2025-10-11T14:15:16Z"/></r:Seq></m:History></r:Description></r:RDF></x:xmpmeta>')

function jpeg(...parts){
  const base=tinyJPEG()
  const segments=parts.map(([id,value])=>{
    const buf=Buffer.of(255,id,0,0)
    buf.writeUInt16BE(value.length+2,2)
    return Buffer.concat([buf,value])
  })
  return Buffer.concat([base.subarray(0,2),...segments,base.subarray(2)])
}

function webp(flags=12){
  function chunk(id,b){
    const header=Buffer.alloc(8)
    header.write(id)
    header.writeUInt32LE(b.length,4)
    return Buffer.concat([header,b,Buffer.alloc(b.length&1)])
  }
  const header=Buffer.from('RIFF0000WEBP')
  const all=Buffer.concat([header,chunk('VP8X',Buffer.of(flags,0,0,0,0,0,0,0,0,0)),
    chunk('VP8L',Buffer.from('2f000000000710111188880400','hex')),chunk('EXIF',tiff(false)),chunk('XMP ',sample)])
  all.writeUInt32LE(all.length-8,4)
  return all
}

test('leitor isolado sem DOM, importações ou rede, inclusive em buffers com deslocamento',()=>{
  const isolated=runInNewContext('('+imageFields.toString()+')',{Uint8Array,TextDecoder})
  const photo=photoPNG()
  const bytes=Buffer.concat([Buffer.alloc(47),photo,Buffer.alloc(37)]).subarray(47,-37)
  assert.deepEqual(JSON.parse(JSON.stringify(isolated(bytes))),imageFields(photo))
  assert.equal(imageFields(Buffer.of(255,255)),null)
  assert.equal(imageFields(photo,1),null)
  for(const image of [png(),tinyJPEG()]){
    assert.deepEqual(imageFields(image).fields,[])
    assert.deepEqual(imageFields(image).limits,[])
  }
})

test('TIFF II/MM, EXIF em JPEG, PNG e WebP preservam sinais e origem sem expor os valores na ficha pública',()=>{
  const exif=Buffer.concat([Buffer.from('Exif\0\0'),tiff()])
  for(const b of [tiff(),tiff(false),photoPNG(),jpeg([225,exif]),webp()]){
    const out=imageFields(b)
    assert.deepEqual(out.limits,[])
    assert.equal(get(out,'exif.make').value,'CameraFicticia')
    assert.equal(get(out,'exif.orientation').value,'6')
    assert.equal(get(out,'exif.offset').value,'-03:00')
    assert.equal(get(out,'exif.capture').value,'2024:02:29 13:14:15')
    assert.equal(get(out,'gps.coordinates').value,'-10.341667, 20.250000')
    assert.equal(get(out,'gps.coordinates').private,true)
    assert.equal(get(out,'gps.coordinates').retain,undefined)
    assert.equal(get(out,'thumbnail.jpeg').state,'found')
    assert.equal(get(out,'exif.author').retain,undefined)
    assert.equal(get(out,'exif.author').private,true)
    assert.equal(get(out,'exif.software').origin,'declared')
    assert.equal(new Set(out.fields.map(f=>f.code)).size,out.fields.length)
    assert.doesNotMatch(JSON.stringify(out.fields.map(f=>({...f,value:f.private?null:f.value}))),/10\.341667|Fictici|AutorFicticio|Editor 2/)
  }
})

test('GPS incompleto, DMS fora de faixa, ponteiros cíclicos e datas inválidas não produzem coordenadas ou datas inventadas',()=>{
  for(const modify of [
    bytes=>bytes.writeUInt32LE(91,bytes.readUInt32LE(202)),
    bytes=>bytes.writeUInt32LE(0,bytes.readUInt32LE(202)+4),
    bytes=>bytes.writeUInt32LE(60,bytes.readUInt32LE(202)+8),
    bytes=>bytes.writeUInt32LE(180,202),
    bytes=>bytes.write('W',190),
    bytes=>bytes.writeUInt32LE(0xfffffff0,202)
  ]){
    const b=tiff()
    modify(b)
    const out=imageFields(b)
    assert.equal(get(out,'gps.coordinates').state,'incomplete')
    assert.ok(out.limits.length)
    assert.equal(get(out,'exif.make').state,'found')
  }
  const out=imageFields(tiff(true,{gps:8,date:'2023:02:29 00:00:00',offset:'+15:01'}))
  assert.equal(get(out,'gps.directory').state,'incomplete')
  assert.equal(get(out,'exif.capture').state,'incomplete')
  assert.equal(get(out,'exif.offset').state,'incomplete')
  assert.ok(!out.fields.some(f=>f.state!=='found'&&f.retain))
})

test('número de série, proprietário, lente e identificadores não são regravados e campos técnicos seguem separados',()=>{
  const b=tiff()
  const ids=[0xa430,0xa431,0xa435,0xa420,0xa434]
  b.writeUInt16LE(ids.length,120)
  ids.forEach((id,i)=>{
    const p=122+12*i
    b.writeUInt16LE(id,p)
    b.writeUInt16LE(2,p+2)
    b.writeUInt32LE(3,p+4)
    b.writeUInt32LE(0,p+8)
    b.write('F'+i,p+8)
  })
  b.writeUInt32LE(0,182)
  b.writeUInt32LE(860,90)
  const out=imageFields(b)
  for(const key of ['owner','serial','lensserial','imageid']){
    assert.equal(get(out,'exif.'+key).private,true)
    assert.ok(!get(out,'exif.'+key).retain)
  }
  assert.equal(get(out,'exif.lensmodel').retain,true)
})

test('EXIF 3 reconhece UTF-8 declarado, editores, câmera e etiquetas privadas adicionais',()=>{
  const b=tiff()
  for(const [slot,tag,text] of [[0,0xa437,'Fotógrafa fictícia'],[1,0xa43c,'Edição 3']]){
    const value=Buffer.from(text+'\0')
    const p=122+12*slot,at=820+60*slot
    b.writeUInt16LE(tag,p)
    b.writeUInt16LE(129,p+2)
    b.writeUInt32LE(value.length,p+4)
    b.writeUInt32LE(at,p+8)
    b.set(value,at)
  }
  const out=imageFields(b)
  assert.equal(get(out,'exif.photographer').value,'Fotógrafa fictícia')
  assert.equal(get(out,'exif.photographer').private,true)
  assert.equal(get(out,'exif.metasoftware').value,'Edição 3')
  b[820]=255
  b.writeUInt16LE(0xf123,134)
  const broken=imageFields(b)
  assert.equal(get(broken,'exif.photographer').state,'incomplete')
  assert.equal(get(broken,'exif.other').state,'unsupported')
})

test('XMP lê atributos, listas RDF, histórico e aliases. Recusa entidades externas, prefixos falsos e XML incompleto',()=>{
  const xmpHeader=Buffer.from('http://ns.adobe.com/xap/1.0/\0')
  for(const b of [webp(),png(itxt('XML:com.adobe.xmp',sample)),jpeg([225,Buffer.concat([xmpHeader,sample])])]){
    const out=imageFields(b)
    assert.equal(get(out,'xmp.author').value,'Artista Fictício')
    assert.equal(get(out,'xmp.author.2').value,'Outro nome')
    assert.equal(get(out,'xmp.title').value,'Um & Dois')
    assert.ok(!get(out,'xmp.documentid').retain)
    assert.equal(get(out,'xmp.software').value,'Editor 2')
    assert.equal(get(out,'xmp.event').value,'saved')
    assert.equal(get(out,'xmp.history').state,'found')
    assert.equal(get(out,'xmp.editor').value,'Editor 1')
    assert.equal(get(out,'xmp.eventtime').value,'2025-10-11T14:15:16Z')
  }
  for(const text of ['<!DOCTYPE x [<!ENTITY a SYSTEM "file:///inexistente">]>'+sample,
    sample.subarray(0,-3),sample.toString().replace('&amp;','&externa;'),'<t:CreatorTool>Falso</t:CreatorTool>',
    '<t:CreatorTool xmlns:t="urn:outro">Falso</t:CreatorTool>','<a>'.repeat(30)+'</a>'.repeat(30)]){
    const out=imageFields(png(itxt('XML:com.adobe.xmp',text)))
    assert.ok(!get(out,'xmp.software'))
    assert.ok(out.limits.length>0)
  }
  assert.equal(get(imageFields(webp(0)),'structure.flags').risk,'warning')
})

test('APP13 Photoshop com IIM em UTF-8, campo repetido e comentário JPEG',()=>{
  const entry=(id,value,group=2)=>Buffer.concat([Buffer.of(28,group,id,0,Buffer.byteLength(value)),Buffer.from(value)])
  const iim=Buffer.concat([entry(90,'\x1b%G',1),entry(80,'Fulana Exemplo'),entry(90,'Cidade fictícia'),
    entry(25,'Palavra'),entry(25,'Outras'),entry(116,'© Exemplo')])
  const size=Buffer.alloc(4)
  size.writeUInt32BE(iim.length)
  const app=Buffer.concat([Buffer.from('Photoshop 3.0\0'+'8BIM'),Buffer.of(4,4,0,0),size,iim,Buffer.alloc(iim.length%2)])
  const out=imageFields(jpeg([237,app],[254,Buffer.from('Anotação')]))
  assert.deepEqual(out.limits,[])
  assert.equal(get(out,'iptc.city').value,'Cidade fictícia')
  assert.equal(get(out,'iptc.city').retain,undefined)
  assert.equal(get(out,'iptc.author').value,'Fulana Exemplo')
  assert.equal(get(out,'iptc.keywords.2').value,'Outras')
  assert.equal(get(out,'iptc.copyright').value,'© Exemplo')
  assert.equal(get(out,'jpeg.comment').value,'Anotação')
  assert.ok(imageFields(jpeg([237,app.subarray(0,-1)])).limits.length>0)
})

test('PNG com blocos de texto, prazo, CRC inválido, compactação, conteúdo privado e bytes após IEND',()=>{
  const corrupt=block('tEXt',Buffer.from('Author\0Não confiar'))
  corrupt[8]^=1
  const base=png(block('tEXt',Buffer.from('Software\0Teste')),itxt('Author','Pessoa fictícia'),
    block('tIME',Buffer.of(7,232,2,29,22,56,0)),itxt('Nome privado','valor privado'),
    block('zTXt',Buffer.from('Source\0\0ABC')),corrupt,block('vpAg',Buffer.of(42)))
  const out=imageFields(Buffer.concat([base,Buffer.of(1,2,3)]))
  assert.equal(get(out,'png.modified').value,'2024:02:29 22:56:00 UTC')
  assert.equal(get(out,'png.other').private,true)
  assert.doesNotMatch(get(out,'png.other').label,/privado/)
  assert.equal(get(out,'png.compressed').state,'unsupported')
  assert.equal(get(out,'png.unknown').state,'unsupported')
  assert.equal(get(out,'structure.crc').risk,'warning')
  assert.equal(get(out,'structure.trailing').risk,'warning')
  assert.equal(get(out,'png.software').retain,true)
  assert.ok(out.limits.length)
})

test('a releitura dos bytes gerados por writePNG confirma todos os textos selecionados e a ausência dos demais',async()=>{
  const original=photoPNG()
  const before=imageFields(original)
  const keep=before.fields.filter(f=>f.retain)
  assert.deepEqual(keep.map(f=>f.code),['make','software','modified','capture','offset'].map(k=>'img.exif.'+k))
  const canvas={width:1,height:1,getContext:()=>({getImageData:()=>({data:Uint8Array.of(9,11,16,255)})})}
  for(const list of [[],keep,keep.slice(1,2)]){
    const blob=await writePNG(canvas,list)
    const after=imageFields(new Uint8Array(await blob.arrayBuffer()))
    const relevant=({code,label,value,retain})=>({code,label,value,retain})
    assert.deepEqual(after.limits,[])
    assert.deepEqual(after.fields.map(relevant),list.map(relevant))
    assert.ok(after.fields.every(f=>f.copied&&f.private))
    assert.doesNotMatch(JSON.stringify(after),/10\.341667|AutorFicticio/)
  }
  assert.deepEqual(original,photoPNG())
})

test('um prefixo Redact forjado não torna confiável um valor rejeitado',()=>{
  for(const [key,value] of [['gps.coordinates','23'],['exif.serial','123'],['exif.offset','+18:00'],
    ['exif.capture','2023:02:29 04:04:04'],['xmp.software','<img>'],['png.title','\ufeffTítulo'],
    ['png.comment','https://destino.invalid/'],['png.description','A'.repeat(161)],['jpeg.comment','Texto\u202eexe'],
    ['iptc.author','@abc'],['__proto__','Nome'],['exif.owner','Nome'],['structure.trailing','ok']]){
    const out=imageFields(png(copied(key,value)))
    assert.ok(!out.fields.some(f=>f.retain),key)
    assert.ok(out.limits.length)
  }
  const out=imageFields(png(copied('exif.make','Uma'),copied('exif.make','Outra')))
  assert.equal(out.fields.filter(f=>f.retain).length,1)
  assert.ok(out.limits.length)
})

test('leituras interrompidas e muitas etiquetas não lançam erros nem excedem os limites',()=>{
  for(const bytes of [tiff(),webp(),photoPNG(),jpeg([254,Buffer.from('Teste')])]){
    for(let i=16;i<bytes.length;i+=7){
      const out=imageFields(bytes.subarray(0,i),bytes.length)
      assert.ok(out.limits.length>0)
    }
  }
  const out=imageFields(png(...Array.from({length:220},()=>itxt('Title','Teste'))))
  assert.ok(out.fields.length<=160)
  assert.ok(out.limits.length)
})
