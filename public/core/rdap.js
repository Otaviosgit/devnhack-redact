import {domainInfo} from './domains.js'

// Prova local. Não cria URLs, não resolve nomes, não consulta registros.
export const rdapCases=Object.freeze({
  registered:'Data de registro disponível',
  missing:'Sem registro nesta fonte',
  noDate:'Registro sem data pública',
  quota:'Cota esgotada',
  offline:'Sem conexão',
  stale:'Dados desatualizados',
  mismatch:'Resposta de outro domínio',
  error:'Falha de leitura'
})

const unavailable=()=>({state:'failed'})
const provider='Registro RDAP fictício'
function minimal(domain){
  const info=domainInfo(domain)
  return info.allowed&&info.domain===domain&&info.host===domain&&!info.privateSuffix
}
export function rdapPreview(host){
  const info=domainInfo(host)
  if(!info.allowed||!minimal(info.domain))return null
  return Object.freeze({domain:info.domain,provider,simulation:true})
}

// O adaptador recebe um único nome registrável, com a escolha de cenário
// separada. Este é o único adaptador da interface. Não existe fallback remoto.
function example(domain,scenario,at){
  if(!minimal(domain))return null
  if(scenario==='offline')return {offline:true}
  if(scenario==='missing')return {status:404}
  if(scenario==='quota')return {status:429}
  if(scenario==='error')return null
  const sample={objectClassName:'domain',ldhName:scenario==='mismatch'?'outro.invalid':domain,
    events:scenario==='noDate'?[]:[{eventAction:'registration',eventDate:'2018-04-18T10:00:00Z'}]}
  return {status:200,at:scenario==='stale'?at-2*86400000:at,body:JSON.stringify(sample)}
}
function date(value){
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value))return null
  const ms=Date.parse(value)
  if(!Number.isSafeInteger(ms)||new Date(ms).toISOString()!==value.replace('Z','.000Z'))return null
  return ms
}
function normalize(domain,response,at){
  if(!response||typeof response!=='object'||Array.isArray(response))return unavailable()
  if(response.offline===true&&Object.keys(response).length===1)return {state:'offline'}
  if([404,429].includes(response.status)&&Object.keys(response).length===1)
    return {state:response.status===404?'missing':'quota',at}
  if(response.status!==200||Object.keys(response).length!==3||typeof response.body!=='string'||
    response.body.length>16384||!Number.isSafeInteger(response.at)||response.at<0||response.at>at)return unavailable()
  const body=JSON.parse(response.body)
  if(body?.objectClassName!=='domain'||body.ldhName!==domain||!Array.isArray(body.events)||
    body.events.length>16||body.errorCode!==undefined||body.events.some(event=>
      typeof event?.eventAction!=='string'||!event.eventAction||date(event.eventDate)===null))return unavailable()
  if(at-response.at>86400000)return {state:'stale',at:response.at}
  const events=body.events.filter(e=>e?.eventAction==='registration')
  if(!events.length)return {state:'noDate',at:response.at}
  const when=date(events[0].eventDate)
  if(events.length!==1||when===null||when>response.at)return unavailable()
  return {state:'registered',at:response.at,registered:when}
}

// Uma autorização por simulação. A pessoa pode repetir com nova prévia.
// Retorna apenas estado e instantes normalizados, sem mensagens do adaptador.
export function rdapSimulation(host,adapter=example){
  const preview=rdapPreview(host)
  let consumed=false
  async function confirm(approved,scenario='registered',signal){
    if(!preview||!minimal(preview.domain))return {state:'blocked'}
    if(consumed||approved!==true)return {state:'unconsulted'}
    consumed=true
    if(signal?.aborted)return {state:'cancelled'}
    if(typeof scenario!=='string'||!Object.hasOwn(rdapCases,scenario))return unavailable()
    let timer,stop
    try{
      const at=Date.now()
      const cancel=new Promise(resolve=>{
        stop=()=>resolve(null)
        signal?.addEventListener('abort',stop,{once:true})
        timer=setTimeout(stop,2000)
      })
      const response=await Promise.race([cancel,adapter(preview.domain,scenario,at)])
      if(signal?.aborted)return {state:'cancelled'}
      return normalize(preview.domain,response,at)
    }catch{return unavailable()}
    finally{
      clearTimeout(timer)
      signal?.removeEventListener('abort',stop)
    }
  }
  return {preview,confirm}
}
