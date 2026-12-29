// Só a camada de atualização conhece os endereços de distribuição.
// A versão HTTP usa o service worker. A edição portátil com atualização
// de links usa a mesma política de requisição e uma lista fechada na CSP.
export async function readLinkList(url,signal,max=12*1024*1024,json=false){
  const controller=new AbortController()
  const abort=()=>controller.abort()
  signal.throwIfAborted()
  signal.addEventListener('abort',abort,{once:true})
  const timeout=setTimeout(abort,30000)
  try{
    const response=await fetch(url,{cache:'no-store',method:'GET',credentials:'omit',mode:'cors',
      redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal})
    const type=json==='channel'?/^(text\/plain|application\/json)(?:;|$)/i:json?/^application\/json(?:;|$)/i:/^text\/plain(?:;|$)/i
    if(response.status!==200||response.redirected||!response.body)throw Object.assign(Error('Resposta inesperada.'),{code:'HTTP'})
    if(Number(response.headers.get('Content-Length'))>max)throw Object.assign(Error('Resposta inesperada.'),{code:'SIZE'})
    if(!type.test(response.headers.get('Content-Type')||''))throw Object.assign(Error('Resposta inesperada.'),{code:'MIME'})
    const reader=response.body.getReader(),parts=[]
    let length=0
    for(;;){
      const {value,done}=await reader.read()
      if(done)break
      if((length+=value.length)>max){await reader.cancel();throw Object.assign(Error('Limite do arquivo excedido.'),{code:'SIZE'})}
      parts.push(value)
    }
    try{return new TextDecoder('utf-8',{fatal:true}).decode(await new Blob(parts).arrayBuffer())}
    catch{throw Object.assign(Error('Resposta inválida.'),{code:'UTF8'})}
  }catch(error){
    if(controller.signal.aborted&&!signal.aborted)throw Object.assign(Error('Tempo esgotado.'),{code:'TIMEOUT',name:'AbortError'})
    throw error
  }finally{
    controller.abort()
    clearTimeout(timeout)
    signal.removeEventListener('abort',abort)
  }
}
