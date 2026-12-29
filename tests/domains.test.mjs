import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {ICANN,PRIVATE} from '../public/assets/psl/list.js'
import {domainInfo} from '../public/core/domains.js'
import {inspectLink} from '../public/core/link-review.js'
import {launch,url} from './browser.mjs'

test('PSL local com as duas seções, regras exatas, curingas, exceções e IDNA',()=>{
  assert.equal(ICANN.split('\n').length,6953)
  assert.equal(PRIVATE.split('\n').length,3684)
  for(const [host,domain,suffix] of [
    ['pasta.ENTREGA-ficticia.com.br.','entrega-ficticia.com.br','com.br'],
    ['painel.cadastro-ficticio.co.uk','cadastro-ficticio.co.uk','co.uk'],
    ['painel.loja.b.ck','loja.b.ck','b.ck'],
    ['painel.www.ck','www.ck','ck'],
    ['a.b.city.kawasaki.jp','city.kawasaki.jp','kawasaki.jp'],
    ['painel.食狮.公司.cn','xn--85x722f.xn--55qx5d.cn','xn--55qx5d.cn']
  ]){
    const normalized=inspectLink('https://'+host+'/pasta').host
    assert.deepEqual(domainInfo(normalized),{host:normalized.replace(/\.$/,''),domain,suffix,privateSuffix:false,allowed:true,reason:''})
  }
})

test('PSL privada mostra o domínio da conta, mas bloqueia a cópia para o portal',()=>{
  for(const [host,domain,suffix] of [
    ['loja.conta-ficticia.github.io','conta-ficticia.github.io','github.io'],
    ['site.conta-ficticia.pages.dev','conta-ficticia.pages.dev','pages.dev'],
    ['conta-ficticia.blogspot.com','conta-ficticia.blogspot.com','blogspot.com'],
    ['loja.conta-ficticia.zona.compute.amazonaws.com','conta-ficticia.zona.compute.amazonaws.com','zona.compute.amazonaws.com']
  ]){
    const info=domainInfo(host)
    assert.equal(info.domain,domain)
    assert.equal(info.suffix,suffix)
    assert.equal(info.privateSuffix,true)
    assert.equal(info.allowed,false)
    assert.match(info.reason,/conta/)
  }
})

test('Bloqueio conservador de IP, nomes locais, reservados, ambíguos e entradas que não sejam hosts',t=>{
  const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('Acesso inesperado')})
  for(const host of [
    '127.1','0.0.0.0','0x7f000001','2130706433','192.168.0.3','192.0.2.7','[2001:db8::1]','[::1]','[::ffff:127.0.0.1]',
    'localhost','nome.localhost','nome.local','x.intranet','x.home.arpa','x.internal','x.onion','x.example','x.test',
    'x.example.net','example.com','example.org','x.invalid','x.alt','com','co.uk','escola.sch.uk','github.io',
    '192-168-0-1.sslip.io','127.0.0.1.nip.io','localtest.me','a'.repeat(32)+'.com','a'.repeat(64)+'.com',
    'a.-b.com','a..com','nome.com..','http://nome.com','x@nome.com','nome.com:443','nome.com?token=ab',
    'nome.com#foo','nome.com/abc','nome.com\\abc','nome.com\n','nome_.com','xn--.com','<img>','',null,19,{}
  ]){
    const info=domainInfo(host)
    assert.equal(info.allowed,false)
    assert.ok(info.reason)
  }
  assert.equal(fetch.mock.callCount(),0)
})

// O navegador recebe somente os módulos e estilos locais deste diálogo.
// Nenhum servidor, portal, destino ou área de transferência real é usado.
const sample='https://usuario:senha@conta-interna.entrega-ficticia.com.br:8181/arquivo?token=secreto#marcador'
async function fixture(t,{address=sample,external=false}={}){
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
  await page.evaluate(async({host,external})=>{
    document.addEventListener('securitypolicyviolation',()=>{throw Error('Violação da CSP')})
    const {openDomainReview}=await import('./ui/domain-review.js')
    const dialog=document.querySelector('dialog')
    const body=document.getElementById('dialogBody')
    const actions=document.getElementById('dialogActions')
    dialog.onclose=()=>{body.replaceChildren();actions.replaceChildren()}
    window.copies=[]
    window.opens=[]
    window.open=(...args)=>{window.opens.push(args);return null}
    window.policy=external
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copies.push(text)}}})
    document.getElementById('start').onclick=()=>openDomainReview({host,canLeave:external?()=>window.policy:undefined,modal(title){
      document.getElementById('title').textContent=title
      dialog.showModal()
      return {body,actions}
    }})
  },{host:inspectLink(address).host,external})
  loaded=true
  return page
}

