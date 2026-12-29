import {renderImage} from '../core/image.js'
import {icon} from './icons.js'

const by=id=>document.getElementById(id)
const small=()=>matchMedia('(max-width:850px)').matches
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))
const contains=(a,p)=>p.x>=a.x && p.x<a.x+a.w && p.y>=a.y && p.y<a.y+a.h
export const intersects=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h
const between=(p,q)=>({x:Math.floor(Math.min(p.x,q.x)),y:Math.floor(Math.min(p.y,q.y)),w:Math.max(1,Math.ceil(Math.max(p.x,q.x))-Math.floor(Math.min(p.x,q.x))),h:Math.max(1,Math.ceil(Math.max(p.y,q.y))-Math.floor(Math.min(p.y,q.y)))})
export const edits=job=>({crop:job.crop,reduceBits:job.reduceBits,notes:job.items.filter(i=>i.note),masks:job.items.filter(i=>!i.note&&i.state==='on')})

export function board({get,commit,selection,style,notify,edit,remove,apply}) {
  const view=by('view'),sheet=by('sheet'),overlay=by('overlay'),workspace=by('workspace'),context=by('context')
  let tool='mask',scale=1,dx=0,dy=0,fit=1,drag=null,draft=null,space=false,pointers=new Map(),pinch=null
  const selected=()=>get()?.items.find(i=>i.id===selection())
  const crop=()=>get().crop
  const center=()=>({x:view.clientWidth/2+(small()?0:23),y:view.clientHeight/2-(small()?0:22)})
  function position() {
    if(!get()||sheet.hidden) return
    const {w,h}=crop(),c=center()
    dx=clamp(dx,40-c.x-w*scale/2,view.clientWidth-40-c.x+w*scale/2)
    dy=clamp(dy,40-c.y-h*scale/2,view.clientHeight-40-c.y+h*scale/2)
    Object.assign(sheet.style,{width:w*scale+'px',height:h*scale+'px',left:(c.x-w*scale/2+dx)+'px',top:(c.y-h*scale/2+dy)+'px'})
    by('scale').textContent=Math.round(scale*100)+'%'
    by('minus').disabled=scale<=fit*.25
    by('plus').disabled=scale>=Math.max(8,fit*4)
  }
  function reset() {
    if(!get()||sheet.hidden||!view.clientWidth)return
    fit=Math.max(.001,Math.min((view.clientWidth-(small()?32:Math.max(168,view.clientWidth*.18)))/crop().w,(view.clientHeight-(small()?146:108))/crop().h,1))
    scale=fit;dx=dy=0;position()
  }
  new ResizeObserver(reset).observe(view)
  function zoom(next,x=center().x,y=center().y){
    if(!get()) return
    next=clamp(next,fit*.25,Math.max(8,fit*4))
    dx+=(x-center().x-dx)*(1-next/scale);dy+=(y-center().y-dy)*(1-next/scale)
    scale=next;position()
  }
  by('plus').onclick=()=>zoom(scale*1.25)
  by('minus').onclick=()=>zoom(scale/1.25)
  by('scale').onclick=()=>zoom(1)
  by('fit').onclick=reset
  view.addEventListener('wheel',e=>{
    if(!get()||small()&&!e.ctrlKey)return
    e.preventDefault()
    const rect=view.getBoundingClientRect()
    zoom(scale*Math.exp(-.0015*e.deltaY),e.clientX-rect.x,e.clientY-rect.y)
  },{passive:false})

  function point(e) {
    const r=sheet.getBoundingClientRect(),c=crop()
    return {x:c.x+clamp((e.clientX-r.x)*c.w/r.width,0,c.w),y:c.y+clamp((e.clientY-r.y)*c.h/r.height,0,c.h)}
  }
  function box(a,cls) {
    const el=document.createElement('div'),c=crop()
    el.className='box '+cls
    const x=Math.max(c.x,a.x),y=Math.max(c.y,a.y)
    Object.assign(el.style,{left:(x-c.x)/c.w*100+'%',top:(y-c.y)/c.h*100+'%',width:(Math.min(c.x+c.w,a.x+a.w)-x)/c.w*100+'%',height:(Math.min(c.y+c.h,a.y+a.h)-y)/c.h*100+'%'})
    if((cls==='active'||cls==='trim')&&!a.note) for(const h of ['nw','ne','sw','se']) {
      const dot=document.createElement('span')
      dot.className='handle';dot.dataset.handle=h
      Object.assign(dot.style,{top:h[0]==='n'?'0':'100%',left:h[1]==='w'?'0':'100%',cursor:h+'-resize'})
      el.append(dot)
    }
    overlay.append(el)
  }
  function discardPreview(){
    const pixels=by('pixels')
    for(const c of pixels.querySelectorAll('canvas'))c.width=c.height=0
    pixels.replaceChildren()
  }
  function paint() {
    const job=get()
    if(!job)return
    discardPreview()
    const canvas=renderImage(job.source.canvas,edits(job))
    canvas.setAttribute('aria-hidden','true')
    by('pixels').replaceChildren(canvas)
    by('dimensions').textContent=job.source.format+'   /   '+job.crop.w+' × '+job.crop.h+' px'
    marks()
  }
  function marks(){
    overlay.replaceChildren()
    const item=selected()
    if(!get())return controls()
    for(const a of get().items)if(a.state==='pending'&&a!==item&&intersects(a,crop()))box(a,'')
    if(draft)box(draft,tool==='crop'?'trim':'new')
    else if(item&&intersects(item,crop()))box(item,'active')
    controls()
  }
  function controls() {
    const a=selected()
    context.replaceChildren()
    const shown=!!(a||draft)
    context.hidden=!shown
    by('zoom').hidden=shown||!get()
    if(!shown)return
    function action(name,title,call,text='',primary=false){
      const b=document.createElement('button')
      b.className=text?'btn small'+(primary?' primary':''):'ib'
      b.title=title;b.ariaLabel=title;b.innerHTML=icon(name);b.append(text)
      b.onclick=call;context.append(b)
    }
    const info=document.createElement('span')
    info.className='mono'
    const v=draft||a
    info.textContent=v.w+' × '+v.h
    context.append(info)
    if(draft)action('check','Aplicar',finish,tool==='crop'?'Recortar':'Aplicar',true)
    else {
      if(a.state==='pending')action('check','Proteger',()=>apply(a),'Proteger',true)
      action('pencil','Ajustar',()=>edit(a))
      action('trash-2',a.state==='pending'?'Ignorar sugestão':'Excluir',()=>remove(a))
    }
    action('x','Fechar seleção',()=>cancel())
  }
  function cancel(){
    drag=null;draft=null;selection(null);marks()
  }
  function setTool(t) {
    endIntro()
    cancel();tool=t;workspace.dataset.tool=t
    document.querySelectorAll('[data-tool]').forEach(b=>{if(b.tagName==='BUTTON')b.setAttribute('aria-pressed',b.dataset.tool===tool)})
    const tips={select:'Selecione uma área para mover ou ajustar.',crop:'Arraste a área que deseja manter.',mask:'Arraste para cobrir os dados.',note:'Toque na imagem para adicionar uma anotação.',hand:'Arraste para mover a imagem.'}
    by('hint').textContent=tips[t]
  }
  function locate(a) {
    endIntro();setTool('select');selection(a.id)
    const p=crop()
    if((a.w*scale<70||a.h*scale<18)&&a.w*2<view.clientWidth)zoom(Math.min(4,Math.max(1,fit)))
    dx=(p.x+p.w/2-a.x-a.w/2)*scale;dy=(p.y+p.h/2-a.y-a.h/2)*scale
    if(scale===fit)dx=dy=0
    position();marks()
    if(small())workspace.scrollIntoView({block:'center'})
    overlay.focus({preventScroll:true})
  }
  document.querySelectorAll('button[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool))
  function finish(){
    if(!draft)return
    const area=draft;draft=null;drag=null
    if(tool==='crop'){
      if(area.w<1||area.h<1)return cancel()
      commit(j=>{j.crop=area},null,true)
      setTool('mask')
    } else {
      if(get().items.filter(i=>!i.note).length>=500){notify('Limite de 500 áreas por imagem.');return cancel()}
      const a={...area,id:crypto.randomUUID(),type:'MANUAL',label:'Tarja manual',state:'on',style:style()}
      commit(j=>j.items.push(a),a.id)
    }
  }
  function move(item,p,base){
    const c=crop()
    return {...item,x:clamp(Math.round(item.x+p.x-base.x),c.x,c.x+Math.max(0,c.w-item.w)),y:clamp(Math.round(item.y+p.y-base.y),c.y,c.y+Math.max(0,c.h-item.h))}
  }
  function endIntro(){sheet.classList.remove('intro');by('pixels').querySelector('.anim')?.remove()}
  const pair=()=>{const [a,b]=pointers.values();return {x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2,d:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)}}
  view.onpointerdown=e=>{
    if(!get()||e.button>1)return
    endIntro()
    const inside=sheet.contains(e.target)
    if(!inside&&tool!=='hand'&&!space&&scale<=fit){cancel();return}
    e.preventDefault()
    view.setPointerCapture(e.pointerId);pointers.set(e.pointerId,e)
    if(pointers.size>=2){
      drag=null;draft=null;pinch=pair();marks();return
    }
    const p=point(e),h=e.target.dataset.handle
    p.x=Math.min(p.x,crop().x+crop().w-1);p.y=Math.min(p.y,crop().y+crop().h-1)
    if(space||tool==='hand'||e.button===1||!inside){drag={mode:'pan',x:e.clientX-dx,y:e.clientY-dy};return}
    const a=selected()
    if(h&&(draft||a)){
      const area=draft||a
      drag={mode:'resize',start:p,a:draft?null:a,base:{x:area.x+(h[1]==='w'?area.w:0),y:area.y+(h[0]==='n'?area.h:0)}}
      return
    }
    if(tool==='note'){
      pointers.delete(e.pointerId)
      if(get().items.filter(i=>i.note).length>=200)return notify('Limite de 200 anotações.')
      edit({id:crypto.randomUUID(),note:true,label:'Anotação',state:'on',type:'NOTE',x:Math.floor(p.x),y:Math.floor(p.y),text:'',size:clamp(Math.round(19/scale),12,128)},true);return
    }
    if(tool==='select'||a&&contains(a,p)){
      let hit=a&&contains(a,p)?a:get().items.findLast(i=>i.state!=='ignored'&&contains(i,p))
      selection(hit?.id??null);draft=null;marks()
      if(hit)drag={mode:'move',a:hit,base:p}
      return
    }
    selection(null);drag={mode:'new',base:p};draft=null;marks()
  }
  view.onpointermove=e=>{
    if(!pointers.has(e.pointerId))return
    pointers.set(e.pointerId,e)
    if(pinch&&pointers.size>=2){
      const next=pair(),r=view.getBoundingClientRect()
      dx+=next.x-pinch.x;dy+=next.y-pinch.y
      zoom(scale*next.d/Math.max(1,pinch.d),next.x-r.x,next.y-r.y);pinch=next;return
    }
    if(!drag)return
    if(drag.mode==='pan'){dx=e.clientX-drag.x;dy=e.clientY-drag.y;position();return}
    const p=point(e)
    const start=drag.start||drag.base
    // Um toque impreciso não desloca por engano uma cobertura já confirmada.
    if(drag.a&&!drag.change&&Math.hypot(p.x-start.x,p.y-start.y)*scale<(e.pointerType==='touch'?5:2))return
    if(drag.mode==='move')drag.change=move(drag.a,p,drag.base)
    else {
      const box=between(drag.base,p)
      box.x=Math.min(box.x,crop().x+crop().w-1)
      box.y=Math.min(box.y,crop().y+crop().h-1)
      if(drag.mode==='resize'&&drag.a)drag.change=box
      else draft=box
    }
    if(drag.change){
      overlay.replaceChildren()
      box(drag.change,'active')
    } else marks()
  }
  view.onpointerup=e=>{
    pointers.delete(e.pointerId);pinch=null
    if(!drag)return
    const action=drag;drag=null
    if(action.a&&action.change)commit(()=>Object.assign(action.a,action.change),action.a.id)
    else if(draft&&tool!=='crop')finish()
    else marks()
  }
  view.onpointercancel=e=>{pointers.delete(e.pointerId);drag=null;pinch=null;draft=null;marks()}
  view.onlostpointercapture=e=>{if(pointers.has(e.pointerId))view.onpointercancel(e)}
  function key(e) {
    if(!get())return
    const k=e.key.toLowerCase()
    const keys={v:'select',r:'mask',c:'crop',t:'note',h:'hand'}
    if(keys[k]){setTool(keys[k]);overlay.focus({preventScroll:true});return}
    if(k==='f')return reset()
    if(['+','=','-'].includes(k))return zoom(scale*(k==='-'?.8:1.25))
    if(k==='escape')return cancel()
    if(k===' '&&!e.target.closest('button')){e.preventDefault();space=true;return}
    const a=selected()
    if(k==='delete'&&a)return remove(a)
    if(e.target!==overlay)return
    if(k==='enter'){
      e.preventDefault()
      if(draft)return finish()
      if(a)return edit(a)
      const p=crop()
      const area={x:p.x+Math.floor(p.w*.3),y:p.y+Math.floor(p.h*.45),w:Math.max(1,Math.floor(p.w*.4)),h:Math.max(1,Math.floor(p.h*.1))}
      if(tool==='note'){
        if(get().items.filter(i=>i.note).length>=200)return notify('Limite de 200 anotações.')
        return edit({...area,note:true,id:crypto.randomUUID(),state:'on',type:'NOTE',label:'Anotação',size:24,text:''},true)
      }
      draft=area;marks();return
    }
    const dir={arrowup:[0,-1],arrowdown:[0,1],arrowleft:[-1,0],arrowright:[1,0]}[k]
    if(!dir)return
    e.preventDefault()
    const [x,y]=dir.map(n=>n*(e.shiftKey?10:1))
    if(!a&&!draft){dx-=x*10;dy-=y*10;position();return}
    const box=draft||a,c=crop()
    const change=e.altKey&&!box.note?{w:clamp(box.w+x,1,c.x+c.w-box.x),h:clamp(box.h+y,1,c.y+c.h-box.y)}:move(box,{x,y},{x:0,y:0})
    if(a)commit(()=>Object.assign(a,change),a.id)
    else{Object.assign(draft,change);marks()}
  }
  window.addEventListener('keyup',e=>{if(e.key===' ')space=false})
  window.addEventListener('blur',()=>{space=false})
  function mount(intro=false){
    const job=get()
    pointers.clear();pinch=null;endIntro()
    discardPreview();overlay.replaceChildren()
    for(const id of ['sheet','tools','zoom'])by(id).hidden=!job
    by('blank').hidden=!!job;by('dimensions').textContent=''
    setTool('mask')
    by('hint').innerHTML='Arraste uma imagem ou cole com <kbd>Ctrl</kbd> + <kbd>V</kbd>'
    if(!job)return
    sheet.classList.toggle('demo',!!job.demo&&!job.past.length)
    paint();reset()
    if(intro&&job.demo&&!matchMedia('(prefers-reduced-motion:reduce)').matches){
      const copy=renderImage(job.source.canvas,{crop:crop()})
      copy.className='anim'
      by('pixels').append(copy)
      sheet.classList.add('intro')
      copy.onanimationend=endIntro
    }
  }
  return {mount,paint,marks,reset,locate,key,cancel,endIntro,setTool,selected,hasDraft:()=>!!(draft||drag)}
}
