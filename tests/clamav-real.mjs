// Ensaio explícito. Usa o ClamAV portátil já preparado somente com
// exemplos benignos em memória. Não baixa bases, amostras ou simuladores.
import assert from 'node:assert/strict'
import {readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {launch,url} from './browser.mjs'
import {status} from '../local/engine.mjs'
import {assets} from '../resources.mjs'

const info=status()
assert.equal(info.state,'ready','Prepare o motor e a base diária pelo iniciador local primeiro.')
const scratch=new URL('../.local/temporarios/',import.meta.url)
const temporaries=()=>{try{return readdirSync(scratch).filter(n=>n.startsWith('redact-av-')).sort()}catch(e){if(e.code==='ENOENT')return [];throw e}}
const before=temporaries()
const browser=await launch()
try{
  const ctx=await browser.newContext({locale:'pt-BR',viewport:{width:1400,height:900},reducedMotion:'reduce'})
  const errors=[],calls=[],checks=[]
  const {origin,pathname}=new URL(url)
  const feed=new URL('assets/rules/feed.json',url).href
  const technical='redact-rules-v1:'+encodeURIComponent(pathname)
  const expected=assets.map(file=>new URL(file==='index.html'?'':file,url).href).sort()
  ctx.on('request',req=>{
    const u=new URL(req.url())
    if(u.origin!==origin||u.search)errors.push('Destino inesperado')
    else if(u.pathname.startsWith('/local/'))calls.push([req.method(),u.pathname])
    else if(req.method()!=='GET')errors.push('Envio inesperado')
    else if(u.href===feed){
      checks.push(req.allHeaders().then(headers=>!!req.serviceWorker()&&req.postDataBuffer()===null&&
        !headers.cookie&&!headers.authorization&&!headers.referer,()=>false))
    }else if(u.protocol!=='blob:'&&u.pathname!=='/sw.js'&&!expected.includes(u.href))errors.push('Recurso inesperado')
  })
  const page=await ctx.newPage()
  page.on('pageerror',e=>errors.push(e.name))
  await page.goto(url+'#downloads')
  await page.waitForSelector('#downloadDemo')
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
  await page.waitForFunction(async({technical,feed})=>{
    if(!await caches.has(technical))return false
    return !!await (await caches.open(technical)).match(feed)
  },{technical,feed})
  const checkedAt=()=>page.evaluate(async({technical,feed,expected})=>{
    const keys=await caches.keys()
    if(keys.length!==2||!keys.includes(technical))throw Error('Conjunto de caches inesperado')
    const rules=await caches.open(technical)
    const requests=await rules.keys()
    if(requests.length!==1||requests[0].url!==feed||requests[0].method!=='GET')throw Error('Chave técnica inesperada')
    const state=await (await rules.match(feed)).json()
    if(Object.keys(state).sort().join(',')!=='checked,pack,previous'||state.pack!==null||state.previous!==null||
      !Number.isSafeInteger(state.checked)||state.checked<=0||state.checked>Date.now())throw Error('Estado técnico inesperado')
    const app=await caches.open(keys.find(key=>key!==technical))
    const paths=(await app.keys()).map(req=>req.url).sort()
    if(paths.length!==expected.length||paths.some((path,i)=>path!==expected[i]))throw Error('Cache com itens fora dos recursos públicos')
    return state.checked
  },{technical,feed,expected})
  const checked=await checkedAt()
  await page.click('#downloadDemo')
  await page.waitForSelector('#runClam')
  assert.deepEqual(calls,[])
  for(const demo of [true,false]){
    if(!demo){
      await page.click('#forgetResult')
      const bytes=Buffer.from('Relatório sintético com dados de exemplo.\r\n'.repeat(120))
      await page.setInputFiles('#candidate',{name:'ensaio-ficticio.txt',mimeType:'text/plain',buffer:bytes})
      await page.waitForSelector('#runClam')
      assert.equal(await page.textContent('#digest'),createHash('sha256').update(bytes).digest('hex'))
    }
    const expected=await page.textContent('#digest')
    const request=page.waitForResponse(response=>response.url()===origin+'/local/scan',{timeout:135000})
    await page.click('#runClam')
    const response=await request
    assert.equal(response.status(),200)
    const reply=await response.json()
    assert.equal(reply.hash===expected,true,'SHA-256 diferente')
    assert.equal(reply.result,'none')
    assert.equal(reply.cleanupFailed,false)
    await page.waitForSelector('#clamResult[data-tone=done]')
    assert.match(await page.textContent('#clamResult'),/Nenhuma ameaça detectada/)
    assert.equal(await page.innerText('#verdict'),demo?'Não abra agora':'Sem alertas nesta análise')
    assert.deepEqual(temporaries(),before)
    assert.deepEqual(calls.splice(0),[['GET','/local/antivirus'],['POST','/local/scan']])
    console.log(demo?'Alerta de extensão dupla preservado.':'Documento sintético verificado com SHA-256 independente.')
  }
  await page.click('#forgetResult')
  assert.equal(await page.textContent('#clamResult'),'')
  assert.deepEqual(errors,[])
  assert.deepEqual(await Promise.all(checks),[true],'Esperada uma consulta pública sem dados ou credenciais')
  assert.equal(await checkedAt(),checked)
  console.log('ClamAV '+info.version+', base diária '+info.serial+'. Sem temporários adicionais ou respostas privadas em cache.')
}finally{await browser.close()}
