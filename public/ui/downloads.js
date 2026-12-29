import {openImage} from '../core/image-input.js'
import {detectText,sanitizeText} from '../core/text.js'
import {categories} from './privacy-desk.js'
import {categoryFor,inspectPrivacy,mergeFields,textFacts} from '../core/privacy.js'
import {inspectSheet,attachSheet,checkEmbedded} from '../core/file-sheet.js'
import {renderSheet} from './file-sheet.js'
import {inspectDownload,readBlocklist,compareDigest} from '../core/download.js'
import {inspectLink} from '../core/link-review.js'
import {linkUpdates} from '../core/link-updates.js'
import {renderLinkSafety} from './link-safety.js'
import {assessLink,assessFile,explainLocally} from '../core/assessment.js'
import {inspectPhoto} from '../core/photo.js'
import {imageByteLimit} from '../core/image-input.js'
import {renderPhoto} from './photo-review.js'
import {domainInfo} from '../core/domains.js'
import {openDomainReview} from './domain-review.js'
import {openSettings} from './settings.js'
import {photoSample} from './sample.js'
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
  ['at-sign','Golpes no Brasil','Pix, entregas, CPF, trânsito, benefícios e falsas promoções.'],
  ['shield-check','Fraudes e imitações','Alertas de fraude e referências bancárias do Banco Central.'],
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

