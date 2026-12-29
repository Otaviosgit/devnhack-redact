// Opcional. Com o servidor local ativo e Redact.html atualizado, execute npm run test:webkit.
// Use o runtime WebKit da versão local do Playwright em .local/webkit/runtime.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {createRequire} from 'node:module'
import {dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {assets} from '../resources.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const portable=new URL('../Redact.html',import.meta.url)
const port=Number(process.env.REDACT_PORT||4187)
assert(Number.isInteger(port)&&port>0&&port<=65535,'REDACT_PORT inválida')
assert(existsSync(portable),'Gere Redact.html com npm run portable antes do teste')
const server=new URL('http://127.0.0.1:'+port+(process.argv.includes('--pages')?'/devnhack-redact/':'/'))

// Perfis, cache e downloads deste processo ficam na pasta descartável do teste.
const local=resolve(root,'.local/webkit')
const temp=resolve(local,'temp'),home=resolve(local,'home')
const folders={TEMP:temp,TMP:temp,TMPDIR:temp,HOME:home,USERPROFILE:home,
  LOCALAPPDATA:resolve(home,'Local'),APPDATA:resolve(home,'Roaming'),
  XDG_CACHE_HOME:resolve(home,'cache'),XDG_CONFIG_HOME:resolve(home,'config')}
for(const folder of new Set(Object.values(folders)))mkdirSync(folder,{recursive:true})
Object.assign(process.env,folders,{PLAYWRIGHT_BROWSERS_PATH:resolve(local,'runtime')})
const require=createRequire(import.meta.url)
const {webkit,devices}=require(require.resolve('playwright',{paths:[root,resolve(dirname(process.execPath),'..')]}))
const executablePath=webkit.executablePath()
assert(existsSync(executablePath),'WebKit do Playwright ausente em .local/webkit/runtime')
const env={...folders,PATH:process.env.PATH}
if(process.platform==='win32'){
  env.SystemRoot=process.env.SystemRoot
  env.WINDIR=process.env.WINDIR
  env.PATH=resolve(env.SystemRoot,'System32')
}
const browser=await webkit.launch({headless:true,executablePath,env})

async function check(url,desktop=false){
  const width=desktop?1440:390
  const ctx=await browser.newContext({...(desktop?{}:devices['iPhone 13']),viewport:{width,height:desktop?920:844},
    locale:'pt-BR',reducedMotion:'reduce',serviceWorkers:'block'})
  try{
    const allowed=new Set([url.href])
    if(url.protocol==='http:')for(const asset of assets)allowed.add(new URL(asset,url).href)
    let scanning=false,unexpected=0,errors=0
    function permitted(req){
      const address=req.url()
      return /^(blob|data):/.test(address)||(!scanning&&req.method()==='GET'&&allowed.has(address))
    }
    // WebKit também afeta leituras de Blob ao simular modo offline. Filtre a rede
    // explicitamente e permita somente os recursos iniciais e os blobs locais.
    ctx.on('request',req=>{if(!permitted(req))unexpected++})
    await ctx.route('**/*',route=>permitted(route.request())?route.continue():route.abort())
    await ctx.routeWebSocket('**/*',socket=>{unexpected++;return socket.close()})
    const page=await ctx.newPage()
    page.on('pageerror',()=>errors++)
    const press=selector=>desktop?page.click(selector):page.tap(selector)
    page.setDefaultTimeout(20000)
    async function checkWidth(){
      const widths=await page.evaluate(async()=>{
        await document.fonts.ready
        const view=document.querySelector('#downloads')
        return [innerWidth,document.documentElement.scrollWidth,view.scrollWidth-view.clientWidth]
      })
      assert.deepEqual(widths,[width,width,0],'Transbordamento horizontal em '+url.protocol)
    }
    await page.goto(url.href+'#downloads')
    const demo=page.locator('#yaraDemo')
    await demo.waitFor()
    await checkWidth()
    scanning=true
    const start=performance.now()
    if(desktop)await page.locator('#scanModes label').first().click()
    await press('#yaraDemo')
    // A compilação do catálogo no WebKit pode ultrapassar 20 s. Espere o
    // estado final do motor (limite de 45 s), inclusive em caso de falha.
    const result=page.locator('#yaraResult[data-state]')
    await result.waitFor({timeout:60000})
    const elapsed=Math.round(performance.now()-start)+' ms'
    const state=await result.getAttribute('data-state')
    assert.equal(state,'complete','YARA-X em '+url.protocol+' retornou '+state+' após '+elapsed)
    const verdict=await page.innerText('#verdict')
    assert.equal(verdict,'Não abra agora')
    assert.match(await page.innerText('#alerts'),/Perfil com gerenciamento ou certificado raiz · YARA-X/)
    const count=1600
    assert.match(await result.innerText(),/Essencial/)
    assert((await result.innerText()).includes(count.toLocaleString('pt-BR')+' regras verificadas'))
    await checkWidth()
    await press('#navLink')
    assert.equal(await page.innerText('#downloadTitle'),'Antes de clicar.')
    assert.equal(await page.locator('#linkLists .feed-row').count(),4)
    await press('#linkLists [data-source="bcb"] summary')
    await press('#linkLists .feed-privacy summary')
    await checkWidth()
    await press('#pixDemo')
    assert.equal(await page.textContent('#linkRating'),'Fortes indícios de golpe')
    await press('#easyExplanation summary')
    assert.match(await page.innerText('#easyText'),/Pix/)
    await checkWidth()
    await press('#forgetResult')
    await page.fill('#candidateLink','https://falso@site.test/privado?token=ficticio')
    await press('#checkLink')
    assert.equal(await page.textContent('.actual-host'),'site.test')
    await press('#easyExplanation summary')
    assert.match(await page.innerText('#easyText'),/depois/)
    await press('#settings')
    await press('#preference2')
    await checkWidth()
    await press('#close')
    assert.equal(await page.evaluate(()=>document.activeElement.id),'settings')
    assert.equal(await page.textContent('.actual-host'),'site.test')
    await press('#byFile')
    await press('#photoDemo')
    await page.waitForSelector('#editPhoto',{timeout:60000})
    assert.match(await page.innerText('#shareAdvice'),/coordenadas GPS/)
    assert.match(await page.textContent('#caseSheet'),/Nenhum código decodificado|qr\.action/)
    assert.ok(await page.evaluate(()=>document.querySelector('#editPhoto').getBoundingClientRect().top<document.querySelector('#verdict').getBoundingClientRect().top))
    await press('#caseSheet summary')
    await checkWidth()
    await press('#caseSheet summary')
    await press('#compareCopies')
    await page.waitForSelector('#compareRun')
    await press('#close')
    await press('#editPhoto')
    await page.waitForSelector('#sheet')
    await press('#meta')
    await page.waitForSelector('[data-field="img.gps.coordinates"]')
    await checkWidth()
    await press('#reduceBits')
    await press('#verify')
    await press('.review .photo-review summary')
    assert.match(await page.innerText('.review .photo-review'),/Localização GPS\s+Lido\s+Retirado/)
    assert.ok(await page.evaluate(()=>document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth))
    await press('#close')
    await press('[data-family=documents]')
    await checkWidth()
    await page.setInputFiles('#input',{name:'ensaio.svg',mimeType:'image/svg+xml',
      buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15"><title>Teste privado</title><rect width="10" height="10"/></svg>')})
    await page.waitForSelector('#fileDesk [data-field="svg.title"] input')
    await press('#verify')
    await page.waitForSelector('.privacy-review input')
    assert.match(await page.innerText('.field-diff'),/Retirado/)
    assert.equal(await page.isDisabled('#dialogActions .primary'),true)
    assert.ok(await page.evaluate(()=>document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth))
    await press('#close')
    await checkWidth()
    assert.equal(unexpected,0,'Tráfego inesperado durante o teste')
    assert.equal(errors,0,'Erro de página durante o teste')
    console.log('WebKit',browser.version(),url.protocol,width+' px —',count,'regras em',elapsed,'—',verdict,'— sem tráfego externo nem transbordamento')
  }finally{
    await ctx.close()
  }
}

try{
  await check(server)
  await check(portable)
  if(process.argv.includes('--desktop')){
    await check(server,true)
    await check(portable,true)
  }
}finally{
  await browser.close()
}
