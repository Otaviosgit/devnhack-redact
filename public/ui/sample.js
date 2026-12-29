import {imageFields} from '../core/image-fields.js'
import {pixelReview,canvasSample} from '../core/pixel-review.js'
// Cartão fictício. O relevo e o retrato são desenhados aqui, sem imagens externas.
import {icon} from './icons.js'
import {openImage} from '../core/image.js'
import {block,writePNG} from '../core/png.js'
import {inspectPhoto} from '../core/photo.js'

function landscape(ctx,top=62) {
  const w=1080,h=267, field=ctx.createImageData(w,h)
  let seed=284
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const noise=Float32Array.from({length:65536},()=>rand()-.5)
  function value(x,y) {
    const i=(x|0)+256*(y|0), a=x%1,b=y%1
    return (1-b)*((1-a)*noise[i&65535]+a*noise[i+1&65535])+b*((1-a)*noise[i+256&65535]+a*noise[i+257&65535])
  }
  function fbm(x,y) {
    let r=0,a=1
    for(let i=0;i<7;i++) {r+=value(x,y)*a; x*=2.09;y*=2.09;a*=.54}
    return r
  }
  function pixel(x,y,r,g,b) {
    const i=(y*w+x)*4, v=(rand()-.5)*25
    field.data[i]=r+v;field.data[i+1]=g+v;field.data[i+2]=b+v;field.data[i+3]=255
  }
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const sky=Math.min(1,y/h+.22*fbm(x/160,y/23))
    if((x-732)**2+(y-154)**2<118**2) pixel(x,y,255,91+sky*28,49)
    else pixel(x,y,225+sky*23,223+sky*19,211+sky*14)
  }
  // Perfis fractais e encostas facetadas em camadas de névoa.
  const layers=[
    [137,96,135,96,148,112,124,158,139,106,147,84,111],
    [66,89,114,50,95,145,153,172,178,135,112,92,61],
    [180,118,80,129,155,202,195,147,130,161,103,69,103],
    [100,169,178,189,236,255,218,201,169,155,192,160,146],
    [195,218,246,271,279,290,264,247,239,207,237,179,122]
  ]
  layers.forEach((profile,j)=>{
    const ridge=x=>{const i=x/90|0;return profile[i]+(profile[i+1]-profile[i])*(x%90/90)}
    const step=12*j+3
    const peaks=Float32Array.from({length:w},(_,x)=>ridge(x)+fbm(x/51,step)*34)
    for(let x=0;x<w;x++) for(let y=Math.max(0,Math.floor(peaks[x]));y<h;y++) {
      const d=y-peaks[x],s=x+320+23*fbm(x/60+1,y/90)+y*.38, f=fbm(s/17,step+y/70)
      const slope=peaks[Math.max(0,x-8)]-peaks[Math.min(w-1,x+8)]
      const shade=Math.min(1,Math.max(0,.35+slope*.029+f*.7+(rand()-.5)*.28))
      const val=[165,92,58,35,18][j]+shade*[38,100,100,49,14][j]+Math.min(d*.5,58)*(j===4?0:.95)
      pixel(x,y,val-.02*val,val+.006*val,val-.016*val)
    }
  })
  ctx.putImageData(field,0,top)
}

