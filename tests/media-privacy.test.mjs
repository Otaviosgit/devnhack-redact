import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mediaPrivacy} from '../public/core/media-privacy.js'
import {launch} from './browser.mjs'

const join=(...parts)=>Buffer.concat(parts.map(p=>typeof p==='string'?Buffer.from(p,'latin1'):p))
const zeros=n=>Buffer.alloc(n)
const bytes=(...vals)=>Buffer.from(vals)
const be=(v,n=4)=>{const b=zeros(n);b.writeUIntBE(v,0,n);return b}
const le=(v,n=4)=>be(v,n).reverse()
const field=(r,key)=>r.fields.find(f=>f.code==='av.'+key)
const removable=r=>r.fields.filter(f=>f.removable).map(f=>f.code)
const checkCopy=async(input,ext,remove)=>{
  const before=Buffer.from(input)
  const res=await mediaPrivacy(input,ext,remove)
  const fresh=await mediaPrivacy(res.output,ext)
  assert.deepEqual(input,before)
  assert.notEqual(input.buffer,res.output.buffer)
  assert.deepEqual(res.fields,fresh.fields)
  for(const c of remove)assert.ok(!fresh.fields.some(f=>f.code===c))
  assert.equal(res.ext,ext)
  return Buffer.from(res.output)
}
const reject=async(input,ext,remove)=>{
  const before=Buffer.from(input)
  await assert.rejects(mediaPrivacy(input,ext,remove),{message:'A cópia não passou pelas validações de mídia. O original foi preservado.'})
  assert.deepEqual(input,before)
}
const samples=join(bytes(255,251,144,0),zeros(413))
const mp3Body=join(samples,samples,samples,samples)
const safe=n=>bytes(n>>>21,(n>>>14)&127,(n>>>7)&127,n&127)
const frame=(v,key,value)=>join(key,v===3?be(value.length):safe(value.length),zeros(2),value)
function mp3(v=4,more=zeros(0),flags=0){
  const tags=join(frame(v,'TPE1',join(bytes(0),'Artista Ficticio')),frame(v,'TIT2',join(bytes(0),'Ritmo 7')),more,zeros(19))
  return join('ID3',bytes(v,0,flags),safe(tags.length),tags,mp3Body,'TAG','Artista antigo',zeros(111))
}
const chunk=(key,...items)=>{
  const data=join(...items)
  return join(key,le(data.length),data,zeros(data.length%2))
}
const info=chunk('LIST','INFO',chunk('IART','Autor de teste\0'),chunk('INAM','Notas\0'),chunk('ICMT','Privado\0'))
const pcm=join(le(1,2),le(1,2),le(44100),le(88200),le(2,2),le(16,2))
const waveBody=join(le(1234,2),le(12,2),zeros(2204))
const wave=(extra=zeros(0))=>chunk('RIFF','WAVE',chunk('fmt ',pcm),info,extra,chunk('data',waveBody))
const aviBody=chunk('00db',bytes(13,1,2,0))
const avi=()=>chunk('RIFF','AVI ',chunk('LIST','hdrl',chunk('avih',zeros(24),le(1),zeros(28)),
  chunk('LIST','strl',chunk('strh','vids','DIB ',zeros(48)),chunk('strf',le(40),le(1),le(1),le(1,2),le(24,2),zeros(24)))),
  info,chunk('LIST','movi',aviBody))

