import {test} from 'node:test'
import assert from 'node:assert/strict'
import {crc32} from 'node:zlib'
import {launch,url} from './browser.mjs'
import {channelPaths,firstCheck} from './channel-state.mjs'

const resources=['/','/app.js','/style.css','/protection.css','/marca.svg','/fonts.css',
  '/core/image-fields.js','/core/text-residue.js','/core/still-privacy.js','/core/pixel-review.js','/core/privacy.js','/core/document-privacy.js','/core/media-privacy.js','/core/svg-privacy.js','/ui/field-picker.js','/ui/privacy-desk.js',
  '/core/batch.js','/core/image.js','/core/image-input.js','/core/ocr.js','/core/png.js','/core/text.js',
  '/core/download.js','/core/zip-review.js','/core/link-review.js','/ui/downloads.js','/ui/clamav.js',
  '/core/yara.js','/core/yara-rules.js','/assets/yara-x/engine.js','/assets/yara-x/LICENSE.txt',
  '/core/large.js','/assets/sha256/noble.js','/assets/sha256/LICENSE.txt','/core/catalog.js','/core/updates.js','/core/channel.js','/assets/rules/initial.js','/assets/rules/LICENSE.txt','/ui/protection.js',
  '/ui/board.js','/ui/icons.js','/ui/review.js','/ui/sample.js',
  '/assets/qr/decoder.js','/assets/qr/LICENSE.txt','/core/media-fields.js','/core/document-fields.js','/core/message-fields.js','/core/file-sheet.js','/ui/file-sheet.js','/ui/compare.js','/core/rdap.js','/core/assistant.js',
  '/check.css','/photo.css','/domain.css','/core/assessment.js','/ui/settings.js','/core/photo.js','/ui/photo-review.js',
  '/core/domains.js','/ui/domain-review.js','/assets/psl/list.js','/assets/psl/LICENSE.txt',
  '/core/link-br.js','/core/link-feeds.js','/core/link-transport.js','/core/link-store.js','/core/link-archive.js','/core/link-channel.js','/core/link-trust.js','/core/link-updates.js','/ui/link-safety.js','/assets/links/seed.js','/assets/links/LICENSE.txt','/assets/links/SOURCES.txt','/link-safety.css','/workspace.css',
  '/assets/fonts/archivo.woff2','/assets/fonts/plex.woff2','/assets/fonts/archivo-OFL.txt',
  '/assets/fonts/ibmplexmono-OFL.txt','/assets/lucide-LICENSE.txt'].sort()
const endpoints=channelPaths.map(name=>new URL(name,url).href)
const technical='redact-rules-v1:'+encodeURIComponent(new URL(url).pathname)
async function profile(t){
  const browser=await launch()
  const context=await browser.newContext({locale:'pt-BR',reducedMotion:'reduce'})
  const unexpected=[],checks=[]
  t.after(async()=>{
    await browser.close()
    assert.deepEqual(unexpected,[])
    assert.deepEqual(await Promise.all(checks),endpoints,'Consulta inesperada ou com dados extras')
  })
  context.on('request',r=>{
    const target=new URL(r.url())
    if(endpoints.includes(target.href)){
      checks.push(r.allHeaders().then(headers=>r.method()==='GET'&&r.postDataBuffer()===null&&
        !!r.serviceWorker()&&!headers.cookie&&!headers.authorization&&!headers.referer&&target.href,()=>false))
      return
    }
    // O PNG e o script fixo do worker YARA-X vêm de Blobs da própria origem.
    if(target.protocol==='blob:'&&target.origin===new URL(url).origin&&r.method()==='GET'&&['image','script'].includes(r.resourceType()))return
    if(r.method()!=='GET'||target.origin!==new URL(url).origin||target.search||!resources.concat('/sw.js').includes(target.pathname))unexpected.push('Requisição inesperada')
  })
  const p=await context.newPage()
  p.on('pageerror',e=>unexpected.push(e.name))
  p.setDefaultTimeout(30000)
  await p.goto(url)
  await p.waitForSelector('#sheet')
  await p.waitForFunction(()=>!!navigator.serviceWorker.controller)
  await firstCheck(p,url)
  return p
}
test('Cache de recursos e estado público das regras, reabertura e inspeção offline',async t=>{
  const p=await profile(t)
  // Compare todos os bytes, inclusive binários, sem transcrever o pacote de
  // regras ou conteúdo imprevisto no relatório de falhas.
  const fingerprint=async()=>p.evaluate(async({technical,checked})=>{
    const keys=await caches.keys()
    if(keys.length!==2||!keys.includes(technical))throw Error('Conjunto de caches inesperado')
    const key=keys.find(key=>key!==technical)
    const app=await caches.open(key)
    const contents=[]
    for(const req of await app.keys()){
      const target=new URL(req.url)
      if(target.origin!==location.origin||target.search||req.method!=='GET')throw Error('Chave de recurso inesperada')
      const bytes=await (await app.match(req)).arrayBuffer()
      const hash=await crypto.subtle.digest('SHA-256',bytes)
      contents.push([target.pathname,Array.from(new Uint8Array(hash))])
    }
    return {key,contents,checked}
  },{technical,checked:await firstCheck(p,url)})
  const cached=await fingerprint()
  assert.deepEqual(cached.contents.map(a=>a[0]).sort(),resources)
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
  await p.click('[data-mode=downloads]')
  await p.click('#downloadDemo')
  await p.waitForSelector('#digest')
  assert.equal(await p.getAttribute('#yaraResult','data-state'),'complete')
  assert.match(await p.innerText('#alerts'),/Extensão dupla/)
  await p.click('#byLink')
  await p.click('#downloadDemo')
  assert.match(await p.innerText('#alerts'),/Texto antes de @/)
  await p.click('#clearDownloads');await p.click('#dialogActions .primary')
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