// Paisagem sintética com um EXIF real, inteiramente gerado aqui. A origem
// das coordenadas (0°, 0°) não usa geolocalização ou dados do dispositivo.
export async function photoSample(){
  const canvas=document.createElement('canvas')
  canvas.width=1080
  canvas.height=267
  const ctx=canvas.getContext('2d',{alpha:false})
  landscape(ctx,0)
  ctx.fillStyle='#fff'
  ctx.font='500 22px Plex'
  ctx.fillText('FOTO FICTÍCIA  /  01',28,238)
  const png=await writePNG(canvas)
  canvas.width=canvas.height=0
  const tiff=new Uint8Array(128)
  const view=new DataView(tiff.buffer)
  const short=(index,value)=>view.setUint16(index,value,true)
  const long=(index,value)=>view.setUint32(index,value,true)
  function tag(index,id,type,count,value){
    short(index,id)
    short(index+2,type)
    long(index+4,count)
    long(index+8,value)
  }
  short(0,0x4949)
  short(2,42)
  long(4,8)
  short(8,1)
  tag(10,0x8825,4,1,26)
  short(26,4)
  tag(28,1,2,2,78)
  tag(40,2,5,3,80)
  tag(52,3,2,2,69)
  tag(64,4,5,3,104)
  for(let pos=84;pos<128;pos+=8)long(pos,1)
  const author=block('tEXt',new TextEncoder().encode('Author\0Pessoa fictícia'))
  return new File([png.slice(0,33),block('eXIf',tiff),author,png.slice(33)],'paisagem.png',{type:'image/png'})
}
function avatar(c) {
  c.save()
  c.translate(62,247)
  function fill(path,color='#1c1b1b'){c.fillStyle=color;c.fill(new Path2D(path))}
  c.fillStyle='#fff';c.beginPath();c.arc(82,82,90,0,7);c.fill()
  c.beginPath();c.arc(82,82,81,0,7);c.clip()
  c.fillStyle='#ff9369';c.fillRect(0,0,164,164)
  fill('M14 137C42 112 22 104 35 72S29 32 72 20Q98 8 115 34C143 59 113 90 139 130L98 154Z')
  fill('M45 128L65 113L65 80L96 83L99 111L124 134L94 161Z','#f2aa79')
  fill('M61 86L99 104L86 119L64 102Z')
  fill('M58 54Q90 56 95 31Q95 54 115 54L116 74L123 84L115 84Q111 110 102 110Q67 110 60 79Q42 77 49 64Q53 60 61 67Z','#ffc49a')
  fill('M57 45L78 31Q74 63 61 72ZM71 52Q78 47 87 51L88 54L72 55ZM101 51Q108 46 114 52L101 54ZM86 60Q79 58 77 62H81Q81 71 86 68ZM112 59H104L107 61Q107 72 111 66ZM101 92H113Q104 100 101 92')
  fill('M8 167Q15 131 61 114L81 137L104 115Q146 125 157 168Z')
  fill('M64 111L82 134L98 111L114 123L98 146L83 136L65 147L48 122Z','#fbf7ed')
  c.restore()
}
async function glyph(ctx,name,x,y,size,color='#545550'){
  const img=new Image()
  img.src='data:image/svg+xml,'+encodeURIComponent(icon(name).replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" fill="none" stroke="'+color+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" width="'+size+'" height="'+size+'" '))
  await img.decode()
  ctx.drawImage(img,x,y,size,size)
}
export async function sample(){
  await Promise.all(['28px Plex','500 28px Archivo','700 46px Archivo'].map(f=>document.fonts.load(f)))
  const canvas=document.createElement('canvas')
  canvas.width=1080;canvas.height=792
  const c=canvas.getContext('2d',{alpha:false})
  c.fillStyle='#fff';c.fillRect(0,0,1080,792)
  c.fillStyle='#f3f3f1';c.fillRect(0,0,1080,62)
  for(let i=0;i<3;i++){c.fillStyle=['#f07165','#eeb549','#68b868'][i];c.beginPath();c.arc(32+i*25,31,8,0,7);c.fill()}
  function text(value,x,y,font,color='#171816') {c.font=font;c.fillStyle=color;c.fillText(value,x,y)}
  await glyph(c,'lock-keyhole',428,20,20)
  text('conta.exemplo.com',459,38,'500 22px Archivo','#555754')
  await glyph(c,'ellipsis',1018,15,32)
  landscape(c);avatar(c)
  text('Ana Silva',61,472,'700 46px Archivo')
  text('Designer de produto',63,511,'400 27px Archivo','#696c68')
  c.strokeStyle='#cccfc9';c.lineWidth=2;c.beginPath();c.roundRect(801,361,215,61,31);c.stroke()
  await glyph(c,'pencil',829,378,25)
  text('Editar perfil',872,400,'550 24px Archivo')
  const findings=[]
  const rows=[['mail','E-mail','ana.silva@example.com','EMAIL'],['phone','Telefone','+55 (11) 95555-0184','TELEFONE'],['globe','Endereço IP','192.0.2.84','IP']]
  for(const [i,[name,label,data,type]] of rows.entries()) {
    const y=589+78*i
    c.fillStyle='#e4e6e4';c.fillRect(62,y-49,956,2)
    await glyph(c,name,64,y-24,30)
    text(label,114,y,'500 28px Archivo','#5a5e59')
    text(data,536,y,'28px Plex')
    findings.push({x:521,y:y-34,w:Math.ceil(c.measureText(data).width)+30,h:50,type,label})
  }
  // O exemplo passa pelo mesmo inspetor de arquivos. Os dois campos são fictícios.
  const png=await writePNG(canvas)
  const author=block('tEXt',new TextEncoder().encode('Author\0Ana Silva'))
  const date=block('tIME',Uint8Array.of(7,234,5,20,10,25,41))
  const input=new File([png.slice(0,33),author,date,png.slice(33)],'exemplo.png',{type:'image/png'})
  const opened=await openImage(input)
  canvas.width=canvas.height=0
  return {...opened,findings,photo:await inspectPhoto(input),fields:imageFields(new Uint8Array(await input.arrayBuffer())).fields,pixelFacts:[pixelReview(canvasSample(opened.canvas))]}
}
export const sampleText=[
  '# Registro fictício de acesso',
  '2026-05-20 10:25:41  INFO   login iniciado',
  'user = "ana.silva@example.com"',
  'client_ip = "192.0.2.84"',
  'Authorization: Bearer exemplo_ficticio_2026',
  '2026-05-20 10:25:42  INFO   login confirmado',
  'destino = "ana.silva@example.com"'
].join('\n')
