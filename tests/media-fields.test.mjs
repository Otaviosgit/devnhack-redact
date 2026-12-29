import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mediaFields} from '../public/core/media-fields.js'
import {block} from '../public/core/png.js'
import {png,tiff,tinyJPEG} from './photo-fixture.mjs'

// Amostras geradas em memória. Sem ler arquivos pessoais nem depender de codecs.
const str=s=>Buffer.from(s,'latin1')
const cat=(...parts)=>Buffer.concat(parts.map(x=>typeof x==='string'?str(x):x))
const u=(n,width=4,le=false)=>{
  const bytes=Buffer.alloc(width)
  if(width===8)bytes.writeBigUInt64BE(BigInt(n))
  else if(le)bytes.writeUIntLE(n,0,width)
  else bytes.writeUIntBE(n,0,width)
  return bytes
}
const le=(n,w)=>u(n,w,true)
const box=(type,...parts)=>{
  const body=cat(...parts)
  return cat(u(body.length+8),type,body)
}
const waveBlock=(type,...parts)=>{
  const body=cat(...parts)
  return cat(type,le(body.length),body,Buffer.alloc(body.length%2))
}
const signature=brand=>box('ftyp',brand,u(0),brand)
const get=(report,code)=>report?.fields.find(f=>f.code===code)
const inspect=(bytes,suffix='bin')=>mediaFields(bytes,bytes.length,suffix)
const hidden=/Fictici|privado\.test|23\.456|[?]token|<script|PaiSecreto|GPS_REAL/
function valid(report){
  assert.ok(report?.limits.length>0)
  assert.equal(get(report,'media.structure'),undefined)
  assert.doesNotMatch(JSON.stringify(report),hidden)
  assert.equal(report.fields.length,new Set(report.fields.map(f=>f.code)).size)
}

test('TIFF clássico nas duas ordens de bytes, datas mascaráveis e GPS reduzido a presença',()=>{
  for(const little of [true,false]){
    const report=inspect(tiff(little),'mp4')
    valid(report)
    assert.equal(report.format,'TIFF')
    assert.ok(!report.extensions.includes('mp4'))
    assert.equal(get(report,'media.capture').value,'2024:02:29 13:14:15')
    assert.equal(get(report,'media.zone').value,'-03:00')
    assert.deepEqual(report.fields.filter(f=>f.private).map(f=>f.code),['media.modified','media.capture','media.zone'])
    for(const key of ['author','maker','software','gps'])assert.equal(get(report,'media.'+key).risk,'privacy')
    assert.equal(get(report,'media.gps').state,'found')
    assert.equal(get(report,'media.orientation').value,'6')
    assert.equal(get(report,'media.otherImages').state,'incomplete')
  }
  const width=cat('II',le(42,2),le(8),le(2,2),le(256,2),le(3,2),le(1),le(4000),le(257,2),le(4,2),le(1),le(3000),le(0))
  assert.equal(get(inspect(width),'media.dimensions').value,'4000 × 3000 px')
})

test('Diretórios truncados, duplicatas, ponteiro GPS ambíguo, divisores nulos e dia inválido',()=>{
  for(const change of [
    bytes=>bytes.writeUInt32LE(0,bytes.readUInt32LE(202)+4),
    bytes=>bytes.writeUInt32LE(91,bytes.readUInt32LE(202)),
    bytes=>bytes.writeUInt32LE(8,90),
    bytes=>bytes.writeUInt32LE(182,202),
    bytes=>bytes.writeUInt16LE(1,194),
    bytes=>bytes.writeUInt16LE(65000,180)
  ]){
    const bytes=tiff()
    change(bytes)
    assert.equal(get(inspect(bytes),'media.gps').state,'incomplete')
  }
  const report=inspect(tiff(true,{date:'2023:02:29 10:00:00',offset:''}))
  assert.equal(get(report,'media.capture').state,'incomplete')
  assert.ok(report.limits.some(s=>s.includes('fuso')))
  const bad=tiff()
  bad.writeUInt16LE(271,22)
  assert.equal(get(inspect(bad),'media.structure').state,'incomplete')
  assert.equal(get(inspect(str('MM\0+')),'media.bigtiff').state,'unsupported')
})

