import {icon} from './icons.js'

function el(tag,text,cls=''){
  const node=document.createElement(tag)
  node.textContent=text
  node.className=cls
  return node
}
const number=value=>value.toLocaleString('pt-BR')

const purpose={
  live:'Nomes associados a fraudes e com DNS ativo na checagem do fornecedor.',
  content:'Endereços com conteúdo sinalizado pelo fornecedor. As duas listas do PhishDestroy podem repetir nomes.',
  phishunt:'Endereços suspeitos da janela de 24 h do Phishunt. Comparamos só o servidor. O alerta pode se referir a outra página.',
  bcb:'Domínios declarados por instituições e verificados no registro brasileiro. Ajudam a reconhecer imitações. O cadastro não abrange todos os sites legítimos.'
}
function feedRow(item,safety,container){
  const row=el('details','','feed-row')
  row.dataset.source=item.id
  const head=el('summary','')
  const provider=el('small',item.provider)
  const name=el('strong',item.title)
  const count=el('span','','mono')
  const chevron=el('span','','feed-arrow')
  chevron.innerHTML=icon('chevron-down')
  const condition=el('small','','feed-condition')
  head.append(provider,name,count,condition,chevron)
  const details=el('div','','feed-body')
  const stamp=el('p','')
  const hint=el('p','')
  const origin=el('p','','feed-origin')
  const use=el('button','Usar esta fonte','btn feed-use')
  use.type='button'
  use.setAttribute('aria-label','Usar '+item.title)
  use.onclick=()=>safety.setSource(item.id,use.getAttribute('aria-pressed')!=='true')
  details.append(origin,el('p',purpose[item.id]),stamp,hint,use)
  let save
  if(item.id==='bcb'){
    save=el('button','Salvar base em JSON','btn')
    save.type='button'
    save.onclick=safety.exportBank
    details.append(save)
  }
  row.append(head,details)
  container.append(row)
  return (s,ready)=>{
    const active=s.selected&&s.state==='skipped'
    const status=!s.selected?'Desativada':s.state==='stale'?'Fora do prazo':s.state==='unavailable'?'Indisponível':
      s.failed?'Falha ao atualizar':'No prazo'
    row.dataset.tone=!s.selected?'off':active&&!s.failed?'current':'late'
    provider.textContent=s.provider
    count.textContent=s.count?number(s.count):'—'
    condition.textContent=status+' · '+s.hours+' h'
    const when=s.at?new Date(s.at).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):''
    stamp.textContent=(s.at?'Coleta em '+when+' · '+number(s.br)+' com final .br. ':'Sem cópia local. ')+
      'Intervalo previsto de '+s.hours+' h. Após '+(s.hours*2)+' h a base fica fora da análise. Licença '+s.license+'.'
    origin.textContent=s.serial?'Assinatura verificada · edição '+s.serial+
      (s.previous?' · reserva '+s.previous.serial+' de '+new Date(s.previous.at).toLocaleDateString('pt-BR'):''):'Base incluída com o aplicativo'
    hint.textContent=s.expired?'A edição oferecida tem coleta de '+new Date(s.expired).toLocaleString('pt-BR')+' e já venceu. A data local não foi renovada.':
      s.selected&&s.state==='stale'?'Fora da análise. Confira o relógio e obtenha uma edição recente.':s.failed?'Não foi possível validar a atualização. Confira a coleta anterior.':
      s.selected?'Desativar exclui esta base da análise e dos downloads.':'Reativar inclui a cópia local. Para novos downloads, autorize a atualização.'
    use.setAttribute('aria-pressed',String(s.selected))
    use.disabled=!ready
    if(save)save.disabled=!s.count
  }
}

