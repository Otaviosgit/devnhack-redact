import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import {launch,url} from './browser.mjs'
import assert from 'node:assert/strict'
import {rdapCases,rdapPreview,rdapSimulation} from '../public/core/rdap.js'
import {inspectLink} from '../public/core/link-review.js'

const domain='entrega-ficticia.com.br'
const host='conta-interna.'+domain
const event={eventAction:'registration',eventDate:'2018-04-18T10:00:00Z'}
const body={objectClassName:'domain',ldhName:domain,events:[event]}
const ok=(at,overrides={})=>({status:200,at,body:JSON.stringify({...body,...overrides})})

test('RDAP · prévia mínima e congelada, consentimento de uso único e sem reenvio',async()=>{
  const address='https://usuario:senha@'+host+':8181/arquivo?segredo=teste#marcador'
  const calls=[]
  const {preview,confirm}=rdapSimulation(inspectLink(address).host,(...args)=>{
    calls.push(args)
    return ok(args[2],{entities:[{handle:'privado'}],links:[{href:address}],notices:['instrução não confiável']})
  })
  assert.ok(Object.isFrozen(preview))
  assert.deepEqual(preview,{domain,provider:'Registro RDAP fictício',simulation:true})
  for(const value of [false,null,'true',1,undefined])assert.deepEqual(await confirm(value),{state:'unconsulted'})
  assert.deepEqual(calls,[])
  const [first,second]=await Promise.all([confirm(true),confirm(true)])
  assert.deepEqual(first,{state:'registered',registered:Date.parse(event.eventDate),at:calls[0][2]})
  assert.deepEqual(second,{state:'unconsulted'})
  assert.deepEqual(calls,[[domain,'registered',first.at]])
  assert.equal(rdapPreview('PAINEL.XN--85X722F.XN--55QX5D.CN.').domain,'xn--85x722f.xn--55qx5d.cn')
})

test('RDAP · bloqueia entradas ambíguas, identificadores, URLs, IP e sufixos privados antes do adaptador',async()=>{
  let calls=0
  for(const name of ['localhost','192.168.1.1','192-168-0-1.sslip.io','[::1]','10.1','com.br','example.com',
    'loja.test','loja.onion','loja.invalido','loja.github.io','interno.loja.pages.dev','https://'+host,
    'cliente@'+host,host+'/caminho',host+'?token=1',host+'#trecho','a'.repeat(32)+'.com',null,{}]){
    const {preview,confirm}=rdapSimulation(name,()=>calls++)
    assert.equal(preview,null)
    assert.deepEqual(await confirm(true),{state:'blocked'})
  }
  for(const scenario of ['toString','__proto__',null,{}]){
    assert.deepEqual(await rdapSimulation(host,()=>calls++).confirm(true,scenario),{state:'failed'})
  }
  assert.equal(calls,0)
})

test('RDAP · cenários sintéticos sem conexão, sem cache nem confiança no registro',async t=>{
  const network=t.mock.method(globalThis,'fetch',()=>{throw Error('Tentativa de rede')})
  for(const scenario of Object.keys(rdapCases)){
    const {confirm}=rdapSimulation(host)
    const result=await confirm(true,scenario)
    assert.equal(result.state,['mismatch','error'].includes(scenario)?'failed':scenario)
    if(scenario!=='registered')assert.equal(result.registered,undefined)
    assert.deepEqual(await confirm(true,scenario),{state:'unconsulted'})
  }
  assert.equal(network.mock.callCount(),0)
})

test('RDAP · rejeita respostas inconsistentes, datas inválidas, erros e dados excessivos sem expor detalhes',async()=>{
  const bad=[
    at=>ok(at,{objectClassName:'entity'}),at=>ok(at,{ldhName:host}),
    at=>ok(at,{errorCode:404}),at=>ok(at,{events:Array(17).fill(event)}),
    at=>ok(at,{events:[event,event]}),at=>ok(at,{events:[null]}),
    ...['2100-01-10T10:00:00Z','2019-02-29T10:00:00Z','2018-01-01',5].map(eventDate=>
      at=>ok(at,{events:[{...event,eventDate}]})),
    at=>ok(at+1),()=>ok(-1),at=>ok(at,{extra:'x'.repeat(16384)}),
    at=>({...ok(at),body:'inválido'}),at=>({...ok(at),location:'outra fonte'}),
    ()=>({status:404,body:'erro'}),()=>({status:302}),()=>({offline:true,status:200}),
    ()=>{throw Error('detalhes privados')},()=>Promise.reject(Error('detalhes privados'))
  ]
  for(const response of bad){
    const {confirm}=rdapSimulation(host,(_domain,_scenario,at)=>response(at))
    assert.deepEqual(await confirm(true),{state:'failed'})
  }
})

