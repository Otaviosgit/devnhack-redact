import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {launch,url} from './browser.mjs'
import {pixels} from './qr-fixture.mjs'
import {tiff,photoPNG} from './photo-fixture.mjs'
import {inspectPhoto} from '../public/core/photo.js'
import {inspectLink} from '../public/core/link-review.js'
import {assessLink,assessFile,explainLocally} from '../public/core/assessment.js'
import {caseFields,selectedReport} from '../public/ui/file-sheet.js'
import {checkEmbedded} from '../public/core/file-sheet.js'

test('Códigos e privacidade · a explicação independe do título e o relatório não inclui valores',async()=>{
  const link=inspectLink('https://NAOMOSTRAR@meu.test/privado?token=NAOMOSTRAR')
  const decision=assessLink(link)
  assert.ok(decision.issues.some(i=>i.code==='link.userinfo'))
  const explanation=explainLocally(link,decision)
  assert.match(explanation,/depois/)
  for(const item of decision.issues)item.title='Título alternativo'
  assert.equal(explainLocally(link,decision),explanation)
  const fields=caseFields(link,decision)
  assert.equal(selectedReport(fields,new Set()),'')
  assert.doesNotMatch(selectedReport(fields,new Set(fields.map(row=>row.code))),/NAOMOSTRAR|privado|meu\.test|https?:/)
  const dates={}
  const photo=await inspectPhoto(new Blob([photoPNG()]),{timestamp:(key,v)=>{dates[key]=v}})
  assert.equal(dates.capture,'2024:02:29 13:14:15')
  assert.equal(dates.offset,'-03:00')
  assert.doesNotMatch(JSON.stringify(photo),/2024|13:14|-03:00/)
  const synthetic={size:10,photo,dates,findings:[],checks:[],sheet:{fields:[]}}
  const rows=caseFields(synthetic,assessFile(synthetic))
  assert.ok(rows.find(f=>f.code==='photo.capture').private)
  assert.doesNotMatch(selectedReport(rows,new Set(rows.map(r=>r.code))),/2024|13:14|-03:00/)
})

test('QR e EML · alteração na cobertura muda o alerta sem manter resultados antigos',()=>{
  for(const code of ['eml.host','qr.host']){
    const sheet={fields:[{code,value:'local.test'}]}
    for(const [state,risk] of [['hit','danger'],['suspect','warning'],['stale',''],['disabled',''],['miss','']]){
      checkEmbedded(sheet,value=>{
        assert.equal(value,'local.test')
        return {eligible:true,complete:!['disabled','stale'].includes(state),hit:state==='hit',suspect:state==='suspect',sources:[{state}]}
      })
      assert.equal(sheet.fields.length,2)
      assert.equal(sheet.fields[1].risk,risk)
      assert.equal(sheet.fields[1].state,['disabled','stale'].includes(state)?'incomplete':'found')
    }
  }
})

