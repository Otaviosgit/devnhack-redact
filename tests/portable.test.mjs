import {test} from 'node:test'
import assert from 'node:assert/strict'
import {launch} from './browser.mjs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {readFile} from 'node:fs/promises'

test('a distribuição corresponde às fontes e contém as licenças do projeto e de terceiros',async()=>{
  const root=new URL('../',import.meta.url)
  execFileSync(process.execPath,['portable.mjs','--check'],{cwd:fileURLToPath(root)})
  const page=await readFile(new URL('Redact.html',root),'utf8')
  for(const file of ['LICENSE','public/assets/qr/LICENSE.txt','public/assets/links/LICENSE.txt','public/assets/links/SOURCES.txt','public/assets/psl/LICENSE.txt','public/assets/yara-x/LICENSE.txt','public/assets/sha256/LICENSE.txt','public/assets/rules/LICENSE.txt','public/assets/lucide-LICENSE.txt','public/assets/fonts/archivo-OFL.txt','public/assets/fonts/ibmplexmono-OFL.txt']){
    const text=(await readFile(new URL(file,root),'utf8')).replace(/\r\n/g,'\n')
    assert.ok(page.replaceAll('&#32;',' ').includes(text.replaceAll('&','&amp;').replaceAll('<','&lt;')),file)
  }
})

test('Redact.html com rede desativada desde a abertura, sem servidor ou cache anterior',async t=>{
  const browser=await launch()
  t.after(()=>browser.close())
  const context=await browser.newContext({offline:true,locale:'pt-BR',reducedMotion:'reduce'})
  const page=await context.newPage()
  const failures=[]
  page.setDefaultTimeout(30000)
  page.on('pageerror',e=>failures.push(e.name))
  context.on('request',r=>{
    if(!['file:','blob:','data:'].includes(new URL(r.url()).protocol))failures.push('Solicitação de rede')
  })
  await page.goto(new URL('../Redact.html',import.meta.url).href)
  await page.waitForSelector('#sheet')
  assert.equal(await page.textContent('#metaTotal'),'2')
  await page.click('#ocr')
  await page.waitForSelector('#ocrStatus')
  assert.equal(await page.locator('#items .find').count(),3)
  await page.click('#applyAll')
  await page.click('#verify')
  await page.waitForSelector('.proof img')
  assert.equal(await page.locator('.review .check.warn:visible').count(),0)
  await page.locator('[type=checkbox]').check()
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#dialogActions .primary')])
  assert.equal(download.suggestedFilename(),'protegida.png')
  const chunks=[]
  for await(const part of await download.createReadStream())chunks.push(part)
  const bytes=Buffer.concat(chunks)
  assert.equal(bytes[25],2)
  assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[1080,792])
  await download.delete()
  await page.click('[data-mode=text]')
  await page.click('#demoText')
  await page.click('#verify')
  await page.waitForSelector('.proof .copyText')
  assert.match(await page.innerText('.copyText'),/SEGREDO_01/)
  await page.click('#close')
  await page.click('[data-mode=downloads]')
  await page.setInputFiles('#candidate',{name:'exemplo.png',mimeType:'image/png',buffer:bytes})
  await page.waitForSelector('#digest')
  assert.equal(await page.getAttribute('#yaraResult','data-state'),'complete')
  assert.match(await page.innerText('#reportTop'),/Imagem PNG/)
  assert.match(await page.innerText('#digest'),/^[a-f\d]{64}$/)
  assert.equal(await page.innerText('#verdict'),'Resultado inconclusivo')
  assert.ok(await page.locator('#runClam').isHidden())
  assert.ok(await page.locator('#clamSettings').isHidden())
  assert.match(await page.innerText('#clamHint'),/Abrir Redact\.exe/)
  await page.click('#byLink')
  await page.click('#downloadDemo')
  assert.match(await page.innerText('#reportTop'),/conta\.example\.test/)
  assert.equal(await page.innerText('#verdict'),'Não abra agora')
  assert.deepEqual(failures,[])
})