// Cada linha permanece montada durante a atualização, preservando foco e expansão.
export function renderLinkSafety(container,safety){
  const root=el('div','','link-lists')
  const title=el('div','','feed-heading')
  const coverage=el('strong','')
  const meter=el('span','','feed-meter')
  meter.setAttribute('aria-hidden','true')
  title.append(coverage,meter)
  const entries=el('div','','feed-entries')
  const help=el('details','','feed-privacy')
  const expand=el('summary','Atualizações e privacidade')
  const explanation=el('p','A verificação de links acontece neste dispositivo. O Redact não envia o endereço, o domínio ou o hash. Para atualizar, confere a assinatura do catálogo e baixa só as bases selecionadas que mudaram.')
  const transfer=el('p','')
  const selected=el('p','')
  const actions=el('div','','feed-actions')
  const toggle=el('button','','btn')
  const refresh=el('button','Atualizar agora','btn')
  toggle.type=refresh.type='button'
  refresh.onclick=()=>safety.refresh()
  actions.append(toggle,refresh)
  help.append(expand,explanation,transfer,selected,actions)
  const status=el('p','','feed-note')
  status.setAttribute('role','status')
  const bundle=el('details','','feed-bundle')
  const guide=el('p','')
  const file=el('input','')
  file.type='file'
  file.accept='.json,application/json'
  file.hidden=true
  file.onchange=()=>{
    const item=file.files?.[0]
    file.value=''
    if(item)safety.importBundle(item)
  }
  const load=el('button','Importar pacote','btn')
  const save=el('button','Exportar pacote','btn')
  load.type=save.type='button'
  load.onclick=()=>file.click()
  save.onclick=()=>safety.exportBundle()
  const buttons=el('div','','feed-transfer')
  buttons.append(load,save,file)
  bundle.append(el('summary','Pacotes assinados'),guide,buttons)
  const signature=el('p','','feed-signature')
  root.append(title,entries,signature,status,help,bundle)
  container.replaceChildren(root)
  const rows=new Map()
  return safety.observe(state=>{
    const {lists,enabled,strict,working,supported,ready,connected,busy}=state
    const active=lists.filter(s=>s.selected&&s.state==='skipped').length
    coverage.textContent=active+' de '+lists.length+' bases em uso'
    coverage.classList.toggle('warn',active<lists.length)
    for(const item of lists){
      if(!rows.has(item.id)){
        rows.set(item.id,feedRow(item,safety,entries))
        meter.append(el('i',''))
      }
      rows.get(item.id)(item,ready)
    }
    Array.from(meter.children).forEach((bar,i)=>bar.classList.toggle('on',lists[i].selected&&lists[i].state==='skipped'))
    const mode=!ready?'Preparando bases…':strict?'Offline estrito.':!supported?'Bases incluídas nesta edição.':
      !enabled?'Atualizações pausadas.':!connected?'Aguardando conexão ou serviço local.':
      'Atualização automática ativa.'
    const message=mode+(state.notice?' '+state.notice:'')+(state.persistent?'':' O navegador pode esquecer as alterações.')
    if(status.textContent!==message)status.textContent=message
    signature.textContent=state.preview?'Prévia local · chave temporária':state.trusted?'Canal de links · ECDSA P-256':'Canal de links indisponível nesta cópia'
    transfer.textContent=!supported?'Esta edição não consulta o canal de links pela internet.':
      strict?'O modo offline bloqueia downloads. Em Configurações → Regras, “Automáticas” permite consultar as regras de arquivos e retoma as fontes que você já autorizou.':
      'Ao ativar, a primeira consulta é imediata se houver conexão. Depois, a aba precisa estar visível e livre. Os prazos contam desde a coleta assinada.'
    const chosen=lists.filter(s=>s.selected)
    const available=chosen.filter(s=>s.serial&&s.state==='skipped').length
    selected.textContent=!chosen.length?'Ative pelo menos uma fonte para atualizar.':
      state.preview?'Destino desta prévia · somente o servidor neste computador. Nenhuma conexão ao GitHub para baixar estas bases.':
      'Destino · GitHub (raw.githubusercontent.com). O servidor pode ver seu IP, a origem do aplicativo e as bases solicitadas. Até 8 KiB pelo catálogo e 7,3 MiB por base.'
    selected.hidden=!supported
    bundle.hidden=!state.trusted
    guide.textContent='Transfira as bases entre cópias que usam a mesma chave. A importação verifica o arquivo aqui, inclusive em offline estrito. Limite de 16 MiB. '+
      (available?available+' de '+chosen.length+' bases selecionadas estão assinadas e no prazo para exportação.':'Para exportar, atualize ou importe uma base assinada dentro do prazo.')
    load.disabled=!ready||working||busy||!chosen.length
    save.disabled=!ready||!available||working||busy
    toggle.hidden=!supported
    toggle.disabled=!ready||!enabled&&(strict||busy||working||!chosen.length)
    toggle.textContent=enabled?'Pausar atualizações':'Ativar atualizações de links'
    toggle.onclick=()=>safety.setEnabled(!enabled)
    refresh.hidden=!enabled
    refresh.disabled=strict||!connected||working||busy
  })
}
