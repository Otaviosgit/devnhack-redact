import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {basename,dirname,extname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {mkdirSync,mkdtempDisposableSync,realpathSync,readdirSync,readFileSync,writeFileSync} from 'node:fs'
import {assets,staticFiles} from '../resources.mjs'
import {buildStatic,preview} from '../static.mjs'
import {launch} from './browser.mjs'
import {channelPaths,firstCheck as checkedAt} from './channel-state.mjs'

const local=fileURLToPath(new URL('../.local',import.meta.url))
const feed='assets/rules/feed.json'
const pack='assets/rules/regras.json'
const resources=[...assets,'sw.js','LICENSE.txt',feed,pack].sort()
const mime={
  '.js':'text/javascript', '.html':'text/html', '.css':'text/css', '.svg':'image/svg+xml',
  '.txt':'text/plain', '.woff2':'font/woff2', '.wasm':'application/wasm', '.gz':'application/gzip', '.json':'application/json'
}

function build(t){
  mkdirSync(local,{recursive:true})
  assert.equal(realpathSync(local),local)
  const temp=mkdtempDisposableSync(join(local,'teste-estatico-'))
  assert.equal(dirname(realpathSync(temp.path)),local)
  t.after(()=>temp.remove())
  return buildStatic(basename(temp.path))
}

test('Site estático · só os recursos públicos, sem varredor nativo ou dados locais',async t=>{
  const folder=await build(t)
  const entries=readdirSync(folder,{recursive:true,withFileTypes:true}).filter(row=>row.isFile())
  const names=entries.map(row=>join(row.parentPath,row.name).slice(folder.length+1).replaceAll('\\','/')).sort()
  assert.deepEqual(names,resources)
  assert.deepEqual([...staticFiles].sort(),resources)
  assert.ok(!assets.includes(feed)&&!assets.includes(pack),'O canal não deve fazer parte do cache inicial')
  assert.ok(readFileSync(join(folder,feed)).length<=4096)
  for(const [name,src] of [[feed,'canal/manifest.json'],[pack,'canal/regras.json']]){
    assert.ok(readFileSync(join(folder,name)).equals(readFileSync(new URL('../'+src,import.meta.url))),name)
  }
  for(const name of assets.filter(name=>name.endsWith('.txt'))){
    assert.ok(readFileSync(join(folder,name)).equals(readFileSync(new URL('../public/'+name,import.meta.url))),name)
  }
  assert.deepEqual(readFileSync(join(folder,'LICENSE.txt')),readFileSync(new URL('../LICENSE',import.meta.url)))
  assert.ok(!names.some(path=>/^(?:\.local|local|proximas|iniciador|tests)\/|\.exe$|\.cvd$|\.mjs$/i.test(path)))
  const html=readFileSync(join(folder,'index.html'),'utf8')
  assert.match(html,/<meta name="redact-static" content="true">/)
  assert.match(html,/script-src 'self' 'wasm-unsafe-eval'/)
  assert.match(html,/connect-src 'none';/)
  assert.doesNotMatch(html,/['"]unsafe-eval['"]/)
  const worker=readFileSync(join(folder,'sw.js'),'utf8')
  assert.match(worker,/^const VERSION="[a-f0-9]{20}", FILES=/)
  const original=names.map(name=>readFileSync(join(folder,name)))
  assert.equal(await buildStatic(basename(folder)),folder)
  names.forEach((name,i)=>assert.ok(readFileSync(join(folder,name)).equals(original[i]),name))
  assert.equal(readFileSync(join(folder,'sw.js'),'utf8'),worker)
  const other=join(folder,'item-ficticio.txt')
  writeFileSync(other,'Preservar',{flag:'wx'})
  await assert.rejects(()=>buildStatic(basename(folder)),/itens inesperados/)
  assert.equal(readFileSync(other,'utf8'),'Preservar')
  await assert.rejects(()=>buildStatic('../teste'),/Destino/)
})

test('Prévia web · somente loopback e recursos públicos, sem API de leitura ou envio',async t=>{
  const server=preview(await build(t),0)
  await once(server,'listening')
  t.after(()=>server.close())
  assert.equal(server.address().address,'127.0.0.1')
  const origin='http://127.0.0.1:'+server.address().port
  const res=await fetch(origin)
  assert.match(res.headers.get('content-security-policy'),/connect-src 'none'/)
  assert.match(await res.text(),/redact-static/)
  assert.equal((await fetch(origin+'/local/antivirus')).status,404)
  assert.equal((await fetch(origin+'/index.html?teste')).status,404)
  const response=await fetch(origin+'/'+feed)
  assert.equal(response.status,200)
  assert.match(response.headers.get('content-type'),/^application\/json\b/)
  assert.equal(response.headers.get('set-cookie'),null)
  assert.equal((await fetch(origin+'/'+feed+'?teste')).status,404)
  const body=await fetch(origin+'/'+pack)
  assert.match(body.headers.get('content-type'),/^application\/json\b/)
  assert.ok(Buffer.from(await body.arrayBuffer()).equals(readFileSync(new URL('../canal/regras.json',import.meta.url))))
  assert.equal((await fetch(origin+'/canal/regras.json')).status,404)
  assert.equal((await fetch(origin+'/'+feed,{method:'POST'})).status,403)
  assert.equal((await fetch(origin,{method:'POST'})).status,403)
  const browser=await launch()
  t.after(()=>browser.close())
  const page=await browser.newPage()
  page.setDefaultTimeout(30000)
  await page.goto(origin+'/#downloads')
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
  const checked=await checkedAt(page,origin+'/')
  await page.context().setOffline(true)
  assert.equal((await page.reload()).fromServiceWorker(),true)
  await page.click('#yaraDemo')
  await page.waitForSelector('#yaraResult[data-state="complete"]')
  assert.match(await page.innerText('#alerts'),/Perfil com gerenciamento/)
  assert.ok(await page.isHidden('#clamControl'))
  assert.equal(await checkedAt(page,origin+'/'),checked)
})

test('Site estático · YARA-X no celular emulado após desligar o servidor, na raiz e em subpasta',async t=>{
  const folder=await build(t)
  const prefixes=['/devnhack-redact/','/']
  const issues=[],consulted=[]
  const server=createServer((req,res)=>{
    const base=prefixes.find(prefix=>req.url.startsWith(prefix))
    const name=base&&(req.url.slice(base.length)||'index.html')
    if(req.method!=='GET'||!resources.includes(name)){
      issues.push('Recurso não autorizado')
      res.writeHead(404).end()
      return
    }
    if(name===feed||name===pack){
      consulted.push(base+name)
      if(req.headers.cookie||req.headers.authorization||req.headers.referer||req.headers['content-length']||req.headers['transfer-encoding']){
        issues.push('Consulta de regras com corpo, credenciais ou referência de navegação')
      }
    }
    res.writeHead(200,{'Content-Type':mime[extname(name)]||'application/octet-stream','Cache-Control':'no-store'})
    res.end(readFileSync(join(folder,name)))
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  const shutdown=()=>{
    if(server.listening){
      server.close()
      server.closeAllConnections()
    }
  }
  t.after(shutdown)
  const browser=await launch()
  t.after(()=>browser.close())
  const context=await browser.newContext({
    locale:'pt-BR',isMobile:true,hasTouch:true,viewport:{width:390,height:844},
    reducedMotion:'reduce',acceptDownloads:false
  })
  // Cookies sintéticos de um contexto efêmero, válidos apenas na rota do feed.
  // Se a consulta usar credenciais, o próprio servidor do ensaio notará.
  await context.addCookies(prefixes.map(base=>({
    name:'ensaio-redact',value:'ficticio',httpOnly:true,domain:'127.0.0.1',path:base+feed
  })))
  for(const base of prefixes){
    const cookies=await context.cookies(origin+base+feed)
    assert.equal(cookies.filter(c=>c.name==='ensaio-redact').length,1)
  }
  const checked=new Map()
  const permitted=new Set(prefixes.flatMap(prefix=>['',...resources].map(name=>prefix+name)))
  context.on('request',req=>{
    const url=new URL(req.url())
    if(url.protocol==='data:'||(url.protocol==='blob:'&&url.origin===origin))return
    if(url.origin!==origin||url.search||req.method()!=='GET'||!permitted.has(url.pathname))issues.push('Pedido inesperado')
    if(url.pathname.endsWith('/'+feed)&&checked.has(url.pathname.slice(0,-feed.length)))issues.push('Consulta extra após a primeira carga')
  })
  const page=await context.newPage()
  page.on('pageerror',()=>issues.push('Erro no navegador'))
  page.setDefaultTimeout(30000)
  const cachesAndPaths=()=>page.evaluate(async()=>{
    const rows=[]
    for(const key of await caches.keys()){
      const cache=await caches.open(key)
      rows.push((await cache.keys()).map(req=>req.url).sort())
    }
    return rows.sort()
  })
  // Ative a raiz primeiro para comprovar que uma segunda instalação
  // controla sua própria rota mesmo com outro worker ativo na origem.
  for(const base of ['/','/devnhack-redact/']){
    const entry=origin+base
    await page.goto(entry+(base==='/'?'':'index.html')+'#downloads')
    await page.waitForSelector('#pickDownload')
    await page.waitForFunction(expected=>navigator.serviceWorker.controller?.scriptURL===expected,entry+'sw.js')
    assert.ok(await page.locator('#clamSettings').isHidden())
    checked.set(base,await checkedAt(page,entry))
  }
  assert.deepEqual(consulted,['/','/devnhack-redact/'].flatMap(base=>channelPaths.map(name=>base+name)))
  const expected=prefixes.flatMap(base=>[
    assets.map(file=>origin+base+(file==='index.html'?'':file)).sort(),[origin+base+feed]
  ]).sort()
  assert.deepEqual(await cachesAndPaths(),expected)
  // Feche a origem de verdade. O teste não pode depender de um proxy,
  // do cache HTTP ou de um recurso ainda acessível em loopback.
  shutdown()
  await context.setOffline(true)
  for(const base of prefixes){
    const response=await page.goto(origin+base+(base==='/'?'index.html':'')+'#downloads')
    assert.equal(response.fromServiceWorker(),true)
    await page.locator('#downloadDemo').tap()
    await page.waitForSelector('#digest')
    await page.waitForSelector('#yaraResult[data-state="complete"]')
    assert.match(await page.innerText('#yaraDetail'),/Nenhuma regra coincidiu/)
    assert.match(await page.innerText('#alerts'),/Extensão dupla/)
    assert.ok(await page.locator('#runClam').isHidden())
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.locator('#forgetResult').tap()
    // Palavras de um cabeçalho fictício. Não há script ou PDF executável.
    await page.setInputFiles('#candidate',{
      name:'amostra-offline.pdf',mimeType:'application/pdf',
      buffer:Buffer.from('%PDF-1.4\n/OpenAction /JavaScript\n%%EOF')
    })
    await page.waitForSelector('#yaraResult[data-state="complete"]')
    assert.match(await page.innerText('#yaraDetail'),/Uma regra coincidiu/)
    assert.match(await page.innerText('#alerts'),/Ação automática e script no PDF/)
    assert.ok(await page.locator('#runClam').isHidden())
    await page.locator('#forgetResult').tap()
    assert.equal(await checkedAt(page,origin+base),checked.get(base))
    assert.deepEqual(await cachesAndPaths(),expected)
    assert.deepEqual(await page.evaluate(async()=>[localStorage.length,sessionStorage.length,(await indexedDB.databases()).length,document.cookie]),[0,0,0,''])
  }
  assert.deepEqual(issues,[])
})

test('Pages · CSP no HTML, modo estrito persistente e isolamento do auxiliar de desktop',async t=>{
  const server=preview(await build(t),0,true)
  await once(server,'listening')
  t.after(()=>server.close())
  const prefix='/devnhack-redact/'
  const origin='http://127.0.0.1:'+server.address().port
  const entry=origin+prefix
  const browser=await launch()
  t.after(()=>browser.close())
  const page=await browser.newPage({locale:'pt-BR',viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  const requests=[]
  server.on('request',req=>requests.push(req.url))
  const response=await page.goto(entry+'#downloads')
  assert.equal(response.headers()['content-security-policy'],undefined)
  assert.equal(await page.getAttribute('meta[name=referrer]','content'),'no-referrer')
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
  await checkedAt(page,entry)
  await page.waitForSelector('#refreshRules:enabled')
  assert.equal(await page.evaluate(()=>navigator.serviceWorker.controller.scriptURL),entry+'sw.js')
  // A página nem sequer pode consultar a própria origem diretamente.
  const directive=await page.evaluate(async()=>{
    const event=new Promise(resolve=>addEventListener('securitypolicyviolation',e=>resolve(e.effectiveDirective),{once:true}))
    try{await fetch('./tentativa-de-conexao');return 'conexão permitida'}catch{return event}
  })
  assert.equal(directive,'connect-src')
  assert.ok(!requests.includes(prefix+'tentativa-de-conexao'))
  assert.ok(await page.isHidden('#clamControl'))
  assert.match(await page.textContent('#networkInfo'),/navegador ainda pode acessar o servidor/)
  await page.locator('#updateSettings > summary').tap()
  await page.locator('#strictRules').tap()
  await page.waitForSelector('#strictRules[aria-pressed=true]')
  await page.clock.setFixedTime(new Date(Date.now()+25*3600000))
  requests.length=0
  await page.reload()
  await page.locator('#updateSettings > summary').tap()
  await page.waitForSelector('#strictRules[aria-pressed=true]')
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await page.locator('#yaraDemo').tap()
  await page.waitForSelector('#yaraResult[data-state=complete]')
  assert.match(await page.innerText('#alerts'),/Perfil com gerenciamento/)
  assert.equal(await page.isVisible('#refreshRules'),false)
  assert.deepEqual(requests.filter(path=>path!==prefix+'sw.js'),[])
  for(const name of ['','local/scan','canal/manifest.json','devnhack-redact/local/status','devnhack-redact/'+feed+'?teste']){
    assert.equal((await fetch(origin+'/'+name)).status,404)
  }
})
