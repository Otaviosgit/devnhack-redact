import test from 'node:test'
import assert from 'node:assert/strict'
import { stillPrivacy } from '../public/core/still-privacy.js'
import { imageFields } from '../public/core/image-fields.js'
import { tiff, tinyJPEG } from './photo-fixture.mjs'

const read=stillPrivacy
const sig=Buffer.from('GIF89a')
const screen=Buffer.of(1,0,1,0,128,0,0,0,0,0,255,255,255)
const frame=Buffer.of(44,0,0,0,0,1,0,1,0,0,2,2,68,1,0)
const gce=Buffer.of(33,249,4,1,5,0,0,0)
const app=(name,value)=>Buffer.concat([Buffer.of(33,255,11),Buffer.from(name),Buffer.of(value.length),value,Buffer.of(0)])
const loop=app('NETSCAPE2.0',Buffer.of(1,0,0))
const xmp=app('XMP DataXMP',Buffer.from('pacote-ficticio'))
const comment=value=>Buffer.concat([Buffer.of(33,254,value.length),Buffer.from(value),Buffer.of(0)])
const gif=(...items)=>Buffer.concat([sig,screen,...items,Buffer.of(59)])
const codes=out=>out.fields.filter(f=>f.removable).map(f=>f.code)
const find=(out,key)=>out.fields.find(f=>f.code===key)
const note='still.gif.comment',metadata='still.gif.xmp'
const blocked=(input,ext,id)=>{
  const out=read(input,ext)
  assert.ok(out.limits.length>0)
  assert.deepEqual(codes(out),[])
  assert.throws(()=>read(input,ext,[id]),/original foi preservado/)
}

test('GIF animado remove cada grupo escolhido sem alterar controle, paletas, repetição ou dados LZW',()=>{
  const input=gif(loop,gce,comment('Pessoa Ficticia'),frame,xmp,gce,comment('Notas'),frame)
  const original=Buffer.from(input)
  const out=read(input,'gif')
  assert.deepEqual(codes(out),[note,metadata])
  assert.equal(find(out,note).private,true)
  assert.equal(find(out,'still.gif.frames').value,'2')
  for(const [selection,expected] of [
    [[note],gif(loop,gce,frame,xmp,gce,frame)],
    [[metadata],gif(loop,gce,comment('Pessoa Ficticia'),frame,gce,comment('Notas'),frame)],
    [[note,metadata],gif(loop,gce,frame,gce,frame)]
  ]){
    const result=read(input,'gif',selection)
    assert.equal(result.mime,'image/gif')
    assert.equal(result.ext,'gif')
    assert.deepEqual(Buffer.from(result.output),expected)
    assert.deepEqual(codes(read(result.output,'gif')),codes(out).filter(id=>!selection.includes(id)))
    assert.deepEqual(input,original)
  }
})

test('GIF lê um comentário ASCII privado sem exibir controle, bloqueia nomes inventados e extensão errada',()=>{
  const input=gif(comment('nome teste'),frame)
  const out=read(input,'GIF')
  assert.equal(find(out,note).value,'nome teste')
  assert.doesNotMatch(JSON.stringify(out).replace('nome teste',''),/nome teste/)
  assert.doesNotMatch(JSON.stringify(read(gif(comment('a\0b'),frame),'gif')),/a\\u0000b/)
  for(const s of [[],[metadata],['still.gif.frames'],[note,note],['inventado'],{},'texto'])assert.throws(()=>read(input,'gif',s))
  blocked(input,'jpg',note)
  assert.equal(read(tinyJPEG(),'gif'),null)
})

test('GIF verifica o código de parada, tamanho da imagem, sub-blocos, dimensões e paletas',()=>{
  const basic=gif(comment('exemplo'),frame)
  for(const i of [6,8,11,basic.length-10,basic.length-5,basic.length-3,basic.length-2,basic.length-1]){
    const input=Buffer.from(basic)
    input[i]=i===6||i===8?0:255
    blocked(input,'gif',note)
  }
  blocked(gif(gce,gce,frame),'gif',note)
  blocked(gif(loop,loop,frame),'gif',note)
  blocked(gif(comment('x'),app('OUTRO APP01',Buffer.of(7)),frame),'gif',note)
  blocked(Buffer.concat([basic,Buffer.of(0,0,0)]),'gif',note)
  blocked(gif(frame,gce),'gif',note)
  blocked(gif(...Array(513).fill(frame)),'gif',note)
})

test('GIF verifica o crescimento do dicionário LZW sem produzir pixels',()=>{
  // clear, 0, 1, 6 (cadeia 0,1), 8 (cadeia 0,1,0), fim
  const stream=Buffer.alloc(3)
  let shift=0
  for(const [code,bits] of [[4,3],[0,3],[1,3],[6,3],[8,4],[5,4]]){
    for(let i=0;i<bits;i++,shift++)if(code&(1<<i))stream[shift>>3]|=1<<(shift&7)
  }
  const f=Buffer.concat([frame.subarray(0,11),Buffer.of(3),stream,Buffer.of(0)])
  f[5]=7
  const b=gif(comment('nome'),f)
  b[6]=7
  assert.deepEqual(codes(read(b,'gif')),[note])
  assert.deepEqual(codes(read(read(b,'gif',[note]).output,'gif')),[])
  const bad=Buffer.from(b)
  bad[bad.length-3]|=128
  blocked(bad,'gif',note)
})

