const make=(tag,text='',cls='')=>{
  const n=document.createElement(tag)
  n.className=cls
  n.textContent=text
  return n
}
const state=f=>({unsupported:'Bloco não interpretado',incomplete:'Leitura parcial',failed:'Não verificado',absent:'Ausente',unavailable:'Indisponível'}[f.state]||
  {read:'Lido',declared:'Declarado',inferred:'Indício'}[f.origin]||'Indisponível')
function action(text,call,cls='link'){
  const b=make('button',text,cls)
  b.type='button'
  b.onclick=call
  return b
}

export function fieldPicker(fields,{image=false,chosen,change}) {
  const box=make('div','','field-picker')
  const status=make('p','','field-summary')
  status.setAttribute('role','status')
  const inputs=[]
  const all=action('Remover todos',()=>{
    for(const {input} of inputs)input.checked=true
    sync(true)
  },'btn small')
  all.dataset.removeAll=''
  all.title='Marcar para remoção todos os campos disponíveis'
  const header=make('div','','field-heading')
  header.append(status,all)
  const sync=changed=>{
    const selected=inputs.filter(v=>v.input.checked).map(v=>v.field.code)
    const missing=inputs.length-selected.length
    status.textContent=inputs.length?selected.length+' de '+inputs.length+' para remover'+(missing?' · '+missing+' a manter':''):'Sem remoção disponível'
    all.hidden=!inputs.length
    if(changed)change(selected)
  }
  box.append(header)
  if(image)box.append(make('p','Marcado sai da cópia. Desmarque para manter um texto no PNG. A cópia sempre descarta blocos originais, miniaturas e campos sem opção de escolha.'))
  else box.append(make('p','Marque o que deve sair da cópia. Os itens sem opção de remoção precisam de revisão no aplicativo de origem.'))
  for(const field of fields){
    const can=image?field.retain:field.removable
    const card=make('div','','field-card')
    card.dataset.field=field.code
    const title=make(can?'label':'div','','field-name')
    if(can){
      const input=make('input')
      input.type='checkbox'
      input.checked=chosen.includes(field.code)
      input.autocomplete='off'
      input.onchange=()=>sync(true)
      input.setAttribute('aria-label','Remover '+field.label)
      inputs.push({field,input})
      title.append(input)
    }
    title.append(make('strong',field.label))
    const meta=make('div','','field-description')
    const label=can?'':image?' · Descarte automático':' · Só leitura'
    meta.append(make('span',state(field)+label,field.risk==='warning'||field.risk==='danger'?'warn':''))
    card.append(title,meta)
    if(field.private&&field.value&&field.value!=='Presente'){
      const value=make('bdi')
      const toggle=action('Mostrar valor',()=>{
        const open=toggle.getAttribute('aria-pressed')!=='true'
        toggle.setAttribute('aria-pressed',String(open))
        toggle.textContent=open?'Ocultar valor':'Mostrar valor'
        value.textContent=open?field.value:''
      })
      toggle.setAttribute('aria-label','Mostrar valor · '+field.label)
      toggle.setAttribute('aria-pressed','false')
      meta.append(toggle)
      card.append(value)
    }else if(field.value&&field.value!=='Presente')card.append(make('bdi',field.value))
    if(field.action)card.append(make('p',field.action))
    box.append(card)
  }
  sync(false)
  return box
}

export function fieldDiff(before,after,selected,{image=false,verified=true}={}){
  const area=make('div','','field-diff')
  const rows=before.filter(f=>image||f.removable||selected.includes(f.code))
  if(image)for(const f of after)if(!rows.some(v=>v.code===f.code))rows.push({...f,extra:true})
  if(!rows.length)return area
  area.append(make('h3','Metadados · antes e depois'))
  const table=make('table')
  table.setAttribute('aria-label','Releitura dos campos')
  const head=table.createTHead().insertRow()
  for(const title of ['Campo','Original','Cópia']){
    const th=make('th',title)
    th.scope='col'
    head.append(th)
  }
  const body=table.createTBody()
  for(const f of rows){
    const row=body.insertRow()
    const label=make('th',f.label)
    label.scope='row'
    const item=after.find(a=>a.code===f.code)
    const verdict=!verified?'Não confirmado':item?image?(f.extra?'Texto adicional':item.value===f.value?'Texto mantido':'Texto diferente'):'Presente':
      image&&f.state==='incomplete'?'Bloco não copiado':selected.includes(f.code)||image?'Retirado':'Não localizado'
    row.append(label,make('td',f.extra?'Não localizado':state(f)),make('td',verdict,item||!verified?'warn':'removed'))
  }
  area.append(table,make('p','Comparação por campo nos bytes relidos. Outros campos, repetições em conteúdo visível e dados não reconhecidos podem permanecer.'))
  return area
}

export function pixelPanel(source,job,update) {
  const box=make('div','','pixel-panel')
  box.append(make('h3','Inspeção dos pixels'))
  for(const f of source.pixelFacts||[]){
    box.append(make('strong',f.label,f.risk?'warn':''))
    if(f.value)box.append(make('p',f.value))
    box.append(make('p',f.action))
  }
  const preview=make('canvas')
  preview.hidden=true
  preview.setAttribute('aria-label','Amostra ampliada do contraste do último bit de cada canal de cor')
  const toggle=action('Ver variações de cor',()=>{
    if(preview.hidden){
      const w=preview.width=Math.min(source.width,512)
      const h=preview.height=Math.min(source.height,512)
      const block=source.canvas.getContext('2d').getImageData(0,0,w,h)
      for(let i=0;i<block.data.length;i+=4)for(let k=0;k<3;k++)block.data[i+k]=(block.data[i+k]&1)*255
      preview.getContext('2d').putImageData(block,0,0)
    }else preview.width=preview.height=0
    preview.hidden=!preview.hidden
    toggle.setAttribute('aria-expanded',String(!preview.hidden))
    toggle.textContent=preview.hidden?'Ver variações de cor':'Fechar visualização'
  })
  toggle.setAttribute('aria-expanded','false')
  const label=make('label','','field-name')
  const input=make('input')
  input.type='checkbox'
  input.autocomplete='off'
  input.checked=!!job.reduceBits
  input.onchange=()=>update(input.checked)
  input.id='reduceBits'
  label.append(input,'Reduzir os dois últimos bits de cor')
  box.append(toggle,preview,make('p','A visualização destaca o último bit em até 512 × 512 px do canto superior esquerdo.'),label,
    make('p','Opcional. Altera levemente as cores em toda a cópia, antes das tarjas e notas. Não elimina todas as formas de ocultação. Confira na exportação.'))
  return box
}
