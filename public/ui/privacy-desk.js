import {inspectSheet} from '../core/file-sheet.js'
import {inspectPrivacy,categoryFor,mergeFields} from '../core/privacy.js'
import {renderSheet} from './file-sheet.js'
import {fieldPicker,fieldDiff} from './field-picker.js'
import {icon} from './icons.js'

export const categories={
  images:['Imagens','JPEG, PNG, WebP, GIF, HEIC, AVIF, TIFF, SVG','Procure coordenadas, autoria, miniaturas e vestígios de edição.'],
  video:['Vídeos','MP4, MOV, AVI, MKV, WebM','Confira datas, equipamentos e etiquetas do vídeo. Examine também o que aparece em cada cena.'],
  documents:['Documentos','PDF, Word, Excel, PowerPoint, OpenDocument','Revise autoria, histórico, comentários e sinais de conteúdo ativo antes de enviar.'],
  audio:['Áudios','MP3, WAV, FLAC, M4A','Confira etiquetas, datas, créditos e capas. A voz e o som ainda podem identificar alguém.'],
  text:['Texto e código','TXT, LOG, CSV, JSON, HTML, scripts e código','Procure dados pessoais, credenciais e sinais de risco sem executar o código.'],
  other:['Outros arquivos','ZIP, EML, contatos, agendas e outros formatos','Procure dados de origem, comentários ou conteúdo incorporado. Há formatos disponíveis só para leitura.']
}

const make=(tag,text='',cls='')=>{
  const el=document.createElement(tag)
  el.className=cls
  el.textContent=text
  return el
}
function button(title,call,cls='btn'){
  const el=make('button',title,cls)
  el.onclick=call
  return el
}

export async function fileJob(file,signal) {
  const sheet=await inspectSheet(file,{},{signal})
  mergeFields(sheet,await inspectPrivacy(file,{signal}))
  const family=categoryFor(file,sheet.format)
  const ext=/\.([a-z0-9]{1,12})$/i.exec(file.name)?.[1].toLowerCase()
  const mismatch=sheet.extensions?.length&&!sheet.extensions.includes(ext)
  if(mismatch){
    for(const f of sheet.fields)f.removable=false
    sheet.limits.unshift('A extensão não corresponde ao formato encontrado. Confira a origem antes de abrir.')
  }
  const selected=sheet.fields.filter(f=>f.removable).map(f=>f.code)
  return {kind:'files',family,file,sheet,ext,mismatch,selected,items:[],past:[],future:[],output:null}
}

export function renderFileDesk(host,family,job,{choose,editor,check,actions}) {
  host.replaceChildren()
  host.scrollTop=0
  const [title,formats,detail]=categories[family]
  const wrap=make('div','','protect-wrap')
  const intro=make('div','','protect-intro')
  intro.append(make('span','Antes de enviar','inspect-label'),make('h1',job?job.sheet.format||'Formato não reconhecido':title))
  wrap.append(intro)
  host.append(wrap)
  if(!job){
    intro.append(make('p',detail))
    const drop=button('',choose,'drop protect-drop')
    const glyph=make('span')
    glyph.innerHTML=icon('file-up')
    drop.append(glyph,make('strong','Escolher ou arrastar arquivos'),make('span',formats))
    wrap.append(drop,make('p','A leitura começa automaticamente e fica neste dispositivo. A edição depende da estrutura encontrada e aceita até 32 MiB por arquivo nesta categoria.','sub'))
    return
  }
  const {sheet,file}=job
  const optional=sheet.fields.filter(f=>f.removable)
  const important=sheet.fields.filter(f=>!f.removable&&(f.risk==='warning'||f.risk==='danger'||(f.risk==='privacy'&&f.state==='found')))
  intro.append(make('p',(job.ext?'.'+job.ext:'Sem extensão')+' · '+file.size.toLocaleString('pt-BR')+' bytes · Original preservado','mono'))
  const cols=make('div','','protect-columns')
  const options=make('section','','inspect-box')
  const side=make('section','','inspect-box')
  if(optional.length){
    options.append(make('h2','O que deve sair da cópia?'))
    options.append(fieldPicker(optional,{chosen:job.selected,change:ids=>{
      job.selected=ids
      job.output=null
      actions()
    }}))
  }else{
    options.append(make('h2','Somente inspeção'),make('p','Não encontrei campos que possam ser removidos com validação neste arquivo. Confira a ficha e use o aplicativo de origem para revisar o conteúdo.'))
  }
  if(important.length){
    options.append(make('h3','Confira antes de enviar'))
    for(const f of important){
      const card=make('div','','field-card')
      card.append(make('strong',f.label,'warn'),make('p',f.action||'Revise no aplicativo original.'))
      options.append(card)
    }
  }
  side.append(make('h2','Alcance da leitura'),make('p',detail))
  if(sheet.failed)side.append(make('p',sheet.failed,'warn'))
  if(job.mismatch)side.append(make('p','A extensão diverge dos bytes. Não abra sem confirmar a procedência.','warn'))
  side.append(make('p','A remoção trata só os campos selecionados. Não elimina código malicioso, marcações internas ou dados no conteúdo.'))
  side.append(button('Verificar este arquivo',check))
  if(family==='images')side.append(button('Voltar ao editor de imagem',editor))
  const report=renderSheet({sheet,size:file.size,modified:file.lastModified,ext:job.ext?'.'+job.ext:'Sem extensão',type:'Indefinido'},{issues:[],limits:[]})
  cols.append(options,side)
  wrap.append(cols,report)
  if(!optional.length)report.open=true
}