test('RDAP · cancelar descarta a autorização e não aceita uma resposta posterior',async()=>{
  const controller=new AbortController()
  let calls=0,resolve
  const adapter=()=>{calls++;return new Promise(r=>{resolve=r})}
  const {confirm}=rdapSimulation(host,adapter)
  const pending=confirm(true,'registered',controller.signal)
  controller.abort()
  assert.deepEqual(await pending,{state:'cancelled'})
  resolve(ok(Date.now()))
  assert.deepEqual(await confirm(true),{state:'unconsulted'})
  assert.deepEqual(await rdapSimulation(host,adapter).confirm(true,'registered',controller.signal),{state:'cancelled'})
  assert.equal(calls,1)
})

test('RDAP · diálogo offline em 320 px, teclado, toque, foco, cancelamento e nova autorização',async t=>{
  const browser=await launch()
  const context=await browser.newContext({viewport:{width:320,height:570},isMobile:true,hasTouch:true,reducedMotion:'reduce',serviceWorkers:'block'})
  const unexpected=[]
  t.after(async()=>{await browser.close();assert.deepEqual(unexpected,[])})
  const modules=['core/rdap.js','ui/domain-review.js','core/domains.js','assets/psl/list.js','domain.css','style.css']
  const html='<meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="domain.css"><button id="start">Consultar domínio</button><dialog id="modal" aria-labelledby="title"><h2 id="title"></h2><div id="dialogBody"></div><div id="dialogActions"></div></dialog>'
  let loaded=false
  await context.route('**/*',route=>{
    const target=route.request().url()
    if(!loaded&&target===url)return route.fulfill({contentType:'text/html',body:html,headers:{
      'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'"
    }})
    if(!loaded&&modules.some(file=>url+file===target))return route.fulfill({path:fileURLToPath(new URL('../public/'+target.slice(url.length),import.meta.url))})
    unexpected.push('Requisição inesperada')
    return route.abort()
  })
  const page=await context.newPage()
  page.setDefaultTimeout(5000)
  for(const event of ['popup','download','websocket','pageerror'])page.on(event,()=>unexpected.push(event))
  await page.goto(url)
  await page.evaluate(async host=>{
    document.addEventListener('securitypolicyviolation',()=>{throw Error('Violação da CSP')})
    const {openDomainReview}=await import('./ui/domain-review.js')
    const dialog=document.querySelector('dialog')
    const body=document.getElementById('dialogBody')
    const actions=document.getElementById('dialogActions')
    dialog.onclose=()=>{body.replaceChildren();actions.replaceChildren()}
    window.copies=[]
    window.opens=[]
    window.open=(...args)=>{window.opens.push(args);return null}
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copies.push(text)}}})
    document.getElementById('start').onclick=()=>openDomainReview({host,modal(title){
      document.getElementById('title').textContent=title
      dialog.showModal()
      return {body,actions}
    }})
  },host)
  loaded=true
  await context.setOffline(true)
  await page.locator('#start').press('Enter')
  const dialog=page.locator('dialog'),demo=dialog.locator('.rdap-simulation')
  const select=dialog.getByRole('combobox'),consent=dialog.getByRole('checkbox')
  const submit=dialog.getByRole('button',{name:'Simular uma vez'})
  const focused=locator=>locator.evaluate(el=>el===document.activeElement)
  const fits=()=>dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)
  await demo.press('Enter')
  assert.ok(await fits())
  assert.match(await dialog.innerText(),/Simulação local · Registro RDAP fictício/)
  assert.equal(await dialog.locator('.domain-value').innerText(),domain)
  assert.ok(!(await dialog.innerHTML()).includes('conta-interna'))
  assert.ok(await submit.isDisabled())
  await consent.press('Space')
  assert.ok(await submit.isEnabled())
  await dialog.getByText('Cancelar e voltar').tap()
  assert.ok(await focused(demo))
  for(const [scenario,text] of [['quota',/Cota esgotada/],['registered',/18.04.2018/],['error',/inconclusiva/]]){
    await demo.tap()
    assert.equal(await consent.isChecked(),false)
    await consent.check()
    await select.selectOption('offline')
    assert.ok(await submit.isDisabled())
    await select.selectOption(scenario)
    await consent.press('Space')
    await submit.press('Enter')
    const status=dialog.getByRole('status')
    await status.waitFor()
    assert.ok(await focused(status))
    assert.match(await status.innerText(),text)
    assert.match(await status.innerText(),/Exemplo fictício.*Nenhuma consulta real/)
    assert.equal(await dialog.locator('input,select,a,iframe,[src],form').count(),0)
    assert.ok(await fits())
    await dialog.getByText('Voltar às opções').tap()
  }
  await demo.tap()
  await consent.check()
  await context.setOffline(false)
  await demo.waitFor()
  await demo.tap()
  assert.equal(await consent.isChecked(),false)
  await page.keyboard.press('Escape')
  await dialog.waitFor({state:'hidden'})
  assert.equal(page.url(),url)
  assert.deepEqual(await page.evaluate(()=>[window.copies,window.opens,localStorage.length,sessionStorage.length,document.cookie]),[[],[],0,0,''])
})
