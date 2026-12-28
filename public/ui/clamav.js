import {hashFile} from '../core/large.js'

// Apenas a distribuição servida pelo auxiliar no próprio PC usa a API.
// Não há descoberta de portas, pedidos ao abrir a aba ou chaves persistidas.
export const clamSupported=location.protocol==='http:'&&location.hostname==='127.0.0.1'&&!document.querySelector('meta[name="redact-static"]')
const supported=clamSupported
const memoryLimit=64*1024*1024
const nativeLimit=1024*1024*1024
const standalone='Esta edição funciona sem o ClamAV. O motor opcional requer o auxiliar “Abrir Redact.exe” do Windows x64.'
const failures={
  missing:'Motor indisponível. Confira a instalação pelo iniciador do Redact no Windows x64.',
  empty:'Faltam bases locais. Abra as configurações do ClamAV e atualize as bases.',
  stale:'Base diária fora do prazo de três dias. Confira o relógio e atualize as bases.',
  busy:'Outra análise ou atualização está em andamento. Aguarde e tente novamente.',
  limited:'Aguarde 15 minutos entre as solicitações de atualização.',
  unavailable:'Não foi possível acessar o auxiliar local. Confirme se o Redact continua aberto no computador.',
  skipped:'O motor encontrou uma limitação, criptografia ou problema de formato.',
  incomplete:'A leitura, a integridade do motor ou o relatório não puderam ser confirmados.',
  input:'Escolha um arquivo de 1 byte a 1 GiB para o ClamAV local.',
  space:'Espaço em disco insuficiente para a cópia temporária. Libere espaço e tente novamente.',
  changed:'Os bytes não correspondem à triagem. Selecione o arquivo novamente.',
  timeout:'O tempo limite foi atingido. Confira o motor antes de tentar de novo.'
}
const get=id=>document.getElementById(id)
const show=(id,value)=>get(id).toggleAttribute('hidden',!value)
const write=(id,text)=>{get(id).textContent=text}

async function request(action,signal,token,body){
  const headers={'X-Redact':'1'}
  if(token)headers['X-Redact-Token']=token
  if(body)headers['Content-Type']='application/octet-stream'
  const response=await fetch('/local/'+action,{
    credentials:'omit',redirect:'error',cache:'no-store',signal,headers,
    method:action==='antivirus'?'GET':'POST',body
  })
  if(response.status===409)return {state:'busy',result:'busy'}
  if(!response.ok)throw Error()
  return response.json()
}
async function info(signal){
  const data=await request('antivirus',signal)
  if(!/^[a-f0-9]{32,64}$/.test(data?.token||''))throw Error()
  return data
}
function label(data){
  const day=new Date(data.database)
  if(!Number.isFinite(day.getTime()))return 'Dados da base indisponíveis'
  return 'ClamAV '+data.version+' · Base diária '+data.serial+' de '+day.toLocaleDateString('pt-BR')
}
async function sameBytes(file,hash){
  const bytes=new Uint8Array(await file.arrayBuffer())
  try{
    const result=await crypto.subtle.digest('SHA-256',bytes)
    if(Array.from(new Uint8Array(result),v=>v.toString(16).padStart(2,'0')).join('')===hash)return bytes
  }catch{}
  bytes.fill(0)
}

