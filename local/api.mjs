// Exclusivo do servidor de loopback. Nenhuma rota aceita caminhos,
// endereços de atualização, argumentos, chaves de terceiros ou formulários.
import {randomBytes} from 'node:crypto'
import {nativeLimit} from '../proximas/cli/antivirus.mjs'

const answers=new Set(['none','detection','skipped','incomplete','timeout','stale','missing','empty','input','space'])
const updates=new Set(['updated','unavailable','missing','timeout','limited','incomplete','stale','empty'])

export function createAntivirusAPI({origin,status,scan,update}){
  const host=new URL(origin).host
  const tokens=new Map()
  let busy=false
  function issue(){
    const now=Date.now()
    for(const [token,end] of tokens)if(end<=now)tokens.delete(token)
    if(tokens.size>=32)tokens.delete(tokens.keys().next().value)
    const token=randomBytes(32).toString('hex')
    tokens.set(token,now+60000)
    return token
  }
  return async function route(req,res){
    const h=req.headers
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('Content-Type','application/json; charset=utf-8')
    res.setHeader('X-Content-Type-Options','nosniff')
    function reply(code,body={result:'unavailable'}){
      if(res.destroyed||res.writableEnded)return
      if(code!==200)res.setHeader('Connection','close')
      res.writeHead(code).end(JSON.stringify(body))
    }
    if(req.socket.remoteAddress!=='127.0.0.1'||h.host!==host||h['sec-fetch-site']!=='same-origin'||
      h['x-redact']!=='1'||(h.origin!==undefined&&h.origin!==origin))return reply(403)
    if(h['transfer-encoding']||h['content-encoding']||h.expect)return reply(400)
    const length=Number(h['content-length']||0)
    if(req.method==='GET'&&req.url==='/local/antivirus'&&!length){
      try{
        const {state,version,database,serial}=await status()
        return reply(200,{state:busy?'busy':state,version,database,serial,token:issue()})
      }catch{return reply(503)}
    }
    const isScan=req.url==='/local/scan'
    if(req.method!=='POST'||(!isScan&&req.url!=='/local/update'))return reply(404)
    const token=h['x-redact-token'],expires=tokens.get(token)
    if(h.origin!==origin||!tokens.delete(token)||expires<=Date.now())return reply(403)
    if(busy)return reply(409,{result:'busy'})
    if(isScan&&h['content-type']!=='application/octet-stream')return reply(415)
    if(!Number.isSafeInteger(length)||(isScan?(length<1||length>nativeLimit):length!==0))return reply(413)
    busy=true
    const controller=new AbortController()
    let timer
    function abort(){if(!res.writableFinished)controller.abort()}
    try{
      if(!isScan){
        const {result}=await update()
        return reply(200,{result:updates.has(result)?result:'incomplete'})
      }
      // Um bloco só é lido depois de gravado o anterior. O auxiliar nunca
      // reserva memória com base no Content-Length declarado pelo cliente.
      let complete=false
      res.once('close',abort)
      timer=setTimeout(()=>{controller.abort();req.destroy()},180000)
      async function* chunks(){
        let offset=0
        for await(const chunk of req.iterator({destroyOnReturn:false})){
          try{
            controller.signal.throwIfAborted()
            offset+=chunk.length
            if(offset>length)throw Error()
            yield chunk
          }finally{chunk.fill(0)}
        }
        clearTimeout(timer)
        if(offset!==length||!req.complete||res.destroyed)throw Error()
        complete=true
      }
      const {result,cleanupFailed,hash}=await scan(chunks(),{length,signal:controller.signal})
      const validHash=complete&&typeof hash==='string'&&/^[0-9a-f]{64}$/.test(hash)
      const valid=answers.has(result)&&!(result==='none'&&cleanupFailed)&&
        (validHash||!['none','detection'].includes(result))
      if(!complete)res.setHeader('Connection','close')
      reply(200,{result:valid?result:'incomplete',hash:validHash?hash:undefined,cleanupFailed:!!cleanupFailed})
    }catch{reply(503)}
    finally{
      clearTimeout(timer)
      res.removeListener('close',abort)
      busy=false
    }
  }
}