function imageFile(brand,{indirect=true,encrypted=false,split=false,extra=false}={}){
  const header=signature(brand)
  const exif=cat(u(6),'Exif\0\0',tiff())
  const payload=box('mdat',exif)
  const properties=box('iprp',
    box('ipco',box('ispe',u(0),u(20),u(12)),box('ispe',u(0),u(1200),u(800)),box('irot',u(3,1)),box('auxC',u(0))),
    box('ipma',u(0),u(1),u(1,2),Buffer.of(2,0x82,3)))
  const item=(key,type,locked=0)=>box('infe',u(2<<24),u(key,2),u(locked,2),type,'\0')
  const names=box('iinf',u(0),u(3,2),item(1,brand==='avif'?'av01':'hvc1'),item(2,'Exif',+encrypted),item(3,'grid'))
  const location=box('iloc',u(1<<24),Buffer.of(0x44,0),u(1,2),u(2,2),u(+indirect,2),u(0,2),u(split?2:1,2),
    u(indirect?0:header.length+8),u(exif.length),split?cat(u(0),u(2)):'')
  const directory=box('meta',u(0),box('pitm',u(0),u(1,2)),properties,names,location,indirect?box('idat',exif):'',
    extra?box('pitm',u(0),u(1,2)):'')
  return cat(header,indirect?'':payload,directory)
}
test('HEIC, HEIF e AVIF usam associação da imagem principal, orientação e item EXIF em idat ou mdat',()=>{
  for(const [brand,label] of [['heic','HEIC'],['mif1','HEIF'],['avif','AVIF']]){
    for(const indirect of [false,true]){
      const report=inspect(imageFile(brand,{indirect}))
      valid(report)
      assert.equal(report.format,label)
      assert.equal(get(report,'media.dimensions').value,'1200 × 800 px')
      assert.equal(get(report,'media.rotation').value,'270° anti-horário')
      assert.equal(get(report,'media.otherImages').state,'incomplete')
      assert.equal(get(report,'media.items').value,'3')
      assert.equal(get(report,'media.exif').state,'found')
      assert.equal(get(report,'media.gps').state,'found')
    }
  }
})
test('HEIF com EXIF fragmentado ou protegido, item primário duplicado e estrutura truncada',()=>{
  const fragmented=inspect(imageFile('heic',{split:true}))
  assert.equal(get(fragmented,'media.exif').state,'incomplete')
  assert.equal(get(fragmented,'media.gps'),undefined)
  const locked=inspect(imageFile('avif',{encrypted:true}))
  assert.ok(locked.limits.some(l=>l.includes('protegidos')))
  assert.equal(get(locked,'media.gps'),undefined)
  assert.notEqual(get(locked,'media.exif')?.state,'absent')
  assert.equal(get(inspect(imageFile('heic',{extra:true})),'media.structure').state,'incomplete')
  for(const bytes of [imageFile('avif').subarray(0,-1),cat(signature('heic'),u(1),'meta',u(1,8))]){
    assert.equal(get(inspect(bytes),'media.structure').state,'incomplete')
  }
})

function movie({v=0}={}){
  const n=v===1?8:4
  const track=box('trak',box('tkhd',u(v<<24),Buffer.alloc(v?84:72),u(1920*65536),u(1080*65536)))
  const header=box('mvhd',u(v<<24),u(3682844800,n),u(0,n),u(1000),u(45123,n))
  const entries=[['author','AutorFicticio'],['software','AppFicticio'],['location.ISO6709','-23.456-045.230/'],['creationdate','2024-02-29T17:20:03-0300']]
  const keys=box('keys',u(0),u(entries.length),...entries.map(([key])=>box('mdta','com.apple.quicktime.'+key)))
  const values=box('ilst',...entries.map(([,value],i)=>box(u(i+1),box('data',u(1),u(0),value))))
  return box('moov',header,track,box('udta',box('meta',u(0),keys,values)))
}
test('MP4 e MOV leem dimensões, duração e etiquetas declaradas sem repassar valores privados',()=>{
  for(const [type,label] of [['isom','MP4'],['qt  ','MOV'],['M4A ','M4A']]){
    for(const v of [0,1]){
      const report=inspect(cat(signature(type),movie({v})))
      valid(report)
      assert.equal(report.format,label)
      assert.equal(get(report,'media.duration').value,'45,123 s')
      assert.equal(get(report,'media.dimensions').value,'1920 × 1080 px')
      assert.equal(get(report,'media.gps').state,'found')
      assert.equal(get(report,'media.author').risk,'privacy')
      assert.equal(get(report,'media.software').risk,'privacy')
      assert.equal(get(report,'media.recorded').private,true)
      assert.ok(get(report,'media.created').value.includes('2020'))
    }
  }
})
test('Vídeo grande salta o mdat com tamanho de 64 bits e só lê moov se disponível na cauda',()=>{
  const n=5*1024*1024*1024
  const header=signature('qt  '),head=cat(header,u(1),'mdat',u(n,8))
  const last=movie(),size=header.length+n+last.length
  const report=mediaFields(head,size,'mov',last)
  valid(report)
  assert.equal(get(report,'media.duration').value,'45,123 s')
  const missing=mediaFields(head,size,'mov')
  assert.equal(get(missing,'media.structure').state,'incomplete')
  assert.equal(get(missing,'media.duration'),undefined)
  const fake=inspect(cat(signature('mp42'),box('mdat',movie())))
  assert.equal(get(fake,'media.duration'),undefined)
})