export function antivirusPanel(refresh){
  let file=null,hash=null,job=null,settings=null,answer=null,updating=false
  const run=get('runClam'),panel=get('clamSettings')
  const notice=get('clamNotice').textContent
  function controls(){
    const complete=answer==='detection'||answer==='none'
    run.disabled=!!job||updating||!file||!hash||complete
    show('runClam',!complete)
    show('clamNotice',!complete)
    get('updateClam').disabled=!!job||!!settings
    get('refreshClam').disabled=!!settings
    show('clamProgress',!!job)
    show('cancelClam',!!job)
    get('clamPanel').setAttribute('aria-busy',!!job)
  }
  function result(title,body='',tone=''){
    const text=get('clamResult')
    text.dataset.tone=tone
    text.replaceChildren()
    if(!title)return
    const heading=document.createElement('strong')
    heading.textContent=title
    text.append(heading)
    if(body){
      const p=document.createElement('p')
      p.textContent=body
      text.append(p)
    }
  }
  function describe(data,prefix=''){
    const ready=data.state==='ready'
    const detail=ready?label(data)+'. A verificação já pode ser feita neste computador.':failures[data.state]||failures.incomplete
    write('clamStatus',prefix+detail)
    show('clamMaintenance',data.state!=='missing')
    get('updateClam').disabled=!!job||!!settings
  }
  async function configure(update=false){
    if(!supported||settings||(update&&job))return
    const op=new AbortController()
    settings=op
    updating=update
    controls()
    write('clamStatus',update?'Atualizando bases oficiais com o FreshClam…':'Conferindo o motor e a base local…')
    try{
      let data=await info(op.signal)
      if(settings!==op)return
      let prefix=''
      if(update&&['ready','empty','stale'].includes(data.state)){
        const response=await request('update',op.signal,data.token)
        if(settings!==op)return
        prefix=response.result==='updated'?'Atualização concluída. ':response.result==='limited'?failures.limited+' ':'Falha na atualização. Verifique a conexão e tente mais tarde. '
        data=await info(op.signal)
      }
      if(settings===op){
        describe(data,prefix)
        if(update&&answer==='none'&&data.state==='ready'){
          answer=null
          result('Confira a cópia novamente','Use a base atual para analisar o arquivo selecionado.')
          refresh()
        }
      }
    }catch{
      if(settings===op)write('clamStatus',failures.unavailable)
    }finally{
      if(settings===op){settings=null;updating=false;controls()}
    }
  }
  function blocked(reason){
    answer='incomplete'
    const hint=Object.hasOwn(failures,reason)?failures[reason]:failures.incomplete
    result('Verificação inconclusiva',hint,'warning')
    show('clamFix',true)
  }
  function cancel(){
    if(!job)return
    job.abort()
    job=null
    answer='incomplete'
    result('Varredura cancelada','O auxiliar pode levar alguns instantes para encerrar o processo e remover a cópia temporária.','warning')
    controls()
    run.focus()
    refresh()
  }
  async function verify(){
    if(!supported||run.disabled)return
    const controller=new AbortController(),signal=controller.signal
    job=controller
    const source=file,expected=hash
    answer=null
    show('clamFix',false)
    controls()
    result('Conferindo a base local…')
    refresh()
    let bytes
    try{
      if(source.size<1||source.size>nativeLimit)return blocked('input')
      const started=performance.now()
      let data=await info(signal)
      if(job!==controller)return
      describe(data)
      if(data.state!=='ready')return blocked(data.state)
      if(source.size>memoryLimit){
        // O navegador envia o Blob binário diretamente depois da releitura
        // em blocos. O corpo não inclui metadados de formulário ou o nome.
        let last=-1
        const hash=await hashFile(source,{signal,onProgress:progress=>{
          const percent=Math.floor(progress*100)
          if(job===controller&&percent>=last+5){
            result('Conferindo o arquivo…',percent+'% do SHA-256 calculado neste navegador.')
            last=percent
          }
        }})
        if(job!==controller)return
        if(hash!==expected)return blocked('changed')
        if(performance.now()-started>40000){
          data=await info(signal)
          if(job!==controller)return
          describe(data)
          if(data.state!=='ready')return blocked(data.state)
        }
      }else{
        bytes=await sameBytes(source,expected)
        if(job!==controller)return
        if(!bytes)return blocked('changed')
      }
      result('ClamAV em execução…','Preparando a cópia local e conferindo as assinaturas. Arquivos grandes podem levar alguns minutos.')
      const pending=request('scan',signal,data.token,bytes||source)
      bytes?.fill(0)
      bytes=null
      const output=await pending
      if(job!==controller)return
      const cleanup=output.cleanupFailed?' Pode haver resíduos temporários no computador.':''
      if(!output.hash&&output.cleanupFailed){
        answer='incomplete'
        return result('Verificação inconclusiva','Não foi possível confirmar a limpeza da cópia.'+cleanup,'warning')
      }
      if(!output.hash&&!['none','detection'].includes(output.result))return blocked(output.result)
      if(output.hash!==expected){
        if(!output.cleanupFailed)return blocked('changed')
        answer='incomplete'
        return result('Verificação inconclusiva',failures.changed+cleanup,'warning')
      }
      if(output.result==='detection'){
        answer='detection'
        result('Ameaça detectada pelo ClamAV',label(data)+'. Não abra o arquivo. Pode haver falso positivo. Nenhum arquivo foi removido.'+cleanup,'danger')
      }else if(output.cleanupFailed){
        answer='incomplete'
        result('Verificação inconclusiva','A limpeza da cópia temporária falhou.'+cleanup,'warning')
      }else if(output.result==='none'){
        answer='none'
        result('Nenhuma ameaça detectada',label(data)+'. O resultado vale para estes bytes e esta base. Não garante segurança.','done')
      }else blocked(output.result)
    }catch{
      if(job===controller)blocked('unavailable')
    }finally{
      bytes?.fill(0)
      if(job===controller){job=null;controls();refresh()}
    }
  }
  function reset(){
    job?.abort()
    job=file=hash=answer=null
    show('clamPanel',false)
    show('clamFix',false)
    result('')
    controls()
  }
  function clear(){
    reset()
    settings?.abort()
    settings=null
    updating=false
    panel.open=false
    write('clamStatus','')
    show('clamMaintenance',false)
    controls()
  }
  panel.ontoggle=()=>{if(panel.open)configure()}
  get('clamFix').onclick=()=>{
    if(panel.open)configure()
    panel.open=true
    panel.querySelector('summary').focus()
  }
  get('updateClam').onclick=()=>configure(true)
  get('refreshClam').onclick=()=>configure()
  run.onclick=verify
  get('cancelClam').onclick=cancel
  reset()
  return {
    reset,clear,
    state:()=>answer,
    guide(link,report){
      show('clamControl',!link&&(supported||location.protocol==='file:'))
      panel.hidden=!supported
      write('clamHint',!supported?standalone:report?'Confira a base ou atualize as assinaturas.':'Escolha um arquivo e clique em “Verificar com ClamAV” no relatório.')
    },
    attach(source,digest){
      if(!supported||!digest)return
      file=source
      hash=digest
      write('clamNotice',source.size>memoryLimit?notice+' Limite de entrada de 1 GiB. O motor pode interromper a leitura por falta de tempo ou espaço e por limites de descompactação.':notice)
      show('clamPanel',true)
      controls()
    }
  }
}
