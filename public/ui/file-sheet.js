const origins={read:'Lido',declared:'Declarado',inferred:'Inferido'}
const states={absent:'Ausente no trecho lido',unsupported:'Não examinado',incomplete:'Leitura parcial',failed:'Falha de leitura',unavailable:'Indisponível'}
const photoNames={gps:'Localização GPS',capture:'Data da captura',offset:'Fuso da captura',device:'Dispositivo',modified:'Modificação',author:'Autoria',software:'Aplicativo',thumbnail:'Miniatura',orientation:'Orientação'}
const severity=f=>({danger:'Risco alto',warning:'Revisar',privacy:'Privacidade'}[f.risk]||'')
const summary=f=>states[f.state]||origins[f.origin]||'Não examinado'
const element=(tag,text,cls='')=>{
  const el=document.createElement(tag)
  el.className=cls
  if(text)el.textContent=text
  return el
}

export function caseFields(report,decision){
  const base=(code,label,value,origin='read',extra={})=>({code,label,value,origin,state:'found',...extra})
  const rows=[]
  if(report.host){
    rows.push(base('link.host','Servidor interpretado',report.host,'inferred',{private:true}))
    for(const s of report.reputation?.sources||[]){
      const detail={hit:'Sinalizado',suspect:'Suspeita',miss:'Sem correspondência',similar:'Semelhança',registered:'Cadastrado',subdomain:'Domínio superior cadastrado',disabled:'Desativada',stale:'Fora do prazo',unavailable:'Indisponível',skipped:'Nome não elegível'}[s.state]
      rows.push(base('source.'+s.id,s.provider+' · '+s.title,detail+(s.at?' · coleta '+new Date(s.at).toLocaleString('pt-BR'):''),'inferred',
        {state:['disabled','stale','unavailable','skipped'].includes(s.state)?'unsupported':'found'}))
    }
  }else{
    rows.push(base('file.format','Formato provável',report.sheet?.format||report.type,'inferred',{state:report.yara?.state==='large'?'unsupported':'found'}),
      base('file.size','Tamanho',report.size.toLocaleString('pt-BR')+' bytes'),
      base('file.extension','Extensão',report.ext,'declared'))
    if(Number.isFinite(report.modified))rows.push(base('file.modified','Modificação informada pelo sistema',new Date(report.modified).toLocaleString('pt-BR'),'declared',{private:true,action:'Pode mudar ao copiar ou baixar. Não é a data de captura.'}))
    if(report.photo)for(const [key,label] of Object.entries(photoNames)){
      const state=report.photo.fields[key]
      const value=report.dates?.[key]||''
      const action=key==='capture'&&value&&!report.dates.offset?'Fuso não confirmado. Não compare diretamente com datas de outro sistema.':''
      rows.push(base('photo.'+key,label,value,state,{state:origins[state]?'found':state,private:true,action}))
    }
    rows.push(...(report.sheet?.fields||[]))
  }
  for(const item of [...decision.issues,...decision.limits]){
    if(!item.code||rows.some(r=>r.code===item.code))continue
    const limit=decision.limits.includes(item)
    rows.push(base(item.code,item.code==='yara.match'?'Correspondência YARA-X':item.title,limit?'Limite do método':'Alerta','inferred',{state:limit?'unsupported':'found',risk:item.level}))
  }
  return rows
}

// Lista positiva de colunas. Valores, detalhes livres, títulos de regras e contexto
// do usuário não são interpolados. Os rótulos vêm do catálogo local de leitores.
export function selectedReport(rows,selected){
  const lines=rows.filter(f=>selected.has(f.code)&&/^[a-z0-9._-]{1,64}$/i.test(f.code))
    .map(f=>f.code+' · '+f.label+' · '+summary(f)+(severity(f)?' · '+severity(f):''))
  return lines.length?['Redact & Check · DevnHack','Seleção parcial de evidências. Não certifica segurança ou autoria.','',...lines].join('\n'):''
}

export function renderSheet(report,decision){
  const rows=caseFields(report,decision)
  const box=element('details',null,'case-sheet')
  box.append(element('summary',report.host?'Ficha do link e relatório':'Ficha do arquivo e relatório'))
  const intro=element('p','Lido confirma o que foi encontrado nos bytes ou no texto. Declarado reproduz uma informação da origem. Inferido é uma interpretação. Nenhum deles prova autoria.')
  if(report.scannedAt)box.append(element('p','Análise neste aparelho · '+new Date(report.scannedAt).toLocaleString('pt-BR')))
  box.append(intro)
  if(report.sheet?.failed)box.append(element('p',report.sheet.failed,'warning'))
  const selected=new Set()
  const output=element('button','Baixar seleção em TXT','btn')
  output.disabled=true
  const preview=element('pre','','case-preview')
  preview.hidden=true
  const list=element('div','','sheet-rows')
  const reset=()=>{
    selected.clear()
    for(const input of list.querySelectorAll('input'))input.checked=false
    for(const button of list.querySelectorAll('[aria-pressed=true]'))button.click()
    preview.hidden=output.disabled=true
    preview.textContent=''
  }
  box.ontoggle=()=>{if(!box.open)reset()}
  for(const field of rows){
    const row=element('div','','sheet-line')
    const pick=element('input')
    pick.type='checkbox'
    pick.autocomplete='off'
    const label=element('label')
    label.append(pick,element('span',field.label))
    pick.setAttribute('aria-label','Incluir no relatório · '+field.label)
    pick.onchange=()=>{
      if(pick.checked)selected.add(field.code)
      else selected.delete(field.code)
      output.disabled=preview.hidden=!selected.size
      preview.textContent=selectedReport(rows,selected)
    }
    const body=element('div')
    body.append(element('small',summary(field)+' · '+field.code+(severity(field)?' · '+severity(field):''),'mono'))
    if(field.private&&field.value&&field.value!=='Presente'){
      const secret=element('bdi')
      const reveal=element('button','Mostrar valor','link')
      reveal.setAttribute('aria-pressed','false')
      reveal.setAttribute('aria-label','Mostrar valor · '+field.label)
      reveal.onclick=()=>{
        const show=reveal.getAttribute('aria-pressed')==='false'
        secret.textContent=show?field.value:''
        reveal.textContent=show?'Ocultar valor':'Mostrar valor'
        reveal.setAttribute('aria-pressed',String(show))
      }
      body.append(reveal,secret)
    }else if(field.value)body.append(element('bdi',String(field.value)))
    if(field.action)body.append(element('p',field.action))
    row.append(label,body)
    list.append(row)
  }
  box.append(element('p','Marque só os campos que deseja relatar. O TXT inclui o código, o rótulo, o estado e o tipo de alerta quando disponível. Até a presença de um campo pode revelar informação. Confira a prévia.'),list)
  for(const limit of report.sheet?.limits||[])box.append(element('p',limit))
  preview.setAttribute('aria-label','Prévia do relatório')
  const clear=element('button','Limpar seleção','btn')
  clear.onclick=reset
  output.onclick=()=>{
    const text=selectedReport(rows,selected)
    if(!text)return
    const a=element('a')
    a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}))
    a.download='relatorio.txt'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),2000)
  }
  const actions=element('div',null,'actions')
  actions.append(output,clear)
  box.append(preview,actions)
  return box
}
