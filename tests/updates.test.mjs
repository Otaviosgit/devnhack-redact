// Canal inteiramente efêmero. Usa apenas o catálogo público da distribuição.
// O par de chaves é gerado em memória e descartado com este processo.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync} from 'node:crypto'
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

const feed='/assets/rules/feed.json'
const marker='ENSAIO-LOCAL-DO-CANAL-MARCADOR-FICTICIO-9173'
const id='Ensaio_Inerte_Do_Canal'
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.txt':'text/plain',
  '.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'}

function signedTestData(){
  const {privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
  const catalog=JSON.parse(gunzipSync(Buffer.from(initialPack.payload,'base64')))
  const first=makePack(catalog,privateKey,1)
  const seed='export const pinnedKey='+JSON.stringify(publicText(privateKey))+
    '\nexport const initialPack='+JSON.stringify(first)+'\n'
  // Somente o catálogo deste teste recebe uma regra sintética. O campo origin
  // identifica o formato de importação, e o título explicita a origem fictícia.
  function next(serial,pattern,title){
    const source='rule '+id+' {\n  strings:\n    $ensaio = "'+pattern+
      '"\n  condition:\n    $ensaio\n}\n'
    const rules=[...catalog.rules,{id,title,category:'pua',origin:'ReversingLabs',path:'ensaio-inerte.yar',
      mode:'essential',author:'Teste local',modified:'',source,imports:[]}]
    return makePack({...catalog,rules},privateKey,serial)
  }
  // Esta correspondência extra no perfil de demonstração deve reprovar o
  // ensaio de ativação, ainda que a assinatura do pacote seja autêntica.
  const rejected=next(2,'<key>PayloadType</key>','Sentinela fictícia de controle negativo')
  const second=next(2,marker,'Sentinela fictícia dois')
  const third=next(3,marker,'Sentinela fictícia três')
  return {seed,first,rejected,second,third}
}

function temporarySite(t){
  const local=fileURLToPath(new URL('../.local',import.meta.url))
  mkdirSync(local,{recursive:true})
  assert.equal(realpathSync(local),local)
  const temp=mkdtempDisposableSync(join(local,'teste-estatico-'))
  assert.equal(dirname(realpathSync(temp.path)),local)
  t.after(()=>temp.remove())
  const folder=buildStatic(basename(temp.path))
  return new Map([...assets,'sw.js','LICENSE.txt'].map(name=>['/'+name,readFileSync(join(folder,name))]))
}

test('Atualização de regras · assinatura, ensaio no Wasm, consulta diária, replay e recuperação offline', {timeout:200000}, async t=>{
  const {seed,first,rejected,second,third}=signedTestData()
  const site=temporarySite(t)
  site.set('/assets/rules/initial.js',Buffer.from(seed))
  let offer={...second,serial:8} // Alteração de um campo assinado.
  let requests=0
  const unexpected=[]
  const server=createServer((req,res)=>{
    const path=req.url==='/'?'/index.html':req.url
    if(req.method!=='GET'||(path!==feed&&!site.has(path))){
      unexpected.push('Recurso ou método não autorizado')
      return res.writeHead(404).end()
    }
    if(path===feed){
      requests++
      if(req.headers.cookie||req.headers.authorization||req.headers.referer||
        req.headers['content-length']||req.headers['transfer-encoding'])unexpected.push('Dados extras no canal')
    }
    res.writeHead(200,{'Content-Type':mime[extname(path)],'Cache-Control':'no-store'})
    res.end(path===feed?JSON.stringify(offer):site.get(path))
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
  context.on('request',r=>{
    const u=new URL(r.url())
    if(u.origin!==origin||r.method()!=='GET'||u.search||
      (u.protocol!=='blob:'&&u.pathname!=='/'&&u.pathname!==feed&&!site.has(u.pathname)))unexpected.push('Requisição inesperada')
  })
  const page=await context.newPage()
  page.on('pageerror',()=>unexpected.push('Erro na página'))
  page.setDefaultTimeout(60000)
  const details=()=>page.evaluate(async address=>{
    const name='redact-rules-v1:'+encodeURIComponent('/')
    if(!await caches.has(name))return null
    const cache=await caches.open(name)
    const response=await cache.match(address)
    if(!response)return null
    const state=await response.json()
    return {hash:state.pack?.sha256,serial:state.pack?.serial,previous:state.previous?.serial??null,checked:state.checked}
  },origin+feed)
  const active=async(pack,total)=>{
    await page.locator('#ruleSignature').filter({hasText:'nº '+pack.serial}).waitFor()
    assert.equal(await page.innerText('#catalogCount'),(ownRules.length+pack.count).toLocaleString('pt-BR'))
    assert.equal(requests,total)
  }
  const notice=async text=>{
    await page.locator('#ruleNotice').filter({hasText:text}).waitFor()
    await page.waitForFunction(()=>document.querySelector('#refreshRules').getAttribute('aria-busy')==='false')
  }
  const exercise=async name=>{
    await page.setInputFiles('#candidate',{name:'ensaio-local.txt',mimeType:'text/plain',buffer:Buffer.from(marker)})
    await page.waitForSelector('#yaraResult[data-state="complete"]')
    const text=await page.innerText('#alerts')
    assert.ok(text.includes(name)&&text.includes(id),'Sentinela ativa ausente')
    assert.ok(!text.includes(marker),'Conteúdo privado no relatório')
    await page.click('#forgetResult')
  }

  // A primeira consulta é automática. O número adulterado não pode substituir
  // a edição embutida nem criar um estado de sucesso em cache.
  await page.goto(origin+'/#downloads')
  await notice(/Atualização recusada/)
  await active(first,1)
  assert.equal(await details(),null)
  offer=rejected
  await page.click('#refreshRules')
  await notice(/Atualização recusada/)
  await active(first,2)
  assert.equal(await details(),null)

  // Uma oferta válida deve passar pelo mesmo worker usado para arquivos.
  offer=second
  await page.click('#refreshRules')
  await notice(/Nova base verificada/)
  await active(second,3)
  const saved=await details()
  assert.ok(saved.checked>0&&saved.hash===second.sha256&&saved.serial===2&&saved.previous===null)
  await page.reload()
  await page.waitForSelector('#refreshRules:enabled')
  await active(second,3)
  offer=first
  await page.click('#refreshRules')
  await notice(/Atualização recusada/)
  await active(second,4)
  assert.deepEqual(await details(),saved)

  // Avance apenas o relógio do contexto de teste para verificar a janela diária.
  offer=third
  await page.clock.setFixedTime(new Date(saved.checked+25*60*60*1000))
  await page.reload()
  await notice(/Nova base verificada/)
  await active(third,5)
  const upgraded=await details()
  assert.ok(upgraded.checked>saved.checked&&upgraded.hash===third.sha256&&upgraded.previous===2)
  shutdown()
  await context.setOffline(true)
  assert.equal((await page.reload()).fromServiceWorker(),true)
  await active(third,5)
  await exercise('Sentinela fictícia três')
  assert.deepEqual(await details(),upgraded)

  // Danifique só a cópia recente do perfil efêmero. Ainda sem servidor,
  // o aplicativo precisa autenticar e usar o pacote anterior.
  await page.evaluate(async address=>{
    const cache=await caches.open('redact-rules-v1:'+encodeURIComponent('/'))
    const state=await (await cache.match(address)).json()
    state.pack.signature='AA=='
    await cache.put(address,new Response(JSON.stringify(state),{headers:{'Content-Type':'application/json'}}))
  },origin+feed)
  assert.equal((await page.reload()).fromServiceWorker(),true)
  await notice(/cache inválida/)
  await active(second,5)
  await exercise('Sentinela fictícia dois')
  assert.deepEqual(unexpected,[])
})