export function downloadDesk({notify,clearSession,modal,editPhoto,editFile,showFamily}){
  const get=id=>document.getElementById(id)
  const write=(id,value)=>{get(id).textContent=value}
  const show=(id,visible)=>get(id).toggleAttribute('hidden',!visible)
  const startId=()=>link?'candidateLink':'pickDownload'
  let link=false, report=null, lastDecision=null, scan=null, match=null, example=false
  let list=null, listVersion=0, photoFile=null, heldFile=null, family=''
  const clam=antivirusPanel(()=>{updateRisk();guide()})
  const control=protection({modal,busy:()=>!!scan})
  const safety=linkUpdates(control)
  renderLinkSafety(get('linkLists'),safety)
  safety.observe(()=>{
    if(!report)return
    if(!link){
      if(report.sheet?.fields.some(f=>f.code.endsWith('.host'))){
        const before=JSON.stringify(report.sheet.fields)
        checkEmbedded(report.sheet,safety.check)
        if(before!==JSON.stringify(report.sheet.fields))updateRisk()
      }
      return
    }
    const result=safety.check(report.host)
    if(JSON.stringify(result)===JSON.stringify(report.reputation))return
    report.reputation=result
    updateRisk()
  })

  function guide(){
    write('analysisPlace',report?(link?'Endereço analisado neste dispositivo':'Analisado neste dispositivo'):scan?'Lendo neste dispositivo…':get('readingGap').hidden?'Análise neste dispositivo':'Leitura parcial neste dispositivo')
    write('guideTitle',report?'Como continuar':'O que será verificado')
    get('guideChecks').replaceChildren(...(report?[]:link?linkGuide:fileGuide).map(args=>row(...args)))
    write('guideLimit',link
      ?'Se a mensagem pedir uma senha ou um pagamento, fale com o remetente por outro canal. Evite o contato indicado na própria mensagem.'
      :report?'Revise os detalhes técnicos e compare o SHA-256 com o divulgado pela fonte oficial, se disponível. Um código igual não prova segurança.':
      'A triagem não substitui um antivírus. Um arquivo sem alertas ainda pode conter vírus.')
    clam.guide(link,report)
    show('linkSafety',link)
    show('domainPanel',link&&!!report)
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
        write('yaraDetail','O YARA-X não leu o conteúdo. O nome e o SHA-256 foram verificados.'+(clamSupported?' Você pode solicitar uma varredura local com o ClamAV.':' Use um antivírus atualizado no dispositivo.'))
        return
      }
      write('yaraSummary','Análise incompleta')
      write('yaraDetail',(state==='unsupported'?'Este navegador não oferece os recursos necessários.':state==='timeout'?'O limite de tempo foi atingido.':'O motor local não concluiu a leitura.')+' Nenhuma conclusão pelas regras. Tente o modo Essencial em um navegador atualizado ou use um antivírus local.')
    }
  }
  function bankNote(source){
    const box=get('bankReference')
    box.replaceChildren()
    box.hidden=!source?.reference
    box.classList.toggle('similar',source?.state==='similar')
    if(box.hidden)return
    const title=source.state==='similar'?'Compare com a referência bancária':
      source.state==='registered'?'Domínio no cadastro bancário':'Domínio superior no cadastro bancário'
    const name=node('bdi',source.reference,'mono')
    name.dir='ltr'
    const note=source.state==='similar'?'O servidor acima é diferente deste nome. Digite o endereço conhecido por conta própria.':
      source.state==='subdomain'?'A referência é ao domínio superior. Este subdomínio e a página não foram verificados.':
      'O cadastro confirma o nome do domínio. A segurança da página e o remetente continuam desconhecidos.'
    box.append(node('strong',title),name,node('p','Banco Central do Brasil · ODbL 1.0. '+note))
  }
  function updateRisk(){
    if(!link)listStatus()
    if(!report)return
    const decision=link?assessLink(report):assessFile(report,{
      match,listed:list?.has(report.hash),antivirus:clam.state()
    })
    const {risk,verdict,reason,advice,issues,checks,limits}=decision
    lastDecision={...decision,issues:report.photo?.fields.gps==='read'?[...issues,{code:'photo.gps'}]:issues}
    get('caseSheet').replaceChildren(renderSheet(report,decision))
    bankNote(report.reputation?.sources.find(s=>s.id==='bcb'))
    write('linkRating',decision.rating||'')
    show('linkRating',link)
    write('easyText',explainLocally(report,decision))
    get('verdictBox').dataset.risk=risk
    get('verdictIcon').innerHTML=icon(risk==='limit'?'info':risk==='danger'?'circle-x':'circle-alert')
    for(const [id,value] of Object.entries({verdict,nextStep:reason,advice,scopeLabel:decision.scope,
      scopeLimit:decision.omitted,shareAdvice:decision.share})){
      if(get(id).textContent!==value)write(id,value)
    }
    get('scopeLabel').classList.toggle('warning',!!decision.partial)
    get('shareReview').classList.toggle('sensitive',decision.sensitive)
    const share=get('shareReview')
    const priority=!link&&decision.sensitive&&risk==='limit'
    const target=priority?get('bankReference'):get('downloadReport').querySelector('.coverage-note')
    if(target.nextElementSibling!==share)target.after(share)
    get('downloadReport').classList.toggle('privacy-first',priority)
    get('shareTitle').lastChild.textContent=priority&&report.photo?.fields.gps==='read'?'Localização gravada na foto':'Antes de compartilhar'
    show('editPhoto',!!decision.canEdit&&!!photoFile)
    const previewable=!!heldFile&&risk!=='danger'&&(decision.canEdit||!!report.sheet?.text)
    show('passivePreview',previewable)
    if(!previewable)hidePreview()
    show('protectFile',!!heldFile&&!photoFile&&risk!=='danger'&&!!(report.sheet?.text||report.sheet?.fields.some(f=>f.removable)))
    get('alerts').replaceChildren(...issues.map(f=>row(f.level==='danger'?'circle-x':'circle-alert',f.title,reason.includes(f.detail)?null:f.detail,f.level)))
    get('checked').replaceChildren(node('h3','O que foi verificado'),...checks.map(s=>row('check',s)))
    get('omitted').replaceChildren(node('h3','Limites desta análise'),...limits.map(f=>row('info',f.title,f.detail)))
  }
  function display(result){
    report=result
    const top=get('reportTop')
    if(example)top.append(node('span',example==='transito'?'Exemplo fictício · Multa falsa':example==='pix'?'Exemplo fictício · Pix em dobro':link?'Exemplo fictício · entregas.example@conta.example.test':example==='foto'?'Exemplo fictício · paisagem.png':example==='perfil'?'Exemplo fictício · perfil.mobileconfig':'Exemplo fictício · recibo.pdf.js','example-tag'))
    if(link){
      const info=domainInfo(report.host)
      const host=node('bdi',report.host,'actual-host')
      host.dir='ltr'
      if(info.domain&&report.host.replace(/\.$/,'').endsWith(info.domain)){
        const name=report.host.replace(/\.$/,'')
        host.replaceChildren(name.slice(0,-info.domain.length),node('strong',info.domain),report.host.slice(name.length))
      }
      top.append(node('span','Servidor do link · '+report.protocol.toUpperCase()+(report.port?' · porta '+report.port:'')),host)
      if(info.domain)top.append(node('p','Domínio registrável · '+info.domain+(info.privateSuffix?' · sufixo privado':''),'domain-name'))
      write('domainHint',info.allowed?'Consulta manual opcional. Confira o domínio e quem poderá recebê-lo antes de copiar.':info.reason)
      show('consultDomain',info.allowed)
    }else{
      top.append(node('span','Formato provável'),node('strong',report.type),node('span',report.ext+' · '+report.size.toLocaleString('pt-BR')+' bytes','mono'))
    }
    if(report.photo)get('photoCard').append(renderPhoto(report.photo))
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
    if(!get('modal').open){
      const priority=get('downloadReport').classList.contains('privacy-first')
      get(priority?'shareTitle':'verdict').focus({preventScroll:true})
      top.scrollIntoView({block:'start'})
    }
  }
  let previewId=0
  function hidePreview(){
    previewId++
    show('previewContent',false)
    get('previewContent').replaceChildren()
    write('passivePreview','Mostrar prévia')
    get('passivePreview').setAttribute('aria-expanded','false')
  }
  get('passivePreview').onclick=async()=>{
    if(!get('previewContent').hidden)return hidePreview()
    const file=heldFile,box=get('previewContent'),id=++previewId
    if(!file||get('passivePreview').hidden)return
    show('previewContent',true)
    get('passivePreview').setAttribute('aria-expanded','true')
    write('passivePreview','Ocultar prévia')
    box.replaceChildren(node('p','Preparando uma prévia local…'))
    try{
      if(photoFile){
        const {canvas,width,height}=await openImage(file)
        try{
          if(id!==previewId)return
          const thumb=node('canvas','')
          const scale=Math.min(1,1024/Math.max(width,height))
          thumb.width=Math.max(1,Math.round(width*scale))
          thumb.height=Math.max(1,Math.round(height*scale))
          thumb.getContext('2d').drawImage(canvas,0,0,thumb.width,thumb.height)
          thumb.setAttribute('aria-label','Prévia dos pixels da foto original')
          box.replaceChildren(node('p','Original · confira rostos, placas, nomes, códigos e reflexos.'),thumb)
        }finally{canvas.width=canvas.height=0}
      }else if(report.sheet.text){
        const raw=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
        if(id!==previewId)return
        const masked=sanitizeText(raw,detectText(raw))
        const preview=node('pre',masked.slice(0,4096).replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,'[CONTROLE]'))
        preview.tabIndex=0
        box.replaceChildren(node('p','Trecho em texto simples · até 4.096 caracteres. Ocultei os padrões reconhecidos. Outros dados pessoais podem aparecer.'),preview)
      }
    }catch{if(id===previewId)box.replaceChildren(node('p','Prévia indisponível. Nenhuma conclusão sobre o conteúdo visível.'))}
  }
  function discard(){
    hidePreview()
    show('passivePreview',false)
    clam.reset()
    const cancelled=scan
    scan?.abort()
    scan=null
    if(cancelled)control.paint()
    delete get('verdictBox').dataset.risk
    get('shareReview').classList.remove('sensitive')
    get('downloadReport').classList.remove('privacy-first')
    get('shareTitle').lastChild.textContent='Antes de compartilhar'
    for(const id of ['match','scopeLabel'])get(id).classList.remove('danger','warning')
    write('verdictIcon','')
    bankNote()
    write('linkRating','')
    show('linkRating',false)
    heldFile=photoFile=match=report=lastDecision=null
    get('scanQueue').replaceChildren()
    show('scanQueue',false)
    show('protectFile',false)
    get('checkText').value=''
    get('caseSheet').replaceChildren()
    get('technical').open=get('easyExplanation').open=false
    write('easyText','')
    show('readingGap',false)
    get('readingGap').querySelector('details').open=false
    show('editPhoto',false)
    for(const id of ['gapReason','domainHint','scopeLimit','scopeLabel','shareAdvice','advice','photoCard'])write(id,'')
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
    get('downloadTitle').firstChild.nodeValue=link?'Antes de clicar':'Antes de abrir'
    get('verdictBox').querySelector('.case-label').textContent=link?'Antes de clicar':'Antes de abrir'
    syncTabs()
    discard()
    for(const [id,showFile] of [['byFile',true],['byLink',false]])get(id).setAttribute('aria-pressed',link!==showFile)
    show('fileEntry',!link)
    show('yaraDemo',!link)
    show('photoDemo',!link)
    show('artFile',!link)
    show('artLink',link)
    show('linkEntry',link)
    show('pixDemo',link)
    show('transitDemo',link)
  }
  function syncTabs(){
    const active=!get('downloads').hidden
    get('navLink').setAttribute('aria-pressed',active&&link)
    document.querySelector('[data-mode="downloads"]').setAttribute('aria-pressed',active)
    if(active)showFamily(link?'':family)
  }
  function activate(useLink){
    if(link!==useLink)switchEntry(useLink)
    else syncTabs()
    if(useLink&&!report)get('candidateLink').focus({preventScroll:true})
  }
  function describeCategory(key){
    family=key
    if(!get('downloads').hidden)showFamily(key)
    const group=categories[key]
    write('checkCategory',group?'Verificar '+group[0].toLowerCase():'Verificar arquivo')
    write('checkPrompt',group?group[2]+' '+group[1]+'. Até 20 arquivos por vez.':'Arraste ou escolha até 20 arquivos. Procure sinais de risco sem executar o conteúdo nem enviá-lo à internet.')
    show('codeEntry',key==='text')
  }
  function category(key){
    switchEntry(false)
    describeCategory(key)
    if(key==='text')get('checkText').focus()
  }
  function forget(){
    discard()
    showFamily(link?'':family)
    get(startId()).focus()
  }
  function choose(){
    if(link)switchEntry(false)
    get('candidate').click()
  }
  async function inspectOne(file,controller,catalog){
    const {signal}=controller
    const progress=(stage,fraction)=>{if(scan===controller)control.progress(file,stage,fraction)}
    const result=await inspectDownload(file,{signal,limit:control.limit,
      desktop:clamSupported,progress,scanRules:(bytes,{signal})=>scanYara(bytes,{signal,catalog,onProgress:progress})})
    signal.throwIfAborted()
    result.issued=catalog?.pack.issued
    result.scannedAt=Date.now()
    if(['Imagem PNG','Imagem JPEG','Imagem WebP'].includes(result.type)){
      const dates={}
      try{
        result.photo=await inspectPhoto(file,{signal,timestamp:(key,value)=>{dates[key]=value}})
        if(!result.photo?.partial)result.dates=dates
      }catch{}
      result.photoFailed=!result.photo
    }
    signal.throwIfAborted()
    result.modified=file.lastModified
    const sheet=await inspectSheet(file,result,{signal})
    if(result.yara?.state!=='large'){
      mergeFields(sheet,await inspectPrivacy(file,{signal,validPng:!!result.photo?.width}))
      mergeFields(sheet,await textFacts(file,signal))
    }
    signal.throwIfAborted()
    checkEmbedded(sheet,safety.check)
    attachSheet(result,sheet,file)
    return result
  }
  function present(entries,index){
    const {file,result,error}=entries[index]
    if(error)interrupted(error)
    else{
      heldFile=file
      if(result.photo&&file.size<=imageByteLimit)photoFile=file
      checkEmbedded(result.sheet,safety.check)
      describeCategory(categoryFor(file,result.sheet.format||result.type))
      display(result)
      clam.attach(file,result.hash)
    }
    if(entries.length===1)return
    const queue=get('scanQueue')
    queue.replaceChildren(node('strong','Verificação em lote · '+entries.length+' itens'))
    for(const [i,entry] of entries.entries()){
      const item=entry.result
      const summary=item?assessFile(item,{listed:list?.has(item.hash)}):null
      const b=node('button',String(i+1).padStart(2,'0')+' · '+(item?item.type+' · '+summary.verdict:'Leitura interrompida'))
      b.setAttribute('aria-pressed',String(i===index))
      if(summary?.risk==='danger')b.className='danger'
      b.onclick=()=>{
        if(index===i)return
        discard()
        present(entries,i)
      }
      queue.append(b)
    }
    show('scanQueue',true)
    queue.scrollIntoView({block:'start'})
  }
  async function receive(files,demo=false){
    switchEntry(false)
    if(demo!=='foto'&&(!files.length||files.length>20)){
      write('inspectStatus','Escolha de 1 a 20 arquivos. Nenhum arquivo foi analisado.')
      return
    }
    example=demo
    const controller=new AbortController()
    scan=controller
    guide()
    control.paint()
    show('scanMeter',true)
    write('inspectStatus','Analisando no dispositivo…')
    show('downloadStart',false)
    show('cancelDownload',true)
    try{
      if(demo==='foto')files=[await photoSample()]
      const catalog=await control.ready()
      if(scan!==controller)return
      const entries=[]
      for(const [index,file] of files.entries()){
        if(files.length>1)write('inspectStatus','Verificando arquivo '+(index+1)+' de '+files.length+'…')
        try{entries.push({file,result:await inspectOne(file,controller,catalog)})}
        catch(e){
          if(scan!==controller)return
          const error=e.constructor===Error&&/^(Limite de |Arquivo vazio |Leitura (incompleta|interrompida))/.test(e.message)?e.message:'Não foi possível concluir a leitura do arquivo.'
          entries.push({error})
        }
        if(scan!==controller)return
      }
      present(entries,0)
    }catch{
      if(scan===controller)interrupted('Não foi possível concluir a leitura do arquivo.')
    }finally{
      if(scan===controller)scan=null
      control.paint()
    }
  }
  function interrupted(message){
    discard()
    show('readingGap',true)
    write('gapReason',message+' Cobertura parcial. Mantenha o arquivo fechado e tente novamente com uma cópia de origem conhecida.')
    write('inspectStatus','Sem resultado para este arquivo.')
    guide()
    if(!get('modal').open)get('gapTitle').focus()
  }
  function checkLink(demo=false){
    const input=get('candidateLink')
    let result
    try{
      result=inspectLink(demo==='transito'?'https://cnh-suspensa.ensaio.test/confirmar':
        demo==='pix'?'https://pix-dobrado.ensaio.test/pagar':
        demo?'https://entregas.example@conta.example.test/fatura':input.value)
      result.reputation=safety.check(result.host)
    }
    catch(e){write('inspectStatus',e.message);input.focus();return}
    discard()
    example=demo
    result.scannedAt=Date.now()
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
    category('')
    get('listDetails').open=get('avDetails').open=false
    get('downloads').scrollTop=0
  }
  get('byFile').onclick=()=>{if(link)switchEntry(false)}
  get('byLink').onclick=()=>{if(!link)switchEntry(true)}
  get('candidate').onchange=e=>{if(e.target.files.length)receive([...e.target.files])}
  get('pickDownload').onclick=choose
  get('checkPasted').onclick=()=>{
    const value=get('checkText').value
    if(!value)return notify('Cole um texto para verificar.')
    if(value.length>250000)return notify('Divida o texto em trechos de até 250 mil caracteres.')
    receive([new File([value],'texto.txt',{type:'text/plain'})])
  }
  get('protectFile').onclick=()=>{
    const file=heldFile
    if(file&&!get('protectFile').hidden)editFile(file,()=>file===heldFile&&!get('protectFile').hidden)
  }
  get('cancelDownload').onclick=()=>interrupted('Análise cancelada.')
  get('consultDomain').onclick=()=>{
    get('consultDomain').focus({preventScroll:true})
    if(link&&report&&domainInfo(report.host).allowed)openDomainReview({host:report.host,modal,notify,canLeave:control.canLeave})
  }
  get('settings').onclick=()=>{
    get('settings').focus({preventScroll:true})
    openSettings({modal,control,safety,decision:lastDecision})
  }
  get('editPhoto').onclick=()=>{
    const original=photoFile
    if(!link&&original&&!get('editPhoto').hidden)editPhoto(original,()=>photoFile===original&&!get('editPhoto').hidden)
  }
  get('checkLink').onclick=()=>checkLink()
  get('pixDemo').onclick=()=>checkLink('pix')
  get('transitDemo').onclick=()=>checkLink('transito')
  // Só o gesto de colar um endereço inteiro dispara a leitura imediata.
  // Nunca lemos a área de transferência em segundo plano.
  get('candidateLink').addEventListener('input',e=>{
    if(link&&!report&&e.inputType==='insertFromPaste'&&/^\s*https?:\/\//i.test(e.target.value))checkLink()
  })
  get('downloadDemo').onclick=()=>link?checkLink(true):receive([new File(['Exemplo fictício em texto.'],'recibo.pdf.js')],true)
  get('photoDemo').onclick=()=>receive([],'foto')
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
  return {activate,choose,receive,reset,category,leave:()=>{
    syncTabs()
    if(scan||report||!get('readingGap').hidden||get('candidateLink').value||get('checkText').value)discard()
    if(family)describeCategory('')
  }}
}
