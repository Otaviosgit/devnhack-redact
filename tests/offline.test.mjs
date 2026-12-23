import {test} from 'node:test'
import assert from 'node:assert/strict'
import {crc32} from 'node:zlib'
import {launch,url} from './browser.mjs'

const resources=['/','/app.js','/style.css','/marca.svg','/fonts.css',
  '/core/batch.js','/core/image.js','/core/image-input.js','/core/ocr.js','/core/png.js','/core/text.js',
  '/ui/board.js','/ui/icons.js','/ui/review.js','/ui/sample.js',
  '/assets/fonts/archivo.woff2','/assets/fonts/plex.woff2','/assets/fonts/archivo-OFL.txt',
  '/assets/fonts/ibmplexmono-OFL.txt','/assets/lucide-LICENSE.txt'].sort()
async function profile(t){
  const browser=await launch()
  const context=await browser.newContext({locale:'pt-BR',reducedMotion:'reduce'})
  const unexpected=[]
  t.after(async()=>{await browser.close();assert.deepEqual(unexpected,[])})
  context.on('request',r=>{
    const target=new URL(r.url())
    // A prévia abre o Blob do PNG verificado em memória, sem uma chamada HTTP.
    if(target.protocol==='blob:'&&target.origin===new URL(url).origin&&r.method()==='GET'&&r.resourceType()==='image')return
    if(r.method()!=='GET'||target.origin!==new URL(url).origin||target.search||!resources.concat('/sw.js').includes(target.pathname))unexpected.push('Requisição inesperada')
  })
  const p=await context.newPage()
  p.on('pageerror',e=>unexpected.push(e.name))
  p.setDefaultTimeout(8000)
  await p.goto(url)
  await p.waitForSelector('#sheet')
  await p.waitForFunction(()=>!!navigator.serviceWorker.controller)
  return p
}
test('Cache só de recursos, reabertura e inspeção sem acesso à rede',async t=>{
  const p=await profile(t)
  const fingerprint=()=>p.evaluate(async()=>{
    const keys=await caches.keys()
    const snapshots=[]
    for(const key of keys){
      const cache=await caches.open(key)
      const contents=[]
      for(const req of await cache.keys()){
        const res=await cache.match(req)
        contents.push([new URL(req.url).pathname,await res.text()])
      }
      snapshots.push(contents)
    }
    return snapshots
  })
  const cached=await fingerprint()
  assert.equal(cached.length,1)
  assert.deepEqual(cached[0].map(a=>a[0]).sort(),resources)
  await p.context().setOffline(true)
  const response=await p.reload()
  assert.equal(response.fromServiceWorker(),true)
  await p.waitForSelector('#sheet')
  await p.click('#ocr')
  await p.waitForSelector('#ocrStatus')
  await p.click('#applyAll')
  await p.click('#verify')
  await p.waitForSelector('.proof img')
  await p.click('#close')
  await p.click('[data-mode=text]')
  await p.fill('#original','Projeto fictício marcador-local-321@example.test')
  await p.click('#verify')
  await p.waitForSelector('.copyText')
  assert.match(await p.innerText('.copyText'),/EMAIL_01/)
  await p.click('#close')
  await p.click('#clear');await p.click('#dialogActions .primary')
  assert.deepEqual(await p.evaluate(async()=>[localStorage.length,sessionStorage.length,(await indexedDB.databases()).length,document.cookie]),[0,0,0,''])
  assert.deepEqual(await fingerprint(),cached)
})

test('Metadados sem valores, bloqueio de rascunho e limpeza da seleção',async t=>{
  const p=await profile(t)
  const data=Buffer.from(await p.evaluate(()=>{
    const c=document.createElement('canvas');c.width=502;c.height=316
    return c.toDataURL().split(',')[1]
  }),'base64')
  const value=Buffer.from('Autor\0marcador-ficticio-de-metadados')
  const block=Buffer.alloc(12+value.length)
  block.writeUInt32BE(value.length);block.write('tEXt',4);value.copy(block,8)
  block.writeUInt32BE(crc32(block.subarray(4,-4)),block.length-4)
  await p.setInputFiles('#input',{name:'ficticio-de-origem.png',mimeType:'image/png',buffer:Buffer.concat([data.subarray(0,33),block,data.subarray(33)])})
  await p.waitForSelector('#pixels canvas[width="502"]')
  await p.click('#meta')
  assert.match(await p.innerText('#metadata'),/Texto PNG/)
  assert.doesNotMatch(await p.innerText('body'),/marcador-ficticio|ficticio-de-origem/)
  await p.keyboard.press('r')
  await p.keyboard.press('Enter')
  await p.click('#verify')
  assert.equal(await p.isVisible('#modal'),false)
  await p.click('#context [aria-label=Aplicar]')
  await p.waitForSelector('#context [aria-label=Excluir]')
  await p.click('#clear');await p.click('#dialogActions .primary')
  assert.equal(await p.locator('#context *').count(),0)
  assert.equal(await p.locator('#pixels canvas').count(),0)
})

test('Correções no interior de uma seleção mantêm proteção e incluem novos padrões sobrepostos',async t=>{
  const p=await profile(t)
  await p.click('[data-mode=text]')
  await p.fill('#original','Nome fictício no log')
  await p.locator('#original').evaluate(n=>n.setSelectionRange(0,13))
  await p.click('#markText')
  await p.fill('#original','Nome inventado no log')
  assert.equal(await p.textContent('#result'),'[MANUAL_01] no log')
  await p.fill('#original','Nome inventado@example.test no log')
  assert.equal(await p.textContent('#result'),'[MANUAL_01] no log')
})
