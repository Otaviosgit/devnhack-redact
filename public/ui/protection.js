import {categories,modes,selectCatalog} from '../core/catalog.js'
import {createProtection} from '../core/updates.js'
import {trialCatalog} from '../core/yara.js'
import {deviceLimit} from '../core/download.js'
import {clamSupported} from './clamav.js'
import {icon} from './icons.js'

const get=id=>document.getElementById(id)
const write=(id,text)=>{get(id).textContent=text}
const mib=1024*1024
const num=value=>value.toLocaleString('pt-BR')
const date=value=>value.slice(0,10).split('-').reverse().join('/')
const mobile=navigator.userAgentData?.mobile||/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)||
  (navigator.maxTouchPoints>0&&matchMedia('(pointer:coarse)').matches)
const limit=deviceLimit({mobile,memory:navigator.deviceMemory})
const recommended=mobile||limit<=64*mib?'essential':'advanced'
const descriptions={
  essential:'Prioriza regras de menor custo e destaques das fontes ativas.',
  advanced:'Amplia a seleção e prioriza a diversidade de fontes.',
  deep:'Usa todas as regras das fontes ativas, inclusive as de ferramentas de uso duplo. Pode exigir mais memória.'
}

function element(tag,text,cls){
  const item=document.createElement(tag)
  if(text!==undefined)item.textContent=text
  if(cls)item.className=cls
  return item
}
function button(text,action,cls){
  const control=element('button',text,cls)
  control.type='button'
  control.onclick=action
  return control
}
function filter(label){
  const control=element('select')
  control.setAttribute('aria-label',label)
  return control
}
const normalize=text=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()

