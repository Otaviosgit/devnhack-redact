// Canal inteiramente efêmero. Usa apenas o catálogo público da distribuição.
// O par de chaves é gerado em memória e descartado com este processo.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,generateKeyPairSync} from 'node:crypto'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {basename,dirname,extname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {mkdirSync,mkdtempDisposableSync,realpathSync,readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {assets} from '../resources.mjs'
import {buildStatic} from '../static.mjs'
import {initialPack} from '../public/assets/rules/initial.js'
import {ownRules} from '../public/core/catalog.js'
import {publicText,makePack} from '../regras/atualizar.mjs'
import {launch} from './browser.mjs'

const base='/devnhack-redact/',other='/outra-copia/'
const feed='assets/rules/feed.json',rules='assets/rules/regras.json'
const marker='ENSAIO-LOCAL-DO-CANAL-MARCADOR-FICTICIO-9173'
const filename='amostra-privada-ficticia-098.txt'
const sample=Buffer.from('Exemplo privado 019. '+marker)
const digest=createHash('sha256').update(sample).digest('hex')
const id='Ensaio_Inerte_Do_Canal'
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.txt':'text/plain',
  '.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'}

function signedTestData(){
  const {privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
  const catalog=JSON.parse(gunzipSync(Buffer.from(initialPack.payload,'base64')))
  // Reproduz o formato da edição 5, sem o campo opcional appVersion.
  const first=makePack(catalog,privateKey,5)
  const seed='export const pinnedKey='+JSON.stringify(publicText(privateKey))+
    '\nexport const initialPack='+JSON.stringify(first)+'\n'
  // Somente o catálogo deste teste recebe uma regra sintética. O campo origin
  // identifica o formato de importação, e o título explicita a origem fictícia.
  function next(serial,pattern,title){
    const source='rule '+id+' {\n  strings:\n    $ensaio = "'+pattern+
      '"\n  condition:\n    $ensaio\n}\n'
    const rules=[...catalog.rules,{id,title,category:'pua',origin:'ReversingLabs',path:'ensaio-inerte.yar',
      mode:'essential',author:'Teste local',modified:'',source,imports:[]}]
    return makePack({...catalog,rules},privateKey,serial,{appVersion:'0.7.0'})
  }
  const second=next(6,marker,'Sentinela fictícia seis')
  // Esta correspondência extra no perfil de demonstração deve reprovar o
  // ensaio de ativação, ainda que a assinatura do pacote seja autêntica.
  const rejected=next(7,'<key>PayloadType</key>','Sentinela fictícia de controle negativo')
  const third=next(8,marker,'Sentinela fictícia oito')
  return {seed,first,rejected,second,third}
}

function manifest({payload,...header}){
  assert.ok(payload&&Buffer.byteLength(JSON.stringify(header))<=4096)
  return header
}

async function temporarySite(t){
  const local=fileURLToPath(new URL('../.local',import.meta.url))
  mkdirSync(local,{recursive:true})
  assert.equal(realpathSync(local),local)
  const temp=mkdtempDisposableSync(join(local,'teste-estatico-'))
  assert.equal(dirname(realpathSync(temp.path)),local)
  t.after(()=>temp.remove())
  const folder=await buildStatic(basename(temp.path))
  return new Map([...assets,'sw.js','LICENSE.txt'].map(name=>[name,readFileSync(join(folder,name))]))
}

test('Web em subpasta · manifesto, atualização assinada, ensaio Wasm, isolamento e recuperação offline', {timeout:240000}, async t=>{
  const {seed,first,rejected,second,third}=signedTestData()
  const site=await temporarySite(t)
  site.set('assets/rules/initial.js',Buffer.from(seed))
  const prefixes=[base,other]
  const calls=[],unexpected=[]
  let header={...manifest(second),serial:9} // Campo assinado adulterado.
  let packet=second
  let pauseManifest
  let requests=0
  const server=createServer((req,res)=>{
    requests++
    const prefix=prefixes.find(p=>req.url.startsWith(p))
    const path=prefix&&(req.url.slice(prefix.length)||'index.html')
    const channel=path===feed||path===rules
    if(req.method!=='GET'||(!channel&&!site.has(path))){
      unexpected.push('Recurso ou método não autorizado')
      return res.writeHead(404).end()
    }
    if([filename,marker,digest].some(s=>JSON.stringify(req.headers).includes(s)))unexpected.push('Dado privado em cabeçalho')
    if(channel){
      calls.push(req.url)
      if(req.headers.cookie||req.headers.authorization||req.headers.referer||
        req.headers['content-length']||req.headers['transfer-encoding'])unexpected.push('Dados extras no canal')
    }
    // Hospedagem estática simples, sem CSP, política de cache ou API no servidor.
    res.writeHead(200,{'Content-Type':mime[extname(path)]})
    if(path===feed&&pauseManifest){
      res.write('{')
      pauseManifest(res)
      return
    }
    res.end(channel?JSON.stringify(path===feed?header:packet):site.get(path))
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const shutdown=()=>{
    if(!server.listening)return
    server.close()
    server.closeAllConnections()
  }
  t.after(shutdown)
  const origin='http://127.0.0.1:'+server.address().port
  const browser=await launch()
  t.after(()=>browser.close())
  const context=await browser.newContext({locale:'pt-BR',reducedMotion:'reduce'})
  // Só as duas rotas do canal recebem cookies sintéticos. A consulta precisa
  // omitir credenciais tanto no manifesto como no download completo.
  const endpoints=prefixes.flatMap(prefix=>[prefix+feed,prefix+rules])
  await context.addCookies(endpoints.map(path=>({
    name:'ensaio',value:'ficticio',domain:'127.0.0.1',path,httpOnly:true
  })))
  for(const path of endpoints)assert.equal((await context.cookies(origin+path)).length,1)
  const permitted=new Set(prefixes.flatMap(prefix=>['',...site.keys(),feed,rules].map(name=>prefix+name)))
  context.on('request',r=>{
    const u=new URL(r.url())
    if(u.protocol==='data:'||u.protocol==='blob:'&&u.origin===origin)return
    if(u.origin!==origin||r.method()!=='GET'||u.search||!permitted.has(u.pathname))unexpected.push('Requisição inesperada')
  })
  await context.routeWebSocket('**/*',socket=>{unexpected.push('WebSocket');return socket.close()})
  await context.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin===origin||url.protocol==='data:')return route.continue()
    unexpected.push('Destino externo bloqueado')
    return route.abort()
  })
  const page=await context.newPage()
  page.on('pageerror',()=>unexpected.push('Erro na página'))
  page.setDefaultTimeout(60000)
  const details=()=>page.evaluate(async feed=>{
    const name='redact-rules-v1:'+encodeURIComponent(new URL('./',location.href).pathname)
    if(!await caches.has(name))return null
    const cache=await caches.open(name)
    const response=await cache.match(feed)
    if(!response)return null
    const state=await response.json()
    return {hash:state.pack?.sha256,serial:state.pack?.serial,previous:state.previous?.serial??null,checked:state.checked}
  },feed)
  const active=async(pack,...paths)=>{
    await page.locator('#ruleSignature').filter({hasText:'nº '+pack.serial}).waitFor()
    assert.equal(await page.innerText('#catalogCount'),(ownRules.length+pack.count).toLocaleString('pt-BR'))
    const prefix=new URL('./',page.url()).pathname
    assert.deepEqual(calls.splice(0),paths.map(path=>prefix+path))
  }
  const notice=async text=>{
    await page.locator('#ruleNotice').filter({hasText:text}).waitFor()
    await page.waitForFunction(()=>document.querySelector('#refreshRules').getAttribute('aria-busy')==='false')
  }
  const exercise=async title=>{
    const before=requests
    await page.setInputFiles('#candidate',{name:filename,mimeType:'text/plain',buffer:sample})
    await page.waitForSelector('#yaraResult[data-state="complete"]')
    const text=await page.innerText('#alerts')
    assert.equal(await page.innerText('#digest'),digest)
    assert.ok(text.includes(title)&&text.includes(id),'Sentinela ativa ausente')
    assert.ok(!text.includes(marker),'Conteúdo privado no relatório')
    await page.click('#forgetResult')
    assert.equal(requests,before,'A análise não pode consultar a rede')
  }

  // A primeira consulta automática recusa o manifesto adulterado antes de
  // buscar o pacote. A edição embarcada e a ausência de cache são preservadas.
  const entry=origin+base+'#downloads'
  const response=await page.goto(entry)
  assert.equal(response.headers()['content-security-policy'],undefined)
  assert.match(await page.getAttribute('meta[http-equiv="Content-Security-Policy"]','content'),/connect-src 'none'/)
  await notice(/Atualização recusada/)
  await active(first,feed)
  assert.equal(await details(),null)

  // Migração manual da edição 5. A análise usa a nova regra no mesmo worker
  // local do produto e não pode transmitir conteúdo, nome nem SHA-256.
  header=manifest(second)
  await page.click('#refreshRules')
  await notice(/Nova base verificada/)
  await active(second,feed,rules)
  const installed=await details()
  // Inicie uma consulta e interrompa o envio no primeiro byte. A escolha
  // do arquivo deve cancelar o GET sem completar a leitura nem pedir o pacote.
  const pending=new Promise(resolve=>{pauseManifest=resolve})
  await page.click('#refreshRules')
  const transfer=await pending
  pauseManifest=null
  await exercise('Sentinela fictícia seis')
  await notice(/Atualização adiada durante a análise/)
  assert.ok(transfer.destroyed,'O worker deve interromper a leitura do manifesto')
  await active(second,feed)
  assert.deepEqual(await details(),installed)
  await page.reload()
  await page.waitForSelector('#refreshRules:enabled')
  await active(second)
  await page.click('#refreshRules')
  await notice(/Nenhuma atualização disponível/)
  await active(second,feed)
  const saved=await details()
  assert.ok(saved.checked>0&&saved.hash===second.sha256&&saved.serial===6&&saved.previous===null)

  const refuse=async(offer,body)=>{
    header=offer
    packet=body
    await page.click('#refreshRules')
    await notice(/Atualização recusada/)
    await active(second,...(body?[feed,rules]:[feed]))
    assert.deepEqual(await details(),saved)
  }
  await refuse(manifest(first))
  await refuse({...manifest(third),appVersion:'0.7.1'})
  // Ambos autênticos, mas o pacote mudou entre as leituras. A edição 8
  // seria válida se viesse acompanhada do respectivo manifesto.
  await refuse(manifest(rejected),third)
  await refuse(manifest(third),{...third,payload:third.payload.slice(0,-8)})
  await refuse(manifest(rejected),rejected)

  // Avance apenas o relógio de teste para verificar a janela diária.
  header=manifest(third)
  packet=third
  await page.clock.setFixedTime(new Date(saved.checked+23*60*60*1000))
  await page.reload()
  await page.waitForSelector('#refreshRules:enabled')
  await active(second)
  const stale=await context.newPage()
  await stale.goto(entry)
  await stale.locator('#ruleSignature').filter({hasText:'nº 6'}).waitFor()
  await page.bringToFront()
  await page.clock.setFixedTime(new Date(saved.checked+25*60*60*1000))
  await page.reload()
  await notice(/Nova base verificada/)
  await active(third,feed,rules)
  const upgraded=await details()
  assert.ok(upgraded.checked>saved.checked&&upgraded.hash===third.sha256&&upgraded.previous===6)

  // Outra instalação na mesma origem parte da edição 5 e faz a migração
  // automática para 6. Não deve herdar o horário nem a edição 8 da primeira.
  header=manifest(second)
  packet=second
  // A aba que ficou com a 6 recebe uma resposta atrasada da própria 6.
  // A escrita concorrente precisa preservar a 8 e sua cópia de recuperação.
  await stale.click('#refreshRules')
  await stale.locator('#ruleNotice').filter({hasText:'Outra aba atualizou'}).waitFor()
  await stale.close()
  await page.bringToFront()
  await active(third,feed)
  assert.deepEqual(await details(),upgraded)
  const sibling=origin+other+'index.html#downloads'
  await page.goto(sibling)
  await page.waitForFunction(()=>!document.hidden&&!!navigator.serviceWorker.controller)
  await page.locator('#ruleNotice').filter({hasText:/Nova base verificada|recusada|Outra aba|cancelada|indisponível/}).waitFor()
  assert.match(await page.innerText('#ruleNotice'),/Nova base verificada/)
  await active(second,feed,rules)
  const isolated=await details()
  assert.equal(isolated.serial,6)
  assert.equal(isolated.previous,null)
  const cached=await page.evaluate(async()=>{
    const rows=[]
    for(const key of await caches.keys()){
      const cache=await caches.open(key)
      rows.push((await cache.keys()).map(r=>r.url).sort())
    }
    return rows.sort()
  })
  assert.deepEqual(cached,prefixes.flatMap(prefix=>[
    assets.map(file=>origin+prefix+(file==='index.html'?'':file)).sort(),[origin+prefix+feed]
  ]).sort())
  shutdown()
  await context.setOffline(true)
  assert.equal((await page.goto(entry)).fromServiceWorker(),true)
  await active(third)
  await exercise('Sentinela fictícia oito')
  assert.deepEqual(await details(),upgraded)

  // Danifique só a cópia recente do perfil efêmero. Ainda sem servidor,
  // o aplicativo precisa autenticar e usar o pacote anterior.
  await page.evaluate(async address=>{
    const cache=await caches.open('redact-rules-v1:'+encodeURIComponent(location.pathname))
    const state=await (await cache.match(address)).json()
    state.pack.signature='AA=='
    await cache.put(address,new Response(JSON.stringify(state),{headers:{'Content-Type':'application/json'}}))
  },origin+base+feed)
  assert.equal((await page.reload()).fromServiceWorker(),true)
  await notice(/cache inválida/)
  await active(second)
  await exercise('Sentinela fictícia seis')
  assert.equal((await page.goto(sibling)).fromServiceWorker(),true)
  await active(second)
  assert.deepEqual(await details(),isolated)
  assert.deepEqual(unexpected,[])
})