export async function reviewFile(job,{modal,close,save,accept}) {
  const {body,actions}=modal('Conferir a cópia',{wide:true})
  const controller=new AbortController()
  const frame=make('div','','privacy-review')
  const dialog=document.getElementById('modal')
  const status=make('p','Reconstruindo e relendo a cópia neste dispositivo…')
  status.setAttribute('role','status')
  frame.append(status)
  body.append(frame)
  actions.append(button('Voltar',close))
  const active=()=>dialog.open&&frame.parentNode===body
  const observer=new MutationObserver(()=>{
    if(active())return
    observer.disconnect()
    controller.abort()
  })
  observer.observe(dialog,{attributes:true,attributeFilter:['open']})
  observer.observe(body,{childList:true})
  try{
    const selected=job.selected.slice()
    const {output,ext,mime,after}=await inspectPrivacy(job.file,{remove:selected,signal:controller.signal,timeout:24000})
    if(!active())return
    const blob=new Blob([output],{type:mime})
    const copy=new File([blob],'protegida.'+ext,{type:mime})
    const verified=await inspectPrivacy(copy,{signal:controller.signal})
    if(!active())return
    if(!verified.format||verified.failed||verified.format!==after.format||verified.fields.length!==after.fields.length||
       selected.some(id=>verified.fields.some(f=>f.code===id))||
       !after.fields.every(f=>verified.fields.some(v=>v.code===f.code&&v.state===f.state)))throw Error()
    status.textContent=verified.format+' · Cópia relida · '+blob.size.toLocaleString('pt-BR')+' bytes'
    frame.append(fieldDiff(job.sheet.fields,verified.fields,selected))
    const remain=job.sheet.fields.filter(f=>!f.removable&&(f.risk==='warning'||f.risk==='privacy'||f.risk==='danger')&&f.state==='found')
    if(remain.length)frame.append(make('p','Revise também os sinais do original que a remoção não cobre · '+remain.map(f=>f.label).join(', '),'warn'))
    frame.append(make('p','A estrutura compatível foi verificada sem abrir ou executar o arquivo. O conteúdo, o funcionamento em outros programas e a ausência de ameaças não estão garantidos.'))
    for(const limit of verified.limits)frame.append(make('p',limit,'sub'))
    const label=make('label','','field-name')
    const confirm=make('input')
    confirm.type='checkbox'
    confirm.autocomplete='off'
    label.append(confirm,'Conferi os campos e entendo o que permanece na cópia.')
    frame.append(label)
    const download=button(accept?'Adicionar ao lote':'Baixar '+ext.toUpperCase(),()=>{
      if(!active()||!confirm.checked)return
      if(accept)accept({blob,extension:ext})
      else save(blob,'protegida.'+ext)
      close()
    },'btn primary')
    download.disabled=true
    confirm.onchange=()=>{download.disabled=!confirm.checked}
    actions.append(download)
  }catch{
    if(active()){
      status.className='warn'
      status.textContent='Exportação bloqueada. Não foi possível confirmar a estrutura e a remoção em uma nova leitura. O original foi preservado.'
    }
  }
}