const jumb=()=>box('jumb',box('jumd',Buffer.from('6332706100110010800000aa00389b71','hex'),Buffer.of(3),'c2pa\0'),box('jumb',box('free','Ficticio')))
const jpegWith=data=>{
  const body=cat('JP',u(1,2),u(1),data)
  return cat(Buffer.of(255,216,255,235),u(body.length+2,2),body,tinyJPEG().subarray(2))
}
test('C2PA em JPEG, PNG, RIFF e BMFF é presença estrutural apenas. Nenhum dado de autoria ou URL sai',()=>{
  const bmff=cat(signature('avif'),box('uuid',Buffer.from('d8fec3d61b0e483c92975828877ec481','hex'),u(0),'manifest\0',u(0,8),jumb()))
  for(const bytes of [png(block('caBX',jumb())),jpegWith(jumb()),waveBlock('RIFF','WEBP',waveBlock('C2PA',jumb())),bmff]){
    const report=inspect(bytes)
    valid(report)
    assert.equal(get(report,'c2pa.presence').state,'found')
    assert.equal(get(report,'c2pa.integrity').state,'unsupported')
    assert.equal(get(report,'c2pa.trust').state,'unsupported')
  }
  const bad=png(block('caBX',str('https://privado.test/?token=123')))
  assert.equal(get(inspect(bad),'c2pa.presence').state,'incomplete')
  assert.doesNotMatch(JSON.stringify(inspect(bad)),hidden)
  assert.equal(inspect(png(block('tEXt',jumb()))),null)
  assert.equal(inspect(tinyJPEG()),null)
  assert.equal(inspect(cat('texto c2pa',jumb())),null)
  assert.equal(get(inspect(jpegWith(jumb().subarray(0,40))),'c2pa.presence').state,'incomplete')
})

test('C2PA em diretório TIFF e bloco JUMBF interno inconsistente',()=>{
  const manifest=jumb()
  const carrier=cat('II',le(42,2),le(8),le(1,2),le(52545,2),le(7,2),le(manifest.length),le(26),le(0),manifest)
  const report=inspect(carrier)
  valid(report)
  assert.equal(get(report,'c2pa.presence').state,'found')
  assert.equal(get(report,'c2pa.integrity').state,'unsupported')
  manifest.writeUInt32BE(0xffffffff,38)
  assert.equal(get(inspect(png(block('caBX',manifest))),'c2pa.presence').state,'incomplete')
})

test('WAV PCM e FLAC obtêm duração sem ler áudio. Campos textuais e capas ficam ocultos',()=>{
  const wav=waveBlock('RIFF','WAVE',waveBlock('fmt ',le(1,2),le(1,2),le(8000),le(16000),le(2,2),le(16,2)),
    waveBlock('LIST','INFO',waveBlock('IART','AutorFicticio\0'),waveBlock('ISFT','AppFicticio\0')),waveBlock('data',Buffer.alloc(32000)))
  const wave=inspect(wav)
  valid(wave)
  assert.equal(get(wave,'media.duration').value,'2 s')
  assert.equal(get(wave,'media.author').risk,'privacy')
  assert.equal(get(wave,'media.software').risk,'privacy')
  const props=cat(Buffer.alloc(10),u((48000*4096)+512),u(144000),Buffer.alloc(16))
  const artist='ARTIST=AutorFicticio'
  const tags=cat(le(0),le(1),le(artist.length),artist)
  const flac=inspect(cat('fLaC',u(34),props,Buffer.of(4),u(tags.length,3),tags,Buffer.of(134,0,0,5),'image'))
  valid(flac)
  assert.equal(get(flac,'media.duration').value,'3 s')
  assert.equal(get(flac,'media.rate').value,'48000 Hz')
  assert.equal(get(flac,'media.author').risk,'privacy')
  assert.equal(get(flac,'media.cover').state,'unsupported')
  assert.equal(get(inspect(wav.subarray(0,32)),'media.structure').state,'incomplete')
})

test('ID3 não basta para afirmar MP3. A duração por taxa constante é estimativa',()=>{
  const entry=cat('TPE1',u(14),u(0,2),Buffer.of(3),'AutorFicticio')
  const tags=cat('ID3',Buffer.of(4,0,0),u(entry.length),entry)
  const report=inspect(tags)
  assert.equal(report.format,'ID3')
  assert.equal(get(report,'media.author').risk,'privacy')
  const frame=cat(Buffer.of(255,251,144,0),Buffer.alloc(413))
  const audio=inspect(cat(tags,frame,frame))
  valid(audio)
  assert.equal(audio.format,'MP3')
  assert.equal(get(audio,'media.duration').origin,'inferred')
  assert.equal(get(audio,'media.rate').value,'44100 Hz')
  assert.equal(inspect(frame),null)
})

test('Limites de blocos, tamanhos excessivos e truncamentos sistemáticos não impedem retorno',()=>{
  const flood=cat(signature('heic'),...Array(9000).fill(box('free')))
  assert.equal(get(inspect(flood),'media.structure').state,'incomplete')
  const weird=cat(signature('isom'),u(1),'moov',Buffer.alloc(8,255))
  assert.equal(get(inspect(weird),'media.structure').state,'incomplete')
  for(const sample of [imageFile('avif'),tiff(false),cat(signature('mp42'),movie()),jpegWith(jumb())]){
    for(let i=0;i<sample.length;i+=5){
      const result=inspect(sample.subarray(0,i))
      assert.doesNotMatch(JSON.stringify(result),hidden)
      if(result)assert.ok(result.limits.length)
    }
  }
  assert.equal(mediaFields(new Uint8Array([0,1]),Number.MAX_SAFE_INTEGER+2,''),null)
})
