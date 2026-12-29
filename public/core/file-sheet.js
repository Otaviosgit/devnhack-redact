import {pixelReview} from './pixel-review.js'
import {mediaFields} from './media-fields.js'
import {documentFields} from './document-fields.js'
import {messageFields} from './message-fields.js'
import {decodeQr} from '../assets/qr/decoder.js'

// Os leitores não recebem nome de arquivo, URL, atividade anterior ou acesso a um provedor.
// O worker descartável tem uma janela de leitura fixa e pode ser interrompido a qualquer momento.
async function qrPixels(file,bytes,width,height){
  const total=file.size
  let pixels
  const gif=['GIF89a','GIF87a'].includes(String.fromCharCode(...bytes.subarray(0,6)))
  if(gif){width=bytes[6]+256*bytes[7];height=bytes[8]+256*bytes[9]}
  if(width>=24&&height>=24&&width<=16384&&height<=16384&&width*height<=12500000&&total<=40*1024*1024&&
     typeof createImageBitmap==='function'&&(typeof OffscreenCanvas==='function'||typeof document==='object')){
    let bitmap
    try{
      // Apenas imagens raster reconhecidas. Não confiar no MIME ou em nomes indicados pelo sistema.
      const type=gif?'image/gif':bytes[0]===255?'image/jpeg':bytes[0]===137?'image/png':'image/webp'
      bitmap=await createImageBitmap(file.slice(0,total,type))
      const scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height))
      const w=Math.round(bitmap.width*scale),h=Math.round(bitmap.height*scale)
      const surface=typeof OffscreenCanvas==='function'?new OffscreenCanvas(w,h):document.createElement('canvas')
      surface.width=w
      surface.height=h
      const ctx=surface.getContext('2d')
      ctx.fillStyle='#fff'
      ctx.fillRect(0,0,w,h)
      ctx.drawImage(bitmap,0,0,w,h)
      pixels={width:w,height:h,data:ctx.getImageData(0,0,w,h).data}
      if(!gif){
        const sw=surface.width=Math.min(bitmap.width,768),sh=surface.height=Math.min(bitmap.height,768)
        ctx.fillStyle='#fff'
        ctx.fillRect(0,0,sw,sh)
        ctx.drawImage(bitmap,0,0,sw,sh,0,0,sw,sh)
        pixels.bits=pixelReview(ctx.getImageData(0,0,sw,sh))
      }
      surface.width=surface.height=0
    }catch{}finally{bitmap?.close()}
  }
  return pixels
}
async function collectFields({file,total,bytes,tail,pixels,extension,width,height}){
  if(file)pixels=await qrPixels(file,bytes,width,height)
  const result={fields:[],limits:[],format:'',extensions:[]}
  if(pixels?.bits)result.fields.push(pixels.bits)
  for(const reader of [mediaFields,documentFields,messageFields]){
    try{
      const item=await reader(bytes,total,extension,tail,pixels,decodeQr)
      if(!item)continue
      if(!result.format){result.format=item.format;result.extensions=item.extensions}
      result.fields.push(...item.fields)
      result.limits.push(...item.limits)
    }catch{result.failed='Um dos leitores não terminou. Os campos afetados ficaram sem confirmação.'}
  }
  if(total>bytes.length)result.limits.push('A leitura estrutural usa até 4 MiB iniciais e 2 MiB finais. A leitura de QR tem limites próprios.')
  if(!result.format)result.limits.push('Não há ficha especializada disponível para estes bytes.')
  return result
}

