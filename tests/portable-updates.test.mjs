// Simula o canal público no próprio Chromium, sem rede e sem autenticação.
// O teste modifica só uma cópia temporária do HTML. A chave de assinatura de
// cada ensaio nasce em memória e nunca é gravada ou fornecida ao navegador.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,generateKeyPairSync,sign} from 'node:crypto'
import {mkdirSync,mkdtempDisposableSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {gunzipSync} from 'node:zlib'
import {initialPack,pinnedKey} from '../public/assets/rules/initial.js'
import {signedBytes} from '../public/core/catalog.js'
import {appVersion,checkProgress,newerVersion} from '../public/core/channel.js'
import {makePack,publicText} from '../regras/atualizar.mjs'
import {launch} from './browser.mjs'

const root='https://api.github.com/repos/Otaviosgit/devnhack-redact/contents/canal/'
const manifest=root+'manifest.json',rules=root+'regras.json'
const marker='MARCADOR-INERTE-PORTATIL-7305'
const name='arquivo-pessoal-ficticio-932.txt'
const content='Exemplo privado 451. '+marker
const digest=createHash('sha256').update(content).digest('hex')
const hour=3600000
// As duas edições simuladas ficam à frente do aplicativo mesmo quando muda o número menor.
const [major,minor,patch]=appVersion.split('.').map(Number)
const candidate=[major,minor,patch+1].join('.')
const subsequent=[major,minor,patch+2].join('.')

test('Edição local e canal de regras mantêm versões independentes',()=>{
  const local=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version
  assert.equal(appVersion,local)
  const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
  assert.ok(html.includes('class="mono protection-version">'+local+' · edição local<'))
  assert.equal(newerVersion('0.7.0'),'')
  assert.equal(newerVersion('0.8.0'),'')
  assert.equal(newerVersion(appVersion),'')
  assert.equal(newerVersion('0.9.1'),'')
  assert.equal(newerVersion(candidate),candidate)
  assert.equal(newerVersion(subsequent),subsequent)
  // Uma edição de regras posterior continua válida para a distribuição 0.7.0.
  const prior={serial:5,issued:'2026-12-28T00:00:00Z'}
  const next={serial:6,issued:'2026-12-29T00:00:00Z'}
  assert.doesNotThrow(()=>checkProgress(prior,{...next,appVersion:'0.7.0'}))
  assert.throws(()=>checkProgress(prior,{...next,appVersion:'0.6.9'}))
})

function temporaryChannel(t){
  const {privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
  function signed(pack,appVersion){
    const result={...pack,appVersion}
    result.signature=sign('sha256',signedBytes(result),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64')
    return result
  }
  const first=signed({...initialPack,issued:new Date().toISOString(),serial:1},'0.7.0')
  const catalog=JSON.parse(gunzipSync(Buffer.from(initialPack.payload,'base64')))
  // Uma regra artificial, restrita ao pacote deste teste, distingue o uso real
  // dos dados assinados de uma simples mudança da contagem exibida.
  const id='Exemplo_Portatil_Atualizado'
  catalog.rules.push({id,title:'Regra sintética de ensaio',category:'pua',origin:'ReversingLabs',
    path:'ensaio-portatil.yar',author:'Teste local',modified:'',mode:'essential',imports:[],
    source:'rule '+id+' {\n strings:\n  $s = "'+marker+'"\n condition:\n  $s\n}'})
  const second=signed(makePack(catalog,privateKey,2),candidate)
  const third=signed({...second,serial:3},subsequent)
  const original=readFileSync(new URL('../Redact.html',import.meta.url),'utf8').replaceAll('\r\n','\n')
  const html=original.replace(JSON.stringify(pinnedKey),()=>JSON.stringify(publicText(privateKey)))
    .replace(JSON.stringify(initialPack),()=>JSON.stringify(first))
  assert.ok(!html.includes(pinnedKey)&&html.includes(first.signature),'A distribuição portátil diverge do catálogo')
  const script=html.match(/<script type="module">([\s\S]*?)<\/script>/)?.[1]
  assert.ok(script&&html.includes("script-src 'sha256-"))
  assert.ok(html.includes('connect-src '+manifest+' '+rules+';'))
  const hash=createHash('sha256').update(script).digest('base64')
  const local=fileURLToPath(new URL('../.local',import.meta.url))
  mkdirSync(local,{recursive:true})
  assert.equal(realpathSync(local),local)
  const temp=mkdtempDisposableSync(join(local,'portatil-'))
  assert.equal(dirname(realpathSync(temp.path)),local)
  t.after(()=>temp.remove())
  const file=join(temp.path,'Redact.html')
  writeFileSync(file,html.replace(/script-src 'sha256-[\w+/=]+'/, "script-src 'sha256-"+hash+"'"),{flag:'wx'})
  // Use o seletor nativo para os pacotes grandes. Transferir vários MiB
  // como base64 pelo script injetado pode falhar antes de chegar ao Redact.
  let counter=0
  function packageFile(pack){
    const path=join(temp.path,'ensaio-'+(++counter)+'.json')
    writeFileSync(path,JSON.stringify(pack),{flag:'wx'})
    return path
  }
  return {url:pathToFileURL(file).href+'#downloads',first,second,third,packageFile}
}

async function isolated(t,url,{blockDatabase=false}={}){
  const browser=await launch()
  t.after(()=>browser.close())
  const context=await browser.newContext({locale:'pt-BR',serviceWorkers:'block',reducedMotion:'reduce'})
  const calls=[],unexpected=[]
  let offer
  await context.addCookies([{name:'ensaio',value:'somente-para-teste',url:root,sameSite:'None',secure:true}])
  context.on('request',req=>{
    if(['file:','data:','blob:'].includes(new URL(req.url()).protocol))return
    calls.push(req.url()===manifest?'manifesto':req.url()===rules?'regras':'inesperada')
  })
  await context.routeWebSocket('**/*',socket=>{unexpected.push('WebSocket');return socket.close()})
  // Nenhuma solicitação HTTP(S) recebe permissão para sair do teste, mesmo em
  // caso de regressão da política de privacidade do aplicativo.
  await context.route('**/*',async route=>{
    const request=route.request()
    const url=request.url()
    if(['file:','data:','blob:'].includes(new URL(url).protocol))return route.continue()
    if(!offer||![manifest,rules].includes(url)){
      unexpected.push('Destino ou consulta sem consentimento')
      return route.abort()
    }
    const headers=await request.allHeaders()
    if(request.method()!=='GET'||request.postDataBuffer()!==null||headers.authorization||headers.cookie||
      headers.referer||headers.accept!=='application/vnd.github.raw+json')unexpected.push('Dados extras no GET')
    if([name,content,marker,digest].some(text=>JSON.stringify(headers).includes(text)))unexpected.push('Dados privados')
    const {payload,...header}=offer
    return route.fulfill({status:200,json:url===manifest?header:offer,
      headers:{'Access-Control-Allow-Origin':'*','Cache-Control':'no-store'}})
  })
  if(blockDatabase)await context.addInitScript(()=>{
    Object.defineProperty(window,'indexedDB',{get(){throw new DOMException('Sem banco de dados','SecurityError')}})
  })
  const page=await context.newPage()
  page.setDefaultTimeout(60000)
  page.on('pageerror',()=>unexpected.push('Erro na página'))
  t.after(()=>assert.deepEqual(unexpected,[]))
  const active=async serial=>{
    await page.locator('#ruleSignature').filter({hasText:'nº '+serial}).waitFor()
    await page.waitForFunction(()=>document.querySelector('#refreshRules').getAttribute('aria-busy')==='false')
  }
  const expand=async id=>{
    if(!await page.locator(id).evaluate(el=>el.open))await page.locator(id+' > summary').click()
  }
  const choose=async id=>{
    await expand('#updateSettings')
    await page.click(id)
    await page.locator(id+'[aria-pressed=true]').waitFor()
  }
  const check=async(...expected)=>assert.deepEqual(calls.splice(0),expected)
  const opened=Date.now()
  await page.clock.setFixedTime(new Date(opened))
  await page.goto(url)
  await active(1)
  await check()
  return {page,active,expand,choose,check,serve:pack=>{offer=pack},
    advance:hours=>page.clock.setFixedTime(new Date(opened+hours*hour))}
}

test('Portátil · consentimento, canal assinado, 24 h, adulteração e volta ao offline',{timeout:220000},async t=>{
  const {url,first,second,third}=temporaryChannel(t)
  const {page,active,expand,choose,check,serve,advance}=await isolated(t,url)
  assert.equal(await page.getAttribute('#strictRules','aria-pressed'),'true')
  assert.ok(await page.isHidden('#refreshRules'))
  assert.match(await page.innerText('#updatePrivacy'),/GitHub.*IP/)
  await page.reload()
  await active(1)
  await check()

  // Uma versão de aplicativo adulterada não autoriza nem a busca do pacote.
  serve({...second,appVersion:'9.9.9'})
  await choose('#autoRules')
  await page.waitForSelector('#ruleNotice.warning')
  await active(1)
  await check('manifesto')
  assert.ok(await page.isHidden('#appUpdate'))
  assert.equal(await page.innerText('#lastCheck'),'—')

  serve(second)
  await page.click('#refreshRules')
  await active(2)
  await check('manifesto','regras')
  assert.ok((await page.innerText('#appUpdate')).includes(candidate))
  assert.equal(await page.getAttribute('#appUpdate','href'),'https://github.com/Otaviosgit/devnhack-redact')
  const checked=await page.innerText('#lastCheck')
  assert.notEqual(checked,'—')
  await advance(23)
  await page.reload()
  await active(2)
  assert.equal(await page.getAttribute('#autoRules','aria-pressed'),'true')
  await page.waitForSelector('#refreshRules:enabled')
  await check()

  // O conteúdo fica exclusivamente no motor local. Os GETs posteriores não
  // podem carregar esse nome, trecho, SHA-256 ou outros parâmetros.
  await page.setInputFiles('#candidate',{name,buffer:Buffer.from(content),mimeType:'text/plain'})
  await page.waitForSelector('#yaraResult[data-state=complete]')
  assert.equal(await page.innerText('#digest'),digest)
  assert.match(await page.innerText('#alerts'),/Exemplo_Portatil_Atualizado/)
  await check()
  await page.click('#forgetResult')
  serve(first)
  await page.click('#refreshRules')
  await page.waitForSelector('#ruleNotice.warning')
  await active(2)
  await check('manifesto')
  assert.equal(await page.innerText('#lastCheck'),checked)

  // O cabeçalho da edição 3 é válido. Os bytes do pacote estão corrompidos.
  serve({...third,payload:third.payload.slice(0,-8)})
  // Consulta automática elegível 25 horas após a última tentativa manual.
  await advance(48)
  await page.reload()
  await page.waitForSelector('#ruleNotice.warning')
  await active(2)
  await check('manifesto','regras')
  assert.equal(await page.innerText('#lastCheck'),checked)
  assert.ok(!(await page.innerText('#appUpdate')).includes(subsequent))

  serve(third)
  await advance(73)
  await page.reload()
  await active(3)
  await check('manifesto','regras')
  assert.ok((await page.innerText('#appUpdate')).includes(subsequent))
  await expand('#transferRules')
  assert.match(await page.innerText('#ruleHistory'),/nº 3/)
  assert.match(await page.innerText('#ruleHistory'),/nº 2/)
  // Uma edição já instalada só precisa do pequeno manifesto.
  await Promise.all([page.waitForResponse(manifest),page.click('#refreshRules')])
  await page.waitForSelector('#refreshRules:enabled')
  await check('manifesto')
  await choose('#strictRules')
  assert.ok(await page.isHidden('#refreshRules'))
  serve(null)
  await advance(98)
  await page.reload()
  await active(3)
  assert.equal(await page.getAttribute('#strictRules','aria-pressed'),'true')
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await check()
})

test('Portátil · importa e exporta só a base assinada no modo offline estrito',{timeout:120000},async t=>{
  const {url,first,second,packageFile}=temporaryChannel(t)
  const {page,active,expand,choose,check,advance}=await isolated(t,url)
  await choose('#strictRules')
  await expand('#transferRules')
  const offer=async pack=>{
    const [picker]=await Promise.all([page.waitForEvent('filechooser'),page.click('#pickRules')])
    await picker.setFiles(packageFile(pack))
  }
  // A assinatura é válida, porém não cobre dados arbitrários externos ao esquema.
  await offer({...second,downloadUrl:'https://origem.invalid/base'})
  await page.waitForSelector('#ruleNotice.warning')
  await active(1)
  assert.ok(await page.isHidden('#appUpdate'))
  await offer(second)
  await active(2)
  assert.equal(await page.innerText('#lastCheck'),'—')
  await offer(first)
  await page.waitForSelector('#ruleNotice.warning')
  await active(2)
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#exportRules')])
  const chunks=[]
  for await(const bytes of await download.createReadStream())chunks.push(bytes)
  const exported=JSON.parse(Buffer.concat(chunks))
  await download.delete()
  assert.deepEqual(Object.keys(exported).sort(),Object.keys(second).sort())
  for(const key of Object.keys(second))assert.ok(exported[key]===second[key],'Campo divergente na exportação de regras')
  await advance(25)
  await page.reload()
  await active(2)
  assert.equal(await page.getAttribute('#strictRules','aria-pressed'),'true')
  await check()
})

test('Portátil · IndexedDB bloqueado mantém a atualização só na aba e exibe aviso',{timeout:120000},async t=>{
  const {url,second,packageFile}=temporaryChannel(t)
  const {page,active,expand,choose,check}=await isolated(t,url,{blockDatabase:true})
  await choose('#strictRules')
  await expand('#transferRules')
  await page.setInputFiles('#importRules',packageFile(second))
  await active(2)
  await page.waitForSelector('#updateStorage')
  await page.reload()
  await active(1)
  assert.ok(await page.isVisible('#updateStorage'))
  assert.equal(await page.getAttribute('#strictRules','aria-pressed'),'true')
  await check()
})