// Os filtros só alteram a lista. O controle de fontes vale para o próximo arquivo.
function library(modal,changeSource,restoreSources){
  const {body}=modal('Fontes e regras',{wide:true})
  const root=element('div',undefined,'catalog')
  const head=element('div',undefined,'catalog-head')
  const tabs=element('div',undefined,'catalog-tabs')
  const info=element('p')
  info.setAttribute('role','status')
  const rules=element('section'),sources=element('section')
  rules.setAttribute('aria-label','Catálogo local')
  sources.setAttribute('aria-label','Fontes da próxima análise')
  const showRules=button('Regras',()=>show(false))
  const showSources=button('Fontes',()=>show(true))
  function show(manage){
    sources.hidden=!manage
    rules.hidden=manage
    showRules.setAttribute('aria-pressed',String(!manage))
    showSources.setAttribute('aria-pressed',String(manage))
  }
  tabs.append(showRules,showSources)
  head.append(tabs,info)
  const filters=element('div',undefined,'rule-filters')
  const controls=element('div',undefined,'rule-search')
  const query=element('input')
  query.type='search'
  query.setAttribute('aria-label','Buscar por regra, categoria, autor ou fonte')
  query.autocomplete='off'
  query.spellcheck=false
  query.placeholder='Buscar regra, autor ou fonte'
  const category=filter('Categoria de proteção'),origin=filter('Filtrar por fonte')
  const activeOnly=element('input')
  activeOnly.type='checkbox'
  const label=element('label',undefined,'active-filter')
  label.append(activeOnly,'Só ativas')
  controls.append(query,category)
  filters.append(controls,origin,label)
  const totals=element('p','','rule-totals')
  totals.setAttribute('role','status')
  const list=element('ol',undefined,'rule-list')
  const pager=element('div',undefined,'rule-pages')
  const back=button('Anterior',()=>{start=Math.max(0,start-size);render()},'btn small')
  const next=button('Próximas',()=>{start+=size;render()},'btn small')
  pager.append(back,totals,next)
  rules.append(filters,pager,list)
  const restore=button('Reativar todas',restoreSources,'link')
  const title=element('div',undefined,'source-title')
  title.append(element('p','A escolha vale para os próximos arquivos desta sessão.'),restore)
  const sourceList=element('ul',undefined,'source-list')
  const credits=element('details',undefined,'license-note'),creditText=element('pre')
  credits.append(element('summary','YARA Forge, créditos e adaptações'),creditText)
  sources.append(title,credits,sourceList)
  root.append(head,rules,sources)
  body.append(root)

  let catalog,selected,disabled,rows,sourceRows,start=0
  const size=8
  function makeSource(source){
    const {origin,sourceDate,revision,license,licenseName,url,channel,release}=source
    const item=element('li')
    const row=element('div',undefined,'source-row')
    const text=element('div'),stat=element('small')
    text.append(element('strong',origin))
    if(channel==='YARA Forge')text.append(element('span',' via YARA Forge','source-channel'))
    text.append(stat)
    row.append(text)
    const toggle=element('input'),state=element('span')
    if(origin==='DevnHack')row.append(element('span','Sempre ativa','source-toggle'))
    else{
      const control=element('label',undefined,'source-toggle')
      toggle.type='checkbox'
      toggle.setAttribute('aria-label','Incluir regras de '+origin)
      toggle.onchange=()=>changeSource(origin,toggle.checked)
      control.append(toggle,state)
      row.append(control)
    }
    const note=element('details',undefined,'license-note')
    note.append(element('summary','Licença e revisão · '+licenseName),
      element('p',origin==='DevnHack'?'Regras próprias incluídas no Redact sob a licença MIT do projeto.':'Revisão de origem '+revision))
    if(channel==='YARA Forge')note.append(element('p','YARA Forge · edição '+release))
    if(url)note.append(element('p',url))
    if(license){
      const content=element('pre',license)
      content.tabIndex=0
      note.append(content)
    }
    item.append(row,note)
    sourceList.append(item)
    const available=rows.filter(r=>r.entry.origin===origin)
    const minimum=Object.keys(modes).find(mode=>available.some(row=>row.entry.mode===mode))
    return counts=>{
      const on=!disabled.has(origin)
      const used=counts.get(origin)||0
      toggle.checked=on
      state.textContent=on?used?'Ativa':'Habilitada':'Desativada'
      const when=sourceDate?'Revisão de '+date(sourceDate):'Redact '+document.querySelector('.protection-version').textContent
      const more=!used&&on?' · A partir da análise '+modes[minimum]:''
      stat.textContent=num(used)+' de '+num(available.length)+' ativas · '+when+more
    }
  }
  function index(){
    start=0
    const categoryId=category.value,originId=origin.value
    const channels=new Map(catalog.sources.map(s=>[s.origin,s.channel]))
    rows=Array.from(catalog.entries.values(),entry=>{
      const channel=channels.get(entry.origin)
      const key=normalize([entry.title,entry.id,entry.origin,entry.author,entry.category,categories[entry.category],channel].join(' '))
      return {entry,channel,key}
    })
    category.replaceChildren(new Option('Todas as categorias',''))
    for(const [id,label] of Object.entries(categories)){
      const total=rows.filter(r=>r.entry.category===id).length
      if(total)category.add(new Option(label+' ('+num(total)+')',id,false,id===categoryId))
    }
    const metadata=[{origin:'DevnHack',licenseName:'MIT'},...catalog.sources]
    creditText.textContent=catalog.license.split('\n=== ',1)[0]
    origin.replaceChildren(new Option('Todas as fontes',''))
    if(catalog.sources.some(s=>s.channel==='YARA Forge'))origin.add(new Option('Via YARA Forge','@forge',false,originId==='@forge'))
    for(const source of metadata)origin.add(new Option(source.origin,source.origin,false,source.origin===originId))
    showSources.textContent='Fontes · '+num(metadata.length)
    sourceList.replaceChildren()
    sourceRows=metadata.map(makeSource)
  }
  function render(){
    const text=normalize(query.value.trim())
    const data=rows.filter(({entry,channel,key})=>(!category.value||entry.category===category.value)&&
      (!origin.value||entry.origin===origin.value||origin.value==='@forge'&&channel==='YARA Forge')&&
      (!activeOnly.checked||selected.entries.has(entry.id))&&key.includes(text))
    back.disabled=start===0
    next.disabled=start+size>=data.length
    totals.textContent=data.length?num(start+1)+'–'+num(Math.min(start+size,data.length))+' de '+num(data.length):'Sem resultados'
    list.start=start+1
    list.replaceChildren(...data.slice(start,start+size).map(({entry,channel})=>{
      const line=element('li')
      const label=element('div')
      label.append(element('strong',entry.title),element('code',entry.id))
      if(entry.author)label.append(element('code',entry.author+(entry.modified?' · '+date(entry.modified):'')))
      if(entry.path)label.append(element('code',entry.path))
      const meta=element('small')
      const active=selected.entries.has(entry.id)
      const status=active?'Ativa':disabled.has(entry.origin)?'Fonte desativada':'A partir da análise '+modes[entry.mode]
      const state=element('span',status,'rule-state')
      state.dataset.active=active?'yes':'no'
      meta.append(state,categories[entry.category]+' · '+entry.origin+(channel==='YARA Forge'?' via YARA Forge':''))
      line.append(label,meta)
      return line
    }))
  }
  query.oninput=category.onchange=origin.onchange=activeOnly.onchange=()=>{start=0;render()}
  show(false)
  showRules.focus()
  return (base,selection,excluded)=>{
    if(catalog!==base){catalog=base;index()}
    if(selected===selection)return
    selected=selection
    disabled=excluded
    start=0
    const counts=new Map()
    for(const entry of selected.entries.values())counts.set(entry.origin,(counts.get(entry.origin)||0)+1)
    for(const update of sourceRows)update(counts)
    info.textContent=modes[selected.mode]+' · '+num(selected.entries.size)+' de '+num(catalog.entries.size)+' ativas · Base nº '+catalog.pack.serial
    restore.disabled=!disabled.size
    render()
  }
}

