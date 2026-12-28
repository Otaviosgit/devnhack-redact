import {runtime,engineGzip} from '../assets/yara-x/engine.js'
import {describeMatch,selectCatalog,modes} from './catalog.js'

// Executado em um worker descartável, sem interpolar dados do usuário no código.
// Só o binário distribuído com o Redact e as regras da aplicação são compilados.
function install(engine){
  self.onmessage=async ({data})=>{
    let compiler, rules, scanner, result={state:'failed'}
    try{
      if(typeof WebAssembly!=='object'||typeof DecompressionStream!=='function'||!self.crypto?.subtle){
        result={state:'unsupported'}
        return
      }
      const compressed=atob(data.packed)
      const gzip=new Uint8Array(compressed.length)
      for(let i=0;i<gzip.length;i++)gzip[i]=compressed.charCodeAt(i)
      // Em file:// o WebKit pode recusar a leitura de Blob.stream() no worker.
      const stream=new Response(gzip).body.pipeThrough(new DecompressionStream('gzip'))
      const buffer=await new Response(stream).arrayBuffer()
      const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))
      const hex=Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('')
      if(hex!=='70ae51aa75699b46241156b60f785f0677405ecf99861cca835bb1ac1499028b')return
      const {initSync,Compiler}=engine()
      initSync({module:await WebAssembly.compile(buffer)})
      compiler=new Compiler()
      compiler.addSource(data.base)
      if(data.extra)compiler.addSource(data.extra)
      if(compiler.errors.length)throw Error()
      rules=compiler.build()
      scanner=rules.scanner()
      scanner.setMaxMatchesPerPattern(1)
      scanner.setTimeoutMs(15000)
      self.postMessage({state:'scanning'})
      if(data.trial){
        const control=scanner.scan(new TextEncoder().encode('Documento fictício. Nenhum conteúdo ativo.'))
        if(!control.valid||control.matches.length)return
      }
      const answer=scanner.scan(data.bytes)
      if(answer.valid===true&&Array.isArray(answer.matches)){
        result={state:'complete',ids:[...new Set(answer.matches.map(match=>match.identifier))]}
      }
    }catch{
      // Erros internos podem conter trechos do material analisado.
      result={state:'failed'}
    }finally{
      data.bytes.fill(0)
      scanner?.free()
      rules?.free()
      compiler?.free()
      self.postMessage(result)
    }
  }
}

// Recebe a propriedade exclusiva do buffer após a triagem e o cálculo do hash.
export function scanYara(bytes,{signal,catalog,onProgress,trial=false}={}){
  return new Promise((resolve,reject)=>{
    let worker, url, timer, done=false
    const abort=()=>finish({state:'cancelled'})
    function finish(result){
      if(done)return
      done=true
      clearTimeout(timer)
      signal?.removeEventListener('abort',abort)
      worker?.terminate()
      if(url)URL.revokeObjectURL(url)
      if(signal?.aborted)return reject(signal.reason)
      const {state,ids}=result
      if(state==='complete'&&Array.isArray(ids)&&ids.every(id=>typeof id==='string'&&catalog.entries.has(id))){
        return resolve({state,count:catalog.entries.size,serial:catalog.pack.serial,
          mode:modes[catalog.mode],sources:catalog.used,disabled:catalog.disabled,
          findings:ids.map(id=>describeMatch(catalog.entries.get(id)))})
      }
      resolve({state:['timeout','unsupported'].includes(state)?state:'failed',findings:[]})
    }
    if(signal?.aborted)return abort()
    if(typeof Worker!=='function'||typeof WebAssembly!=='object'||typeof DecompressionStream!=='function'||!globalThis.crypto?.subtle){
      return finish({state:'unsupported'})
    }
    try{
      if(!catalog)return finish({state:'failed'})
      onProgress?.('compile')
      const code=["'use strict';(",install.toString(),')(',runtime.toString(),');']
      url=URL.createObjectURL(new Blob(code,{type:'text/javascript'}))
      worker=new Worker(url,{name:'Redact · YARA-X'})
      signal?.addEventListener('abort',abort,{once:true})
      worker.onerror=e=>{e.preventDefault();finish({state:'failed'})}
      worker.onmessageerror=()=>finish({state:'failed'})
      worker.onmessage=e=>{
        if(e.data?.state==='scanning'){onProgress?.('scan');return}
        finish(e.data||{})
      }
      // Limite total inclui a compilação do motor no aparelho.
      const timeout={essential:45000,advanced:90000,deep:150000}[catalog.mode]
      timer=setTimeout(()=>finish({state:'timeout'}),timeout)
      worker.postMessage({bytes,packed:engineGzip,base:catalog.base,extra:catalog.extra,trial},[bytes.buffer])
    }catch{finish({state:'failed'})}
  })
}

export async function trialCatalog(active,{signal}={}){
  const sample='<plist version="1.0"> <key>PayloadType</key> <string>com.apple.mdm</string> <key>PayloadIdentifier</key> </plist>'
  const catalog=selectCatalog(active,'deep')
  const result=await scanYara(new TextEncoder().encode(sample),{catalog,trial:true,signal})
  return result.state==='complete'&&result.findings.length===1&&result.findings[0].title.includes('Perfil com gerenciamento')
}