test('MP3 ID3v2.3 e 2.4 preservam quadros e áudio, inclusive com etiquetas repetidas, CAPA e ID3v1',async()=>{
  for(const v of [3,4]){
    const original=mp3(v,join(frame(v,'TPE1',join(bytes(0),'Outro nome')),frame(v,'APIC',join(bytes(0),'image/png\0',bytes(3,0),zeros(154)))))
    const read=await mediaPrivacy(original,'mp3')
    assert.equal(field(read,'mp3.artist').value,'Várias ocorrências')
    assert.equal(field(read,'mp3.artist').private,true)
    assert.equal(field(read,'mp3.title').value,'Ritmo 7')
    const partial=await checkCopy(original,'mp3',['av.mp3.artist','av.mp3.picture'])
    assert.equal(partial.indexOf(mp3Body),original.indexOf(mp3Body))
    assert.ok(!partial.includes('Outro nome')&&!partial.includes('Artista Ficticio')&&!partial.includes('image/png'))
    assert.ok(partial.includes('Artista antigo')&&partial.includes('Ritmo 7'))
    const full=await checkCopy(original,'mp3',removable(read))
    assert.deepEqual(full,mp3Body)
  }
})
test('MP3 bloqueia sinais de dessincronização, extensão, objeto, índice, corte, quadro MPEG inválido e tamanhos corrompidos',async()=>{
  const bad=mp3();bad[6]=255
  const broken=mp3();broken[broken.indexOf(mp3Body)+samples.length]=12
  for(const file of [mp3(3,zeros(0),128),mp3(4,zeros(0),64),mp3(4,frame(4,'PRIV','secreto')),
    mp3(4,frame(4,'CHAP','referencia')),bad,broken,mp3().subarray(0,45)]){
    const r=await mediaPrivacy(file,'mp3')
    assert.equal(removable(r).length,0)
    assert.equal(field(r,'mp3.partial').state,'incomplete')
    await reject(file,'mp3',['av.mp3.artist'])
  }
})
test('WAV e AVI tratam campos INFO individualmente sem deslocar dados de som ou imagem',async()=>{
  for(const [ext,input,body] of [['wav',wave(),waveBody],['avi',avi(),aviBody]]){
    const r=await mediaPrivacy(input,ext)
    assert.equal(field(r,ext+'.artist').value,'Autor de teste')
    const out=await checkCopy(input,ext,['av.'+ext+'.artist'])
    assert.ok(!out.includes('Autor de teste')&&out.includes('Notas')&&out.includes('Privado'))
    assert.equal(input.indexOf(body),out.indexOf(body))
    assert.equal(input.length,out.length)
    const full=await checkCopy(input,ext,removable(r))
    assert.ok(!full.includes('INFO')&&!full.includes('Notas')&&!full.includes('Privado'))
    assert.equal(full.indexOf(body),input.indexOf(body))
  }
})
test('WAV mantém produção, sinaliza resíduos, permite XMP e impede sanitização quando truncado ou assinado',async()=>{
  const file=wave(join(chunk('_PMX','dado XMP'),chunk('bext','Sincro'),chunk('JUNK','Outro dado')))
  const r=await mediaPrivacy(file,'wav')
  assert.ok(!field(r,'wav.bext').removable&&field(r,'wav.padding'))
  const out=await checkCopy(file,'wav',['av.wav.xmp'])
  assert.ok(!out.includes('dado XMP')&&out.includes('Sincro')&&out.includes('Outro dado'))
  await reject(file,'wav',['av.wav.bext'])
  await reject(file.subarray(0,file.length-1),'wav',['av.wav.artist'])
  await reject(wave(chunk('C2PA','assinatura')),'wav',['av.wav.artist'])
})
const block=(type,body)=>join(bytes(type),be(body.length,3),body)
const streaminfo=block(0,join(be(256,2),be(256,2),zeros(6),be(44100*16,3),bytes(240),be(256),zeros(16)))
const string=s=>join(le(s.length),s)
function crc(input,bits,poly){
  let x=0
  for(const v of input){
    x^=v<<(bits-8)
    for(let i=0;i<8;i++)x=((x<<1)^(x>>(bits-1)?poly:0))&((1<<bits)-1)
  }
  return be(x,bits/8)
}
const head=bytes(255,248,137,8,0)
const frameStart=join(head,crc(head,8,7),bytes(0,0,0))
const flacBody=join(frameStart,crc(frameStart,16,32773))
function flac(vendor='Test Encoder',extra=zeros(0),tail=false){
  const tags=block(tail?132:4,join(string(vendor),le(3),string('ARTIST=Fulano'),string('TITLE=Sonata'),string('LOCATION=Local privado')))
  const pic=block(tail?6:134,join(be(3),be(9),'image/png',be(0),be(1),be(1),be(24),be(0),be(4),'Capa'))
  return join('fLaC',streaminfo,extra,tail?join(pic,tags):join(tags,pic),flacBody)
}
test('FLAC mantém dados codificados e propriedade do último bloco ao remover comentários, identificação e capa',async()=>{
  for(const vendor of ['X','Test Encoder']){
    for(const tail of [false,true]){
      const file=flac(vendor,zeros(0),tail)
      const r=await mediaPrivacy(file,'flac')
      assert.equal(field(r,'flac.artist').value,'Fulano')
      assert.equal(field(r,'flac.location').private,true)
      const partial=await checkCopy(file,'flac',['av.flac.location','av.flac.artist'])
      assert.ok(!partial.includes('Fulano')&&!partial.includes('Local privado')&&partial.includes('TITLE=Sonata')&&partial.includes('Capa'))
      const ind=await checkCopy(file,'flac',['av.flac.vendor'])
      assert.ok(ind.includes('ARTIST=Fulano')&&!ind.includes(vendor))
      const out=await checkCopy(file,'flac',removable(r))
      assert.ok(!out.includes('Capa')&&!out.includes('Sonata')&&!out.includes('Local privado'))
      assert.equal(out.length,file.length)
      assert.deepEqual(out.subarray(out.length-flacBody.length),flacBody)
    }
  }
})
test('FLAC recusa tamanho corrompido, CRC inesperado, preenchimento com resíduos e bloco de aplicativo',async()=>{
  const damaged=flac();damaged[43]=255
  const corruptHead=flac();corruptHead[corruptHead.length-flacBody.length+5]^=1
  const corruptTail=flac();corruptTail[corruptTail.length-2]^=1
  for(const file of [damaged,corruptHead,corruptTail,flac('Enc',block(1,'residuo')),flac('Enc',block(2,'teste'))])await reject(file,'flac',['av.flac.title'])
})

