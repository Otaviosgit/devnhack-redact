import {domainInfo} from '../core/domains.js'

// Endereços constantes. Não construir URLs com dados da análise.
const portals=[
  {name:'ICANN Lookup',url:'https://lookup.icann.org/en',
    use:'Ver dados de registro e datas disponíveis.',
    limit:'Um registro antigo não comprova legitimidade. Alguns dados podem estar ocultos ou indisponíveis.'},
  {name:'Google Transparency Report',url:'https://transparencyreport.google.com/safe-browsing/search',
    use:'Procurar alertas de sites perigosos.',
    limit:'A ausência de alertas sobre o domínio não garante a segurança da página ou do download.'}
]

function node(tag,text,cls=''){
  const el=document.createElement(tag)
  el.textContent=text
  el.className=cls
  return el
}
function button(text,action,cls='btn'){
  const el=node('button',text,cls)
  el.type='button'
  el.onclick=action
  return el
}

function confirmation(text){
  const label=node('label','','domain-consent')
  const consent=node('input','')
  consent.type='checkbox'
  consent.autocomplete='off'
  label.append(consent,node('span',text))
  return {label,consent}
}
function message(){
  const status=node('p','','domain-status')
  status.setAttribute('role','status')
  status.tabIndex=-1
  return status
}

export function openDomainReview({host,modal,canLeave=()=>false}){
  const info=domainInfo(host)
  const {body,actions}=modal('Consultar domínio')
  const dialog=body.closest('dialog')
  const pane=node('div','','domain-review')
  const stage=node('div','','domain-stage')
  const heading=node('h3',info.domain?'Domínio registrável':'Consulta indisponível')
  heading.tabIndex=-1
  const value=node('bdi',info.domain,'domain-value mono')
  value.dir='ltr'
  pane.append(heading)
  if(info.domain)pane.append(value)
  pane.append(stage)
  body.append(pane)
  actions.append(button('Voltar à análise',()=>dialog.close()))

  function choose(focusIndex){
    stage.replaceChildren()
    const offline=navigator.onLine===false
    const status=node('strong',offline?'Navegador offline · sem consulta':'Sem consulta externa','domain-state')
    stage.append(status)
    if(!info.allowed)stage.append(node('p',info.reason))
    else if(offline)stage.append(node('p','O domínio foi separado neste dispositivo. Os portais exigem internet.'))
    else{
      stage.append(node('p','Escolha um portal para consultar por conta própria. O Redact não visita o site analisado nem recebe o resultado.'))
      for(const [index,portal] of portals.entries()){
        const option=button('',()=>review(index),'btn domain-option')
        option.append(node('strong',portal.name),node('span',portal.use))
        stage.append(option)
      }
    }
    const options=stage.querySelectorAll('.domain-option')
    const target=options[focusIndex]||heading
    target.focus()
  }

  function mayOpen(portal){
    if(!info.allowed||navigator.onLine!==true||!['http:','https:'].includes(location.protocol)||document.getElementById('licencas'))return false
    const portalDomain=domainInfo(new URL(portal.url).hostname)
    if(!portalDomain.allowed||info.domain===portalDomain.domain)return false
    try{return canLeave()===true}catch{return false}
  }

  // O navegador pode bloquear a nova aba ou devolver null por causa de noopener.
  // Não inferir a partir disso se o portal abriu ou respondeu.
  function opening(portal){
    if(!mayOpen(portal))return []
    const {label,consent}=confirmation('Autorizo abrir '+portal.name+' em outra aba sem enviar o domínio.')
    const status=message()
    const open=button('Abrir portal vazio',()=>{
      if(!consent.checked||open.disabled||!open.isConnected||!dialog.open)return
      consent.checked=false
      open.disabled=true
      if(!mayOpen(portal)){
        consent.disabled=true
        status.textContent='A abertura externa está indisponível. Nenhuma aba foi solicitada.'
      }else{
        try{
          window.open(portal.url,'_blank','noopener,noreferrer')
          status.textContent='Abertura solicitada. Se a aba não aparecer, digite o endereço do portal. Nenhum domínio foi enviado.'
        }catch{
          status.textContent='Não foi possível abrir o portal. Nenhuma consulta foi feita.'
        }
      }
      status.focus()
    })
    open.disabled=true
    consent.onchange=()=>{open.disabled=!consent.checked}
    return [label,open,status]
  }

  function review(index){
    if(!info.allowed||navigator.onLine===false)return choose()
    const portal=portals[index]
    const name=node('strong',portal.name,'domain-state')
    name.tabIndex=-1
    const address=node('code',portal.url,'domain-address mono')
    address.dir='ltr'
    const {label,consent}=confirmation('Confirmo que o domínio é público e quero copiá-lo para esta consulta.')
    const status=message()
    const explain=node('details','')
    explain.append(node('summary','Como interpretar o resultado'),node('p',portal.limit),
      node('p','Se não houver registro, confira a grafia e a cobertura do portal. Cota esgotada ou falha deixam a consulta inconclusiva. Se houver alerta de risco, não abra o link.'))
    const external=opening(portal)
    const copy=button('Copiar domínio',async()=>{
      if(!consent.checked||copy.disabled||!copy.isConnected||!dialog.open)return
      if(navigator.onLine===false)return choose()
      consent.checked=false
      consent.disabled=copy.disabled=true
      let copied=false
      try{
        await navigator.clipboard.writeText(info.domain)
        copied=true
      }catch{}
      if(!copy.isConnected||!dialog.open)return
      status.textContent=copied
        ?'Domínio copiado. Cole no campo de busca do portal, nunca na barra de endereço. Nenhuma consulta foi feita aqui.'
        :'A cópia falhou. Selecione e copie apenas o domínio acima para a busca no portal. Nenhum dado foi enviado.'
      status.focus()
    },'btn primary')
    copy.disabled=true
    consent.onchange=()=>{copy.disabled=!consent.checked}
    stage.replaceChildren(name,address,
      node('p',(external.length?'':'Digite o endereço do portal em outra aba. ')+'Ao abrir o portal, você revela seu IP. Ao pesquisar, revela o domínio. A área de transferência pode ser sincronizada.'),
      explain,...external,
      label,copy,status,button('Trocar de portal',()=>choose(index),'btn'))
    name.focus()
  }

  // Uma mudança de conectividade também descarta qualquer consentimento anterior.
  const events=new AbortController()
  dialog.addEventListener('close',()=>events.abort(),{once:true})
  for(const event of ['offline','online']){
    window.addEventListener(event,()=>{if(dialog.open&&pane.isConnected)choose()},{signal:events.signal})
  }
  choose()
}
