import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {launch,url} from './browser.mjs'

// Sem anexos externos. Os deslocamentos do PDF são calculados para esta página vazia.
function samplePDF(){
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 150 80] /Contents 4 0 R >>',
    '<< /Length 4 >>\nstream\nq Q\nendstream',
    '<< /Author (VALORPRIVADO) /Title (Titulo mantido) >>'
  ]
  let body='%PDF-1.7\n',index='xref\n0 6\n0000000000 65535 f \n'
  for(const [i,value] of objects.entries()){
    index+=String(body.length).padStart(10,'0')+' 00000 n \n'
    body+=(i+1)+' 0 obj\n'+value+'\nendobj\n'
  }
  return body+index+'trailer\n<< /Size 6 /Root 1 0 R /Info 5 0 R >>\nstartxref\n'+body.length+'\n%%EOF\n'
}
const lines=items=>items.join('\r\n')+'\r\n'
const route=lines(['Return-Path: <remetente@example.invalid>','Received: by VALORPRIVADO',' with SMTP; Thu, 1 Jan 2026 12:00:00 +0000'])
const eml=route+lines(['From: remetente@example.invalid','To: destino@example.invalid','Subject: Teste local','Date: Thu, 1 Jan 2026 12:00:00 +0000','User-Agent: Cliente original','Content-Type: text/plain; charset=utf-8','','Mensagem fictícia.','Received: trecho do corpo'])
const card=lines(['BEGIN:VCARD','VERSION:4.0','FN:Pessoa fictícia','TEL:000000000','NOTE:VALORPRIVADO','END:VCARD'])
const calendar=lines(['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Exemplo//Agenda//PT','BEGIN:VEVENT','UID:teste@example.invalid','DTSTAMP:20260101T120000Z','DTSTART:20261001T140000Z','SUMMARY:Reunião fictícia','LOCATION:VALORPRIVADO','GEO:0;0','END:VEVENT','END:VCALENDAR'])
const samples=[
  {ext:'pdf',mimeType:'application/pdf',source:samplePDF(),remove:'clean.pdf.author',retain:'clean.pdf.title',expected:s=>s.replace('/Author (VALORPRIVADO)',v=>' '.repeat(v.length))},
  {ext:'eml',mimeType:'message/rfc822',source:eml,remove:'residue.eml.trace',retain:'residue.eml.user-agent',expected:s=>s.slice(route.length)},
  {ext:'vcf',mimeType:'text/vcard',source:card,remove:'residue.vcf.note',retain:'residue.vcf.tel',expected:s=>s.replace('NOTE:VALORPRIVADO\r\n','')},
  {ext:'ics',mimeType:'text/calendar',source:calendar,remove:'residue.ics.location',retain:'residue.ics.geo',expected:s=>s.replace('LOCATION:VALORPRIVADO\r\n','')}
]

test('Documentos e outros arquivos · seleção, releitura, download e nova inspeção locais',{timeout:240000},async t=>{
  const browser=await launch()
  t.after(()=>browser.close())
  const errors=[]
  const ctx=await browser.newContext({serviceWorkers:'block',acceptDownloads:true,locale:'pt-BR',reducedMotion:'reduce',viewport:{width:1360,height:860}})
  let loaded=false
  await ctx.route('**/*',route=>{
    if(!loaded&&route.request().url().startsWith(url))return route.continue()
    errors.push('requisição inesperada')
    return route.abort()
  })
  const page=await ctx.newPage()
  page.on('pageerror',err=>errors.push(err.name))
  page.on('popup',()=>errors.push('aba inesperada'))
  page.on('console',msg=>{if(/VALORPRIVADO/.test(msg.text()))errors.push('dado em console')})
  page.setDefaultTimeout(30000)
  await page.goto(url)
  await page.evaluate(()=>document.fonts.ready)
  loaded=true
  await ctx.setOffline(true)
  const input=code=>page.locator('#fileDesk .field-card[data-field="'+code+'"] input')
  const opened=new Set()
  for(const {ext,mimeType,source,remove,retain,expected} of samples){
    await page.click('nav [data-mode="image"]')
    const family=ext==='pdf'?'documents':'other'
    await page.click('[data-family="'+family+'"]')
    const original={name:'arquivo.'+ext,mimeType,buffer:Buffer.from(source)}
    await page.setInputFiles('#input',original)
    if(opened.has(family))await page.getByRole('button',{name:'Substituir',exact:true}).click()
    opened.add(family)
    await input(remove).waitFor()
    assert.equal(await page.getAttribute('[data-family="'+family+'"]','aria-pressed'),'true')
    assert.equal(await input(remove).isChecked(),true)
    assert.doesNotMatch(await page.textContent('#fileDesk'),/VALORPRIVADO/)
    await input(retain).uncheck()
    await input(remove).uncheck()
    assert.equal(await page.isDisabled('#verify'),true)
    await page.click('#fileDesk [data-remove-all]')
    assert.equal(await input(remove).isChecked(),true)
    assert.equal(await input(retain).isChecked(),true)
    await input(retain).uncheck()
    await page.click('#verify')
    await page.waitForSelector('.privacy-review input')
    const review=await page.innerText('.privacy-review')
    assert.match(review,/Cópia relida/)
    assert.match(review,/Retirado/)
    assert.match(review,/Presente/)
    assert.doesNotMatch(review,/VALORPRIVADO/)
    assert.equal(await page.isDisabled('#dialogActions .primary'),true)
    await page.check('.privacy-review input')
    const [download]=await Promise.all([page.waitForEvent('download'),page.click('#dialogActions .primary')])
    assert.equal(download.suggestedFilename(),'protegida.'+ext)
    const output=await readFile(await download.path())
    await download.delete()
    assert.deepEqual(output,Buffer.from(expected(source)))
    await page.click('nav [data-mode="downloads"]')
    const report=page.locator('#downloadReport .case-sheet')
    await page.setInputFiles('#candidate',original)
    await report.locator('small').filter({hasText:remove}).waitFor({state:'attached'})
    assert.doesNotMatch(await report.textContent(),/VALORPRIVADO/)
    assert.equal(await report.locator('input:checked').count(),0)
    await page.setInputFiles('#candidate',{name:'protegida.'+ext,mimeType,buffer:output})
    await page.waitForFunction(([keep,gone])=>{
      const text=document.querySelector('#downloadReport .case-sheet')?.textContent||''
      return text.includes(keep)&&!text.includes(gone)
    },[retain,remove])
    assert.deepEqual(errors,[])
  }
})