const eventLabels={initial:'Base incluída',import:'Importação',update:'Atualização',recovery:'Recuperação',check:'Consulta'}
const localTime=value=>new Date(value).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})

function updateControls(busy){
  const settings=get('updateSettings'),intro=get('updateIntro'),historyList=get('ruleHistory')
  const strict=get('strictRules'),auto=get('autoRules'),check=get('refreshRules'),link=get('appUpdate')
  let introduced=false
  function render({active,checked,working,updatable,connected,notice,degraded,
    automatic,portable,decided,persistent,history=[],newVersion}){
    const available=updatable
    const enabled=available&&automatic
    const locked=!active||working||busy()
    const first=portable&&!decided
    intro.hidden=!first
    if(first&&!introduced&&active){
      introduced=true
      settings.open=true
    }
    write('ruleMode',enabled?'Automáticas · 24 h':'Offline estrito')
    write('lastCheck',checked?localTime(checked):'—')
    write('updatePrivacy',!available?'A consulta automática está indisponível neste navegador. Você ainda pode importar uma base assinada.':
      'No modo offline estrito, a base só muda se você importar um pacote. Ao ativar as automáticas, '+
      (portable?'o Redact consulta o GitHub':'o Redact consulta o servidor desta edição')+
      ' a cada 24 h. '+(portable?'O GitHub':'O servidor')+' pode ver seu IP. Arquivos e hashes ficam no dispositivo.')
    const hosted=!!document.querySelector('meta[name="redact-static"]')
    write('networkInfo','Se a atualização falhar, a última base válida continua em uso. '+
      (hosted?'Offline estrito suspende as consultas de regras. Ao abrir o site ou atualizar o aplicativo, o navegador ainda pode acessar o servidor e revelar seu IP. Para trabalhar sem rede desde a abertura, use o HTML portátil.':
       'As consultas automáticas exigem que o Redact esteja aberto e online. A instalação de uma nova versão do aplicativo é manual.'))
    strict.setAttribute('aria-pressed',String(!enabled))
    auto.setAttribute('aria-pressed',String(!!enabled))
    strict.disabled=!active||!available
    auto.disabled=!available||locked
    check.hidden=!enabled
    check.disabled=!enabled||!connected||locked
    check.setAttribute('aria-busy',String(!!working))
    get('pickRules').disabled=get('exportRules').disabled=locked
    write('ruleNotice',notice||(enabled&&!connected?'Aguardando o canal de atualização.':''))
    get('ruleNotice').classList.toggle('warning',degraded)
    get('updateStorage').hidden=persistent!==false
    if(!persistent)write('updateStorage','O navegador pode perder a preferência e a base ao fechar. Exporte uma cópia para usar depois.')
    link.hidden=!enabled||!newVersion
    if(!link.hidden){
      link.href='https://github.com/Otaviosgit/devnhack-redact'
      link.querySelector('span').textContent='Redact '+newVersion+' · Abrir no GitHub'
    }else link.removeAttribute('href')
    historyList.replaceChildren(...history.map(({kind,serial,at})=>{
      const row=element('li')
      const time=element('time',localTime(at))
      if(Number.isFinite(new Date(at).getTime()))time.dateTime=new Date(at).toISOString()
      row.append(element('span',eventLabels[kind]+' · nº '+serial),' ',time)
      return row
    }))
  }
  function bind(center){
    strict.onclick=()=>center.setAutomatic(false)
    auto.onclick=()=>center.setAutomatic(true)
    check.onclick=()=>center.refresh()
    get('pickRules').onclick=()=>get('importRules').click()
    get('importRules').onchange=e=>{
      const [file]=e.target.files
      e.target.value=''
      if(file)center.importFile(file)
    }
    get('exportRules').onclick=()=>center.exportFile()
  }
  return {render,bind}
}