const box=(type,...parts)=>{
  const payload=join(...parts)
  return join(be(payload.length+8),type,payload)
}
const full=(type,...parts)=>box(type,zeros(4),...parts)
const movBody=join(bytes(23,8,6,0),bytes(0,23,5,0))
const item=(name,text)=>box(name,box('data',be(1),be(0),text))
function movie({qt=false,external=false,extended=false,keys=false,bad=false,extra=zeros(0)}={}){
  const ftyp=box('ftyp',qt?'qt  ':'isom',be(0),'mp42')
  const media=box('mdat',movBody)
  const off=bad?4:ftyp.length+8
  const stbl=box('stbl',full('stsd',be(1),box('raw ',zeros(6),be(1,2),zeros(16),be(1,2),be(1,2),zeros(50))),
    full('stts',be(1),be(2),be(1000)),full('stsc',be(1),be(1),be(2),be(1)),full('stsz',be(4),be(2)),
    extended?full('co64',be(1),be(0),be(off)):full('stco',be(1),be(off)))
  const dinf=box('dinf',full('dref',be(1),box('url ',be(external?0:1))))
  const hdlr=full('hdlr',be(0),'vide',zeros(13))
  const times=(type,idSize,...rest)=>{
    const stamp=join(extended?be(0):'',be(3990000000))
    return box(type,bytes(extended?1:0,0,0,0),stamp,stamp,be(idSize),...rest,extended?be(0):'',be(2000),
      zeros(type==='mvhd'?80:type==='tkhd'?60:4))
  }
  const trak=box('trak',times('tkhd',1,be(0)),box('mdia',times('mdhd',1000),hdlr,box('minf',dinf,stbl)))
  const meta=keys?box('meta',hdlr,full('keys',be(2),box('mdta','com.apple.quicktime.location.ISO6709'),
    box('mdta','com.apple.quicktime.model')),box('ilst',item(be(1),'+01.1111+002.2222/'),item(be(2),'Aparelho-A'))):
    full('meta',hdlr,box('ilst',item('©ART','Criador Q'),item('©nam','Festa X')))
  const udta=box('udta',box('©xyz',be(6,2),zeros(2),'Regiao'),meta)
  return join(ftyp,media,box('moov',times('mvhd',1000),trak,udta),extra)
}
test('MP4 e MOV preservam mdat e deslocamentos ao retirar horários e etiquetas clássicas e Apple mdta',async()=>{
  for(const qt of [false,true]){
    for(const extended of [false,true]){
      const file=movie({qt,extended,keys:qt}),ext=qt?'mov':'mp4'
      const r=await mediaPrivacy(file,ext)
      assert.ok(field(r,'mp4.created').removable)
      assert.equal(field(r,'mp4.location').private,true)
      if(qt)assert.equal(field(r,'mp4.device').value,'Aparelho-A')
      else assert.equal(field(r,'mp4.artist').value,'Criador Q')
      const partial=await checkCopy(file,ext,['av.mp4.location','av.mp4.created'])
      assert.ok(!partial.includes('Regiao')&&!partial.includes('+01.1111')&&partial.includes(qt?'Aparelho-A':'Criador Q'))
      assert.ok(field(await mediaPrivacy(partial,ext),'mp4.changed'))
      const full=await checkCopy(file,ext,removable(r))
      assert.ok(!full.includes('Aparelho-A')&&!full.includes('Criador Q')&&!full.includes(be(3990000000)))
      assert.equal(full.length,file.length)
      assert.equal(full.indexOf(movBody),file.indexOf(movBody))
    }
  }
})
test('MP4 deixa referências externas, UUID, fragmentação, tabelas inválidas e tamanhos quebrados somente para inspeção',async()=>{
  for(const file of [movie({external:true}),movie({bad:true}),movie({extra:box('moof')}),movie({extra:box('uuid',zeros(16))}),movie().subarray(0,86)]){
    const r=await mediaPrivacy(file,'mp4')
    assert.ok(field(r,'mp4.partial'))
    assert.equal(removable(r).length,0)
    await reject(file,'mp4',['av.mp4.location'])
  }
})
function element(id,...parts){
  const payload=join(...parts),size=payload.length
  const key=be(id,Math.ceil(Math.log2(id+1)/8))
  return join(key,size>=127?be(16384+size,2):bytes(128+size),payload)
}
const cluster=element(0x1f43b675,element(0xe7,bytes(0)),element(0xa3,bytes(129,0,0,128,0,0)))
function mkv(web,crc=false){
  const header=element(0x1a45dfa3,element(0x4282,web?'webm':'matroska'))
  const info=element(0x1549a966,crc?element(0xbf,zeros(4)):'',element(0x4d80,'Mux'),element(0x5741,'Codificador'),
    element(0x4461,zeros(8)),element(0x7ba9,'Titulo '+'.'.repeat(150)))
  const track=element(0xae,element(0xd7,bytes(1)),element(0x73c5,bytes(1)),element(0x83,bytes(2)),
    element(0x86,'A_OPUS'),element(0x536e,'Voz privada'))
  return join(header,element(0x18538067,info,element(0x1654ae6b,track),cluster,element(0x1254c367,element(0x7373,'Teste'))))
}
test('WebM e MKV ocultam título, data e nome de pista com Void, preservando agrupamentos, programas e etiquetas gerais',async()=>{
  for(const web of [false,true]){
    const file=mkv(web),ext=web?'webm':'mkv'
    const r=await mediaPrivacy(file,ext)
    assert.deepEqual(removable(r).sort(),['av.mkv.date','av.mkv.name','av.mkv.title'])
    const out=await checkCopy(file,ext,removable(r))
    assert.ok(!out.includes('Voz privada')&&!out.includes('Titulo ')&&out.includes('Codificador')&&out.includes('Teste'))
    assert.equal(file.length,out.length)
    assert.equal(file.indexOf(cluster),out.indexOf(cluster))
    assert.deepEqual(await checkCopy(file,web?'weba':'mka',removable(r)),out)
    await reject(mkv(web,true),ext,['av.mkv.title'])
    await reject(file,ext,['av.mkv.software'])
  }
})
test('Seleção inválida, extensão enganosa, conteúdo desconhecido e teto de bytes',async()=>{
  const input=wave()
  for(const selection of [[],['av.wav.artist','av.wav.artist'],['av.mp3.artist'],['av.wav.artist','av.wav.fake'],'av.wav.artist'])await reject(input,'wav',selection)
  for(const unsupported of [Buffer.from('Outro arquivo'),box('ftyp','heic',zeros(8)),Buffer.alloc(32*1024*1024+1)]){
    assert.equal(await mediaPrivacy(unsupported,'wav'),null)
    await reject(unsupported,'wav',['av.wav.artist'])
  }
  assert.equal((await mediaPrivacy(input,'mp3')).format,'WAV')
  await reject(input,'mp3',['av.wav.artist'])
  const result=await mediaPrivacy(input,'wav',['av.wav.artist'])
  assert.equal(result.ext,'wav')
  assert.equal(result.mime,'audio/wav')
  assert.equal(result.format,'WAV')
  assert.ok(!JSON.stringify(result.fields).includes('Autor de teste'))
})
test('Chromium sem rede decodifica somente as amostras sintéticas e compara áudio antes e depois',async()=>{
  const browser=await launch()
  try{
    const context=await browser.newContext({offline:true})
    const net=[]
    context.on('request',r=>net.push(r.url()))
    const page=await context.newPage()
    for(const [input,ext] of [[wave(),'wav'],[mp3(),'mp3'],[flac(),'flac']]){
      const r=await mediaPrivacy(input,ext)
      const clean=await checkCopy(input,ext,removable(r))
      const [before,after]=await page.evaluate(async arr=>{
        const ctx=new OfflineAudioContext(1,1,44100)
        return Promise.all(arr.map(async b=>{
          const decoded=await ctx.decodeAudioData(Uint8Array.from(b).buffer)
          return {channels:decoded.numberOfChannels,rate:decoded.sampleRate,samples:Array.from(decoded.getChannelData(0))}
        }))
      },[Array.from(input),Array.from(clean)])
      assert.ok(before.samples.length>0,ext)
      assert.deepEqual(after,before,ext)
    }
    assert.deepEqual(net,[])
  }finally{await browser.close()}
})

