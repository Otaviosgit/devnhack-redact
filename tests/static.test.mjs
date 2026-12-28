import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {basename,dirname,extname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {mkdirSync,mkdtempDisposableSync,realpathSync,readdirSync,readFileSync,writeFileSync} from 'node:fs'
import {assets} from '../resources.mjs'
import {buildStatic,preview} from '../static.mjs'
import {launch} from './browser.mjs'

const local=fileURLToPath(new URL('../.local',import.meta.url))
const feed='assets/rules/feed.json'
const resources=[...assets,'sw.js','LICENSE.txt',feed].sort()
const mime={
  '.js':'text/javascript', '.html':'text/html', '.css':'text/css', '.svg':'image/svg+xml',
  '.txt':'text/plain', '.woff2':'font/woff2', '.wasm':'application/wasm', '.gz':'application/gzip', '.json':'application/json'
}

// Uma primeira consulta bem-sucedida armazena apenas o horário de conferência.
// Não abra o cache antes de ele existir. O teste não deve fabricá-lo.
async function checkedAt(page,entry){
  const key='redact-rules-v1:'+encodeURIComponent(new URL(entry).pathname)
  const address=entry+feed
  await page.waitForFunction(async({key,address})=>{
    if(!await caches.has(key))return false
    return !!await (await caches.open(key)).match(address)
  },{key,address})
  const {valid,checked}=await page.evaluate(async({key,address})=>{
    const cache=await caches.open(key)
    const keys=await cache.keys()
    const state=await (await cache.match(address)).json()
    return {
      valid:keys.length===1&&keys[0].url===address&&keys[0].method==='GET'&&
        Object.keys(state).sort().join(',')==='checked,pack,previous'&&state.pack===null&&state.previous===null,
      checked:state.checked
    }
  },{key,address})
  assert.ok(valid,'Cache técnico com conteúdo fora do esquema de primeira utilização')
  assert.ok(Number.isSafeInteger(checked)&&checked>0&&checked<=Date.now())
  return checked
}

function build(t){
  mkdirSync(local,{recursive:true})
  assert.equal(realpathSync(local),local)
  const temp=mkdtempDisposableSync(join(local,'teste-estatico-'))
  assert.equal(dirname(realpathSync(temp.path)),local)
  t.after(()=>temp.remove())
  return buildStatic(basename(temp.path))
}

test('Site estático · só os recursos públicos, sem varredor nativo ou dados locais',t=>{
  const folder=build(t)
  const entries=readdirSync(folder,{recursive:true,withFileTypes:true}).filter(row=>row.isFile())
  const names=entries.map(row=>join(row.parentPath,row.name).slice(folder.length+1).replaceAll('\\','/')).sort()
  assert.deepEqual(names,resources)
  assert.ok(!assets.includes(feed),'O feed não deve fazer parte do cache inicial')
  assert.deepEqual(readFileSync(join(folder,feed)),readFileSync(new URL('../public/'+feed,import.meta.url)))
  assert.deepEqual(readFileSync(join(folder,'LICENSE.txt')),readFileSync(new URL('../LICENSE',import.meta.url)))
  assert.ok(!names.some(path=>/^(?:\.local|local|proximas|iniciador|tests)\/|\.exe$|\.cvd$|\.mjs$/i.test(path)))
  const html=readFileSync(join(folder,'index.html'),'utf8')
  assert.match(html,/<meta name="redact-static" content="true">/)
  assert.match(html,/script-src 'self' 'wasm-unsafe-eval'/)
  assert.match(html,/connect-src 'none';/)
  assert.doesNotMatch(html,/['"]unsafe-eval['"]/)
  const worker=readFileSync(join(folder,'sw.js'),'utf8')
  assert.match(worker,/^const VERSION="[a-f0-9]{20}", FILES=/)
  assert.equal(buildStatic(basename(folder)),folder)
  assert.equal(readFileSync(join(folder,'sw.js'),'utf8'),worker)
  const other=join(folder,'item-ficticio.txt')
  writeFileSync(other,'Preservar',{flag:'wx'})
  assert.throws(()=>buildStatic(basename(folder)),/itens inesperados/)
  assert.equal(readFileSync(other,'utf8'),'Preservar')
  assert.throws(()=>buildStatic('../teste'),/Destino/)
})

test('Prévia web · somente loopback e recursos públicos, sem API de leitura ou envio',async t=>{
  const server=preview(build(t),0)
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
  const folder=build(t)
  const prefixes=['/apps/redact/','/']
  const issues=[],consulted=[]
  const server=createServer((req,res)=>{
    const base=prefixes.find(prefix=>req.url.startsWith(prefix))
    const name=base&&(req.url.slice(base.length)||'index.html')
    if(req.method!=='GET'||!resources.includes(name)){
      issues.push('Recurso não autorizado')
      res.writeHead(404).end()
      return
    }
    if(name===feed){
      consulted.push(base)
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
  for(const base of ['/','/apps/redact/']){
    const entry=origin+base
    await page.goto(entry+(base==='/'?'':'index.html')+'#downloads')
    await page.waitForSelector('#pickDownload')
    await page.waitForFunction(expected=>navigator.serviceWorker.controller?.scriptURL===expected,entry+'sw.js')
    assert.ok(await page.locator('#clamSettings').isHidden())
    checked.set(base,await checkedAt(page,entry))
  }
  assert.deepEqual(consulted,['/','/apps/redact/'])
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