export function inspectSheet(file,report,{signal,timeout=8000}={}){
  const fallback=failed=>({failed,fields:[],limits:[]})
  if(report.yara?.state==='large')return Promise.resolve(fallback('Acima do limite de leitura da ficha.'))
  signal?.throwIfAborted()
  return new Promise((resolve,reject)=>{
    let url,worker,timer,done=false
    const abort=()=>end(null,signal.reason)
    function end(result,error){
      if(done)return
      done=true
      clearTimeout(timer)
      signal?.removeEventListener('abort',abort)
      worker?.terminate()
      if(url)URL.revokeObjectURL(url)
      if(error)reject(error)
      else resolve(result)
    }
    const fail=()=>end(fallback('Leitor indisponível ou interrompido. Os campos não foram verificados.'))
    try{
      const code=[pixelReview,mediaFields,documentFields,messageFields,decodeQr,qrPixels,collectFields].map(fn=>fn.toString()).join('\n')+
        '\nonmessage=async e=>{try{postMessage(await collectFields(e.data))}catch{postMessage(null)}}'
      url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}))
      worker=new Worker(url)
      timer=setTimeout(()=>end(fallback('Tempo de leitura esgotado. Nenhum campo adicional confirmado.')),timeout)
      signal?.addEventListener('abort',abort,{once:true})
      worker.onerror=worker.onmessageerror=fail
      worker.onmessage=e=>e.data?end(e.data):fail()
      const extension=/\.([a-z0-9]{1,12})$/i.exec(file.name)?.[1].toLowerCase()||''
      const {width,height}=report.photo||{}
      // WebKit pode recusar Blob.arrayBuffer e createImageBitmap no worker file://.
      // Transferir janelas limitadas. Na cópia portátil decodificar só a imagem
      // raster no contexto do documento. A interpretação do QR continua isolada.
      async function transfer(){
        const total=file.size
        const bytes=new Uint8Array(await file.slice(0,4194304).arrayBuffer())
        if(done)return
        const tail=total>bytes.length?new Uint8Array(await file.slice(-2097152).arrayBuffer()):new Uint8Array()
        if(done)return
        const portable=location.protocol==='file:'||typeof OffscreenCanvas!=='function'
        const pixels=portable?await qrPixels(file,bytes,width,height):null
        if(done)return
        const buffers=[bytes.buffer,tail.buffer]
        if(pixels)buffers.push(pixels.data.buffer)
        worker.postMessage({file:portable?null:file.slice(),total,bytes,tail,pixels,extension,width,height},buffers)
      }
      transfer().catch(fail)
    }catch{fail()}
  })
}

// A comparação é exata e local. Nenhum destino extraído vira um link ou uma navegação.
export function checkEmbedded(sheet,check){
  const fields=sheet.fields.filter(f=>!f.code.endsWith('.reputation'))
  for(const field of [...fields]){
    if(!['eml.host','qr.host'].includes(field.code))continue
    const result=check(field.value)
    const used=result.sources.filter(s=>!['unavailable','stale','skipped','disabled'].includes(s.state)).length
    const risk=result.hit?'danger':result.suspect||result.sources.some(s=>s.state==='similar')?'warning':''
    const value=!result.eligible?'Nome reservado, local, IP ou sem domínio público reconhecido':
      used+' de '+result.sources.length+' bases locais · '+(result.hit?'servidor listado':risk?'suspeita ou semelhança':used?'sem alerta nessas bases':'sem comparação')
    fields.push({code:field.code+'.reputation',label:'Servidor indicado · bases locais',value,
      origin:'inferred',state:result.complete?'found':'incomplete',risk,
      action:risk?'Não siga este destino. Há um sinal de risco nas bases locais. Pode haver erro.':'O destino não foi acessado. Confira pelo canal oficial.'})
  }
  sheet.fields=fields
}

export function attachSheet(report,sheet,file){
  report.sheet=sheet
  const ext=/\.([a-z0-9]{1,12})$/i.exec(file.name)?.[1].toLowerCase()
  if(!sheet.format||!sheet.extensions?.length)return
  const matches=sheet.extensions.includes(ext)
  if(matches){
    report.ext='.'+ext
    report.findings=report.findings.filter(f=>f.code!=='file.unknownext')
  }
  if(report.findings.some(f=>f.code==='file.unknown')){
    report.type=sheet.format
    report.findings=report.findings.filter(f=>f.code!=='file.unknown')
    if(ext&&!matches&&!['ISO BMFF','ID3','Script','OLE'].includes(sheet.format)){
      report.findings.push({code:'file.mismatch',level:'warning',title:'Confira o formato',detail:'A extensão não é habitual para a estrutura encontrada. Confirme a origem antes de abrir.'})
    }
  }
  if(sheet.format==='EML'&&matches)report.type='Mensagem EML'
  report.partial=report.findings.some(f=>f.partial)
}
