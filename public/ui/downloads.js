import {inspectDownload,readBlocklist,compareDigest} from '../core/download.js'
import {inspectLink} from '../core/link-review.js'
import {scanYara} from '../core/yara.js'
import {protection} from './protection.js'
import {icon} from './icons.js'
import {antivirusPanel,clamSupported} from './clamav.js'

const fileGuide=[
  ['file-search','Nome e formato','Extensão dupla, disfarces e tipo provável.'],
  ['scan-line','Regras YARA-X','Padrões em documentos, perfis de celular e programas.'],
  ['hash','Integridade','SHA-256 para comparar com a fonte original.']
]
const linkGuide=[
  ['globe','Site de destino','Nome do servidor, protocolo e porta.'],
  ['at-sign','Disfarces no endereço','Texto antes de @, alfabetos e caracteres ocultos.'],
  ['file-key','Riscos ao compartilhar','Possíveis tokens, redirecionamentos e downloads.']
]
function node(tag,text,cls=''){
  const el=document.createElement(tag)
  el.className=cls
  el.textContent=text
  return el
}
function row(glyph,title,detail,level=''){
  const line=node('div','','inspect-line '+level)
  line.innerHTML=icon(glyph)
  const copy=node('div','')
  copy.append(node('strong',title))
  if(detail)copy.append(node('p',detail))
  line.append(copy)
  return line
}

