import {icon} from './icons.js'
import {renderLinkSafety} from './link-safety.js'
import {modes} from '../core/catalog.js'
import {clamSupported} from './clamav.js'
import {assistantTrial} from '../core/assistant.js'

function el(tag,text='',cls=''){
  const item=document.createElement(tag)
  item.className=cls
  item.textContent=text
  return item
}
function action(label,handler,cls='btn'){
  const button=el('button',label,cls)
  button.type='button'
  button.onclick=handler
  return button
}

// Uma camada do trabalho atual. A configuração é compartilhada com a Central,
// sem mover seus controles, refazer a análise ou copiar o objeto em análise.
export function openSettings({modal,control,safety,decision}){
  const {body,actions}=modal('Configurações',{wide:true})
  const dialog=body.closest('dialog')
  const root=el('div','','settings-view')
  const menu=el('div','','settings-menu')
  menu.setAttribute('role','group')
  menu.setAttribute('aria-label','Seções de configurações')
  const panel=el('section','','settings-panel')
  panel.id='preferencePanel'
  root.append(menu,panel)
  body.append(root)
  const buttons=[]
  let update,state,stopSection
  function part(title,text){
    const p=el('p',text)
    panel.append(el('h3',title),p)
    return p
  }
  function privacy(){
    const hosted=!!document.querySelector('meta[name="redact-static"]')
    const portable=location.protocol==='file:'
    part('Seus casos ficam nesta aba','Arquivos, endereços e resultados são tratados neste dispositivo. O Redact não mantém uma lista de casos. Limpar a sessão descarta as edições e os resultados. Downloads, área de transferência e históricos do sistema ficam sob seu controle.')
    part(hosted?'Edição web':portable?'HTML portátil':clamSupported?'Aplicativo local':'Edição incorporada',
      hosted?'O servidor pode registrar seu IP ao carregar o aplicativo ou procurar atualizações. Offline estrito pausa as consultas de regras. Para evitar a rede desde a abertura, use o HTML portátil em offline estrito.':
      portable?'O aplicativo e as bases iniciais acompanham o HTML. Em offline estrito, o Redact não precisa de rede nem para abrir. O ClamAV do computador não está acessível nesta edição.':
      clamSupported?'A página é servida neste computador. Verificar com ClamAV é opcional e passa os bytes ao auxiliar local, que usa uma cópia temporária. Atualizar o ClamAV acessa a rede do distribuidor.':
      'Esta edição trabalha com os recursos incluídos no aplicativo.')
    part('O que pode sair do dispositivo','Atualizar regras ou bases revela seu IP ao servidor. Na edição atualizável, o canal de links no GitHub distribui as bases assinadas, inclusive os dados do Banco Central. Nenhum arquivo, hash ou link analisado acompanha o pedido. Uma pesquisa manual fora do Redact revela ao portal seu IP e o que você digitar nele.')
    panel.append(action('Limpar sessão…',()=>document.getElementById('clear').click()))
    const status=part('Armazenamento da base','Conferindo…')
    update=s=>{status.textContent=(s.automatic?'Atualizações automáticas. ':'Offline estrito. ')+(s.persistent===false?'O navegador pode esquecer sua preferência ao fechar.':'O navegador pode manter a preferência, pacotes públicos assinados e horários das consultas. Para removê-los, limpe os dados desta origem.')}
  }
  function sources(){
    const status=part('Regras locais','Conferindo as fontes…')
    const list=action('Ver fontes e regras',()=>document.getElementById('viewRules').click())
    list.disabled=true
    panel.append(list)
    panel.append(el('h3','Central de fontes'))
    const holder=el('div')
    panel.append(holder)
    stopSection=renderLinkSafety(holder,safety)
    part('Links e domínios','A Public Suffix List, incluindo a seção privada, separa o domínio do restante do endereço. Cópia de 23/12/2026, sem consulta de DNS. Ela não confirma o registro nem a identidade do site.')
    part('Portais independentes','ICANN Lookup e Google Transparency Report são opções manuais. Em edições conectadas, você pode autorizar a abertura de um portal vazio. O HTML portátil e o modo offline estrito não abrem portais. A pesquisa é por sua conta. O Redact não recebe a resposta.')
    update=s=>{
      list.disabled=!s.serial||s.busy
      status.textContent=s.serial?s.count.toLocaleString('pt-BR')+' regras ativas no modo '+modes[s.mode]+'. '+(s.disabled===1?'1 fonte desativada':s.disabled+' fontes desativadas')+'. Confira autores e licenças ou altere a seleção para a próxima análise.':'Base local indisponível.'
    }
  }
  function rules(){
    const label=part('Base usada nas próximas análises','Conferindo a assinatura…')
    const why=part('Atualizações','Conferindo a disponibilidade…')
    const group=el('div','','preference-choices')
    const strict=action('Offline estrito',()=>control.setAutomatic(false))
    const auto=action('Automáticas',()=>control.setAutomatic(true))
    group.append(strict,auto)
    group.setAttribute('role','group')
    group.setAttribute('aria-label','Atualizações da base')
    const feedback=el('p','','settings-status')
    feedback.setAttribute('role','status')
    panel.append(group,feedback)
    part('Importação e histórico','Em Verificar arquivo, abra Base assinada e histórico. Você pode importar um pacote já verificado pela assinatura do Redact ou exportar as regras para outro dispositivo. Trocar de entrada descarta o relatório aberto.')
    auto.disabled=strict.disabled=true
    update=s=>{
      label.textContent=s.serial?'Assinatura verificada · nº '+s.serial+' · emissão em '+new Date(s.issued).toLocaleDateString('pt-BR')+'. Uma base emitida há mais de 30 dias gera um aviso de cobertura parcial.':'Não foi possível confirmar a assinatura da base.'
      why.textContent=s.updatable?'Em offline estrito, só a importação manual troca a base. Ao ativar as automáticas, o Redact pode consultar '+(s.portable?'o GitHub':'o servidor desta edição')+' a cada 24 horas de uso online. As listas de links autorizadas em Fontes também voltam a atualizar. Os servidores podem ver seu IP. Nenhum arquivo analisado, link ou hash acompanha a consulta.':'Consultas indisponíveis. Você ainda pode importar um pacote assinado.'
      strict.setAttribute('aria-pressed',!s.automatic)
      auto.setAttribute('aria-pressed',!!s.automatic)
      strict.disabled=!s.serial||!s.updatable
      auto.disabled=!s.serial||!s.updatable||s.working||s.busy
      feedback.textContent=s.notice||(s.checked?'Última consulta em '+new Date(s.checked).toLocaleString('pt-BR'):'Nenhuma consulta confirmada.')
    }
  }
  function ai(){
    part('Explicações locais','Os textos são escolhidos a partir de sinais observados. Por exemplo, se um PDF indica proteção por senha, o Redact avisa que pode haver partes inacessíveis.')
    part('IA externa desativada','Esta edição não integra serviços de IA, não pede chaves e não usa arquivos para treinar modelos. Nenhuma conta ou assinatura é necessária para analisar.')
    let trial=assistantTrial(decision)
    const preview=part(trial.sample?'Simulação local · exemplo fictício':'Simulação local · prévia da análise',
      'Somente os códigos abaixo entram no simulador deste dispositivo. Eles indicam o tipo de alerta. Nenhum arquivo, endereço, valor privado ou hash é enviado. A simulação é gratuita e não muda a análise.')
    const list=el('ul')
    list.id='assistantPreview'
    for(const label of trial.preview)list.append(el('li',label))
    const group=el('div','','preference-choices')
    const result=el('p','','settings-status')
    result.id='assistantResult'
    result.setAttribute('role','status')
    const allow=action('Simular uma vez',async()=>{
      const active=trial
      if(!active||allow.disabled)return
      result.textContent='Simulação em andamento…'
      cancel.hidden=false
      cancel.focus()
      allow.disabled=true
      const response=await active.confirm()
      if(trial!==active)return
      allow.disabled=false
      if(document.activeElement===cancel)allow.focus()
      cancel.hidden=true
      result.textContent=response.state==='ready'?
        (active.sample?'Exemplo fictício. ':'Simulação local. ')+response.text+' Isso não garante segurança.':
        response.state==='cancelled'?'Simulação cancelada. A análise local foi preservada.':
        'Sem resposta válida do simulador. A análise local foi preservada.'
      trial=assistantTrial(decision)
      list.replaceChildren(...trial.preview.map(label=>el('li',label)))
    })
    allow.id='assistantOnce'
    preview.id='assistantNotice'
    allow.setAttribute('aria-describedby','assistantNotice assistantPreview')
    const cancel=action('Cancelar',()=>trial?.cancel())
    cancel.id='assistantCancel'
    cancel.hidden=true
    group.append(allow,cancel)
    panel.append(list,group,result)
    stopSection=()=>{trial?.cancel();trial=null}
  }
  const items=[['Privacidade','shield-check',privacy],['Fontes','layers',sources],['Regras','refresh-cw',rules],['IA','sparkles',ai]]
  function select(i){
    buttons.forEach((b,n)=>b.setAttribute('aria-pressed',i===n))
    panel.setAttribute('aria-labelledby',buttons[i].id)
    stopSection?.()
    stopSection=null
    panel.replaceChildren()
    update=null
    items[i][2]()
    if(state)update?.(state)
  }
  for(const [i,[name,glyph]] of items.entries()){
    const b=action('',()=>select(i),'settings-section')
    b.innerHTML=icon(glyph)
    b.append(name)
    b.id='preference'+i
    b.setAttribute('aria-controls',panel.id)
    buttons.push(b)
    menu.append(b)
  }
  select(0)
  const stop=control.observePreferences(s=>{state=s;update?.(s)})
  dialog.addEventListener('close',()=>{stop();stopSection?.()},{once:true})
  actions.append(action('Voltar ao trabalho',()=>dialog.close()))
  buttons[0].focus()
}