// Um único quadro 32 × 32 de cor #00bb88, criado localmente com Canvas e
// VideoEncoder VP9 de Chromium. As embalagens são construídas abaixo.
const vp9=Buffer.from('824983424001f001f60638241c1840000020400027bffd8687055e975f0af7971416f4ca7089549b22b9b10bff4dbe1596bb1c9fd2a318f14544c7be221340279104ffff67dffffffff8422800','hex')
function videoMP4(){
  const ftyp=box('ftyp','isom',be(512),'isomiso2mp41')
  const matrix=join(be(65536),zeros(12),be(65536),zeros(12),be(1073741824))
  const time=join(be(3960000000),be(3960000000))
  const mvhd=full('mvhd',time,be(1000),be(1000),be(65536),be(256,2),zeros(10),matrix,zeros(24),be(2))
  const tkhd=box('tkhd',be(3),time,be(1),zeros(4),be(1000),zeros(16),matrix,be(32<<16),be(32<<16))
  const mdhd=full('mdhd',time,be(1000),be(1000),be(0x55c4,2),zeros(2))
  const hdlr=full('hdlr',zeros(4),'vide',zeros(12),'Video\0')
  const vmhd=box('vmhd',be(1),zeros(8))
  const dinf=box('dinf',full('dref',be(1),box('url ',be(1))))
  const vpcC=box('vpcC',bytes(1,0,0,0,0,10,0x82,1,1,1,0,0))
  const entry=box('vp09',zeros(6),be(1,2),zeros(16),be(32,2),be(32,2),be(72<<16),be(72<<16),
    zeros(4),be(1,2),zeros(32),be(24,2),bytes(255,255),vpcC)
  const stbl=box('stbl',full('stsd',be(1),entry),full('stts',be(1),be(1),be(1000)),
    full('stsc',be(1),be(1),be(1),be(1)),full('stsz',be(vp9.length),be(1)),full('stco',be(1),be(ftyp.length+8)))
  const trak=box('trak',tkhd,box('mdia',mdhd,hdlr,box('minf',vmhd,dinf,stbl)))
  const udta=box('udta',full('meta',full('hdlr',be(0),'mdir',zeros(13)),box('ilst',item('©nam','Privado'))))
  return join(ftyp,box('mdat',vp9),box('moov',mvhd,trak,udta))
}
function videoWebM(){
  const header=element(0x1a45dfa3,element(0x4282,'webm'),element(0x4287,bytes(4)),element(0x4285,bytes(2)))
  const duration=zeros(8);duration.writeDoubleBE(1000)
  const info=element(0x1549a966,element(0x2ad7b1,be(1000000,3)),element(0x4489,duration),element(0x7ba9,'Privado'),
    element(0x4d80,'Mux'),element(0x5741,'Teste'))
  const video=element(0xe0,element(0xb0,bytes(32)),element(0xba,bytes(32)))
  const track=element(0xae,element(0xd7,bytes(1)),element(0x73c5,bytes(1)),element(0x83,bytes(1)),
    element(0x86,'V_VP9'),element(0x23e383,be(1000000000)),video)
  const cluster=element(0x1f43b675,element(0xe7,bytes(0)),element(0xa3,bytes(129,0,0,128),vp9))
  return join(header,element(0x18538067,info,element(0x1654ae6b,track),cluster))
}
test('Chromium offline preserva os pixels de um quadro VP9 em MP4 e WebM após a remoção',async()=>{
  const browser=await launch()
  try{
    const context=await browser.newContext({offline:true})
    const outgoing=[]
    context.on('request',r=>{if(!r.url().startsWith('blob:'))outgoing.push(r.url())})
    const page=await context.newPage()
    for(const [input,ext] of [[videoMP4(),'mp4'],[videoWebM(),'webm']]){
      const r=await mediaPrivacy(input,ext)
      const clean=await checkCopy(input,ext,removable(r))
      assert.ok(!clean.includes('Privado'))
      const [before,after]=await page.evaluate(async ([arr,ext])=>{
        return Promise.all(arr.map(async data=>{
          const video=document.createElement('video')
          const local=URL.createObjectURL(new Blob([Uint8Array.from(data)],{type:'video/'+ext}))
          video.muted=true
          try{
            await new Promise((resolve,reject)=>{
              const timeout=setTimeout(()=>reject(new Error('Tempo esgotado')),5000)
              video.onerror=()=>{clearTimeout(timeout);reject(new Error('Falha de decodificação '+ext))}
              document.body.append(video)
              video.requestVideoFrameCallback(()=>{clearTimeout(timeout);video.pause();resolve()})
              video.src=local
              video.play().catch(reject)
            })
            const canvas=document.createElement('canvas')
            canvas.width=video.videoWidth;canvas.height=video.videoHeight
            const ctx=canvas.getContext('2d')
            ctx.drawImage(video,0,0)
            return Array.from(ctx.getImageData(0,0,canvas.width,canvas.height).data)
          }finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(local)}
        }))
      },[[Array.from(input),Array.from(clean)],ext])
      assert.equal(before.length,32*32*4)
      assert.ok(before[1]>100&&before[2]>75&&before[0]<40,ext)
      assert.deepEqual(after,before,ext)
    }
    assert.deepEqual(outgoing,[])
  }finally{await browser.close()}
})