export function protection({modal,busy}){
  const updates=updateControls(busy)
  let timer,start=0,mode=recommended,current,selected,inventory,preferences
  const listeners=new Set()
  function publishPreferences(){
    if(!preferences)return
    for(const receive of listeners)receive({...preferences,mode,count:selected?.entries.size||0,disabled:disabled.size})
  }
  function observePreferences(receive){
    listeners.add(receive)
    publishPreferences()
    return ()=>listeners.delete(receive)
  }
  const disabled=new Set()
  const forge=element('div'),release=element('dd')
  forge.hidden=true
  release.id='forgeRelease'
  forge.append(element('dt','YARA Forge'),release)
  get('sourceDate').parentElement.after(forge)
  const shortcut=button('',()=>{
    get('protection').scrollIntoView({block:'nearest'})
    get('scanModes').querySelector(':checked')?.focus({preventScroll:true})
  },'link')
  shortcut.id='toProtection'
  shortcut.hidden=true
  const shortcutText=element('span')
  shortcut.innerHTML=icon('settings-2')
  shortcut.append(shortcutText)
  get('fileCapacity').after(shortcut)
  write('fileCapacity','1 arquivo · YARA-X até '+limit/mib+' MiB'+(clamSupported?' · ClamAV até 1 GiB':''))
  write('deviceInfo','O Redact recomenda a análise '+modes[recommended]+' considerando o tipo de aparelho e a memória informada pelo navegador. O limite do YARA-X aqui é de '+limit/mib+' MiB. A memória disponível pode variar.'+
    (clamSupported?' Acima desse tamanho, até 1 GiB, o Redact verifica nome e SHA-256 e oferece o ClamAV local.':''))
  write('modeAdvice','Sugerida · '+modes[recommended])
  const inputs=[]
  for(const [id,name] of Object.entries(modes)){
    const radio=element('input')
    radio.type='radio'
    radio.name='scanMode'
    radio.value=id
    radio.autocomplete='off'
    radio.checked=id===mode
    radio.disabled=true
    radio.onchange=()=>{if(radio.checked){mode=id;select()}}
    const label=element('label')
    label.append(radio,name)
    inputs.push(radio)
    get('scanModes').append(label)
  }
  function select(){
    selected=current?selectCatalog(current,mode,[...disabled]):undefined
    const count=selected?.entries.size||0
    let certs=0
    if(selected)for(const entry of selected.entries.values())if(entry.category==='certificate')certs++
    for(const input of inputs)input.checked=input.value===mode
    write('activeCount',num(count))
    write('catalogCount',num(current?.entries.size||0))
    write('detectCount',num(count-certs)+' padrões')
    write('certCount',num(certs)+' certificados')
    get('certBar').style.width=(count?certs*100/count:0)+'%'
    const off=disabled.size===1?'1 fonte desativada. ':disabled.size?num(disabled.size)+' fontes desativadas. ':''
    write('modeInfo',off+descriptions[mode])
    get('modeInfo').classList.toggle('warning',!!off)
    shortcutText.textContent='Análise '+modes[mode]+' · Alterar'
    shortcut.hidden=!selected
    if(selected)inventory?.(current,selected,disabled)
    publishPreferences()
  }
  function reset(){
    disabled.clear()
    mode=recommended
    select()
  }
  get('viewRules').onclick=()=>{
    if(!current||busy())return
    inventory=library(modal,(origin,enabled)=>{
      if(enabled)disabled.delete(origin)
      else disabled.add(origin)
      select()
    },()=>{disabled.clear();select()})
    inventory(current,selected,disabled)
    get('modal').addEventListener('close',()=>{inventory=undefined},{once:true})
  }
  function resetProgress(){
    clearInterval(timer)
    start=0
    write('scanPhase','')
    write('scanVolume','')
    write('memoryInfo','')
    write('elapsedTime','')
    get('fileProgress').removeAttribute('value')
  }
  const center=createProtection({
    busy,
    trial:trialCatalog,
    render(state){
      const {active,portable,updatable,automatic,working,notice,persistent,checked}=state
      preferences={portable,updatable,automatic,working,busy:busy(),notice,persistent,checked,
        serial:active?.pack.serial,issued:active?.pack.issued,sources:active?.sources.map(s=>s.origin)||[]}
      if(active!==current){
        current=active
        const channel=active?.sources.find(source=>source.channel==='YARA Forge')
        forge.hidden=!channel
        release.textContent=channel?'Edição '+channel.release:''
        for(const origin of disabled)if(!active?.sources.some(source=>source.origin===origin))disabled.delete(origin)
        select()
      }
      get('protection').dataset.valid=active?'yes':'no'
      write('sourceDate',active?date(active.pack.issued):'—')
      write('ruleSignature',active?'Verificada · nº '+active.pack.serial:'Indisponível')
      updates.render(state)
      write('editionInfo',active?'A base reúne '+num(active.pack.count)+' regras externas e '+num(active.entries.size-active.pack.count)+' da DevnHack. Inclui regras normalizadas pelo YARA Forge. A quantidade de regras não mede a chance de detecção. As regras de certificados buscam sinais de assinaturas suspeitas. Pode haver falsos positivos.':'Não foi possível autenticar a base local.')
      for(const input of inputs)input.disabled=!active||busy()
      get('viewRules').disabled=!active||busy()
      publishPreferences()
    }
  })
  updates.bind(center)
  function progress(file,stage,fraction=0){
    const size=file.size/mib
    if(!start){
      start=performance.now()
      timer=setInterval(()=>write('elapsedTime',Math.floor((performance.now()-start)/1000)+' s'),1000)
    }
    const labels={read:'Lendo o arquivo',hash:'Calculando SHA-256',compile:'Preparando as regras locais',scan:'Verificando o conteúdo'}
    write('scanPhase',labels[stage])
    write('scanVolume',size>=1?size.toLocaleString('pt-BR',{maximumFractionDigits:1})+' MiB':file.size.toLocaleString('pt-BR')+' bytes')
    write('memoryInfo',file.size>limit?'Leitura por partes. O ClamAV só será iniciado se você escolher essa opção.':
      (stage==='compile'?'A preparação pode levar alguns segundos. ':'')+'O tempo e o uso de memória variam conforme o arquivo e o modo de análise.')
    const bar=get('fileProgress')
    if(stage==='hash'&&fraction>0)bar.value=100*fraction
    else bar.removeAttribute('value')
  }
  return {...center,limit,progress,resetProgress,reset,observePreferences,canLeave:()=>!!preferences?.automatic,ready:async()=>{await center.ready();return selected}}
}