test('Consentimento por portal, apenas domínio, foco, tela de 320 px e nenhuma navegação ou envio',async t=>{
  const page=await fixture(t)
  await page.locator('#start').press('Enter')
  const modal=page.locator('#modal')
  const consent=modal.getByRole('checkbox')
  const copy=modal.getByRole('button',{name:'Copiar domínio'})
  const option=modal.locator('.domain-option')
  const fits=()=>modal.evaluate(el=>el.scrollWidth<=el.clientWidth)
  assert.ok(await fits())
  assert.equal(await modal.locator('.domain-value').innerText(),'entrega-ficticia.com.br')
  assert.equal(await copy.count(),0)
  await option.first().press('Enter')
  assert.ok(await fits())
  assert.equal(await modal.locator('code').innerText(),'https://lookup.icann.org/en')
  assert.equal(await modal.getByRole('button',{name:'Abrir portal vazio'}).count(),0)
  await consent.press('Space')
  assert.ok(await copy.isEnabled())
  await modal.getByText('Trocar de portal').tap()
  assert.ok(await option.first().evaluate(el=>document.activeElement===el))
  await option.last().tap()
  assert.ok(await fits())
  assert.equal(await modal.locator('code').innerText(),'https://transparencyreport.google.com/safe-browsing/search')
  assert.ok(await copy.isDisabled())
  assert.equal(await consent.isChecked(),false)
  assert.doesNotMatch(await modal.innerHTML(),/usuario|senha|conta-interna|8181|arquivo|secreto|marcador/)
  assert.deepEqual(await page.evaluate(()=>window.copies),[])
  await consent.check()
  await copy.tap()
  assert.match(await modal.getByRole('status').innerText(),/Domínio copiado/)
  assert.deepEqual(await page.evaluate(()=>window.copies),['entrega-ficticia.com.br'])
  assert.deepEqual(await page.evaluate(()=>window.opens),[])
  assert.ok(await copy.isDisabled())
  assert.equal(await modal.locator('a,iframe,form,[href],[src]').count(),0)
  await page.keyboard.press('Escape')
  await page.locator('.domain-review').waitFor({state:'detached'})
  assert.equal(await page.evaluate(()=>document.activeElement.id),'start')
  assert.equal(page.url(),url)
  assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length,document.cookie]),[0,0,''])
})

test('Queda de rede cancela a permissão e falha de cópia não simula resultado',async t=>{
  const page=await fixture(t)
  await page.locator('#start').tap()
  const modal=page.locator('#modal')
  const consent=modal.getByRole('checkbox')
  const copy=modal.getByRole('button',{name:'Copiar domínio'})
  const option=modal.locator('.domain-option')
  await option.first().tap()
  await consent.check()
  await page.context().setOffline(true)
  await modal.getByText(/Navegador offline/).waitFor()
  assert.equal(await modal.locator('a,code,input,.domain-option,.primary').count(),0)
  await page.context().setOffline(false)
  await option.first().tap()
  assert.ok(await copy.isDisabled())
  await page.evaluate(()=>{navigator.clipboard.writeText=async()=>{throw Error('Indisponível')}})
  await consent.check()
  await copy.tap()
  assert.match(await modal.getByRole('status').innerText(),/cópia falhou/)
  assert.deepEqual(await page.evaluate(()=>window.copies),[])
})

test('Abertura opcional pede consentimento por clique e revalida a política, sem parâmetros nem referrer',async t=>{
  const page=await fixture(t,{external:true})
  const modal=page.locator('#modal')
  const allowOpen=modal.getByRole('checkbox',{name:/Autorizo abrir/})
  const allowCopy=modal.getByRole('checkbox',{name:/Confirmo/})
  const open=modal.getByRole('button',{name:'Abrir portal vazio'})
  const copy=modal.getByRole('button',{name:'Copiar domínio'})
  await page.locator('#start').press('Enter')
  await modal.locator('.domain-option').first().tap()
  assert.ok(await open.isDisabled())
  await allowCopy.check()
  assert.ok(await open.isDisabled())
  await allowOpen.check()
  assert.deepEqual(await page.evaluate(()=>window.opens),[])
  assert.ok(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth))
  await open.tap()
  assert.ok(await open.isDisabled())
  assert.equal(await allowOpen.isChecked(),false)
  assert.ok(await copy.isEnabled())
  assert.deepEqual(await page.evaluate(()=>window.copies),[])
  await copy.tap()
  assert.deepEqual(await page.evaluate(()=>window.copies),['entrega-ficticia.com.br'])
  await modal.getByText('Trocar de portal').tap()
  await modal.locator('.domain-option').last().tap()
  assert.ok(await open.isDisabled())
  assert.ok(await copy.isDisabled())
  await allowOpen.check()
  await open.press('Enter')
  await allowOpen.check()
  await page.evaluate(()=>{window.policy=false})
  await open.tap()
  assert.match(await modal.innerText(),/abertura externa está indisponível/)
  assert.equal(await modal.locator('a,[href],[src]').count(),0)
  assert.deepEqual(await page.evaluate(()=>window.opens),[
    ['https://lookup.icann.org/en','_blank','noopener,noreferrer'],
    ['https://transparencyreport.google.com/safe-browsing/search','_blank','noopener,noreferrer']
  ])
})

test('Não oferece a abertura se o domínio do portal coincide com o analisado ou se o navegador fica offline',async t=>{
  const page=await fixture(t,{external:true,address:'https://ficticio.icann.org/teste-sintetico'})
  await page.locator('#start').press('Enter')
  const modal=page.locator('#modal')
  const open=modal.getByRole('button',{name:'Abrir portal vazio'})
  await modal.locator('.domain-option').first().tap()
  assert.equal(await open.count(),0)
  await modal.getByText('Trocar de portal').tap()
  await modal.locator('.domain-option').last().tap()
  assert.ok(await open.isDisabled())
  await modal.getByRole('checkbox',{name:/Autorizo abrir/}).check()
  await page.context().setOffline(true)
  await modal.getByText(/Navegador offline/).waitFor()
  assert.equal(await open.count(),0)
  // Mesmo que o HTML portátil seja aberto por HTTP, não oferecer saída direta.
  await page.evaluate(()=>{const licenses=document.createElement('template');licenses.id='licencas';document.body.append(licenses)})
  await page.context().setOffline(false)
  await modal.locator('.domain-option').last().tap()
  assert.equal(await open.count(),0)
  assert.equal(await modal.locator('a,[href],[src]').count(),0)
  assert.deepEqual(await page.evaluate(()=>window.opens),[])
})
