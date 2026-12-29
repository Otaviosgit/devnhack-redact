import {categories,fileJob,renderFileDesk,reviewFile} from './ui/privacy-desk.js'
import {inspectPrivacy,signatureGroup,textName} from './core/privacy.js'
import {fieldPicker,pixelPanel} from './ui/field-picker.js'
import {canvasSample,pixelReview} from './core/pixel-review.js'
import {compareCopies} from './ui/compare.js'
import {openImage,drawMask,drawNote,renderImage} from './core/image.js'
import {detectText,sanitizeText,textLimit} from './core/text.js'
import {runOCR} from './core/ocr.js'
import {zipOutputs} from './core/batch.js'
import {board,edits,intersects} from './ui/board.js'
import {sample,sampleText} from './ui/sample.js'
import {review} from './ui/review.js'
import {icon} from './ui/icons.js'
import {downloadDesk} from './ui/downloads.js'
import {inspectPhoto} from './core/photo.js'
import {renderPhoto} from './ui/photo-review.js'

const $=id=>document.getElementById(id)
const all=selector=>document.querySelectorAll(selector)
const on=(id,fn)=>$(id).onclick=fn
const pressed=(b,active)=>b.setAttribute('aria-pressed',active)
const phone=matchMedia('(max-width:850px)')
function el(tag,cls='',value=''){
  const node=document.createElement(tag)
  node.className=cls
  node.textContent=value
  return node
}
function button(label,cls,call,glyph){
  const b=el('button',cls)
  b.ariaLabel=b.title=label
  if(glyph)b.innerHTML=icon(glyph)
  if(!cls.includes('ib'))b.append(label)
  b.onclick=call
  return b
}
all('[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon))
let timer
function notify(message) {
  clearTimeout(timer)
  $('toast').textContent=message;$('toast').hidden=false
  timer=setTimeout(()=>{$('toast').hidden=true;$('toast').textContent=''},4500)
}
const downloads=downloadDesk({notify,modal,editPhoto,editFile,showFamily,clearSession:()=>$('clear').click()})
const dialog=$('modal')
function modal(title,{wide=false}={}) {
  editor.endIntro()
  const body=$('dialogBody'),actions=$('dialogActions')
  body.replaceChildren();actions.replaceChildren()
  $('modalTitle').textContent=title
  dialog.classList.toggle('wide',wide)
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
  return {body,actions}
}
function close(){dialog.close()}
dialog.addEventListener('close',()=>{
  if(!dialog.open){$('dialogBody').replaceChildren();$('dialogActions').replaceChildren()}
})
on('close',close)
function ask(title,message,action,yes){
  const {body,actions}=modal(title)
  body.append(el('p','',message))
  actions.append(button('Cancelar','btn',close),button(action,'btn primary',()=>{close();yes()}))
}
const urls=new Set()
function save(blob,name) {
  const a=el('a')
  a.href=URL.createObjectURL(blob)
  urls.add(a.href)
  a.download=name
  a.click()
  setTimeout(()=>{URL.revokeObjectURL(a.href);urls.delete(a.href)},30000)
}
const bundled=['chrome-extension:','file:'].includes(location.protocol)
let offline=bundled
if('serviceWorker' in navigator&&!bundled) {
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(()=>navigator.serviceWorker.ready).then(()=>{offline=true}).catch(()=>notify('O modo offline não está disponível neste navegador.'))
}
function help(kind) {
  const {body}=modal({privacy:'Privacidade e uso offline',help:'Como usar o Redact',keys:'Atalhos de teclado',inspectHelp:'Como revisar'}[kind])
  function part(title,text) {body.append(el('h3','',title),el('p','',text))}
  if(kind==='keys')part('Alt + 1, 2, 3 ou 4','Proteger arquivo, verificar arquivo, verificar link ou conferir a cópia.')
  if(mode==='downloads'&&kind==='keys'){
    part('Ctrl + O','Selecionar um arquivo para a triagem local.')
    part('Enter','Verificar o link ou comparar o SHA-256 no campo em foco.')
  }else if(kind==='keys'){
    for(const [key,label] of [['Ctrl + O','Abrir arquivo'],['Ctrl + V','Colar imagem ou texto'],['Ctrl + Z / Ctrl + Y','Desfazer / refazer'],['V / R / C / T / H','Seleção / tarja / recorte / texto / mão'],['F / + / −','Ajustar / ampliar / reduzir'],['Enter','Iniciar ou aplicar área com foco na imagem'],['Setas','Mover seleção ou visualização'],['Shift + setas','Mover de 10 em 10 px'],['Alt + setas','Ajustar largura ou altura'],['Delete / Esc','Excluir / cancelar'],['Ctrl + Enter','Verificar e exportar']]){
      const row=el('div','keys');row.append(el('span','',label),el('kbd','',key));body.append(row)
    }
  }else if(kind==='privacy'){
    part('Processamento local','Edições, hashes e resultados ficam na memória da aba. O Redact não envia seu conteúdo pela internet. Limpar a sessão descarta as edições, o histórico, a análise e a lista de bloqueio.')
    if(document.querySelector('meta[name="redact-static"]'))part('Privacidade na web','Ao abrir o site, o navegador baixa o editor e pode consultar versões novas. A hospedagem pode registrar seu IP. Offline estrito suspende as consultas de regras. Para evitar conexões desde a abertura, use o HTML portátil em modo offline estrito.')
    part('YARA-X no navegador','Ao escolher um arquivo, o Redact compara os bytes com regras locais em WebAssembly. Nenhum arquivo, trecho ou hash é enviado a serviços de reputação. A análise não executa o conteúdo e pode deixar riscos passar.')
    part('Central de proteção','Escolha Essencial para economizar memória, Avançada para ampliar a análise ou Profunda para aplicar todas as regras das fontes ativas. Em Fontes e regras, confira data, autoria e licença. Cada mudança vale para o próximo arquivo e só nesta sessão.')
    part('Atualizações da base',bundled?'O HTML local começa em modo offline estrito. Você pode importar uma base assinada ou autorizar uma consulta ao GitHub a cada 24 horas. O GitHub poderá ver seu IP e dados técnicos de conexão. Arquivos, nomes e hashes ficam no seu dispositivo.':'Com as atualizações automáticas ativas, o Redact consulta o canal do próprio servidor a cada 24 horas de uso online. Esse servidor pode ver seu IP e dados técnicos de conexão. Em Verificar arquivo, escolha Offline estrito para suspender as consultas.')
    part('Central de fontes','A comparação de links acontece no aparelho. Nas edições compatíveis, autorizar a renovação permite buscar bases assinadas no canal de links. Os servidores podem ver seu IP. É possível escolher as fontes antes de autorizar.')
    part('Preferências e histórico','O navegador pode lembrar a política de atualização e guardar bases públicas verificadas, revisões e horários. Limpar a sessão descarta os trabalhos. Para remover a base salva e as preferências, limpe os dados desta origem no navegador.')
    part('ClamAV opcional',bundled||location.protocol==='https:'||document.querySelector('meta[name="redact-static"]')?'Esta edição não acessa o motor do computador. Para a varredura, use Abrir Redact.exe no Windows.':'Ao escolher Verificar com ClamAV, a aba passa os bytes ao auxiliar neste computador. Ele usa temporários e tenta removê-los ao terminar. Descartar solicita cancelamento. O processo local pode demorar a parar. Atualizar bases usa a internet e expõe dados técnicos ao distribuidor, sem enviar amostras.')
    part(offline?'Disponível offline':'Cache offline ainda indisponível',bundled?'O editor e as fontes acompanham esta versão local.':'O navegador pode guardar os arquivos da aplicação e as fontes para reabrir este endereço sem rede. O cache não inclui seus trabalhos.')
    part('O que fica fora do editor','Arquivos baixados e itens da área de transferência permanecem sob seu controle. Extensões, teclado, navegador e sistema podem ter seus próprios históricos.')
    part('Limites','A imagem final mantém dimensões e conteúdo visível. Contexto, esteganografia e dados não reconhecidos ainda podem identificar alguém. Outras plataformas podem alterar a cópia.')
  }else if(mode==='downloads'){
    part('1. Escolha uma entrada','Selecione um arquivo já baixado ou cole um endereço HTTP ou HTTPS. Os exemplos são fictícios. O Redact não visita o site nem executa arquivos.')
    part('2. Confira os sinais','Para arquivos, o YARA-X aplica regras locais automaticamente. Testar YARA-X simula um perfil de gerenciamento de celular. Confira o tipo, os avisos e os limites. Compare o SHA-256 com o divulgado pelo fornecedor. Se tiver uma lista de bloqueio confiável, importe o TXT nesta aba.')
    part('3. Confira uma foto','Em um JPEG, PNG ou WebP compatível, abra a ficha e escolha Proteger uma cópia. No editor, revise os pixels e use Verificar e exportar. Abra Conferir a cópia para comparar os campos antes de baixar.')
    part('4. Confira um link','Cole um link HTTP ou HTTPS para comparar o servidor com listas de fraude deste aparelho. Também buscamos sinais de golpe do Pix e imitações de serviços. Um resultado sem alerta não garante segurança.')
    part('5. Atualizações e privacidade','A Central de fontes mostra as datas, o prazo e a licença de cada base. Nas edições compatíveis, a renovação é opcional e aceita pacotes assinados mesmo sem internet. O endereço e o hash ficam no aparelho.')
    part('Descartar','Limpar análise remove o resultado. A lista de hashes importada fica na sessão. As listas públicas de links podem permanecer no navegador.')
  }else if(kind==='inspectHelp'){
    part('Localize e confira','Selecione uma linha para localizar o trecho. Use + para proteger e o alvo para ajustar a área. Uma linha com ✓ já tem proteção. Excluir uma tarja exige confirmação.')
    part('OCR local','O leitor procura padrões em texto horizontal com bom contraste. Confira as bordas de cada tarja. Fotos, texto pequeno e fontes diferentes podem gerar erros ou omissões.')
    part('Revise o restante','Procure nomes, rostos, endereços, códigos QR, caminhos e outros detalhes visíveis. Uma anotação não substitui uma tarja.')
  }else{
    part('1. Abra ou cole','Arraste um arquivo para a categoria correspondente. A proteção de mídia, documentos e outros formatos aceita até 32 MiB e depende da estrutura encontrada. Para editar pixels, use PNG, JPEG ou WebP estático, com até 40 MiB, 12.582.912 pixels e 8192 px por lado. Para textos, use a aba Texto e código ou cole um log. O exemplo é fictício.')
    part('2. Proteja','Desenhe uma tarja ou use o OCR. Selecione uma área para mover, redimensionar ou trocar o estilo. No texto, confira as substituições e selecione trechos extras. O lote aceita até 20 arquivos.')
    part('3. Confira a cópia','Verifique a versão final e revise o que ficou visível antes de copiar ou baixar. O original é preservado.')
    const actions=$('dialogActions')
    actions.append(button('Privacidade','btn',()=>help('privacy')),button('Atalhos','btn',()=>help('keys')))
    if(mode==='image'&&!batchJob)actions.prepend(button('Exemplo','btn',()=>{close();loadDemo()}))
  }
}
for(const id of ['help','keys','privacy','inspectHelp'])on(id,()=>help(id))

// O documento em edição nunca é serializado em uma URL ou em armazenamento.
let family='images',reading=null
const otherJobs=new Map()
let mode='image',imageJob=null,textJob,queue=[],batchJob=null,selectedId=null
let currentStyle='solid',section='content',pageSize=60,loadToken=0,scan=null
const current=()=>batchJob||(mode==='image'?imageJob:mode==='text'?textJob:mode==='files'?otherJobs.get(family):null)
const activeImage=()=>mode==='image'?current():null
const shown=j=>j.items.filter(a=>a.state!=='ignored'&&(j.kind==='text'||intersects(j.crop,a)))
const withId=a=>({...a,id:crypto.randomUUID()})
const newJob=kind=>({kind,items:[],past:[],future:[],scanned:false,demo:false,output:null})
function imageDoc(source,demo=false) {
  const doc={...newJob('image'),keep:[],reduceBits:false,source,demo,crop:{x:0,y:0,w:source.width,h:source.height}}
  if(demo)doc.items=source.findings.map((v,i)=>withId({...v,state:i===2?'pending':'on',style:i===1?'matrix':'solid'}))
  return doc
}
function textDoc(text='',demo=false){
  return {...newJob('text'),text,demo,scanned:true,items:detectText(text).map(v=>withId({...v,state:'on'}))}
}
textJob=textDoc()
const editor=board({
  get:activeImage,commit,notify,remove,edit,apply,style:()=>currentStyle,
  selection(...args){
    if(args.length){selectedId=args[0];if(mode==='image')highlight()}
    return selectedId
  }
})
const stateOf=j=>({keep:j.keep?.slice(),reduceBits:j.reduceBits,items:j.items.map(a=>({...a})),text:j.text,crop:j.crop,scanned:j.scanned,demo:j.demo})
function push(stack,j) {
  stack.push(stateOf(j))
  const limit=j.kind==='text'?Math.min(45,Math.floor(1100000/Math.max(j.text.length,1)),Math.floor(14000/Math.max(1,j.items.length))):45
  if(stack.length>limit)stack.splice(0,stack.length-limit)
}
function commit(fn,id=null,reset=false) {
  const job=current()
  if(!job)return
  stopScan();editor.endIntro()
  push(job.past,job);job.future.length=0
  fn(job);job.output=null;selectedId=id
  render(reset)
}
function history(redo=false){
  const j=current()
  const from=redo?j?.future:j?.past,to=redo?j?.past:j?.future
  if(!from?.length)return
  stopScan();editor.endIntro()
  push(to,j)
  const entry=from.pop(),reset=entry.crop!==j.crop
  Object.assign(j,entry);j.output=null
  selectedId=null
  editor.cancel()
  render(reset)
}
on('undo',()=>history());on('redo',()=>history(true))
function render(reset=false){
  const job=current()
  if(mode==='image'&&job){
    if(reset)editor.mount()
    else editor.paint()
  }
  if(mode==='text')paintText()
  panel()
  actions()
}
function actions(){
  const j=current()
  $('undo').disabled=!j?.past.length;$('redo').disabled=!j?.future.length
  $('verify').disabled=!!scan||(mode==='files'?!j?.selected.length:mode==='batch'?!queue.length||queue.some(j=>!j.output):!j||mode==='text'&&(!j.text||!!j.error))
  $('identity').replaceChildren()
  if(mode==='batch')$('identity').textContent=queue.filter(j=>j.output).length+' de '+queue.length+' verificados'
  else if(mode==='files')$('identity').textContent=batchJob?'Arquivo '+(queue.indexOf(j)+1)+' de '+queue.length:j?.sheet.format||categories[family][0]
  else if(j?.demo){
    $('identity').innerHTML=icon(mode==='image'?'file-image':'file-text')
    $('identity').append(mode==='image'?'perfil-exemplo.png':'exemplo.log',el('span','tag','Exemplo'))
  }else if(batchJob)$('identity').textContent='Arquivo '+(queue.indexOf(j)+1)+' de '+queue.length
  else $('identity').textContent=mode==='text'?'Texto, código ou log':j?'Imagem local':'PNG, JPEG ou WebP'
  $('open').querySelector('span').textContent=mode==='batch'?'Adicionar':phone.matches?'Abrir':'Abrir arquivo'
  $('verify').querySelector('span').textContent=mode==='batch'?'Baixar ZIP':mode==='files'?(phone.matches?'Conferir':'Conferir a cópia'):batchJob?'Verificar':phone.matches?'Exportar':'Verificar e exportar'
}
phone.onchange=actions
function showFamily(key){
  all('[data-family]').forEach(b=>pressed(b,b.dataset.family===key))
}
function selectCategory(key){
  if(mode==='downloads')return downloads.category(key)
  family=key
  change(key==='images'?(otherJobs.has(key)?'files':'image'):key==='text'?'text':'files')
}
function change(next,member=null,intro=false){
  reading?.abort()
  stopScan();loadToken++
  if(member?.family)family=member.family
  if(next==='image')family='images'
  if(next==='text')family='text'
  batchJob=member;mode=next;section='content';selectedId=null;pageSize=60;currentStyle='solid'
  pressed(document.querySelector('nav [data-mode=image]'),mode!=='downloads')
  const batchButton=document.querySelector('[data-mode=batch]')
  batchButton.title=mode==='downloads'?'Escolher até 20 arquivos para verificar':'Proteger arquivos em lote'
  pressed(batchButton,mode==='batch'||!!member)
  showFamily(mode==='downloads'||mode==='batch'?'':family)
  $('downloads').hidden=mode!=='downloads'
  document.querySelector('.bar').hidden=mode==='downloads'
  $('dropCover').lastChild.textContent=mode==='downloads'?'Solte para verificar':'Solte para abrir localmente'
  if(mode!=='downloads')downloads.leave()
  else downloads.activate(false)
  $('fileDesk').hidden=mode!=='files'
  $('fileDesk').replaceChildren()
  if(mode==='files'){
    const job=current()
    renderFileDesk($('fileDesk'),family,job,{choose,actions,editor:()=>change('image'),check:()=>{
      change('downloads')
      downloads.receive([job.file])
    }})
  }
  $('desk').hidden=mode==='batch'||mode==='downloads'||mode==='files';$('batch').hidden=mode!=='batch'
  $('workspace').hidden=mode!=='image';$('writer').hidden=mode!=='text'
  $('open').hidden=!!member;$('backBatch').hidden=!member
  $('mobileDemo').hidden=!!member||!current()
  $('mobileDemo').textContent=current()?.demo?'Exemplo fictício':'Usar exemplo'
  document.querySelector('.history').hidden=mode==='batch'||mode==='files'
  $('tabs').hidden=mode==='text'
  $('panel').scrollTop=0
  $('items').scrollTop=0
  editor.mount(intro)
  if(mode==='text')paintText()
  else {$('original').value='';$('result').replaceChildren()}
  if(mode==='batch')paintBatch()
  else $('queue').replaceChildren()
  panel();actions()
  if(smallScreen())scrollTo(0,0)
}
const smallScreen=()=>phone.matches
all('nav [data-mode]').forEach(b=>b.onclick=()=>change(b.dataset.mode))
document.querySelector('[data-mode=batch]').onclick=()=>mode==='downloads'?downloads.choose():change('batch')
all('[data-family]').forEach(b=>b.onclick=()=>selectCategory(b.dataset.family))
on('navLink',()=>{
  if(mode!=='downloads')change('downloads')
  downloads.activate(true)
})
on('compareCopies',()=>{
  $('compareCopies').focus({preventScroll:true})
  compareCopies(modal)
})
on('backBatch',()=>change('batch'))

// O inspetor mostra tipos e estados, sem imprimir o conteúdo reconhecido.
const glyphs={EMAIL:'mail',IP:'globe',TELEFONE:'phone',SEGREDO:'file-key',MANUAL:'rectangle-horizontal',NOTE:'type',MAC:'monitor'}
function highlight(){
  const a=activeImage()?.items.find(i=>i.id===selectedId)
  if(a?.style&&a.state==='on')currentStyle=a.style
  all('#items .find').forEach(n=>n.classList.toggle('current',n.dataset.id===selectedId))
  all('#swatches button').forEach(b=>pressed(b,b.dataset.style===currentStyle))
}
function locate(a){
  if(mode==='image')return editor.locate(a)
  const input=$('original')
  selectedId=a.id;highlight()
  input.focus();input.setSelectionRange(a.start,a.end)
  const measure=el('div')
  const css=getComputedStyle(input)
  Object.assign(measure.style,{position:'absolute',visibility:'hidden',font:css.font,whiteSpace:'pre-wrap',overflowWrap:'anywhere',width:input.clientWidth-parseFloat(css.paddingLeft)*2+'px'})
  measure.textContent=input.value.slice(0,a.start)+'|'
  document.body.append(measure)
  input.scrollTop=measure.offsetHeight-input.clientHeight/2
  measure.remove()
}
function apply(a){
  commit(()=>{a.state='on';a.style=currentStyle},a.id)
}
function remove(a){
  const perform=()=>commit(j=>{
    if(a.note||a.type==='MANUAL')j.items=j.items.filter(i=>i.id!==a.id)
    else a.state='ignored'
  })
  if(a.state==='pending')perform()
  else ask(a.note?'Remover anotação?':'Remover proteção?',a.note?'A anotação será excluída da cópia.':'O conteúdo dessa área poderá voltar a ficar visível.','Remover',perform)
}
function edit(a,isNew=false){
  const j=current(),c=j.crop
  const {body,actions}=modal(a.note?'Anotação':'Ajustar área')
  const form=el('form')
  body.append(form)
  function field(name,label,value,min,max){
    const l=el('label','',label),input=el('input')
    input.name=name;input.required=true;input.autocomplete='off';input.spellcheck=false
    if(min!==undefined){input.type='number';input.min=min;input.max=max;input.value=Math.max(min,Math.min(value,max))}
    else{input.value=value;input.maxLength=160}
    l.append(input);form.append(l);return input
  }
  const x=Math.max(c.x,a.x),y=Math.max(c.y,a.y)
  if(a.note){
    field('text','Texto visível na cópia',a.text).focus()
    field('size','Tamanho em pixels',a.size,10,200)
  }
  field('x','Posição X',x,c.x,c.x+c.w-1)
  field('y','Posição Y',y,c.y,c.y+c.h-1)
  if(!a.note){
    field('w','Largura',a.w+a.x-x,1,c.w)
    field('h','Altura',a.h+a.y-y,1,c.h)
  }
  const err=el('p','warn')
  form.append(err)
  form.onsubmit=e=>{
    e.preventDefault()
    const patch={}
    for(const [key,value] of new FormData(form))patch[key]=key==='text'?value.trim():Number(value)
    if(a.note){
      if(!patch.text){err.textContent='Digite um texto.';return}
      const canvas=el('canvas')
      Object.assign(patch,drawNote(canvas.getContext('2d'),patch))
      patch.x=Math.max(c.x,Math.min(patch.x,c.x+c.w-patch.w))
      patch.y=Math.max(c.y,Math.min(patch.y,c.y+c.h-patch.h))
    }
    if(patch.x+patch.w>c.x+c.w||patch.y+patch.h>c.y+c.h){err.textContent='A área não cabe no recorte. Reduza as dimensões.';return}
    close()
    commit(()=>{Object.assign(a,patch);if(isNew)j.items.push(a)},a.id)
    if(isNew)editor.setTool('select')
  }
  actions.append(button('Cancelar','btn',close),button('Aplicar','btn primary',()=>form.requestSubmit()))
}
function item(a){
  const row=el('div','find')
  row.dataset.id=a.id
  const b=el('button','locate')
  b.title='Localizar na '+(mode==='text'?'origem':'imagem')
  const badge=el('span','badge');badge.innerHTML=icon(glyphs[a.type]||'hash')
  const name=el('span')
  name.append(el('b','',a.label),el('small',a.state==='on'?'':'warn',a.note?'Visível':a.state==='on'?'Protegido':'Pendente'))
  b.append(badge,name);b.onclick=()=>locate(a)
  row.append(b)
  if(mode==='image'){
    row.append(button('Localizar '+a.label,'ib',()=>locate(a),'locate-fixed'))
  } else if(a.state==='on')row.append(button('Remover proteção de '+a.label,'ib',()=>remove(a),'x'))
  if(a.state==='pending'){
    row.append(button('Proteger '+a.label,'ib plus',()=>apply(a),'plus'))
  }else{
    const ok=el('span','ib ok')
    ok.innerHTML=icon(a.note?'type':'circle-check');row.append(ok)
  }
  return row
}
function metadata(j){
  const box=$('metadata');box.replaceChildren()
  if(!j)return box.append(el('p','','Abra uma imagem para inspecionar os metadados.'))
  const {format,width,height,metadata,warnings,fields=[]}=j.source
  box.append(el('h3','','O que vai junto com a imagem?'),el('p','mono',format+' · '+width+' × '+height+' px'))
  function update(fn){
    push(j.past,j)
    j.future.length=0
    fn()
    j.output=null
    actions()
  }
  if(fields.length)box.append(fieldPicker(fields,{
    image:true,chosen:fields.filter(f=>f.retain&&!j.keep.includes(f.code)).map(f=>f.code),
    change:ids=>update(()=>{j.keep=fields.filter(f=>f.retain&&!ids.includes(f.code)).map(f=>f.code)})
  }))
  else box.append(el('p','',metadata.length?'Os blocos identificados serão descartados.':'Nenhum campo opcional reconhecido.'))
  for(const w of [...warnings,...(j.source.fieldLimits||[])])box.append(el('p','warn',w))
  box.append(el('p','','Use Verificar e exportar para comparar a cópia com o original. Dimensões e conteúdo visível podem identificar pessoas.'))
  if(j.source.photo){
    const facts=renderPhoto(j.source.photo)
    facts.open=true
    box.append(facts)
  }
  if(metadata.length)box.append(el('p','mono','Grupos · '+metadata.map(f=>f.label).join(' · ')))
  box.append(pixelPanel(j.source,j,checked=>update(()=>{j.reduceBits=checked;editor.paint()})))
}
function panel(){
  const j=current(),img=mode==='image',list=j?shown(j):[],hasPending=list.some(a=>a.state==='pending')
  $('total').textContent=list.filter(a=>!a.note).length
  $('metaTotal').textContent=img&&j?j.source.fields?.length||j.source.metadata.length:0
  for(const id of ['content','meta'])pressed($(id),section===id)
  $('metadata').hidden=section==='content';$('findings').hidden=section==='meta'
  $('styles').hidden=!img||!j||section==='meta'
  $('items').replaceChildren()
  $('metadata').replaceChildren()
  if(mode==='batch'||mode==='downloads'||mode==='files')return
  if(section==='meta')return metadata(j)
  $('ocr').hidden=!img;$('ocr').disabled=!j
  if(!scan)$('ocr').innerHTML=icon('scan-text')+'Detectar com OCR'
  $('ocrStatus').hidden=img&&!j?.scanned
  $('ocrStatus').textContent=img?'Leitura local concluída. Revise as bordas e o restante da imagem. O OCR pode errar ou omitir dados.':'Os padrões reconhecidos são substituídos na cópia. Confira nomes, caminhos e segredos fora desses padrões.'
  $('applyAll').hidden=!hasPending
  $('useStyle').hidden=!img||!list.some(i=>!i.note&&i.state==='on')
  $('restore').hidden=!j?.items.some(i=>i.state==='ignored')
  $('found').textContent=img?'Dados sensíveis':'Substituições ('+list.length+')'
  if(!list.length)$('items').append(el('p','explain',!j?'Nenhuma imagem aberta.':img?(j.scanned?'Nenhuma sugestão no recorte. Revise manualmente.':'Desenhe uma tarja ou procure textos com o OCR local.'):'Nenhum trecho marcado.'))
  for(const a of list.slice(0,pageSize))$('items').append(item(a))
  $('more').hidden=list.length<=pageSize
  highlight()
}
on('more',()=>{pageSize+=60;panel()})
on('restore',()=>commit(j=>{
  for(const i of j.items)if(i.state==='ignored'){i.state=j.kind==='image'?'pending':'on'}
}))
on('useStyle',()=>commit(j=>{
  for(const a of shown(j))if(!a.note&&a.state==='on')a.style=currentStyle
}))
for(const id of ['content','meta'])on(id,()=>{section=id;panel()})
on('applyAll',()=>{
  commit(j=>shown(j).forEach(a=>{if(a.state==='pending'){a.state='on';a.style=currentStyle}}))
})
for(const [name,label] of Object.entries({solid:'Sólido',matrix:'Matrix',glitch:'Glitch',terminal:'Terminal',devnhack:'DevnHack'})){
  const b=el('button'),canvas=el('canvas')
  canvas.width=180;canvas.height=80
  drawMask(canvas.getContext('2d'),{x:0,y:0,w:180,h:80,style:'solid'})
  const h={matrix:38,glitch:34,terminal:33,devnhack:34}[name]||40
  drawMask(canvas.getContext('2d'),{x:0,y:Math.round((80-h)/2),w:180,h,style:name})
  b.dataset.style=name;b.append(canvas,label)
  b.title='Usar '+label+' na seleção e nas próximas tarjas'
  b.onclick=()=>{
    currentStyle=name
    const a=editor.selected()
    if(a&&!a.note&&a.state==='on')commit(()=>{a.style=name},a.id)
    else highlight()
  }
  $('swatches').append(b)
}
function stopScan(){scan?.abort();scan=null}
on('ocr',async()=>{
  if(scan){stopScan();panel();actions();return}
  if(editor.hasDraft())return notify('Aplique ou cancele a área em edição antes de ler o recorte.')
  const j=current()
  editor.endIntro()
  const ctrl=scan=new AbortController()
  let region
  actions()
  try {
    const {crop}=j
    const clipped=crop.w!==j.source.width||crop.h!==j.source.height
    region=clipped?renderImage(j.source.canvas,{crop}):j.source.canvas
    const areas=await runOCR(region,{signal:ctrl.signal,onProgress:p=>{if(scan===ctrl)$('ocr').textContent='Cancelar leitura · '+Math.round(p*100)+'%'}})
    const found=areas.map(a=>({...a,x:a.x+crop.x,y:a.y+crop.y}))
    if(scan!==ctrl||j!==current())return
    const kept=j.items.filter(a=>a.state==='on')
    const suggestions=found.filter(a=>intersects(a,j.crop)&&!kept.some(k=>!k.note&&k.x<=a.x&&k.y<=a.y&&k.x+k.w>=a.x+a.w&&k.y+k.h>=a.y+a.h))
    if(suggestions.length+kept.filter(i=>!i.note).length>500)throw Error('Muitas áreas. Revise em partes menores.')
    scan=null
    commit(()=>{j.scanned=true;j.items=kept.concat(suggestions.map(a=>withId({...a,state:'pending'})))})
    notify(suggestions.length?'Sugestões para revisar no recorte · '+suggestions.length:'Nenhuma nova sugestão. Revise a imagem.')
  }catch(e){if(!ctrl.signal.aborted)notify(e.message)}
  finally{
    if(region&&region!==j.source.canvas)region.width=region.height=0
    if(scan===ctrl){scan=null;panel();actions()}
  }
})

// Mantém as proteções manuais durante correções e volta a avaliar padrões automáticos.
function scanEdited(j,next){
  const before=j.text
  let start=0,end=0
  while(start<Math.min(before.length,next.length)&&before[start]===next[start])start++
  while(end<Math.min(before.length,next.length)-start&&before.at(-1-end)===next.at(-1-end))end++
  const shift=next.length-before.length
  const kept=j.items.flatMap(a=>{
    if(a.end<=start)return [a]
    if(a.start>=before.length-end)return [{...a,start:a.start+shift,end:a.end+shift}]
    if(a.type!=='MANUAL')return []
    const from=Math.min(start,a.start),to=Math.max(next.length-end,a.end+shift)
    return to>from?[{...a,start:from,end:to}]:[]
  })
  const candidates=kept.filter(a=>a.type==='MANUAL')
  const matched=new Map(kept.map(a=>[[a.type,a.start,a.end].join(),a]))
  for(const a of detectText(next))candidates.push(matched.get([a.type,a.start,a.end].join())||withId({...a,state:'on'}))
  const items=[]
  for(const a of candidates.sort((a,b)=>a.start-b.start)){
    const last=items.at(-1)
    if(!last||a.start>=last.end)items.push(a)
    else items[items.length-1]={...(a.type==='MANUAL'?a:last),start:last.start,end:Math.max(a.end,last.end),state:'on'}
  }
  return items
}
function paintText(){
  const j=current(),input=$('original'),result=$('result')
  if(input.value!==j.text)input.value=j.text
  $('chars').textContent=j.text.length.toLocaleString('pt-BR')+' caracteres'
  result.replaceChildren()
  try{
    const output=sanitizeText(j.text,shown(j))
    let pos=0
    for(const match of output.matchAll(/\[[A-Z]+_\d{2,4}\]/g)){
      result.append(output.slice(pos,match.index),el('mark','',match[0]))
      pos=match.index+match[0].length
    }
    result.append(output.slice(pos))
    if(!output)result.append(el('span','sub','A prévia aparecerá aqui.'))
    j.error=false
  }catch{
    j.error=true;result.textContent='Confira o conteúdo ou divida o texto em partes menores.'
  }
}
$('original').oninput=e=>{
  const value=e.target.value,j=current()
  if(value===j.text)return
  try{
    const items=scanEdited(j,value)
    commit(()=>{j.items=items;j.text=value;j.demo=false})
  }catch(err){e.target.value=j.text;notify(err.message)}
}
on('markText',()=>{
  const {selectionStart:start,selectionEnd:end}=$('original')
  if(start===end)return notify('Selecione o trecho no original.')
  const item=withId({type:'MANUAL',label:'Trecho manual',state:'on',start,end})
  commit(j=>{
    j.items=j.items.filter(a=>{
      if(a.start>=end||a.end<=start)return true
      item.start=Math.min(item.start,a.start);item.end=Math.max(item.end,a.end)
      return false
    })
    j.items.push(item);j.items.sort((a,b)=>a.start-b.start)
  },item.id)
})
on('demoText',()=>{
  const load=()=>commit(j=>{Object.assign(j,{text:sampleText,items:textDoc(sampleText).items,demo:true})})
  if(current().text)ask('Usar exemplo?','Você poderá desfazer a troca do texto.','Usar exemplo',load)
  else load()
})
function paintBatch(){
  const list=$('queue')
  list.replaceChildren()
  queue.forEach((job,i)=>{
    const image=job.kind==='image',other=job.kind==='files'
    const row=el('div','find')
    const name=el('span')
    name.append(el('b','',(image?'Imagem ':other?(job.sheet.format||'Arquivo')+' ':'Texto ')+String(i+1).padStart(2,'0')),el('small','',job.output?'Cópia verificada':other?job.selected.length?'Revisar campos':job.sheet.fields.some(f=>f.removable)?'Selecione campos':'Só leitura · retire do lote para baixar o ZIP':image?job.source.width+' × '+job.source.height+' px':job.text.length+' caracteres'))
    const open=()=>change(job.kind,job)
    const main=el('button','locate')
    main.innerHTML=icon(job.output?'circle-check':image?'file-image':'file-text')
    main.append(name);main.onclick=open
    row.append(main,button('Revisar','btn small',open),button('Remover arquivo','ib',()=>{
      ask('Remover do lote?','Essa edição será descartada.','Remover',()=>{queue.splice(i,1);dispose(job);paintBatch();actions()})
    },'trash-2'))
    list.append(row)
  })
}
function dispose(j){
  if(j?.source?.canvas)j.source.canvas.width=j.source.canvas.height=0
  if(j){j.past=[];j.future=[];j.items=[];j.text='';j.output=null}
}
function replace(j){
  if(j.kind==='files'){
    family=j.family
    dispose(otherJobs.get(family))
    otherJobs.set(family,j)
  }else if(j.kind==='text'){dispose(textJob);textJob=j}
  else{dispose(imageJob);imageJob=j}
  change(j.kind)
}
async function loadDemo(first=false){
  const id=++loadToken
  const start=first&&location.hash==='#downloads'?'downloads':'image'
  const load=async()=>{
    try{
      const result=await sample()
      if(id!==loadToken)return
      dispose(imageJob);imageJob=imageDoc(result,true);change(start,null,start==='image')
    }catch{if(id===loadToken){change(start);notify('Exemplo indisponível. Escolha uma imagem local.')}}
  }
  if(!first&&imageJob)ask('Abrir exemplo?','A edição da imagem atual será descartada.','Abrir exemplo',load)
  else await load()
}
for(const id of ['demo','mobileDemo'])on(id,()=>loadDemo())
function choose(){
  if(mode==='downloads')return downloads.choose()
  $('input').removeAttribute('accept')
  $('input').click()
}
for(const id of ['open','choose','addBatch'])on(id,choose)
async function photoDoc(file,signal){
  const source=await openImage(file)
  try{
    signal?.throwIfAborted()
    source.photo=await inspectPhoto(file,{signal})
    const facts=await inspectPrivacy(file,{signal,validPng:true})
    source.fields=facts.fields.filter(f=>!f.code.startsWith('pixel.'))
    source.fieldLimits=[...facts.limits,...(facts.failed?[facts.failed]:[])]
    source.pixelFacts=[...facts.fields.filter(f=>f.code.startsWith('pixel.')),pixelReview(canvasSample(source.canvas))]
  }catch{
    if(signal?.aborted){source.canvas.width=source.canvas.height=0;signal.throwIfAborted()}
    source.warnings.push('A leitura detalhada ficou incompleta. A cópia descarta os blocos originais.')
  }
  if(!source.photo)source.warnings.push('Não foi possível conferir todos os metadados do original.')
  return imageDoc(source)
}
async function editPhoto(file,stillCurrent){
  await editFile(file,stillCurrent)
  if(mode==='image'&&!dialog.open)$('overlay').focus({preventScroll:true})
}
async function editFile(file,stillCurrent){
  if(busy||dialog.open||mode!=='downloads'||!stillCurrent())return
  await receive([file],stillCurrent)
}
async function read(file,signal){
  if(!file.size)throw Error('Arquivo vazio.')
  const bytes=new Uint8Array(await file.slice(0,4096).arrayBuffer())
  signal.throwIfAborted()
  const kind=signatureGroup(bytes)
  if(kind==='raster')return photoDoc(file,signal)
  if(/\.(?:png|jpe?g|webp)$/i.test(file.name))throw Error('A assinatura não corresponde à imagem. Mantenha o original fechado e use Verificar arquivo para investigar.')
  if(!kind&&!/\.(eml|vcf|vcard|ics|svg)$/i.test(file.name)&&(file.type.startsWith('text/')||textName.test(file.name))){
    if(file.size>4*textLimit)throw Error('Arquivo de texto muito grande.')
    let text
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()).replace(/\r\n?/g,'\n')}
    catch{throw Error('Use um texto em UTF-8.')}
    if(!text)throw Error('O arquivo de texto está vazio.')
    return textDoc(text)
  }
  return fileJob(file,signal)
}
function insert(j){
  const old=j.kind==='image'?imageJob:j.kind==='files'?otherJobs.get(j.family):textJob
  if(old&&!(old.demo&&!old.past.length)&&(old.kind!=='text'||old.text)){
    ask('Substituir edição?', 'A edição atual será descartada. O arquivo original permanecerá intacto.','Substituir',()=>replace(j))
  }else replace(j)
}
let busy=false
async function receive(files,fromCheck=null) {
  if(!files.length||dialog.open||batchJob)return
  if(mode==='downloads'&&!fromCheck)return downloads.receive(files)
  if(busy)return
  const many=mode==='batch'||files.length>1
  stopScan();panel();actions()
  if(many&&queue.length+files.length>20)return notify('O lote aceita até 20 arquivos.')
  const token=++loadToken
  busy=true
  const ctrl=reading=new AbortController()
  $('localReading').hidden=false
  const failed=[],pending=[]
  try{
    for(const [i,file] of files.entries()){
      try{
        const doc=await read(file,ctrl.signal)
        if(token!==loadToken||dialog.open||fromCheck&&!fromCheck()){dispose(doc);return}
        if(!many){insert(doc);return}
        const area=j=>j.kind==='image'?j.source.width*j.source.height:0
        if([...queue,...pending].reduce((n,j)=>n+area(j),area(doc))>25165824){dispose(doc);throw Error('O lote ultrapassa 25 milhões de pixels.')}
        pending.push(doc)
      }catch(e){
        if(token!==loadToken)return
        const msg=e.constructor===Error||e instanceof RangeError||e instanceof TypeError?e.message:'Não foi possível abrir o arquivo.'
        failed.push((many?'Item '+(i+1)+' · ':'')+msg)
      }
    }
    if(many&&token===loadToken){queue.push(...pending.splice(0));change('batch');notify('Arquivos no lote · '+queue.length)}
    if(failed.length){
      const {body,actions}=modal('Não foi possível abrir')
      for(const error of failed)body.append(el('p','',error))
      actions.append(button('Entendi','btn primary',close))
    }
  }finally{
    for(const doc of pending)dispose(doc)
    busy=false
    if(reading===ctrl){reading=null;$('localReading').hidden=true}
  }
}
on('stopReading',()=>{reading?.abort();loadToken++;$('localReading').hidden=true;notify('Leitura cancelada.')})
$('input').onchange=e=>{const files=Array.from(e.target.files);e.target.value='';receive(files)}
window.addEventListener('dragover',e=>{
  e.preventDefault()
  if(!dialog.open&&!batchJob&&e.dataTransfer.types.includes('Files'))$('dropCover').hidden=false
})
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('dropCover').hidden=true})
window.addEventListener('drop',e=>{
  e.preventDefault();$('dropCover').hidden=true
  if(!dialog.open&&!batchJob)receive(Array.from(e.dataTransfer.files))
})
window.addEventListener('paste',e=>{
  if(dialog.open||batchJob)return
  if(e.clipboardData.files.length){e.preventDefault();receive(Array.from(e.clipboardData.files));return}
  if(mode==='downloads'||e.target===$('original'))return
  const value=e.clipboardData.getData('text/plain')
  if(value){
    e.preventDefault()
    try{insert(textDoc(value.replace(/\r\n?/g,'\n')))}catch(err){notify(err.message)}
  }
})
function clear(){
  downloads.reset()
  close()
  stopScan();loadToken++
  for(const url of urls)URL.revokeObjectURL(url)
  urls.clear()
  for(const j of [imageJob,textJob,...otherJobs.values(),...queue])dispose(j)
  otherJobs.clear()
  queue=[];imageJob=null;batchJob=null;textJob=textDoc()
  $('input').value='';$('original').value='';$('result').replaceChildren()
  $('dialogBody').replaceChildren();$('dialogActions').replaceChildren()
  $('toast').hidden=true;$('toast').textContent='';clearTimeout(timer)
  change('image')
  void /^$/.test('')
}
on('clear',()=>ask('Limpar sessão?','Imagens, textos, lote, histórico, análise e lista de bloqueio serão descartados desta aba. Os arquivos salvos e a área de transferência ficam sob seu controle.','Limpar sessão',clear))
window.addEventListener('pagehide',clear)
on('verify',async()=>{
  if($('verify').disabled)return
  if(mode==='batch'){
    const id=loadToken
    const {body}=modal('Preparando ZIP')
    const progress=el('p','','Reunindo apenas as cópias verificadas…')
    body.append(progress)
    const active=()=>id===loadToken&&dialog.open&&progress.isConnected
    try{
      const zip=await zipOutputs(queue.map(j=>j.output))
      if(active()){close();save(zip,'protegidas.zip');notify('Download do ZIP iniciado.')}
    }catch{if(active()){close();notify('O lote não coube no ZIP. Tente arquivos menores.')}}
    return
  }
  if(mode==='image'&&editor.hasDraft())return notify('Aplique a área em edição ou cancele a seleção antes de exportar.')
  if(mode==='files'){
    const job=current()
    return reviewFile(job,{modal,close,save,accept:batchJob?output=>{job.output=output;change('batch');notify('Cópia verificada e adicionada ao lote.')}:null})
  }
  const j=current(),list=shown(j)
  await review({
    kind:j.kind,source:j.source,keep:j.keep,reduceBits:j.reduceBits,scanned:j.scanned,pending:list.filter(a=>a.state==='pending'),
    ignored:j.items.filter(a=>a.state==='ignored').length,
    ...(j.kind==='image'?edits(j):{text:j.text,ranges:list})
  },{modal,close,notify,save,addToBatch:batchJob?output=>{j.output=output;change('batch');notify('Cópia verificada e adicionada ao lote.')}:null})
})
window.addEventListener('keydown',e=>{
  if(dialog.open||e.isComposing)return
  const k=e.key.toLowerCase()
  if(e.altKey&&!e.ctrlKey&&!e.metaKey&&!busy&&/^[1-4]$/.test(k)){
    e.preventDefault()
    const targets=['[data-mode=image]','[data-mode=downloads]','#navLink','#compareCopies']
    const button=document.querySelector(targets[Number(k)-1])
    button.focus()
    button.click()
    return
  }
  if(e.ctrlKey||e.metaKey){
    if(k==='o'&&!batchJob){e.preventDefault();choose()}
    if(mode==='downloads')return
    if(k==='enter'){e.preventDefault();$('verify').click()}
    if(k==='z'||k==='y'){e.preventDefault();history(k==='y'||e.shiftKey)}
    return
  }
  if(e.target.matches('textarea,input,summary'))return
  if(k==='?')help('keys')
  else if(mode==='image')editor.key(e)
})
actions()
$('ocr').disabled=true
loadDemo(true)
window.addEventListener('hashchange',()=>{
  if(location.hash==='#downloads'&&!dialog.open&&mode!=='downloads')change('downloads')
})