function classic(le=true,rgb=false,multi=false){
  const b=Buffer.alloc(512)
  const u16=(i,v)=>le?b.writeUInt16LE(v,i):b.writeUInt16BE(v,i)
  const u32=(i,v)=>le?b.writeUInt32LE(v,i):b.writeUInt32BE(v,i)
  b.write(le?'II':'MM')
  u16(2,42)
  u32(4,8)
  const channels=rgb?3:1
  const entries=[
    [256,4,2],[257,3,2],[258,3,Array(channels).fill(8)],[259,3,1],[262,3,rgb?2:1],
    [270,2,'AB'],[273,4,multi?[448,480]:448],[277,3,channels],[278,4,multi?1:2],
    [279,4,multi?[channels*2,channels*2]:channels*4],[282,5,[72,1]],[283,5,[72,1]],
    [284,3,1],[296,3,2],[305,2,'App Exemplo'],[315,2,'Autoria Ficticia']
  ]
  const positions=new Map()
  let next=220
  u16(8,entries.length)
  entries.forEach(([tag,type,value],i)=>{
    const p=10+i*12
    positions.set(tag,p)
    const list=type===2?Buffer.from(value+'\0'):Array.isArray(value)?value:[value]
    const size=list.length*(type===2?1:type===3?2:4)
    u16(p,tag)
    u16(p+2,type)
    u32(p+4,type===5?1:list.length)
    const at=size>4?next:p+8
    if(size>4){
      u32(p+8,at)
      next+=size+size%2
    }
    if(type===2)b.set(list,at)
    else list.forEach((v,index)=>type===3?u16(at+index*2,v):u32(at+index*4,v))
  })
  for(let i=0;i<channels*4;i++)b[(multi&&i>=channels*2?480-channels*2:448)+i]=i*17+1
  return {b,positions}
}

const software='still.tiff.software',author='still.tiff.author',description='still.tiff.description'
test('TIFF II/MM em cinza e RGB com uma ou duas faixas apaga os bytes e preserva o restante',()=>{
  for(const le of [true,false])for(const rgb of [true,false])for(const multi of [true,false]){
    const {b}=classic(le,rgb,multi)
    const before=Buffer.from(b)
    const input=Buffer.concat([Buffer.alloc(5),b]).subarray(5)
    const out=read(input,'tiff')
    assert.deepEqual(codes(out),[description,software,author])
    assert.equal(find(out,author).private,true)
    const first=read(input,'tiff',[author])
    assert.equal(first.mime,'image/tiff')
    assert.deepEqual(codes(read(first.output,'tiff')),[description,software])
    assert.equal(Buffer.from(first.output).includes('Autoria Ficticia'),false)
    assert.equal(Buffer.from(first.output).includes('App Exemplo'),true)
    const cleaned=read(first.output,'tif',[software,description])
    assert.deepEqual(codes(read(cleaned.output,'tif')),[])
    assert.deepEqual(imageFields(cleaned.output).fields,[])
    assert.equal(Buffer.from(cleaned.output).includes('App Exemplo'),false)
    assert.deepEqual(Buffer.from(cleaned.output.subarray(448)),before.subarray(448))
    assert.deepEqual(input,before)
  }
})

test('TIFF bloqueia sobreposições, conteúdo residual, referências ambíguas, compressão e diretórios não suportados',()=>{
  const {b,positions}=classic()
  const tests=[
    z=>z.writeUInt32LE(8,10+12*positions.size),
    z=>z.writeUInt32LE(448,positions.get(315)+8),
    z=>z.writeUInt32LE(b.readUInt32LE(positions.get(305)+8),positions.get(315)+8),
    z=>z.writeUInt32LE(99,positions.get(279)+8),
    z=>z.writeUInt32LE(100,positions.get(273)+8),
    z=>z.writeUInt16LE(5,positions.get(259)+8),
    z=>z.writeUInt16LE(305,positions.get(315)),
    z=>z.writeUInt16LE(34665,positions.get(315)),
    z=>z.writeUInt16LE(16,positions.get(258)+8),
    z=>z.writeUInt16LE(43,2),
    z=>z[511]=1
  ]
  for(const alter of tests){
    const input=Buffer.from(b)
    alter(input)
    blocked(input,'tif',author)
  }
  blocked(tiff(),'tiff',author)
  blocked(b,'jpg',author)
})

test('leitor serializado e leituras interrompidas não divulgam conteúdo ou produzem cópia incompleta',()=>{
  const worker=Function('return ('+read.toString()+')')()
  for(const [b,ext,id] of [[gif(comment('nome'),frame),'gif',note],[classic().b,'tif',author]]){
    assert.deepEqual(worker(b,ext,[id]),read(b,ext,[id]))
    const size=ext==='gif'?b.length:452
    for(let i=7;i<size;i+=5)blocked(b.subarray(0,i),ext,id)
  }
})