export function downloadDesk({notify,clearSession,modal}){
  const get=id=>document.getElementById(id)
  const write=(id,value)=>{get(id).textContent=value}
  const show=(id,visible)=>get(id).toggleAttribute('hidden',!visible)
  const startId=()=>link?'candidateLink':'pickDownload'
  let link=false, report=null, scan=null, match=null, example=false
  let list=null, listVersion=0
  const clam=antivirusPanel(()=>{updateRisk();guide()})
  const control=protection({modal,busy:()=>!!scan})

  function guide(){
    write('guideTitle',report?'Como continuar':'O que será verificado')
    get('guideChecks').replaceChildren(...(report?[]:link?linkGuide:fileGuide).map(args=>row(...args)))
    write('guideLimit',link
      ?'Confira o nome do site por um canal conhecido. Até uma página falsa pode usar HTTPS.'
      :clam.state()==='detection'?'Não abra. Procure ajuda para isolar o arquivo e conferir a detecção.':clam.state()==='none'?'A ausência de detecção não elimina os demais riscos. Confira os alertas e a origem.':'A triagem não substitui um antivírus. Um arquivo sem alertas ainda pode conter vírus.')
    clam.guide(link,report)
    show('protection',!link)
    show('avDetails',!link)
    show('blockPanel',!link)
  }
  function listStatus(){
    if(!list)return
    write('listStatus',list.size.toLocaleString('pt-BR')+(list.size===1?' hash':' hashes')+' na lista local.'+
      (report?.hash?(list.has(report.hash)?' Atenção, arquivo presente na lista.':' Sem correspondência exata.'):''))
  }
  function showEngine(result){
    const box=get('yaraResult')
    box.hidden=!result
    if(!result){
      delete box.dataset.state
      write('yaraSummary','')
      write('yaraDetail','')
      return
    }
    const {state,findings}=result
    box.dataset.state=state
    const count=findings.length
    if(state==='complete'){
      write('yaraSummary',result.mode+' · '+result.count.toLocaleString('pt-BR')+' regras verificadas')
      write('yaraDetail',count===0?'Nenhuma regra coincidiu com os bytes analisados. Isso não garante segurança.':
        (count===1?'Uma regra coincidiu':'Há '+count+' correspondências')+'. Veja os sinais abaixo. Uma correspondência não confirma infecção.')
    }else{
      if(state==='large'){
        write('yaraSummary','Acima do limite')
        write('yaraDetail','O YARA-X não leu o conteúdo. O nome e o SHA-256 foram verificados. Use o ClamAV local abaixo.')
        return
      }
      write('yaraSummary','Análise incompleta')
      write('yaraDetail',(state==='unsupported'?'Este navegador não oferece os recursos necessários.':state==='timeout'?'O limite de tempo foi atingido.':'O motor local não concluiu a leitura.')+' Nenhuma conclusão pelas regras. Tente o modo Essencial em um navegador atualizado ou use um antivírus local.')
    }
  }
  function updateRisk(){
    listStatus()
    if(!report)return
    const issues=report.findings.filter(f=>['danger','warning'].includes(f.level))
    const checks=link?['Servidor, protocolo e porta','Sinais de disfarce, redirecionamento e dados sensíveis']:[...report.checks]
    const limits=report.findings.filter(f=>f.level==='limit')
    if(!link){
      if(report.yara?.state==='complete'){
        for(const item of report.yara.findings)issues.push({...item,title:item.title+' · YARA-X'})
        checks.push('Análise '+report.yara.mode+' · '+report.yara.count.toLocaleString('pt-BR')+' regras YARA-X nos bytes do arquivo · base nº '+report.yara.serial)
        checks.push('Fontes usadas · '+report.yara.sources.join(', '))
        if(report.yara.disabled.length)limits.push({title:'Fontes desativadas',detail:report.yara.disabled.join(', ')})
        limits.push({title:'Cobertura das regras',detail:'Os padrões são limitados. Conteúdo compactado ou criptografado e ameaças desconhecidas podem passar despercebidos.'})
      }else limits.push({title:'YARA-X sem conclusão',detail:'A verificação por regras não terminou.'})
      if(report.hash&&list){
        const hit=list.has(report.hash)
        if(hit)issues.unshift({level:'danger',title:'Presente na lista de bloqueio',detail:'O SHA-256 coincide com uma entrada da sua lista local. Confira a procedência dessa lista e isole o arquivo.'})
        checks.push(hit?'Correspondência na lista de bloqueio':'Sem correspondência exata na lista local')
      }
      if(match===false)issues.unshift({level:'danger',title:'SHA-256 diferente',detail:'Confira a versão e a fonte do valor de referência. Descarte a cópia se a diferença persistir.'})
      if(match===true)checks.push('SHA-256 igual à referência informada')
      if(clam.state()==='detection'){
        issues.unshift({level:'danger',title:'Alerta do ClamAV',detail:'Mantenha o arquivo fechado e peça orientação de segurança. O Redact não faz quarentena automática.'})
      }
      if(['none','detection'].includes(clam.state())){
        checks.push('Varredura local com ClamAV')
        limits.push({title:'Alcance do antivírus',detail:'A base pode não reconhecer ameaças recentes ou conteúdo inacessível. Não verificamos autoria, assinatura digital nem comportamento em execução.'})
      }else limits.push({title:clam.state()?'Varredura sem conclusão':'Sem varredura antivírus',detail:'Não foram verificados comportamento, assinaturas digitais ou bases externas de ameaças. O arquivo não foi executado.'})
    }
    const risk=issues.some(f=>f.level==='danger')?'danger':issues.length?'warning':'limit'
    get('verdictBox').dataset.risk=risk
    get('verdictIcon').innerHTML=icon(risk==='limit'?'info':risk==='danger'?'circle-x':'circle-alert')
    const partial=!link&&report.yara?.state!=='complete'
    const verdict=risk==='danger'?'Não abra agora':risk==='warning'?'Revise antes de abrir':!partial&&clam.state()==='none'?'Sem alertas nesta análise':'Resultado inconclusivo'
    if(get('verdict').textContent!==verdict)write('verdict',verdict)
    const guidance=clam.state()==='detection'?'O ClamAV sinalizou uma possível ameaça. Não execute o arquivo nem habilite seu conteúdo.':clam.state()==='none'
      ?(issues.length?'A verificação antivírus não elimina os riscos indicados abaixo. ':partial?'O ClamAV não detectou ameaças, mas a análise YARA-X ficou incompleta. ':'A triagem e o ClamAV não detectaram ameaças. ')+'Confirme a origem antes de decidir.'
      :(issues.length?'Há sinais que merecem atenção. ':partial?'A verificação YARA-X ficou incompleta. ':'Nenhum alerta na triagem inicial. ')+(link
      ?'A análise do endereço não comprova a legitimidade do site. Prefira acessar o serviço pelo aplicativo oficial.'
      :'Isso não confirma nem descarta a presença de vírus. Confirme a origem e use um antivírus atualizado.')
    if(get('nextStep').textContent!==guidance)write('nextStep',guidance)
    get('alerts').replaceChildren(...issues.map(f=>row(f.level==='danger'?'circle-x':'circle-alert',f.title,f.detail,f.level)))
    get('checked').replaceChildren(node('h3','O que foi verificado'),...checks.map(s=>row('check',s)))
    get('omitted').replaceChildren(node('h3','Limites desta análise'),...limits.map(f=>row('info',f.title,f.detail)))
  }
  function display(result){
    report=result
    const top=get('reportTop')
    if(example)top.append(node('span',link?'Exemplo fictício · entregas.example@conta.example.test':example==='perfil'?'Exemplo fictício · perfil.mobileconfig':'Exemplo fictício · recibo.pdf.js','example-tag'))
    if(link){
      top.append(node('span','Servidor do link · '+report.protocol.toUpperCase()+(report.port?' · porta '+report.port:'')),node('bdi',report.host))
    }else{
      top.append(node('span','Formato provável'),node('strong',report.type),node('span',report.ext+' · '+report.size.toLocaleString('pt-BR')+' bytes','mono'))
    }
    get('again').querySelector('span').textContent=link?'Outro link':'Outro arquivo'
    write('digest',report.hash||'')
    show('hashPanel',!!report.hash)
    showEngine(report.yara)
    show('downloadReport',true)
    show('downloadStart',false)
    show('cancelDownload',false)
    show('scanMeter',false)
    control.resetProgress()
    write('inspectStatus','')
    updateRisk()
    guide()
    get('verdict').focus({preventScroll:true})
    top.scrollIntoView({block:'nearest'})
  }
  function discard(){
    clam.reset()
    scan?.abort()
    scan=null
    match=report=null
    example=false
    listStatus()
    show('downloadReport',false)
    control.resetProgress()
    show('scanMeter',false)
    showEngine(null)
    show('hashPanel',false)
    show('cancelDownload',false)
    show('downloadStart',true)
    for(const id of ['candidate','expectedHash','candidateLink'])get(id).value=''
    for(const id of ['match','digest','reportTop','alerts','checked','omitted','verdict','nextStep','inspectStatus'])write(id,'')
    guide()
  }
  function switchEntry(useLink){
    link=useLink
    discard()
    for(const [id,showFile] of [['byFile',true],['byLink',false]])get(id).setAttribute('aria-pressed',link!==showFile)
    show('fileEntry',!link)
    show('yaraDemo',!link)
    show('artFile',!link)
    show('artLink',link)
    show('linkEntry',link)
  }
  function forget(){
    discard()
    get(startId()).focus()
  }
  function choose(){
    if(link)switchEntry(false)
    get('candidate').click()
  }
  async function receive(files,demo=false){
    switchEntry(false)
    if(files.length!==1){
      write('inspectStatus','Escolha um arquivo por vez. Nenhum arquivo foi analisado.')
      return
    }
    example=demo
    const controller=new AbortController()
    scan=controller
    control.paint()
    show('scanMeter',true)
    write('inspectStatus','Analisando no dispositivo…')
    show('downloadStart',false)
    show('cancelDownload',true)
    try{
      const catalog=await control.ready()
      const progress=(stage,fraction)=>{if(scan===controller)control.progress(files[0],stage,fraction)}
      const result=await inspectDownload(files[0],{signal:controller.signal,limit:control.limit,
        desktop:clamSupported,progress,scanRules:(bytes,{signal})=>scanYara(bytes,{signal,catalog,onProgress:progress})})
      if(scan===controller){
        display(result)
        clam.attach(files[0],result.hash)
      }
    }catch(e){
      if(scan!==controller)return
      forget()
      write('inspectStatus',e.constructor===Error?e.message:'Leitura indisponível. Não foi possível concluir a análise.')
    }finally{
      if(scan===controller)scan=null
      control.paint()
    }
  }
  function checkLink(demo=false){
    const input=get('candidateLink')
    let result
    try{ result=inspectLink(demo?'https://entregas.example@conta.example.test/fatura':input.value) }
    catch(e){write('inspectStatus',e.message);input.focus();return}
    discard()
    example=demo
    display(result)
  }
  function compare(){
    if(!report?.hash)return
    try{
      match=compareDigest(report.hash,get('expectedHash').value)
      write('match',match?'Coincide com a referência. Isso não garante segurança.':'Diferente da referência. Não abra esta cópia.')
    }catch(e){match=null;write('match',e.message)}
    get('match').classList.toggle('danger',match===false)
    updateRisk()
  }
  function clearList(){
    listVersion++
    list?.clear()
    list=null
    get('indicators').value=''
    show('clearList',false)
    write('listStatus','Nenhuma lista carregada.')
    updateRisk()
  }
  async function loadList(file){
    clearList()
    const token=listVersion
    show('clearList',true)
    write('listStatus','Lendo lista local…')
    try{
      const values=await readBlocklist(file)
      if(token!==listVersion)return
      list=values
      updateRisk()
    }catch(e){
      if(token!==listVersion)return
      clearList()
      write('listStatus',e.message)
    }
  }
  function reset(){
    clam.clear()
    control.reset()
    get('ruleInfo').open=false
    clearList()
    switchEntry(false)
    get('listDetails').open=get('avDetails').open=false
    get('downloads').scrollTop=0
  }
  get('byFile').onclick=()=>{if(link)switchEntry(false)}
  get('byLink').onclick=()=>{if(!link)switchEntry(true)}
  get('candidate').onchange=e=>{if(e.target.files.length)receive([...e.target.files])}
  get('pickDownload').onclick=choose
  get('cancelDownload').onclick=()=>{forget();write('inspectStatus','Análise cancelada.')}
  get('checkLink').onclick=()=>checkLink()
  get('downloadDemo').onclick=()=>link?checkLink(true):receive([new File(['Exemplo fictício em texto.'],'recibo.pdf.js')],true)
  get('yaraDemo').onclick=()=>receive([new File([
    '<plist version="1.0"> <key>PayloadType</key> <string>com.apple.mdm</string> <key>PayloadIdentifier</key> </plist>'
  ],'perfil.mobileconfig')],'perfil')
  get('again').onclick=()=>link?forget():choose()
  get('forgetResult').onclick=forget
  get('clearDownloads').onclick=clearSession
  get('copyDigest').onclick=async()=>{
    if(!report?.hash)return
    const current=report
    try{
      await navigator.clipboard.writeText(current.hash)
      if(current===report)notify('SHA-256 copiado. O hash pode identificar seu arquivo.')
    }catch{if(current===report)notify('Selecione o SHA-256 e copie manualmente.')}
  }
  get('expectedHash').oninput=()=>{if(get('match').textContent){match=null;write('match','');updateRisk()}}
  get('compareHash').onclick=compare
  for(const [id,action] of [['candidateLink',checkLink],['expectedHash',compare]]){
    get(id).onkeydown=e=>{
      if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey){e.preventDefault();action()}
    }
  }
  get('loadList').onclick=()=>get('indicators').click()
  get('indicators').onchange=e=>{if(e.target.files.length)loadList(e.target.files[0])}
  get('clearList').onclick=clearList
  reset()
  return {choose,receive,reset,leave:()=>{if(scan||report||get('candidateLink').value)discard()}}
}