test('Ficha completa · teclado, foco, zoom, privacidade e Worker offline com PDF, TIFF, EML, QR e cancelamento',{timeout:120000},async t=>{
  const browser=await launch()
  const ctx=await browser.newContext({locale:'pt-BR',reducedMotion:'reduce',forcedColors:'active',
    viewport:{width:1440,height:920},deviceScaleFactor:2,serviceWorkers:'block',acceptDownloads:true})
  const unexpected=[]
  t.after(async()=>{await browser.close();assert.deepEqual(unexpected,[])})
  let ready=false
  await ctx.route('**/*',route=>{
    if(!ready&&route.request().url().startsWith(url))return route.continue()
    unexpected.push('rede')
    return route.abort()
  })
  const page=await ctx.newPage()
  page.on('pageerror',()=>unexpected.push('erro'))
  page.on('popup',()=>unexpected.push('nova aba'))
  page.on('console',m=>{if(/MARCADOR|qr\.test/.test(m.text()))unexpected.push('console')})
  page.setDefaultTimeout(25000)
  await page.goto(url+'#downloads')
  await page.waitForSelector('#photoDemo')
  await page.evaluate(()=>document.fonts.ready)
  ready=true
  await ctx.setOffline(true)
  const fits=async()=>assert.ok(await page.evaluate(()=>[document.documentElement,document.querySelector('#downloads'),document.querySelector('#downloadReport')].every(el=>el.scrollWidth<=el.clientWidth+1)))
  for(const width of [1440,1200,1024,960,851,760,620,390,320]){
    await page.setViewportSize({width,height:844})
    await fits()
    assert.ok(await page.evaluate(()=>[...document.querySelectorAll('nav button')].every(el=>{
      const rect=el.getBoundingClientRect()
      const text=document.createRange()
      text.selectNodeContents(el)
      const content=text.getBoundingClientRect()
      return rect.left>=0&&rect.right<=innerWidth+1&&content.left>=rect.left-1&&content.right<=rect.right+1
    })),String(width))
  }
  await page.keyboard.press('Alt+3')
  assert.equal(await page.evaluate(()=>document.activeElement.id),'candidateLink')
  await page.click('#pixDemo')
  assert.match(await page.innerText('#downloadTitle'),/Antes de clicar/)
  assert.match(await page.innerText('#scopeLimit'),/reservado para exemplos/)
  assert.doesNotMatch(await page.innerText('#scopeLabel'),/0 de 4/)
  await page.keyboard.press('Alt+4')
  await page.waitForSelector('#compareRun')
  await page.keyboard.press('Escape')
  assert.equal(await page.evaluate(()=>document.activeElement.id),'compareCopies')
  await page.keyboard.press('Alt+2')
  const read=async(name,buffer,code)=>{
    await page.setInputFiles('#candidate',{name:'MARCADOR.'+name,mimeType:'application/octet-stream',buffer})
    await page.waitForFunction(c=>document.querySelector('#caseSheet')?.textContent.includes(c),code)
    await page.click('#caseSheet summary')
    await fits()
    assert.equal(await page.locator('#downloadReport a').count(),0)
    assert.doesNotMatch(await page.textContent('#caseSheet'),/MARCADOR|qr\.test|2024:02/)
    assert.equal(await page.locator('.case-sheet input:checked').count(),0)
  }
  const pdf=Buffer.from('%PDF-1.7\n2 0 obj\n<< /Author (MARCADOR) >>\nendobj\ntrailer\n<< /Size 3 /Root 1 0 R /Info 2 0 R >>\nstartxref\n10\n%%EOF\n')
  await read('pdf',pdf,'pdf.author')
  const author=page.locator('.sheet-line').filter({hasText:'pdf.author'})
  await author.locator('input').check()
  await author.getByRole('button').click()
  assert.match(await author.innerText(),/MARCADOR/)
  assert.doesNotMatch(await page.innerText('.case-preview'),/MARCADOR/)
  const pending=page.waitForEvent('download')
  await page.getByRole('button',{name:'Baixar seleção em TXT'}).click()
  const download=await pending
  assert.equal(download.suggestedFilename(),'relatorio.txt')
  const txt=await readFile(await download.path(),'utf8')
  assert.match(txt,/pdf\.author/)
  assert.doesNotMatch(txt,/MARCADOR|file\.size|[0-9a-f]{64}|\.pdf/)
  await download.delete()
  await page.click('#caseSheet summary')
  await page.waitForFunction(()=>!document.querySelector('#caseSheet').textContent.includes('MARCADOR'))
  await read('tiff',tiff(),'media.gps')
  await read('eml',Buffer.from('From: MARCADOR <a@exemplo.test>\r\nSubject: MARCADOR\r\nTo: b@exemplo.test\r\nDate: ficticia\r\n\r\nhttps://qr.test/MARCADOR'),'eml.host.reputation')
  const {data,width,height}=pixels()
  const png=await page.evaluate(({data,width,height})=>{
    const c=document.createElement('canvas')
    c.width=width;c.height=height
    c.getContext('2d').putImageData(new ImageData(Uint8ClampedArray.from(data),width,height),0,0)
    return c.toDataURL().split(',')[1]
  },{data:[...data],width,height})
  await read('png',Buffer.from(png,'base64'),'qr.host.reputation')
  assert.match(await page.innerText('#caseSheet'),/Endereço web/)
  // Equivalente emulado de 1440 × 920 a 200%, com metade da área CSS.
  await page.setViewportSize({width:720,height:460})
  await fits()
  await page.click('#forgetResult')
  assert.equal(await page.textContent('#caseSheet'),'')
  assert.doesNotMatch(await page.evaluate(()=>JSON.stringify([location.href,history.state,localStorage,sessionStorage,document.body.innerText])),/MARCADOR|qr\.test/)
  const stopped=await page.evaluate(async()=>{
    const {inspectSheet}=await import('./core/file-sheet.js')
    const f=new File([new Uint8Array(4096)],'x.tif')
    const c=new AbortController()
    const pending=inspectSheet(f,{},{signal:c.signal})
    c.abort()
    const canceled=await pending.catch(e=>e.name)
    const late=await inspectSheet(f,{},{timeout:0})
    return [canceled,late.failed]
  })
  assert.equal(stopped[0],'AbortError')
  assert.match(stopped[1],/Tempo/)
})
